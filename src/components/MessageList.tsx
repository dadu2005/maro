import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  AssistantMode,
  AssistantPreset,
  ChatMessage,
} from '../types/assistant';
import { MODE_DEFINITIONS, STARTER_PROMPTS } from '../types/assistant';
import { MarkdownRenderer } from './MarkdownRenderer';
import { LumenMark } from './Sidebar';

interface MessageListProps {
  messages: ChatMessage[];
  streamingContent: string;
  streamingThought: string;
  isStreaming: boolean;
  activeMode: AssistantMode;
  presets: AssistantPreset[];
  onSelectMode: (mode: Exclude<AssistantMode, 'custom'>) => void;
  onApplyPreset: (preset: AssistantPreset) => void;
  onSelectStarterPrompt: (prompt: string, mode: Exclude<AssistantMode, 'custom'>) => void;
  onRegenerateLast: () => void;
}

function formatTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function MessageList({
  messages,
  streamingContent,
  streamingThought,
  isStreaming,
  activeMode,
  presets,
  onSelectMode,
  onApplyPreset,
  onSelectStarterPrompt,
  onRegenerateLast,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streamingContent, isStreaming]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleToggleSpeak = (id: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingId === id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanText = text.replace(/```[\s\S]*?```/g, 'Code block omitted.').replace(/[#*_`>]/g, '');
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(utterance);
  };

  const toggleThought = (id: string) => {
    setExpandedThoughts((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const currentModeDef = MODE_DEFINITIONS.find((m) => m.id === activeMode);

  if (messages.length === 0 && !isStreaming) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-10 sm:px-8">
        <div className="w-full max-w-2xl">
          <div className="flex items-center gap-3 text-slate-900 dark:text-slate-100">
            <LumenMark className="h-7 w-7" />
            <h1 className="font-display text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              What can we work through today?
            </h1>
          </div>

          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {currentModeDef
              ? currentModeDef.description
              : 'Using your custom instructions for this conversation.'}
          </p>

          {/* Interactive Mode Switcher */}
          <div className="mt-6 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900">
            {MODE_DEFINITIONS.map((mode) => {
              const active = activeMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onSelectMode(mode.id)}
                  className={`flex-1 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          {presets.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Presets:</span>
              {presets.slice(0, 4).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyPreset(preset)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 transition-colors hover:border-blue-500/40 hover:text-blue-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-blue-400 whitespace-nowrap"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          )}

          {/* Starter Prompts */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {STARTER_PROMPTS.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => onSelectStarterPrompt(item.prompt, item.mode)}
                className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300 hover:bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700 dark:hover:bg-slate-900"
              >
                <div className="text-sm font-medium text-slate-900 group-hover:text-blue-600 dark:text-slate-100 dark:group-hover:text-blue-400">
                  {item.title}
                </div>
                <div className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {item.subtitle}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const lastAssistantIndex = [...messages].reverse().findIndex((m) => m.role === 'assistant');
  const lastAssistantId =
    lastAssistantIndex >= 0 ? messages[messages.length - 1 - lastAssistantIndex]?.id : null;

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6">
        {messages.map((msg) => {
          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex flex-col items-end">
                <div className="max-w-[85%] rounded-2xl border border-slate-200/80 bg-slate-100 px-4 py-3 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-800/90 dark:text-slate-100">
                  {msg.attachments.length > 0 && (
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      {msg.attachments.map((att, idx) => (
                        <span
                          key={`${att.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 dark:border-slate-700 dark:bg-slate-900"
                        >
                          <FileText className="h-3.5 w-3.5 text-slate-400" />
                          <span className="max-w-[180px] truncate">{att.name}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                </div>
                <span className="mt-1 px-1 tabular-nums text-[11px] text-slate-400">
                  {formatTime(msg.createdAtMs)}
                </span>
              </div>
            );
          }

          const isLastAssistant = msg.id === lastAssistantId && !isStreaming;
          const thoughtExpanded = Boolean(expandedThoughts[msg.id]);

          return (
            <div key={msg.id} className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                <LumenMark className="h-4 w-4" />
              </div>

              <div className="min-w-0 flex-1">
                {msg.thoughtSummary && (
                  <div className="mb-2">
                    <button
                      type="button"
                      onClick={() => toggleThought(msg.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      {thoughtExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      Reasoning notes
                    </button>
                    {thoughtExpanded && (
                      <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                        {msg.thoughtSummary}
                      </div>
                    )}
                  </div>
                )}

                <div className="text-slate-800 dark:text-slate-200">
                  <MarkdownRenderer content={msg.content} />
                </div>

                {msg.sources.length > 0 && (
                  <div className="mt-4 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Sources
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                      {msg.sources.map((source, idx) => (
                        <a
                          key={`${source.url}-${idx}`}
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
                        >
                          <span className="tabular-nums text-slate-400">{idx + 1}.</span>
                          <span className="max-w-[240px] truncate">{source.title || source.url}</span>
                          <ExternalLink className="h-3 w-3 shrink-0 opacity-70" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-2.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <button
                    type="button"
                    onClick={() => handleCopy(msg.id, msg.content)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
                  >
                    {copiedId === msg.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                  </button>

                  {typeof window !== 'undefined' && 'speechSynthesis' in window && (
                    <button
                      type="button"
                      onClick={() => handleToggleSpeak(msg.id, msg.content)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
                    >
                      {speakingId === msg.id ? (
                        <Square className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                      <span>{speakingId === msg.id ? 'Stop' : 'Read aloud'}</span>
                    </button>
                  )}

                  {isLastAssistant && (
                    <button
                      type="button"
                      onClick={onRegenerateLast}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200 whitespace-nowrap"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Regenerate</span>
                    </button>
                  )}

                  <span className="ml-auto tabular-nums text-[11px] text-slate-400">
                    {formatTime(msg.createdAtMs)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}

        {/* Active Streaming Response */}
        {isStreaming && (
          <div className="flex items-start gap-3.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
              <LumenMark className="h-4 w-4" />
            </div>

            <div className="min-w-0 flex-1">
              {streamingThought && (
                <div className="mb-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                  {streamingThought}
                </div>
              )}

              {streamingContent ? (
                <div className="text-slate-800 dark:text-slate-200">
                  <MarkdownRenderer content={streamingContent} />
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 py-1 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
                  <span>Thinking...</span>
                </div>
              )}
            </div>
          </div>
        )}

        <div ref={bottomRef} className="h-4" />
      </div>
    </div>
  );
}
