import { useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import type { AssistantPreset, ThinkingLevel } from '../types/assistant';
import { makeSafeId } from '../lib/storage';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSystemPrompt: string;
  currentThinking: ThinkingLevel;
  currentWebSearch: boolean;
  onApplyCurrentSettings: (settings: {
    systemPrompt: string;
    thinkingLevel: ThinkingLevel;
    webSearch: boolean;
  }) => void;
  presets: AssistantPreset[];
  onSavePreset: (preset: AssistantPreset, isNew: boolean) => Promise<void>;
  onDeletePreset: (presetId: string) => Promise<void>;
  onApplyPreset: (preset: AssistantPreset) => void;
}

export function SettingsModal({
  isOpen,
  onClose,
  currentSystemPrompt,
  currentThinking,
  currentWebSearch,
  onApplyCurrentSettings,
  presets,
  onSavePreset,
  onDeletePreset,
  onApplyPreset,
}: SettingsModalProps) {
  const [systemPrompt, setSystemPrompt] = useState(currentSystemPrompt);
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>(currentThinking);
  const [webSearch, setWebSearch] = useState(currentWebSearch);

  const [showNewPresetForm, setShowNewPresetForm] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [presetDesc, setPresetDesc] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  if (!isOpen) return null;

  const handleApply = () => {
    onApplyCurrentSettings({
      systemPrompt: systemPrompt.trim(),
      thinkingLevel,
      webSearch,
    });
    setSavedNotice(true);
    window.setTimeout(() => {
      setSavedNotice(false);
      onClose();
    }, 450);
  };

  const handleCreatePreset = async () => {
    const cleanName = presetName.trim();
    const cleanPrompt = systemPrompt.trim();
    if (!cleanName || !cleanPrompt) return;

    setSavingPreset(true);
    try {
      const now = Date.now();
      const newPreset: AssistantPreset = {
        id: makeSafeId(),
        name: cleanName.slice(0, 80),
        description: presetDesc.trim().slice(0, 240),
        systemPrompt: cleanPrompt.slice(0, 4000),
        thinkingLevel,
        webSearch,
        createdAtMs: now,
        updatedAtMs: now,
      };
      await onSavePreset(newPreset, true);
      setPresetName('');
      setPresetDesc('');
      setShowNewPresetForm(false);
    } finally {
      setSavingPreset(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold">Instructions & Presets</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Tailor how Lumen responds, reasons, and searches in this conversation.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* System Instructions */}
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="system-prompt-input"
                className="text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Custom instructions
              </label>
              <span className="tabular-nums text-xs text-slate-400">
                {systemPrompt.length}/4000
              </span>
            </div>
            <textarea
              id="system-prompt-input"
              rows={4}
              maxLength={4000}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Example: Respond concisely in bullet points. Prioritize TypeScript examples and mention edge cases."
              className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-950"
            />
          </div>

          {/* Defaults */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Reasoning depth
              </div>
              <div className="mt-2 inline-flex w-full rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-950">
                {(['low', 'medium', 'high'] as ThinkingLevel[]).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setThinkingLevel(level)}
                    className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                      thinkingLevel === level
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {level === 'low' ? 'Fast' : level === 'medium' ? 'Balanced' : 'Deep'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Live web search
              </div>
              <button
                type="button"
                onClick={() => setWebSearch((prev) => !prev)}
                className={`mt-2 flex w-full items-center justify-between rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                  webSearch
                    ? 'border-blue-500/40 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/40 dark:text-blue-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <span>Ground answers with web search</span>
                <span>{webSearch ? 'On' : 'Off'}</span>
              </button>
            </div>
          </div>

          {/* Save as Preset */}
          <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Saved presets
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Reuse your favorite instruction sets across conversations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewPresetForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Save current as preset
              </button>
            </div>

            {showNewPresetForm && (
              <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <input
                  type="text"
                  maxLength={80}
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name (e.g. Concise Editor)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  maxLength={240}
                  value={presetDesc}
                  onChange={(e) => setPresetDesc(e.target.value)}
                  placeholder="Short description (optional)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewPresetForm(false)}
                    className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingPreset || !presetName.trim() || !systemPrompt.trim()}
                    onClick={handleCreatePreset}
                    className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
                  >
                    {savingPreset ? 'Saving...' : 'Save preset'}
                  </button>
                </div>
              </div>
            )}

            {presets.length === 0 ? (
              <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                No saved presets yet. Save your current instructions above to build a reusable library.
              </div>
            ) : (
              <div className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {presets.map((preset) => (
                  <div
                    key={preset.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
                        <span className="truncate">{preset.name}</span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span className="font-normal text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {preset.thinkingLevel === 'low'
                            ? 'Fast'
                            : preset.thinkingLevel === 'high'
                              ? 'Deep'
                              : 'Balanced'}
                          {preset.webSearch ? ' · Web Search' : ''}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {preset.description || preset.systemPrompt}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onApplyPreset(preset);
                          onClose();
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Use
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePreset(preset.id)}
                        aria-label={`Delete preset ${preset.name}`}
                        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
          >
            {savedNotice && <Check className="h-3.5 w-3.5" />}
            {savedNotice ? 'Applied' : 'Apply to chat'}
          </button>
        </div>
      </div>
    </div>
  );
}
