import React, { useState } from 'react';
import { BookOpen, Feather, Music, Plus, Printer, Download, Trash2, Cloud, LogOut } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { BookProject, WritingMode } from '../types/studio';
import {
  PUBLISHER_SOURCES,
  TRIM_SIZE_PRESETS,
  estimatePageCount,
  getTrimById,
} from '../utils/publishingCatalog';

interface BookshelfViewProps {
  books: BookProject[];
  user: User | null;
  cloudSyncing: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenNewModal: () => void;
  onOpenImportModal: () => void;
  onOpenBook: (bookId: string) => void;
  onOpenExportForBook: (bookId: string, initialTab: 'print' | 'export') => void;
  onDeleteBook: (bookId: string) => void;
}

const MODE_LABELS: Record<WritingMode, string> = {
  prose: 'Book & Prose',
  play: 'Playwriting',
  lyrics: 'Lyrical Writing',
};

export const BookshelfView: React.FC<BookshelfViewProps> = ({
  books,
  user,
  cloudSyncing,
  onSignIn,
  onSignOut,
  onOpenNewModal,
  onOpenImportModal,
  onOpenBook,
  onOpenExportForBook,
  onDeleteBook,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | WritingMode>('all');
  const [selectedPublisherTab, setSelectedPublisherTab] = useState(PUBLISHER_SOURCES[0]);

  const filteredBooks =
    filterMode === 'all' ? books : books.filter((b) => b.mode === filterMode);

  const publisherTrims = TRIM_SIZE_PRESETS.filter(
    (t) => t.publisher === selectedPublisherTab
  );

  return (
    <div className="min-h-screen bg-[#F9F9F7] text-[#18181B]">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#F9F9F7]/95 backdrop-blur border-b border-zinc-200">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark */}
          <a
            href="#bookshelf"
            className="font-display text-xl font-semibold tracking-tight text-zinc-900 whitespace-nowrap shrink-0"
          >
            Folio Studio
          </a>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600"
          >
            <a
              href="#bookshelf"
              className="hover:text-zinc-900 transition-colors whitespace-nowrap shrink-0"
            >
              Bookshelf
            </a>
            <a
              href="#writing-modes"
              className="hover:text-zinc-900 transition-colors whitespace-nowrap shrink-0"
            >
              Writing Modes
            </a>
            <a
              href="#publishing-sizes"
              className="hover:text-zinc-900 transition-colors whitespace-nowrap shrink-0"
            >
              Trim Sizes
            </a>
            {user ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 text-zinc-700 hover:text-zinc-900 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{user.displayName?.split(' ')[0] || 'Account'} (Sign out)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 text-zinc-700 hover:text-zinc-900 transition-colors whitespace-nowrap shrink-0"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{cloudSyncing ? 'Syncing...' : 'Cloud Sync'}</span>
              </button>
            )}
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={onOpenNewModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#18181B] hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Manuscript</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1360px] mx-auto px-6 py-10 space-y-16">
        {/* Hero / Bookshelf Header */}
        <section id="bookshelf" className="space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-zinc-200">
            <div className="max-w-2xl">
              <p className="text-xs font-medium tracking-wide text-zinc-500 mb-2">
                {user
                  ? `Cloud Library · Signed in as ${user.email || user.displayName}`
                  : 'Local Workbench · Sign in anytime to sync across devices'}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-900 text-balance">
                Write, typeset, proofread, and print every edition.
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
              <button
                type="button"
                onClick={onOpenImportModal}
                className="px-3.5 py-2 text-xs font-medium text-zinc-800 bg-white border border-zinc-300 hover:border-zinc-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Import Word / PDF / HTML / Sheet
              </button>

              {/* Interactive Segmented Filter Tabs */}
              <div
                role="tablist"
                aria-label="Filter manuscripts by writing mode"
                className="inline-flex items-center gap-1 p-1 bg-[#EFEFE9] rounded-lg"
              >
                {(
                  [
                    { id: 'all', label: 'All Works' },
                    { id: 'prose', label: 'Books & Prose' },
                    { id: 'play', label: 'Playwriting' },
                    { id: 'lyrics', label: 'Lyrics & Verse' },
                  ] as const
                ).map((tab) => {
                  const active = filterMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilterMode(tab.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Manuscript Grid */}
          {filteredBooks.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-xl p-12 text-center">
              <p className="font-display text-xl text-zinc-900 mb-2">
                No manuscripts in this category yet
              </p>
              <p className="text-sm text-zinc-600 mb-6">
                Start a book, stage play, or lyrical collection to open the writing studio.
              </p>
              <button
                type="button"
                onClick={onOpenNewModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#18181B] hover:bg-zinc-800 rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Create First Manuscript</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredBooks.map((book) => {
                const trim = getTrimById(book.trimId);
                const estPages = estimatePageCount(book.wordCount, trim, book.mode);
                return (
                  <article
                    key={book.id}
                    className="bg-white border border-zinc-200 rounded-xl overflow-hidden flex flex-col justify-between transition-shadow hover:shadow-sm"
                  >
                    <div className="p-5 flex gap-4">
                      {/* 3:4 Book Cover Illustration */}
                      <div className="w-24 sm:w-28 aspect-[3/4] rounded-md overflow-hidden bg-[#EFEFE9] border border-zinc-200 shrink-0 relative">
                        {book.coverImage ? (
                          <img
                            src={book.coverImage}
                            alt={`${book.title} cover artwork`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center bg-gradient-to-br from-zinc-100 to-zinc-200 text-zinc-700">
                            {book.mode === 'play' ? (
                              <Feather className="w-5 h-5 mb-1.5" />
                            ) : book.mode === 'lyrics' ? (
                              <Music className="w-5 h-5 mb-1.5" />
                            ) : (
                              <BookOpen className="w-5 h-5 mb-1.5" />
                            )}
                            <span className="font-display text-[11px] leading-tight font-semibold line-clamp-3">
                              {book.title}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 flex flex-col justify-between">
                        <div>
                          {/* Unboxed static metadata (Zero-Pill Rule) */}
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 mb-1.5">
                            <span className="font-medium text-zinc-700">
                              {MODE_LABELS[book.mode]}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {book.sections.length}{' '}
                              {book.mode === 'play'
                                ? 'scenes'
                                : book.mode === 'lyrics'
                                  ? 'tracks'
                                  : 'sections'}
                            </span>
                          </div>

                          <h2 className="font-display text-lg font-semibold text-zinc-900 leading-snug">
                            {book.title}
                          </h2>
                          <p className="text-xs text-zinc-600 mt-0.5">
                            by {book.author}
                          </p>
                          {book.synopsis && (
                            <p className="text-xs text-zinc-500 mt-2 line-clamp-2 leading-relaxed">
                              {book.synopsis}
                            </p>
                          )}
                        </div>

                        <div className="pt-3 mt-3 border-t border-zinc-100 flex items-center gap-2 text-xs text-zinc-500 tabular-nums">
                          <span>{book.wordCount.toLocaleString()} words</span>
                          <span aria-hidden="true">·</span>
                          <span>~{estPages} pp ({trim.widthIn}"×{trim.heightIn}")</span>
                        </div>
                      </div>
                    </div>

                    <div className="px-5 py-3 bg-[#FAF9F6] border-t border-zinc-200 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenBook(book.id)}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        Open Studio
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenExportForBook(book.id, 'print')}
                          aria-label={`Print ${book.title}`}
                          title="Print book, chapter, or range"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-900 hover:bg-zinc-200/60 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenExportForBook(book.id, 'export')}
                          aria-label={`Export ${book.title}`}
                          title="Export EPUB, Word, HTML, or Fountain"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-900 hover:bg-zinc-200/60 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBook(book.id)}
                          aria-label={`Delete ${book.title}`}
                          title="Delete manuscript"
                          className="p-1.5 text-zinc-400 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Three Writing Modes Overview */}
        <section id="writing-modes" className="pt-4 border-t border-zinc-200">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-semibold text-zinc-900">
              Three Dedicated Writing Studios
            </h2>
            <p className="text-sm text-zinc-600 mt-1">
              Switch effortlessly between narrative prose, stage &amp; screen formatting, and lyrical verse with meter and rhyme inspection.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white border border-zinc-200 rounded-xl p-6">
              <div className="text-xs font-medium text-[#1D4ED8] mb-2">
                01. Books &amp; Creative Prose
              </div>
              <h3 className="font-display text-lg font-semibold text-zinc-900 mb-2">
                Chapters, Front &amp; Back Matter
              </h3>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Organize dedications, prologues, chapters, scene breaks, and epilogues with classic serif drop-caps, running headers, and mirror gutter margins.
              </p>
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-6">
              <div className="text-xs font-medium text-[#1D4ED8] mb-2">
                02. Playwriting &amp; Scripts
              </div>
              <h3 className="font-display text-lg font-semibold text-zinc-900 mb-2">
                Cues, Dialogue &amp; Stage Directions
              </h3>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Fountain-compatible stage and screenplay studio with automatic scene headings, centered character cues, parentheticals, and .fountain export.
              </p>
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-6">
              <div className="text-xs font-medium text-[#1D4ED8] mb-2">
                03. Lyrical Writing &amp; Songbooks
              </div>
              <h3 className="font-display text-lg font-semibold text-zinc-900 mb-2">
                Live Syllables, Rhyme &amp; Stanzas
              </h3>
              <p className="text-sm text-zinc-600 leading-relaxed">
                Real-time syllable counts per line, stanza rhyme-scheme grouping, tempo and key signature metadata, and broadside folio typesetting.
              </p>
            </div>
          </div>
        </section>

        {/* Publishing Trim Size Directory */}
        <section id="publishing-sizes" className="pt-4 border-t border-zinc-200 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-zinc-900">
                Approved Trim Sizes Across Major Publishers
              </h2>
              <p className="text-sm text-zinc-600 mt-1">
                Every print and export preset applies exact trim geometry, gutter allowances, and page rules for single chapters, custom ranges, or complete books.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-[#EFEFE9] p-1 rounded-lg w-fit">
            {PUBLISHER_SOURCES.map((src) => {
              const active = selectedPublisherTab === src;
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSelectedPublisherTab(src)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-zinc-900 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {src}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {publisherTrims.map((trim) => (
              <div
                key={trim.id}
                className="bg-white border border-zinc-200 rounded-xl p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-semibold text-zinc-900">
                      {trim.label}
                    </span>
                    <span className="text-xs font-mono-script text-zinc-500 tabular-nums shrink-0">
                      {trim.widthMm} × {trim.heightMm} mm
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 mb-2">{trim.category}</p>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    {trim.description}
                  </p>
                </div>
                <div className="mt-3 pt-2.5 border-t border-zinc-100 text-[11px] font-mono-script text-zinc-500 tabular-nums">
                  Gutter {trim.marginGutterIn}" · Outer {trim.marginOuterIn}" · ~{trim.wordsPerPage} wpp
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
};
