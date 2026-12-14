import React, { useMemo, useState } from 'react';
import { Download, Printer, X, Check } from 'lucide-react';
import type {
  BookProject,
  BookThemeId,
  ExportFormat,
  ExtractionScope,
  PublisherSource,
  TypesetOptions,
} from '../types/studio';
import {
  BOOK_THEMES,
  DEFAULT_TYPESET_OPTIONS,
  PUBLISHER_SOURCES,
  TRIM_SIZE_PRESETS,
  estimatePageCount,
  getThemeById,
  getTrimById,
} from '../utils/publishingCatalog';
import {
  parseLyricLines,
  parsePlayBlocks,
  selectSectionsForExtraction,
  sortSections,
} from '../utils/manuscriptLogic';
import {
  generateExportPayload,
  triggerBlobDownload,
  triggerDedicatedPrint,
} from '../utils/exporters';
import { RichProsePreview } from './RichProsePreview';

interface PrintExportModalProps {
  isOpen: boolean;
  initialTab: 'print' | 'export';
  book: BookProject;
  currentSectionId: string | null;
  onClose: () => void;
  onUpdateBookFormatting: (trimId: string, themeId: BookThemeId) => void;
}

export const PrintExportModal: React.FC<PrintExportModalProps> = ({
  isOpen,
  initialTab,
  book,
  currentSectionId,
  onClose,
  onUpdateBookFormatting,
}) => {
  const orderedSections = useMemo(() => sortSections(book.sections), [book.sections]);

  const [activeTab, setActiveTab] = useState<'print' | 'export'>(initialTab);
  const [scope, setScope] = useState<ExtractionScope>('entire');
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    orderedSections.map((s) => s.id)
  );
  const [rangeStartId, setRangeStartId] = useState<string>(
    orderedSections[0]?.id ?? ''
  );
  const [rangeEndId, setRangeEndId] = useState<string>(
    orderedSections[orderedSections.length - 1]?.id ?? ''
  );

  const [publisherFilter, setPublisherFilter] = useState<'All' | PublisherSource>('All');
  const [trimId, setTrimId] = useState<string>(book.trimId);
  const [themeId, setThemeId] = useState<BookThemeId>(book.themeId);
  const [format, setFormat] = useState<ExportFormat>(
    book.mode === 'play' ? 'fountain' : 'epub'
  );
  const [options, setOptions] = useState<TypesetOptions>({
    ...DEFAULT_TYPESET_OPTIONS,
    dropCaps: book.mode === 'prose',
  });
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState('');

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setTrimId(book.trimId);
      setThemeId(book.themeId);
      setStatusNote('');
      setSelectedIds(orderedSections.map((s) => s.id));
      if (orderedSections.length > 0) {
        setRangeStartId(orderedSections[0].id);
        setRangeEndId(orderedSections[orderedSections.length - 1].id);
      }
    }
  }, [isOpen, initialTab, book.trimId, book.themeId, orderedSections]);

  if (!isOpen) return null;

  const extractedSections = selectSectionsForExtraction(orderedSections, scope, {
    currentSectionId,
    selectedIds,
    rangeStartId,
    rangeEndId,
  });

  const extractedWords = extractedSections.reduce((sum, s) => sum + s.wordCount, 0);
  const activeTrim = getTrimById(trimId);
  const activeTheme = getThemeById(themeId);
  const estPages = estimatePageCount(extractedWords, activeTrim, book.mode);

  const visibleTrims =
    publisherFilter === 'All'
      ? TRIM_SIZE_PRESETS
      : TRIM_SIZE_PRESETS.filter((t) => t.publisher === publisherFilter);

  const toggleSelectedSection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleTrimSelect = (nextTrimId: string) => {
    setTrimId(nextTrimId);
    onUpdateBookFormatting(nextTrimId, themeId);
  };

  const handleThemeSelect = (nextThemeId: BookThemeId) => {
    setThemeId(nextThemeId);
    onUpdateBookFormatting(trimId, nextThemeId);
  };

  const handlePrint = () => {
    if (extractedSections.length === 0) {
      setStatusNote('Select at least one chapter or section to print.');
      return;
    }
    setStatusNote(`Preparing ${extractedSections.length} section(s) at ${activeTrim.label} for printing...`);
    triggerDedicatedPrint(book, extractedSections, activeTrim, themeId, options);
  };

  const handleDownload = async () => {
    if (extractedSections.length === 0) {
      setStatusNote('Select at least one chapter or section to export.');
      return;
    }
    setBusy(true);
    setStatusNote('');
    try {
      const { blob, filename } = await generateExportPayload(
        book,
        extractedSections,
        format,
        activeTrim,
        themeId,
        options
      );
      triggerBlobDownload(blob, filename);
      setStatusNote(`Downloaded ${filename} (${extractedSections.length} section(s)).`);
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  const previewSection = extractedSections[0];
  const previewAspect = activeTrim.widthIn / activeTrim.heightIn;

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/55 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-export-title"
    >
      <div className="bg-white border border-zinc-200 rounded-xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between gap-4 bg-[#FAF9F6]">
          <div className="flex items-center gap-4 min-w-0">
            <h2
              id="print-export-title"
              className="font-display text-xl font-semibold text-zinc-900 whitespace-nowrap"
            >
              Print &amp; Publishing Export
            </h2>
            <div
              role="tablist"
              aria-label="Print or Export mode"
              className="inline-flex items-center gap-1 p-1 bg-[#EFEFE9] rounded-lg"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'print'}
                onClick={() => setActiveTab('print')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'print'
                    ? 'bg-white text-zinc-900 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Document</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'export'}
                onClick={() => setActiveTab('export')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'export'
                    ? 'bg-white text-zinc-900 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download &amp; Export</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close print and export modal"
            className="p-2 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/60 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Settings Column */}
          <div className="lg:col-span-7 p-6 overflow-y-auto space-y-6 border-b lg:border-b-0 lg:border-r border-zinc-200">
            {/* 1. Granular Scope Selection */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900">
                  1. Chapters &amp; Sections to Include
                </h3>
                <span className="text-xs text-zinc-500 tabular-nums">
                  {extractedSections.length} of {orderedSections.length} selected ·{' '}
                  {extractedWords.toLocaleString()} words
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'current', label: 'Current Section' },
                    { id: 'range', label: 'Chapter Range' },
                    { id: 'selected', label: 'Pick Sections' },
                    { id: 'entire', label: 'Entire Book' },
                  ] as const
                ).map((item) => {
                  const active = scope === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setScope(item.id)}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        active
                          ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8]'
                          : 'border-zinc-200 text-zinc-700 hover:border-zinc-300'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {scope === 'range' && orderedSections.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-[#FAF9F6] border border-zinc-200 rounded-lg">
                  <div>
                    <label
                      htmlFor="range-start-select"
                      className="block text-xs font-medium text-zinc-600 mb-1"
                    >
                      From Section
                    </label>
                    <select
                      id="range-start-select"
                      value={rangeStartId}
                      onChange={(e) => setRangeStartId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                    >
                      {orderedSections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="range-end-select"
                      className="block text-xs font-medium text-zinc-600 mb-1"
                    >
                      Through Section
                    </label>
                    <select
                      id="range-end-select"
                      value={rangeEndId}
                      onChange={(e) => setRangeEndId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                    >
                      {orderedSections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {scope === 'selected' && (
                <div className="p-3 bg-[#FAF9F6] border border-zinc-200 rounded-lg space-y-2 max-h-44 overflow-y-auto">
                  <div className="flex items-center justify-between pb-1.5 border-b border-zinc-200 text-xs">
                    <span className="text-zinc-600">Select individual chapters or acts</span>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedIds(orderedSections.map((s) => s.id))}
                        className="text-[#1D4ED8] hover:underline"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedIds([])}
                        className="text-zinc-600 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  {orderedSections.map((sec) => {
                    const checked = selectedIds.includes(sec.id);
                    return (
                      <label
                        key={sec.id}
                        className="flex items-center justify-between gap-3 py-1 text-xs cursor-pointer"
                      >
                        <span className="flex items-center gap-2 text-zinc-800">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectedSection(sec.id)}
                            className="rounded border-zinc-300 text-[#1D4ED8]"
                          />
                          <span>{sec.title}</span>
                          {sec.subtitle && (
                            <span className="text-zinc-400">· {sec.subtitle}</span>
                          )}
                        </span>
                        <span className="text-zinc-400 tabular-nums">
                          {sec.wordCount} w
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 2. Publisher Source & Approved Trim Size */}
            <section className="space-y-3 pt-4 border-t border-zinc-200">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-zinc-900">
                  2. Publisher Source &amp; Trim Size
                </h3>
                <span className="text-xs font-mono-script text-zinc-500 tabular-nums">
                  {activeTrim.widthIn}" × {activeTrim.heightIn}" ({activeTrim.widthMm} ×{' '}
                  {activeTrim.heightMm} mm)
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['All', ...PUBLISHER_SOURCES] as const).map((pub) => {
                  const active = publisherFilter === pub;
                  return (
                    <button
                      key={pub}
                      type="button"
                      onClick={() => setPublisherFilter(pub)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[#EFEFE9] text-zinc-700 hover:bg-zinc-200'
                      }`}
                    >
                      {pub === 'KDP' ? 'KDP (15 sizes)' : pub}
                    </button>
                  );
                })}
              </div>

              <div>
                <label
                  htmlFor="trim-size-select"
                  className="block text-xs font-medium text-zinc-600 mb-1"
                >
                  Select Approved Trim Size
                </label>
                <select
                  id="trim-size-select"
                  value={trimId}
                  onChange={(e) => handleTrimSelect(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                >
                  {visibleTrims.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.publisher} — {t.label} ({t.widthMm}×{t.heightMm} mm)
                    </option>
                  ))}
                </select>
                <p className="text-xs text-zinc-500 mt-1.5">
                  {activeTrim.description} · Gutter {activeTrim.marginGutterIn}" · Outer{' '}
                  {activeTrim.marginOuterIn}" · Estimated {estPages} pages
                </p>
              </div>
            </section>

            {/* 3. Typography & Layout Options */}
            <section className="space-y-3 pt-4 border-t border-zinc-200">
              <h3 className="text-sm font-semibold text-zinc-900">
                3. Typesetting &amp; Book Theme
              </h3>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {BOOK_THEMES.map((theme) => {
                  const active = themeId === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => handleThemeSelect(theme.id)}
                      className={`text-left p-2.5 rounded-lg border transition-colors ${
                        active
                          ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-zinc-900'
                          : 'border-zinc-200 hover:border-zinc-300 text-zinc-700'
                      }`}
                    >
                      <div className="text-xs font-semibold">{theme.name}</div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                <div>
                  <label
                    htmlFor="typeset-paragraph-style"
                    className="block text-[11px] font-medium text-zinc-600 mb-1"
                  >
                    Paragraphs
                  </label>
                  <select
                    id="typeset-paragraph-style"
                    value={options.paragraphStyle}
                    onChange={(e) =>
                      setOptions((o) => ({
                        ...o,
                        paragraphStyle: e.target.value as 'indented' | 'spaced',
                      }))
                    }
                    className="w-full px-2 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                  >
                    <option value="indented">Indented</option>
                    <option value="spaced">Spaced</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="typeset-text-align"
                    className="block text-[11px] font-medium text-zinc-600 mb-1"
                  >
                    Alignment
                  </label>
                  <select
                    id="typeset-text-align"
                    value={options.textAlign}
                    onChange={(e) =>
                      setOptions((o) => ({
                        ...o,
                        textAlign: e.target.value as 'justify' | 'left',
                      }))
                    }
                    className="w-full px-2 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                  >
                    <option value="justify">Justified</option>
                    <option value="left">Left Aligned</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="typeset-font-size"
                    className="block text-[11px] font-medium text-zinc-600 mb-1"
                  >
                    Font Size
                  </label>
                  <select
                    id="typeset-font-size"
                    value={options.fontSizePt}
                    onChange={(e) =>
                      setOptions((o) => ({
                        ...o,
                        fontSizePt: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2 py-1.5 text-xs border border-zinc-300 rounded-md bg-white tabular-nums"
                  >
                    <option value={10}>10 pt</option>
                    <option value={11}>11 pt</option>
                    <option value={12}>12 pt</option>
                    <option value={13}>13 pt</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="typeset-line-height"
                    className="block text-[11px] font-medium text-zinc-600 mb-1"
                  >
                    Line Spacing
                  </label>
                  <select
                    id="typeset-line-height"
                    value={options.lineHeight}
                    onChange={(e) =>
                      setOptions((o) => ({
                        ...o,
                        lineHeight: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2 py-1.5 text-xs border border-zinc-300 rounded-md bg-white tabular-nums"
                  >
                    <option value={1.35}>1.35 (Tight)</option>
                    <option value={1.6}>1.60 (Book)</option>
                    <option value={1.85}>1.85 (Airy)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="typeset-scene-ornament"
                    className="block text-[11px] font-medium text-zinc-600 mb-1"
                  >
                    Scene Break
                  </label>
                  <select
                    id="typeset-scene-ornament"
                    value={options.sceneOrnament}
                    onChange={(e) =>
                      setOptions((o) => ({
                        ...o,
                        sceneOrnament: e.target.value,
                      }))
                    }
                    className="w-full px-2 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                  >
                    <option value="* * *">* * *</option>
                    <option value="• • •">• • •</option>
                    <option value="❦">❦ (Leaf)</option>
                    <option value="— — —">— — —</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 pt-1 text-xs text-zinc-700">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.includeTitlePage}
                    onChange={(e) =>
                      setOptions((o) => ({ ...o, includeTitlePage: e.target.checked }))
                    }
                  />
                  <span>Include Title Page</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.includeToc}
                    onChange={(e) =>
                      setOptions((o) => ({ ...o, includeToc: e.target.checked }))
                    }
                  />
                  <span>Table of Contents</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.dropCaps}
                    onChange={(e) =>
                      setOptions((o) => ({ ...o, dropCaps: e.target.checked }))
                    }
                  />
                  <span>Chapter Drop Caps</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.mirrorMargins}
                    onChange={(e) =>
                      setOptions((o) => ({ ...o, mirrorMargins: e.target.checked }))
                    }
                  />
                  <span>Mirror Gutter Margins</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.showPageNumbers}
                    onChange={(e) =>
                      setOptions((o) => ({ ...o, showPageNumbers: e.target.checked }))
                    }
                  />
                  <span>Page Numbers</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.showRunningHeaders}
                    onChange={(e) =>
                      setOptions((o) => ({
                        ...o,
                        showRunningHeaders: e.target.checked,
                      }))
                    }
                  />
                  <span>Running Headers</span>
                </label>
              </div>
            </section>

            {/* 4. Action Zone (Print vs Export Format) */}
            <section className="pt-4 border-t border-zinc-200 space-y-4">
              {activeTab === 'export' && (
                <div>
                  <label
                    htmlFor="export-format-select"
                    className="block text-xs font-medium text-zinc-700 mb-1.5"
                  >
                    Download Format
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'epub', label: 'EPUB 3.0 (.epub)' },
                        { id: 'doc', label: 'Word Doc (.doc)' },
                        { id: 'html', label: 'Typeset HTML (.html)' },
                        ...(book.mode === 'play'
                          ? [{ id: 'fountain' as const, label: 'Fountain (.fountain)' }]
                          : [{ id: 'md' as const, label: 'Markdown (.md)' }]),
                        { id: 'txt', label: 'Plain Text (.txt)' },
                      ] as const
                    ).map((fmt) => {
                      const active = format === fmt.id;
                      return (
                        <button
                          key={fmt.id}
                          type="button"
                          onClick={() => setFormat(fmt.id)}
                          className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors text-left flex items-center justify-between ${
                            active
                              ? 'border-[#18181B] bg-[#18181B] text-white'
                              : 'border-zinc-200 text-zinc-700 hover:border-zinc-300'
                          }`}
                        >
                          <span>{fmt.label}</span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {statusNote && (
                <div
                  role="status"
                  className="p-3 text-xs bg-[#FAF9F6] border border-zinc-200 rounded-lg text-zinc-700"
                >
                  {statusNote}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-zinc-500 tabular-nums">
                  {extractedSections.length} section(s) · ~{estPages} pages ·{' '}
                  {activeTrim.publisher} {activeTrim.widthIn}"×{activeTrim.heightIn}"
                </div>

                {activeTab === 'print' ? (
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print Selected Scope</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDownload}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#18181B] hover:bg-zinc-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    <span>{busy ? 'Building Package...' : `Download .${format}`}</span>
                  </button>
                )}
              </div>
            </section>
          </div>

          {/* Right Live Scaled Page Preview */}
          <div className="lg:col-span-5 bg-[#EFEFE9] p-6 overflow-y-auto flex flex-col items-center justify-start">
            <div className="w-full flex items-center justify-between text-xs text-zinc-600 mb-3">
              <span>Live Trim Preview</span>
              <span className="font-mono-script tabular-nums">
                {activeTrim.widthIn}" × {activeTrim.heightIn}" · {activeTheme.name}
              </span>
            </div>

            {/* Scaled Trim Sheet */}
            <div
              data-testid="trim-preview-sheet"
              style={{
                aspectRatio: `${previewAspect}`,
                fontFamily: activeTheme.bodyFont,
              }}
              className="w-full max-w-[340px] bg-white border border-zinc-300 shadow-md rounded-xs p-7 flex flex-col justify-between text-zinc-900 overflow-hidden"
            >
              <div>
                {options.showRunningHeaders && (
                  <div className="text-[9px] tracking-widest uppercase text-zinc-400 text-center mb-4">
                    {book.title}
                  </div>
                )}

                {previewSection ? (
                  <div>
                    <div
                      style={{ fontFamily: activeTheme.headingFont }}
                      className="text-center mb-4"
                    >
                      <div className="text-sm font-semibold">{previewSection.title}</div>
                      {previewSection.subtitle && (
                        <div className="text-[11px] italic text-zinc-500 mt-0.5">
                          {previewSection.subtitle}
                        </div>
                      )}
                    </div>

                    {book.mode === 'play' ? (
                      <div className="space-y-1.5 text-[10px] leading-snug font-mono-script">
                        {parsePlayBlocks(previewSection.content)
                          .slice(0, 7)
                          .map((b) => (
                            <div
                              key={b.index}
                              className={
                                b.type === 'scene'
                                  ? 'font-bold uppercase'
                                  : b.type === 'character'
                                    ? 'pl-[32%] font-bold pt-1'
                                    : b.type === 'parenthetical'
                                      ? 'pl-[24%] italic'
                                      : b.type === 'dialogue'
                                        ? 'pl-[16%] pr-[10%]'
                                        : b.type === 'transition'
                                          ? 'text-right font-bold'
                                          : ''
                              }
                            >
                              {b.text}
                            </div>
                          ))}
                      </div>
                    ) : book.mode === 'lyrics' ? (
                      <div className="space-y-1 text-[10.5px] leading-relaxed">
                        {parseLyricLines(previewSection.content)
                          .slice(0, 12)
                          .map((l) =>
                            l.isBlank ? (
                              <div key={l.index} className="h-2" />
                            ) : l.isSectionHeader ? (
                              <div
                                key={l.index}
                                className="text-[9.5px] font-semibold text-zinc-500 pt-1"
                              >
                                {l.raw}
                              </div>
                            ) : (
                              <div key={l.index}>{l.raw}</div>
                            )
                          )}
                      </div>
                    ) : (
                      <div
                        style={{
                          fontSize: `${Math.max(9.5, options.fontSizePt - 0.5)}px`,
                          lineHeight: options.lineHeight,
                        }}
                      >
                        <RichProsePreview
                          content={previewSection.content}
                          compact
                          maxBlocks={4}
                          paragraphStyle={options.paragraphStyle}
                          textAlign={options.textAlign}
                          dropCaps={options.dropCaps}
                          sceneOrnament={options.sceneOrnament}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-400 text-center py-12">
                    Select sections to preview
                  </p>
                )}
              </div>

              {options.showPageNumbers && (
                <div className="text-[9px] text-zinc-400 text-center pt-3 tabular-nums">
                  1
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
