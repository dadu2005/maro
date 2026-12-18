import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MODEL_ID = 'gemini-4-hydrogen';

const app = express();
app.use(express.json({ limit: '25mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface AttachmentPayload {
  name: string;
  mimeType: string;
  data: string; // base64 for binary, or utf-8 text for plain text files
  isText?: boolean;
}

interface HistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface ChatRequestBody {
  message?: string;
  history?: HistoryTurn[];
  attachments?: AttachmentPayload[];
  systemPrompt?: string;
  thinkingLevel?: 'low' | 'medium' | 'high';
  webSearch?: boolean;
}

function buildUserContentBlocks(
  message: string,
  attachments: AttachmentPayload[],
): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = [];

  for (const att of attachments.slice(0, 4)) {
    if (!att || typeof att.data !== 'string' || typeof att.mimeType !== 'string') {
      continue;
    }
    if (att.isText) {
      blocks.push({
        type: 'text',
        text: `[Attached file: ${att.name}]\n${att.data.slice(0, 40000)}`,
      });
    } else if (att.mimeType.startsWith('image/')) {
      blocks.push({
        type: 'image',
        mime_type: att.mimeType,
        data: att.data,
      });
    } else if (att.mimeType === 'application/pdf') {
      blocks.push({
        type: 'document',
        mime_type: 'application/pdf',
        data: att.data,
      });
    } else if (att.mimeType.startsWith('audio/')) {
      blocks.push({
        type: 'audio',
        mime_type: att.mimeType,
        data: att.data,
      });
    } else if (att.mimeType.startsWith('video/')) {
      blocks.push({
        type: 'video',
        mime_type: att.mimeType,
        data: att.data,
      });
    }
  }

  const trimmed = message.trim();
  if (trimmed) {
    blocks.push({ type: 'text', text: trimmed });
  } else if (blocks.length > 0) {
    blocks.push({ type: 'text', text: 'Please analyze the attached file(s).' });
  }

  return blocks;
}

function containsHttpUrl(text: string): boolean {
  return /https?:\/\/[^\s]+/i.test(text);
}

function extractSourcesFromSteps(
  steps: Array<Record<string, unknown>> | undefined,
): Array<{ title: string; url: string }> {
  const seen = new Set<string>();
  const sources: Array<{ title: string; url: string }> = [];

  if (!Array.isArray(steps)) return sources;

  for (const step of steps) {
    if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (const block of step.content as Array<Record<string, unknown>>) {
      if (block?.type !== 'text' || !Array.isArray(block.annotations)) continue;
      for (const ann of block.annotations as Array<Record<string, unknown>>) {
        if (ann?.type === 'url_citation' && typeof ann.url === 'string' && ann.url.trim()) {
          const url = ann.url.trim();
          if (!seen.has(url)) {
            seen.add(url);
            sources.push({
              url,
              title: typeof ann.title === 'string' && ann.title.trim() ? ann.title.trim() : url,
            });
          }
        }
      }
    }
  }
  return sources.slice(0, 15);
}

function formatApiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      message: 'API key is not configured. Please check your key in Settings > Secrets.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'The Gemini API key was rejected. Please verify it in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Rate limit reached. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: raw || 'Unable to generate a response right now.',
  };
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/chat', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as ChatRequestBody;
  const message = typeof body.message === 'string' ? body.message : '';
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];
  const history = Array.isArray(body.history) ? body.history.slice(-24) : [];
  const systemPrompt =
    typeof body.systemPrompt === 'string' && body.systemPrompt.trim()
      ? body.systemPrompt.trim().slice(0, 4000)
      : 'You are Lumen, a thoughtful, concise, and accurate AI assistant. Format responses cleanly with Markdown when helpful.';
  const thinkingLevel =
    body.thinkingLevel === 'low' || body.thinkingLevel === 'medium' || body.thinkingLevel === 'high'
      ? body.thinkingLevel
      : 'medium';
  const webSearch = Boolean(body.webSearch);

  if (!message.trim() && attachments.length === 0) {
    res.status(400).json({ error: 'Please enter a message or attach a file.' });
    return;
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  const abortController = new AbortController();
  req.on('close', () => {
    abortController.abort();
  });

  try {
    const currentBlocks = buildUserContentBlocks(message, attachments);

    const input: unknown =
      history.length > 0
        ? [
            ...history
              .filter((turn) => turn && typeof turn.content === 'string' && turn.content.trim())
              .map((turn) => ({
                type: turn.role === 'assistant' ? 'model_output' : 'user_input',
                content: [{ type: 'text', text: turn.content }],
              })),
            {
              type: 'user_input',
              content: currentBlocks,
            },
          ]
        : currentBlocks;

    const tools: Array<{ type: 'google_search' | 'url_context' }> = [];
    if (webSearch) {
      tools.push({ type: 'google_search' });
    }
    if (containsHttpUrl(message)) {
      tools.push({ type: 'url_context' });
    }

    const requestParams: Record<string, unknown> = {
      model: MODEL_ID,
      input,
      system_instruction: systemPrompt,
      generation_config: {
        thinking_level: thinkingLevel,
      },
      stream: true,
      store: false,
    };

    if (tools.length > 0) {
      requestParams.tools = tools;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const stream = await ai.interactions.create(requestParams as any);

    let sources: Array<{ title: string; url: string }> = [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for await (const event of stream as unknown as AsyncIterable<any>) {
      if (abortController.signal.aborted) break;

      if (event.event_type === 'step.delta') {
        if (event.delta?.type === 'text' && typeof event.delta.text === 'string' && event.delta.text) {
          sendEvent({ type: 'delta', text: event.delta.text });
        } else if (
          (event.delta?.type === 'thought_summary' || event.delta?.type === 'thought') &&
          event.delta?.content
        ) {
          const summaryArr = Array.isArray(event.delta.content) ? event.delta.content : [];
          const thoughtText = summaryArr
            .filter((c: { type?: string; text?: string }) => c?.type === 'text' && c.text)
            .map((c: { text: string }) => c.text)
            .join('');
          if (thoughtText) {
            sendEvent({ type: 'thought', text: thoughtText });
          }
        }
      } else if (event.event_type === 'interaction.completed') {
        sources = extractSourcesFromSteps(event.interaction?.steps);
      }
    }

    if (!abortController.signal.aborted) {
      if (sources.length > 0) {
        sendEvent({ type: 'sources', sources });
      }
      sendEvent({ type: 'done' });
    }
  } catch (err) {
    if (!abortController.signal.aborted) {
      const formatted = formatApiError(err);
      sendEvent({ type: 'error', error: formatted.message });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

app.post('/api/title', async (req: Request, res: Response) => {
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 1200) : '';
  if (!prompt) {
    res.status(400).json({ error: 'Prompt is required.' });
    return;
  }

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: MODEL_ID,
      input: `Generate a concise 3 to 5 word title summarizing this request. Return only the plain text title without quotes or punctuation.\n\nRequest: ${prompt}`,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const rawTitle = (interaction.output_text ?? '').trim().replace(/^["']|["']$/g, '');
    const title = rawTitle.slice(0, 80) || 'New conversation';
    res.json({ title });
  } catch {
    res.json({ title: prompt.slice(0, 48) || 'New conversation' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lumen server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
