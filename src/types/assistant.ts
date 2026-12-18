export type AssistantMode = 'general' | 'writing' | 'coding' | 'research' | 'custom';
export type ThinkingLevel = 'low' | 'medium' | 'high';

export interface AttachmentMeta {
  name: string;
  mimeType: string;
}

export interface PendingAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  data: string; // base64 for binary, utf-8 string for text
  isText: boolean;
  previewUrl?: string; // object URL or data URL for images
}

export interface SourceLink {
  title: string;
  url: string;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  role: 'user' | 'assistant';
  content: string;
  thoughtSummary?: string;
  attachments: AttachmentMeta[];
  sources: SourceLink[];
  createdAtMs: number;
}

export interface ChatThread {
  id: string;
  title: string;
  mode: AssistantMode;
  systemPrompt: string;
  thinkingLevel: ThinkingLevel;
  webSearch: boolean;
  messageCount: number;
  lastMessagePreview: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AssistantPreset {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  thinkingLevel: ThinkingLevel;
  webSearch: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ModeDefinition {
  id: Exclude<AssistantMode, 'custom'>;
  label: string;
  description: string;
  systemPrompt: string;
  defaultThinking: ThinkingLevel;
  defaultWebSearch: boolean;
}

export const MODE_DEFINITIONS: ModeDefinition[] = [
  {
    id: 'general',
    label: 'General',
    description: 'Clear, adaptable help for everyday questions, planning, and brainstorming.',
    systemPrompt:
      'You are Lumen, a helpful, clear, and thoughtful AI assistant. Give direct, well-structured answers using clean Markdown formatting when appropriate.',
    defaultThinking: 'medium',
    defaultWebSearch: false,
  },
  {
    id: 'writing',
    label: 'Writing',
    description: 'Polished drafting, editing, tone refinement, and structured outlines.',
    systemPrompt:
      'You are Lumen in Writing mode. Help the user draft, edit, and refine prose with clarity, natural rhythm, and zero filler. Offer concise options when tone choices matter.',
    defaultThinking: 'medium',
    defaultWebSearch: false,
  },
  {
    id: 'coding',
    label: 'Coding',
    description: 'Architecture, debugging, clean TypeScript/Python/SQL, and code reviews.',
    systemPrompt:
      'You are Lumen in Coding mode, a senior software engineer. Write clean, idiomatic, production-ready code, explain trade-offs concisely, and catch edge cases.',
    defaultThinking: 'high',
    defaultWebSearch: false,
  },
  {
    id: 'research',
    label: 'Research',
    description: 'Live web-grounded synthesis, fact-checking, and cited comparisons.',
    systemPrompt:
      'You are Lumen in Research mode. Synthesize accurate, well-sourced answers grounded in current information, distinguishing established facts from open questions.',
    defaultThinking: 'high',
    defaultWebSearch: true,
  },
];

export const STARTER_PROMPTS: Array<{
  title: string;
  subtitle: string;
  prompt: string;
  mode: Exclude<AssistantMode, 'custom'>;
}> = [
  {
    title: 'Plan a focused week',
    subtitle: 'Turn a messy to-do list into a realistic schedule',
    prompt:
      'Help me organize a productive 5-day workweek around deep-work blocks, meetings, and daily wrap-up habits. Ask 3 quick clarifying questions first.',
    mode: 'general',
  },
  {
    title: 'Review or debug code',
    subtitle: 'Analyze snippets, spot edge cases, or refactor cleanly',
    prompt:
      'Explain the most common causes of subtle memory leaks and stale closures in React hooks, with concrete before-and-after TypeScript examples.',
    mode: 'coding',
  },
  {
    title: 'Research with live sources',
    subtitle: 'Pull up-to-date answers grounded in web search',
    prompt:
      'Summarize the most notable recent developments in open-weight AI models and browser web standards, citing current sources.',
    mode: 'research',
  },
  {
    title: 'Refine an important email',
    subtitle: 'Tighten clarity, warmth, and executive presence',
    prompt:
      'Draft a concise, confident project update email to stakeholders explaining that we adjusted a launch date by one week to complete security testing.',
    mode: 'writing',
  },
];
