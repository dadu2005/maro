import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { AlertCircle, Menu, Plus, SlidersHorizontal, UploadCloud, X } from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  appendMessageToThread,
  createThreadWithFirstMessage,
  deleteCloudMessage,
  deleteCloudPreset,
  deleteCloudThread,
  deleteGuestThread,
  loadGuestMessages,
  loadGuestPresets,
  loadGuestThreads,
  makeSafeId,
  renameCloudThread,
  saveCloudPreset,
  saveGuestMessages,
  saveGuestPresets,
  saveGuestThreads,
  subscribeMessages,
  subscribePresets,
  subscribeThreads,
  syncUserProfile,
  updateCloudThreadSettings,
} from './lib/storage';
import { generateThreadTitle, streamChatResponse } from './lib/chatStream';
import type {
  AssistantMode,
  AssistantPreset,
  ChatMessage,
  ChatThread,
  PendingAttachment,
  SourceLink,
  ThinkingLevel,
} from './types/assistant';
import { MODE_DEFINITIONS } from './types/assistant';
import { Sidebar } from './components/Sidebar';
import { MessageList } from './components/MessageList';
import { Composer } from './components/Composer';
import { SettingsModal } from './components/SettingsModal';

const THEME_STORAGE_KEY = 'lumen_theme_v1';

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
      if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
    } catch {
      // Ignore
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [threads, setThreads] = useState<ChatThread[]>(() => loadGuestThreads());
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [presets, setPresets] = useState<AssistantPreset[]>(() => loadGuestPresets());

  // Draft settings for a fresh conversation before Turn 1
  const [draftMode, setDraftMode] = useState<AssistantMode>('general');
  const [draftSystemPrompt, setDraftSystemPrompt] = useState(MODE_DEFINITIONS[0].systemPrompt);
  const [draftThinking, setDraftThinking] = useState<ThinkingLevel>(
    MODE_DEFINITIONS[0].defaultThinking,
  );
  const [draftWebSearch, setDraftWebSearch] = useState<boolean>(
    MODE_DEFINITIONS[0].defaultWebSearch,
  );

  // Streaming state
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingThought, setStreamingThought] = useState('');
  const [chatError, setChatError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  // UI overlays
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guestCountToImport, setGuestCountToImport] = useState(0);
  const [importingGuest, setImportingGuest] = useState(false);

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;

  const currentMode = activeThread ? activeThread.mode : draftMode;
  const currentSystemPrompt = activeThread ? activeThread.systemPrompt : draftSystemPrompt;
  const currentThinking = activeThread ? activeThread.thinkingLevel : draftThinking;
  const currentWebSearch = activeThread ? activeThread.webSearch : draftWebSearch;

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void syncUserProfile(nextUser).catch(() => {
          // Handled inside syncUserProfile / ErrorBoundary if critical
        });
        const localGuests = loadGuestThreads();
        setGuestCountToImport(localGuests.length);
      } else {
        setThreads(loadGuestThreads());
        setPresets(loadGuestPresets());
        setGuestCountToImport(0);
      }
    });
    return unsub;
  }, []);

  // Firestore threads & presets subscription when signed in
  useEffect(() => {
    if (!authReady || !user) return;
    const unsubThreads = subscribeThreads(user.uid, (cloudThreads) => {
      setThreads(cloudThreads);
    });
    const unsubPresets = subscribePresets(user.uid, (cloudPresets) => {
      setPresets(cloudPresets);
    });
    return () => {
      unsubThreads();
      unsubPresets();
    };
  }, [authReady, user]);

  // Active thread messages subscription (Cloud or Guest)
  useEffect(() => {
    if (!activeThreadId) {
      setMessages([]);
      return;
    }

    if (user) {
      const unsub = subscribeMessages(user.uid, activeThreadId, (cloudMsgs) => {
        setMessages(cloudMsgs);
      });
      return unsub;
    } else {
      setMessages(loadGuestMessages(activeThreadId));
    }
  }, [activeThreadId, user]);

  const handleSignIn = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setActiveThreadId(null);
      setMessages([]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    await signOut(auth);
    setActiveThreadId(null);
    setMessages([]);
    setThreads(loadGuestThreads());
    setPresets(loadGuestPresets());
  };

  const handleImportGuestChats = async () => {
    if (!user) return;
    const localThreads = loadGuestThreads();
    if (localThreads.length === 0) {
      setGuestCountToImport(0);
      return;
    }
    setImportingGuest(true);
    try {
      for (const gt of localThreads.slice(0, 15)) {
        const gMsgs = loadGuestMessages(gt.id);
        if (gMsgs.length === 0) continue;
        await createThreadWithFirstMessage(user.uid, gt, gMsgs[0]);
        for (let i = 1; i < gMsgs.length; i++) {
          await appendMessageToThread(user.uid, gt.id, gMsgs[i], i + 1);
        }
        deleteGuestThread(gt.id);
      }
      setGuestCountToImport(0);
    } finally {
      setImportingGuest(false);
    }
  };

  const handleNewChat = () => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    setActiveThreadId(null);
    setMessages([]);
    setChatError('');
    setStreamingContent('');
    setStreamingThought('');
  };

  const handleSelectThread = (threadId: string) => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    setChatError('');
    setStreamingContent('');
    setStreamingThought('');
    setActiveThreadId(threadId);
  };

  const handleRenameThread = async (threadId: string, title: string) => {
    if (user) {
      await renameCloudThread(user.uid, threadId, title);
    } else {
      const updated = threads.map((t) =>
        t.id === threadId ? { ...t, title, updatedAtMs: Date.now() } : t,
      );
      setThreads(updated);
      saveGuestThreads(updated);
    }
  };

  const handleDeleteThread = async (threadId: string) => {
    if (activeThreadId === threadId) {
      handleNewChat();
    }
    if (user) {
      await deleteCloudThread(user.uid, threadId);
    } else {
      deleteGuestThread(threadId);
      setThreads(loadGuestThreads());
    }
  };

  const handleSelectMode = (modeId: Exclude<AssistantMode, 'custom'>) => {
    const def = MODE_DEFINITIONS.find((m) => m.id === modeId) ?? MODE_DEFINITIONS[0];
    if (activeThread) {
      const nextSettings = {
        mode: modeId,
        systemPrompt: def.systemPrompt,
        thinkingLevel: def.defaultThinking,
        webSearch: def.defaultWebSearch,
      };
      if (user) {
        void updateCloudThreadSettings(user.uid, activeThread.id, nextSettings);
      } else {
        const updated = threads.map((t) =>
          t.id === activeThread.id ? { ...t, ...nextSettings, updatedAtMs: Date.now() } : t,
        );
        setThreads(updated);
        saveGuestThreads(updated);
      }
    } else {
      setDraftMode(modeId);
      setDraftSystemPrompt(def.systemPrompt);
      setDraftThinking(def.defaultThinking);
      setDraftWebSearch(def.defaultWebSearch);
    }
  };

  const handleChangeThinking = (level: ThinkingLevel) => {
    if (activeThread) {
      const nextSettings = {
        mode: activeThread.mode,
        systemPrompt: activeThread.systemPrompt,
        thinkingLevel: level,
        webSearch: activeThread.webSearch,
      };
      if (user) {
        void updateCloudThreadSettings(user.uid, activeThread.id, nextSettings);
      } else {
        const updated = threads.map((t) =>
          t.id === activeThread.id ? { ...t, thinkingLevel: level, updatedAtMs: Date.now() } : t,
        );
        setThreads(updated);
        saveGuestThreads(updated);
      }
    } else {
      setDraftThinking(level);
    }
  };

  const handleToggleWebSearch = () => {
    const nextWeb = !currentWebSearch;
    if (activeThread) {
      const nextSettings = {
        mode: activeThread.mode,
        systemPrompt: activeThread.systemPrompt,
        thinkingLevel: activeThread.thinkingLevel,
        webSearch: nextWeb,
      };
      if (user) {
        void updateCloudThreadSettings(user.uid, activeThread.id, nextSettings);
      } else {
        const updated = threads.map((t) =>
          t.id === activeThread.id ? { ...t, webSearch: nextWeb, updatedAtMs: Date.now() } : t,
        );
        setThreads(updated);
        saveGuestThreads(updated);
      }
    } else {
      setDraftWebSearch(nextWeb);
    }
  };

  const handleApplyCurrentSettings = (settings: {
    systemPrompt: string;
    thinkingLevel: ThinkingLevel;
    webSearch: boolean;
  }) => {
    const effectivePrompt = settings.systemPrompt || MODE_DEFINITIONS[0].systemPrompt;
    if (activeThread) {
      const nextSettings = {
        mode: 'custom' as AssistantMode,
        systemPrompt: effectivePrompt,
        thinkingLevel: settings.thinkingLevel,
        webSearch: settings.webSearch,
      };
      if (user) {
        void updateCloudThreadSettings(user.uid, activeThread.id, nextSettings);
      } else {
        const updated = threads.map((t) =>
          t.id === activeThread.id ? { ...t, ...nextSettings, updatedAtMs: Date.now() } : t,
        );
        setThreads(updated);
        saveGuestThreads(updated);
      }
    } else {
      setDraftMode('custom');
      setDraftSystemPrompt(effectivePrompt);
      setDraftThinking(settings.thinkingLevel);
      setDraftWebSearch(settings.webSearch);
    }
  };

  const handleApplyPreset = (preset: AssistantPreset) => {
    handleApplyCurrentSettings({
      systemPrompt: preset.systemPrompt,
      thinkingLevel: preset.thinkingLevel,
      webSearch: preset.webSearch,
    });
  };

  const handleSavePreset = async (preset: AssistantPreset, isNew: boolean) => {
    if (user) {
      await saveCloudPreset(user.uid, preset, isNew);
    } else {
      const next = isNew
        ? [preset, ...presets]
        : presets.map((p) => (p.id === preset.id ? preset : p));
      setPresets(next);
      saveGuestPresets(next);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    if (user) {
      await deleteCloudPreset(user.uid, presetId);
    } else {
      const next = presets.filter((p) => p.id !== presetId);
      setPresets(next);
      saveGuestPresets(next);
    }
  };

  const runAssistantTurn = useCallback(
    async (params: {
      threadId: string;
      userText: string;
      attachments: PendingAttachment[];
      priorHistory: Array<{ role: 'user' | 'assistant'; content: string }>;
      systemPrompt: string;
      thinkingLevel: ThinkingLevel;
      webSearch: boolean;
      currentMessagesSnapshot: ChatMessage[];
      isFirstTurn: boolean;
    }) => {
      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      setStreamingContent('');
      setStreamingThought('');
      setChatError('');

      let accumulatedText = '';
      let accumulatedThought = '';
      let collectedSources: SourceLink[] = [];

      try {
        await streamChatResponse({
          message: params.userText,
          history: params.priorHistory,
          attachments: params.attachments,
          systemPrompt: params.systemPrompt,
          thinkingLevel: params.thinkingLevel,
          webSearch: params.webSearch,
          signal: controller.signal,
          onDelta: (chunk) => {
            accumulatedText += chunk;
            setStreamingContent(accumulatedText);
          },
          onThought: (chunk) => {
            accumulatedThought += chunk;
            setStreamingThought(accumulatedThought);
          },
          onSources: (sources) => {
            collectedSources = sources;
          },
        });
      } catch (err) {
        if (controller.signal.aborted) {
          // User stopped generation; keep whatever streamed so far if non-empty
        } else {
          const errMsg = err instanceof Error ? err.message : 'Unable to generate response.';
          setChatError(errMsg);
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }

      if (accumulatedText.trim()) {
        const assistantMsg: ChatMessage = {
          id: makeSafeId(),
          threadId: params.threadId,
          role: 'assistant',
          content: accumulatedText,
          thoughtSummary: accumulatedThought.trim() || undefined,
          attachments: [],
          sources: collectedSources,
          createdAtMs: Date.now(),
        };

        const nextMessages = [...params.currentMessagesSnapshot, assistantMsg];
        setMessages(nextMessages);
        setStreamingContent('');
        setStreamingThought('');

        let generatedTitle: string | undefined;
        if (params.isFirstTurn && params.userText.trim()) {
          generatedTitle = await generateThreadTitle(params.userText.trim());
        }

        if (user) {
          await appendMessageToThread(
            user.uid,
            params.threadId,
            assistantMsg,
            nextMessages.length,
            generatedTitle,
          );
        } else {
          saveGuestMessages(params.threadId, nextMessages);
          const currentThreads = loadGuestThreads();
          const updatedThreads = currentThreads.map((t) =>
            t.id === params.threadId
              ? {
                  ...t,
                  title: generatedTitle || t.title,
                  messageCount: nextMessages.length,
                  lastMessagePreview: assistantMsg.content.slice(0, 200),
                  updatedAtMs: Date.now(),
                }
              : t,
          );
          setThreads(updatedThreads);
          saveGuestThreads(updatedThreads);
        }
      } else {
        setStreamingContent('');
        setStreamingThought('');
      }
    },
    [user],
  );

  const handleSend = async (
    rawText: string,
    attachments: PendingAttachment[],
    overrideMode?: Exclude<AssistantMode, 'custom'>,
  ) => {
    if (isStreaming) return;
    const text = rawText.trim();
    if (!text && attachments.length === 0) return;

    const now = Date.now();
    const isNewThread = !activeThread;
    const threadId = activeThread?.id ?? makeSafeId();

    let effectiveMode = currentMode;
    let effectivePrompt = currentSystemPrompt;
    let effectiveThinking = currentThinking;
    let effectiveWebSearch = currentWebSearch;

    if (overrideMode) {
      const def = MODE_DEFINITIONS.find((m) => m.id === overrideMode);
      if (def) {
        effectiveMode = def.id;
        effectivePrompt = def.systemPrompt;
        effectiveThinking = def.defaultThinking;
        effectiveWebSearch = def.defaultWebSearch;
        setDraftMode(def.id);
        setDraftSystemPrompt(def.systemPrompt);
        setDraftThinking(def.defaultThinking);
        setDraftWebSearch(def.defaultWebSearch);
      }
    }

    const userMsg: ChatMessage = {
      id: makeSafeId(),
      threadId,
      role: 'user',
      content: text || 'Analyze attached file(s).',
      attachments: attachments.map((a) => ({ name: a.name, mimeType: a.mimeType })),
      sources: [],
      createdAtMs: now,
    };

    const priorHistory = messages.map((m) => ({ role: m.role, content: m.content }));
    const updatedMessages = [...messages, userMsg];

    setMessages(updatedMessages);
    if (isNewThread) {
      setActiveThreadId(threadId);
    }

    const initialTitle = text
      ? text.slice(0, 48) + (text.length > 48 ? '...' : '')
      : attachments[0]?.name || 'New conversation';

    if (isNewThread) {
      const newThread: ChatThread = {
        id: threadId,
        title: initialTitle,
        mode: effectiveMode,
        systemPrompt: effectivePrompt,
        thinkingLevel: effectiveThinking,
        webSearch: effectiveWebSearch,
        messageCount: 1,
        lastMessagePreview: userMsg.content.slice(0, 200),
        createdAtMs: now,
        updatedAtMs: now,
      };

      if (user) {
        await createThreadWithFirstMessage(user.uid, newThread, userMsg);
      } else {
        const nextThreads = [newThread, ...threads];
        setThreads(nextThreads);
        saveGuestThreads(nextThreads);
        saveGuestMessages(threadId, updatedMessages);
      }
    } else {
      if (user) {
        await appendMessageToThread(user.uid, threadId, userMsg, updatedMessages.length);
      } else {
        saveGuestMessages(threadId, updatedMessages);
        const nextThreads = threads.map((t) =>
          t.id === threadId
            ? {
                ...t,
                messageCount: updatedMessages.length,
                lastMessagePreview: userMsg.content.slice(0, 200),
                updatedAtMs: now,
              }
            : t,
        );
        setThreads(nextThreads);
        saveGuestThreads(nextThreads);
      }
    }

    await runAssistantTurn({
      threadId,
      userText: userMsg.content,
      attachments,
      priorHistory,
      systemPrompt: effectivePrompt,
      thinkingLevel: effectiveThinking,
      webSearch: effectiveWebSearch,
      currentMessagesSnapshot: updatedMessages,
      isFirstTurn: isNewThread,
    });
  };

  const handleRegenerateLast = async () => {
    if (isStreaming || !activeThread || messages.length < 2) return;
    const lastMsg = messages[messages.length - 1];
    const prevUserMsg = messages[messages.length - 2];
    if (lastMsg.role !== 'assistant' || prevUserMsg.role !== 'user') return;

    const trimmedMessages = messages.slice(0, -1);
    setMessages(trimmedMessages);

    if (user) {
      await deleteCloudMessage(
        user.uid,
        activeThread.id,
        lastMsg.id,
        trimmedMessages.length,
        prevUserMsg.content.slice(0, 200),
      );
    } else {
      saveGuestMessages(activeThread.id, trimmedMessages);
    }

    const priorHistory = trimmedMessages.slice(0, -1).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    await runAssistantTurn({
      threadId: activeThread.id,
      userText: prevUserMsg.content,
      attachments: [],
      priorHistory,
      systemPrompt: activeThread.systemPrompt,
      thinkingLevel: activeThread.thinkingLevel,
      webSearch: activeThread.webSearch,
      currentMessagesSnapshot: trimmedMessages,
      isFirstTurn: false,
    });
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const modeLabel =
    MODE_DEFINITIONS.find((m) => m.id === currentMode)?.label ?? 'Custom';

  return (
    <div className="flex h-screen w-full overflow-hidden bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        threads={threads}
        activeThreadId={activeThreadId}
        isOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectThread={handleSelectThread}
        onRenameThread={handleRenameThread}
        onDeleteThread={handleDeleteThread}
        onOpenSettings={() => setSettingsOpen(true)}
        user={user}
        authLoading={authLoading}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />

      <main className="flex min-w-0 flex-1 flex-col bg-white dark:bg-slate-950">
        {/* Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 px-4 dark:border-slate-800/80 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                {activeThread ? activeThread.title : 'New chat'}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                ·
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                {modeLabel}
                {currentWebSearch ? ' · Web Search' : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Instructions</span>
            </button>
            {activeThread && (
              <button
                type="button"
                onClick={handleNewChat}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New chat</span>
              </button>
            )}
          </div>
        </header>

        {/* Optional Guest Migration Banner */}
        {user && guestCountToImport > 0 && (
          <div className="flex items-center justify-between gap-3 border-b border-blue-200/70 bg-blue-50/70 px-4 py-2 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200 sm:px-6">
            <div className="flex items-center gap-2">
              <UploadCloud className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>
                You have {guestCountToImport} local conversation{guestCountToImport > 1 ? 's' : ''} saved on this device.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={importingGuest}
                onClick={handleImportGuestChats}
                className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                {importingGuest ? 'Importing...' : 'Save to account'}
              </button>
              <button
                type="button"
                onClick={() => setGuestCountToImport(0)}
                aria-label="Dismiss"
                className="rounded p-1 text-blue-700 hover:bg-blue-100 dark:text-blue-300 dark:hover:bg-blue-900/50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Auth or API Error Banner */}
        {(authError || chatError) && (
          <div className="flex items-center justify-between gap-3 border-b border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200 sm:px-6">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{chatError || authError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setChatError('');
                setAuthError('');
              }}
              aria-label="Dismiss error"
              className="rounded p-1 text-rose-600 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <MessageList
          messages={messages}
          streamingContent={streamingContent}
          streamingThought={streamingThought}
          isStreaming={isStreaming}
          activeMode={currentMode}
          presets={presets}
          onSelectMode={handleSelectMode}
          onApplyPreset={handleApplyPreset}
          onSelectStarterPrompt={(prompt, mode) => void handleSend(prompt, [], mode)}
          onRegenerateLast={() => void handleRegenerateLast()}
        />

        <Composer
          onSend={(text, atts) => void handleSend(text, atts)}
          onStop={handleStop}
          isStreaming={isStreaming}
          thinkingLevel={currentThinking}
          onChangeThinkingLevel={handleChangeThinking}
          webSearch={currentWebSearch}
          onToggleWebSearch={handleToggleWebSearch}
        />
      </main>

      <SettingsModal
        key={`${activeThread?.id ?? 'draft'}-${settingsOpen ? 'open' : 'closed'}`}
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        currentSystemPrompt={currentSystemPrompt}
        currentThinking={currentThinking}
        currentWebSearch={currentWebSearch}
        onApplyCurrentSettings={handleApplyCurrentSettings}
        presets={presets}
        onSavePreset={handleSavePreset}
        onDeletePreset={handleDeletePreset}
        onApplyPreset={handleApplyPreset}
      />
    </div>
  );
}
