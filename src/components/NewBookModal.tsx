import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { BookThemeId, WritingMode } from '../types/studio';
import { TRIM_SIZE_PRESETS } from '../utils/publishingCatalog';

interface NewBookModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    subtitle: string;
    author: string;
    mode: WritingMode;
    trimId: string;
    themeId: BookThemeId;
    synopsis: string;
  }) => void;
}

const MODE_OPTIONS: Array<{
  mode: WritingMode;
  label: string;
  detail: string;
  defaultTrim: string;
  defaultTheme: BookThemeId;
}> = [
  {
    mode: 'prose',
    label: 'Book & Creative Prose',
    detail: 'Chapters, front & back matter, scene breaks, drop caps.',
    defaultTrim: 'kdp-6x9',
    defaultTheme: 'classic-serif',
  },
  {
    mode: 'play',
    label: 'Playwriting & Script',
    detail: 'Acts & scenes, character cues, stage directions, Fountain format.',
    defaultTrim: 'script-8.5x11',
    defaultTheme: 'stage-script',
  },
  {
    mode: 'lyrics',
    label: 'Lyrical Writing & Songbook',
    detail: 'Verse/chorus markers, live syllable counter, rhyme scheme.',
    defaultTrim: 'kdp-5x8',
    defaultTheme: 'lyric-broadside',
  },
];

export const NewBookModal: React.FC<NewBookModalProps> = ({
  isOpen,
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [author, setAuthor] = useState('');
  const [mode, setMode] = useState<WritingMode>('prose');
  const [trimId, setTrimId] = useState('kdp-6x9');
  const [themeId, setThemeId] = useState<BookThemeId>('classic-serif');
  const [synopsis, setSynopsis] = useState('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleModeSelect = (nextMode: WritingMode) => {
    setMode(nextMode);
    const preset = MODE_OPTIONS.find((m) => m.mode === nextMode);
    if (preset) {
      setTrimId(preset.defaultTrim);
      setThemeId(preset.defaultTheme);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a title for your manuscript.');
      return;
    }
    if (!author.trim()) {
      setError('Please enter an author or writer name.');
      return;
    }
    setError('');
    onCreate({
      title: title.trim(),
      subtitle: subtitle.trim(),
      author: author.trim(),
      mode,
      trimId,
      themeId,
      synopsis: synopsis.trim(),
    });
    setTitle('');
    setSubtitle('');
    setAuthor('');
    setSynopsis('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-manuscript-title"
    >
      <div className="bg-white border border-zinc-200 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200">
          <h2
            id="new-manuscript-title"
            className="font-display text-xl font-semibold text-zinc-900"
          >
            New Manuscript
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new manuscript modal"
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div
              role="alert"
              className="p-3 text-sm text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
            >
              {error}
            </div>
          )}

          <div>
            <span className="block text-xs font-medium text-zinc-600 mb-2">
              Writing Studio Mode
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {MODE_OPTIONS.map((opt) => {
                const active = mode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => handleModeSelect(opt.mode)}
                    className={`text-left p-3 rounded-lg border transition-colors ${
                      active
                        ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-zinc-900'
                        : 'border-zinc-200 hover:border-zinc-300 text-zinc-700'
                    }`}
                  >
                    <div className="text-sm font-semibold">{opt.label}</div>
                    <div className="text-xs text-zinc-500 mt-1 leading-snug">
                      {opt.detail}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="new-book-title"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Title
              </label>
              <input
                id="new-book-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  mode === 'play'
                    ? 'e.g., The Glass Veranda'
                    : mode === 'lyrics'
                      ? 'e.g., Northern Ballads'
                      : 'e.g., The Cartographer’s Winter'
                }
                maxLength={160}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>

            <div>
              <label
                htmlFor="new-book-author"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Author / Writer
              </label>
              <input
                id="new-book-author"
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="e.g., Elena Vance"
                maxLength={120}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="new-book-subtitle"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Subtitle (optional)
              </label>
              <input
                id="new-book-subtitle"
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="A Novel / A Three-Act Play"
                maxLength={200}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>

            <div>
              <label
                htmlFor="new-book-trim"
                className="block text-xs font-medium text-zinc-700 mb-1.5"
              >
                Default Publishing Trim Size
              </label>
              <select
                id="new-book-trim"
                value={trimId}
                onChange={(e) => setTrimId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              >
                {TRIM_SIZE_PRESETS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.publisher} — {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="new-book-synopsis"
              className="block text-xs font-medium text-zinc-700 mb-1.5"
            >
              Premise / Notes (optional)
            </label>
            <textarea
              id="new-book-synopsis"
              rows={2}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              maxLength={2000}
              placeholder="Brief premise or collection notes..."
              className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-zinc-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-zinc-700 hover:text-zinc-900 rounded-lg hover:bg-zinc-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-medium text-white bg-[#18181B] hover:bg-zinc-800 rounded-lg transition-colors"
            >
              Create Manuscript
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
