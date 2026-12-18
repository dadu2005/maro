import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  LogIn,
  LogOut,
  Moon,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatThread } from '../types/assistant';

interface SidebarProps {
  threads: ChatThread[];
  activeThreadId: string | null;
  isOpen: boolean;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectThread: (threadId: string) => void;
  onRenameThread: (threadId: string, title: string) => void;
  onDeleteThread: (threadId: string) => void;
  onOpenSettings: () => void;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

function groupThreadsByRecency(threads: ChatThread[]) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const startOfWeek = startOfToday - 7 * 86400000;

  const groups: Array<{ label: string; items: ChatThread[] }> = [
    { label: 'Today', items: [] },
    { label: 'Yesterday', items: [] },
    { label: 'Previous 7 days', items: [] },
    { label: 'Earlier', items: [] },
  ];

  for (const thread of threads) {
    if (thread.updatedAtMs >= startOfToday) {
      groups[0].items.push(thread);
    } else if (thread.updatedAtMs >= startOfYesterday) {
      groups[1].items.push(thread);
    } else if (thread.updatedAtMs >= startOfWeek) {
      groups[2].items.push(thread);
    } else {
      groups[3].items.push(thread);
    }
  }

  return groups.filter((g) => g.items.length > 0);
}

export function LumenMark({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="3"
        y="3"
        width="18"
        height="18"
        rx="5"
        className="stroke-current"
        strokeWidth="1.75"
      />
      <path
        d="M12 7v10M7 12h10"
        className="stroke-blue-600 dark:stroke-blue-400"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Sidebar({
  threads,
  activeThreadId,
  isOpen,
  onCloseMobile,
  onNewChat,
  onSelectThread,
  onRenameThread,
  onDeleteThread,
  onOpenSettings,
  user,
  authLoading,
  onSignIn,
  onSignOut,
  theme,
  onToggleTheme,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [avatarFailed, setAvatarFailed] = useState(false);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.lastMessagePreview.toLowerCase().includes(q),
    );
  }, [threads, searchQuery]);

  const grouped = useMemo(() => groupThreadsByRecency(filteredThreads), [filteredThreads]);

  const startRename = (thread: ChatThread) => {
    setEditingId(thread.id);
    setDraftTitle(thread.title);
  };

  const commitRename = (threadId: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRenameThread(threadId, trimmed);
    }
    setEditingId(null);
  };

  const userInitial = (user?.displayName || user?.email || 'U').charAt(0).toUpperCase();

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/40 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[272px] shrink-0 flex-col border-r border-slate-200 bg-slate-50 transition-transform duration-200 dark:border-slate-800 dark:bg-slate-900 lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand & New Chat */}
        <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className="flex items-center gap-2.5 text-left text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            <LumenMark className="h-5 w-5" />
            <span className="font-display text-base font-semibold tracking-tight">Lumen</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onNewChat();
                onCloseMobile();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New chat
            </button>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close sidebar"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="px-3 pb-3">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats"
              aria-label="Search conversations"
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Thread History */}
        <div className="flex-1 overflow-y-auto px-2.5 pb-3">
          {grouped.length === 0 ? (
            <div className="px-2 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {searchQuery ? 'No matching conversations.' : 'Your conversations will appear here.'}
            </div>
          ) : (
            <div className="space-y-4">
              {grouped.map((group) => (
                <div key={group.label}>
                  <div className="px-2 pb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {group.label}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((thread) => {
                      const isActive = thread.id === activeThreadId;
                      const isEditing = editingId === thread.id;

                      if (isEditing) {
                        return (
                          <div
                            key={thread.id}
                            className="flex items-center gap-1 rounded-lg bg-white px-2 py-1 ring-1 ring-blue-500 dark:bg-slate-800"
                          >
                            <input
                              type="text"
                              value={draftTitle}
                              onChange={(e) => setDraftTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitRename(thread.id);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              autoFocus
                              className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 focus:outline-none dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => commitRename(thread.id)}
                              aria-label="Save title"
                              className="rounded p-1 text-blue-600 hover:bg-slate-100 dark:text-blue-400 dark:hover:bg-slate-700"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={thread.id}
                          className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                            isActive
                              ? 'bg-white font-medium text-slate-900 ring-1 ring-slate-200/90 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700'
                              : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectThread(thread.id);
                              onCloseMobile();
                            }}
                            className="min-w-0 flex-1 truncate text-left"
                            title={thread.title}
                          >
                            {thread.title}
                          </button>

                          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                startRename(thread);
                              }}
                              aria-label="Rename conversation"
                              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteThread(thread.id);
                              }}
                              aria-label="Delete conversation"
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Controls & Account */}
        <div className="border-t border-slate-200 p-3 space-y-2 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onOpenSettings();
                onCloseMobile();
              }}
              className="flex flex-1 items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
              <span>Instructions & Presets</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              className="rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 shrink-0"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          {user ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex min-w-0 items-center gap-2.5">
                {user.photoURL && !avatarFailed ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Account avatar'}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="h-7 w-7 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
                    {userInitial}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                    {user.displayName || 'Signed in'}
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {user.email}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={authLoading}
              onClick={onSignIn}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <LogIn className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{authLoading ? 'Connecting...' : 'Sign in with Google to sync'}</span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
