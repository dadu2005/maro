import type { PendingAttachment, SourceLink, ThinkingLevel } from '../types/assistant';

export interface StreamChatOptions {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments: PendingAttachment[];
  systemPrompt: string;
  thinkingLevel: ThinkingLevel;
  webSearch: boolean;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  onThought?: (text: string) => void;
  onSources?: (sources: SourceLink[]) => void;
}

export async function streamChatResponse(options: StreamChatOptions): Promise<void> {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: options.signal,
    body: JSON.stringify({
      message: options.message,
      history: options.history,
      attachments: options.attachments.map((att) => ({
        name: att.name,
        mimeType: att.mimeType,
        data: att.data,
        isText: att.isText,
      })),
      systemPrompt: options.systemPrompt,
      thinkingLevel: options.thinkingLevel,
      webSearch: options.webSearch,
    }),
  });

  if (!response.ok) {
    let errMsg = 'Unable to reach the assistant right now.';
    try {
      const json = (await response.json()) as { error?: string };
      if (json?.error) errMsg = json.error;
    } catch {
      // Fallback
    }
    throw new Error(errMsg);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('Streaming response is unavailable.');
  }

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n\n');
    buffer = lines.pop() ?? '';

    for (const chunk of lines) {
      const trimmed = chunk.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr) continue;

      let event: {
        type?: string;
        text?: string;
        sources?: SourceLink[];
        error?: string;
      };
      try {
        event = JSON.parse(jsonStr);
      } catch {
        continue;
      }

      if (event.type === 'delta' && typeof event.text === 'string') {
        options.onDelta(event.text);
      } else if (event.type === 'thought' && typeof event.text === 'string') {
        options.onThought?.(event.text);
      } else if (event.type === 'sources' && Array.isArray(event.sources)) {
        options.onSources?.(event.sources);
      } else if (event.type === 'error') {
        throw new Error(event.error || 'Generation interrupted.');
      }
    }
  }
}

export async function generateThreadTitle(prompt: string): Promise<string> {
  try {
    const res = await fetch('/api/title', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    });
    if (!res.ok) return prompt.slice(0, 48) || 'New conversation';
    const data = (await res.json()) as { title?: string };
    return data.title?.trim() || prompt.slice(0, 48) || 'New conversation';
  } catch {
    return prompt.slice(0, 48) || 'New conversation';
  }
}
