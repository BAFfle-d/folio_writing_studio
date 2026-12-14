import React, { useRef, useState } from 'react';
import { FileUp, Table2, Image as ImageIcon, X, CheckCircle2 } from 'lucide-react';
import type {
  BookProject,
  ImportImagePolicy,
  ImportParseResult,
  ImportSplitStrategy,
  ImportedSectionDraft,
  WritingMode,
} from '../types/studio';
import {
  DEFAULT_IMPORT_OPTIONS,
  extractFromCsvOrTsv,
  extractFromHtmlString,
  importDocumentFile,
  splitTextIntoSections,
  type ImportOptions,
} from '../utils/importers';

interface ImportDocumentModalProps {
  isOpen: boolean;
  books: BookProject[];
  activeBookId: string | null;
  onClose: () => void;
  onConfirmImport: (payload: {
    destination: 'new-book' | 'append-book';
    targetBookId: string | null;
    title: string;
    author: string;
    mode: WritingMode;
    sections: ImportedSectionDraft[];
  }) => void;
}

export const ImportDocumentModal: React.FC<ImportDocumentModalProps> = ({
  isOpen,
  books,
  activeBookId,
  onClose,
  onConfirmImport,
}) => {
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('file');
  const [pasteType, setPasteType] = useState<'auto' | 'html' | 'csv' | 'text'>('auto');
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');

  const [options, setOptions] = useState<ImportOptions>(DEFAULT_IMPORT_OPTIONS);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parseResult, setParseResult] = useState<ImportParseResult | null>(null);
  const [includedIndices, setIncludedIndices] = useState<number[]>([]);

  const [destination, setDestination] = useState<'new-book' | 'append-book'>(
    activeBookId ? 'append-book' : 'new-book'
  );
  const [targetBookId, setTargetBookId] = useState<string>(
    activeBookId ?? books[0]?.id ?? ''
  );
  const [bookTitle, setBookTitle] = useState('');
  const [bookAuthor, setBookAuthor] = useState('Author');
  const [writingMode, setWritingMode] = useState<WritingMode>('prose');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setDestination(activeBookId ? 'append-book' : 'new-book');
      setTargetBookId(activeBookId ?? books[0]?.id ?? '');
      setError('');
    }
  }, [isOpen, activeBookId, books]);

  if (!isOpen) return null;

  const applyParsedResult = (res: ImportParseResult) => {
    setParseResult(res);
    setBookTitle(res.detectedTitle);
    setIncludedIndices(res.sections.map((_, idx) => idx));
  };

  const runFileImport = async (file: File, opts: ImportOptions) => {
    setLoading(true);
    setError('');
    try {
      const res = await importDocumentFile(file, opts);
      applyParsedResult(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not extract document: ${err.message}`
          : 'Could not extract document.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    runFileImport(file, options);
  };

  const handlePasteExtract = () => {
    if (!pasteText.trim()) {
      setError('Paste HTML, CSV/spreadsheet rows, or text before extracting.');
      return;
    }
    setError('');
    const title = pasteTitle.trim() || 'Imported Document';
    const isHtml =
      pasteType === 'html' ||
      (pasteType === 'auto' && /<(html|body|p|h1|h2|table|div|img)\b/i.test(pasteText));
    const isCsv =
      pasteType === 'csv' ||
      (pasteType === 'auto' && !isHtml && /,/.test(pasteText.split('\n')[0] || '') && pasteText.includes('\n'));

    if (isHtml) {
      const extracted = extractFromHtmlString(pasteText, title, options);
      applyParsedResult({
        ...extracted,
        detectedTitle: pasteTitle.trim() ? pasteTitle.trim() : extracted.detectedTitle,
      });
    } else if (isCsv) {
      applyParsedResult(extractFromCsvOrTsv(pasteText, ',', `${title}.csv`));
    } else {
      const sections = splitTextIntoSections(pasteText, title, options);
      applyParsedResult({
        detectedTitle: title,
        sourceFormat: 'Pasted Text',
        sections,
        totalTables: sections.reduce((s, sec) => s + sec.tableCount, 0),
        totalImages: sections.reduce((s, sec) => s + sec.imageCount, 0),
        warnings: [],
      });
    }
  };

  const handleOptionChange = (patch: Partial<ImportOptions>) => {
    const next = { ...options, ...patch };
    setOptions(next);
    if (inputMode === 'file' && selectedFile) {
      runFileImport(selectedFile, next);
    }
  };

  const toggleSection = (idx: number) => {
    setIncludedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  };

  const handleConfirm = () => {
    if (!parseResult) return;
    const chosen = parseResult.sections.filter((_, idx) => includedIndices.includes(idx));
    if (chosen.length === 0) {
      setError('Select at least one extracted section to import.');
      return;
    }
    if (destination === 'new-book' && !bookTitle.trim()) {
      setError('Enter a manuscript title for the imported book.');
      return;
    }
    onConfirmImport({
      destination,
      targetBookId: destination === 'append-book' ? targetBookId : null,
      title: bookTitle.trim() || parseResult.detectedTitle,
      author: bookAuthor.trim() || 'Author',
      mode: writingMode,
      sections: chosen,
    });
    setParseResult(null);
    setSelectedFile(null);
    setPasteText('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/55 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-doc-title"
    >
      <div className="bg-white border border-zinc-200 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between gap-4 bg-[#FAF9F6]">
          <div>
            <h2
              id="import-doc-title"
              className="font-display text-xl font-semibold text-zinc-900"
            >
              Import Manuscript, Script, or Data
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Word (.docx/.doc), PDF text, HTML, Excel/CSV spreadsheets, Markdown, Fountain, and plain text.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="p-2 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/60 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Source & Extraction Options */}
          <div className="lg:col-span-6 p-6 overflow-y-auto space-y-5 border-b lg:border-b-0 lg:border-r border-zinc-200">
            <div className="inline-flex items-center gap-1 p-1 bg-[#EFEFE9] rounded-lg">
              <button
                type="button"
                onClick={() => setInputMode('file')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  inputMode === 'file'
                    ? 'bg-white text-zinc-900 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                Upload File
              </button>
              <button
                type="button"
                onClick={() => setInputMode('paste')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  inputMode === 'paste'
                    ? 'bg-white text-zinc-900 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                Paste HTML / CSV / Text
              </button>
            </div>

            {inputMode === 'file' ? (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".docx,.doc,.pdf,.txt,.md,.fountain,.html,.htm,.xlsx,.xls,.ods,.csv,.tsv"
                  onChange={handleFileChange}
                  className="hidden"
                  aria-label="Choose document file to import"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full p-6 border-2 border-dashed border-zinc-300 hover:border-[#1D4ED8] rounded-xl bg-[#FAF9F6] text-center transition-colors"
                >
                  <FileUp className="w-6 h-6 mx-auto text-zinc-500 mb-2" />
                  <div className="text-sm font-medium text-zinc-900">
                    {selectedFile ? selectedFile.name : 'Choose a file to extract'}
                  </div>
                  <div className="text-xs text-zinc-500 mt-1">
                    Supports .docx, .doc, .pdf, .html, .xlsx, .csv, .tsv, .md, .fountain, .txt
                  </div>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="paste-doc-title"
                      className="block text-xs font-medium text-zinc-700 mb-1"
                    >
                      Source Title
                    </label>
                    <input
                      id="paste-doc-title"
                      type="text"
                      value={pasteTitle}
                      onChange={(e) => setPasteTitle(e.target.value)}
                      placeholder="e.g., Harbor Almanac"
                      className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="paste-doc-type"
                      className="block text-xs font-medium text-zinc-700 mb-1"
                    >
                      Format Detection
                    </label>
                    <select
                      id="paste-doc-type"
                      value={pasteType}
                      onChange={(e) =>
                        setPasteType(e.target.value as 'auto' | 'html' | 'csv' | 'text')
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                    >
                      <option value="auto">Auto-Detect (HTML / CSV / Text)</option>
                      <option value="html">HTML Markup &amp; Tables</option>
                      <option value="csv">CSV Spreadsheet</option>
                      <option value="text">Plain Text / Markdown</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="paste-doc-content"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Paste Content
                  </label>
                  <textarea
                    id="paste-doc-content"
                    rows={6}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder="Paste HTML with <table> or <img> tags, CSV spreadsheet rows, or multi-chapter text..."
                    className="w-full p-2.5 text-xs font-mono-script border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>

                <button
                  type="button"
                  onClick={handlePasteExtract}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors"
                >
                  Extract &amp; Preview Sections
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg"
              >
                {error}
              </div>
            )}

            {/* Extraction & Formatting Rules */}
            <div className="pt-4 border-t border-zinc-200 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                Extraction &amp; Structure Rules
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="import-split-strategy"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Section Splitting
                  </label>
                  <select
                    id="import-split-strategy"
                    value={options.splitStrategy}
                    onChange={(e) =>
                      handleOptionChange({
                        splitStrategy: e.target.value as ImportSplitStrategy,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                  >
                    <option value="auto-headings">Split on Headings &amp; Chapters</option>
                    <option value="breaks-only">Page / HR Breaks Only</option>
                    <option value="single-section">Single Section</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="import-image-policy"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Image Structure
                  </label>
                  <select
                    id="import-image-policy"
                    value={options.imagePolicy}
                    onChange={(e) =>
                      handleOptionChange({
                        imagePolicy: e.target.value as ImportImagePolicy,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                  >
                    <option value="simplified">Simplified Figures ([Figure])</option>
                    <option value="strip">Strip Images (Text Only)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label
                    htmlFor="import-break-marker"
                    className="block text-xs font-medium text-zinc-700 mb-1"
                  >
                    Normalized Section Break
                  </label>
                  <select
                    id="import-break-marker"
                    value={options.sectionBreakMarker}
                    onChange={(e) =>
                      handleOptionChange({ sectionBreakMarker: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                  >
                    <option value="* * *">* * * (Asterisks)</option>
                    <option value="• • •">• • • (Bullets)</option>
                    <option value="❦">❦ (Aldus Leaf)</option>
                    <option value="— — —">— — — (Em Dashes)</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs text-zinc-700 cursor-pointer pt-4">
                  <input
                    type="checkbox"
                    checked={options.normalizeLineWraps}
                    onChange={(e) =>
                      handleOptionChange({ normalizeLineWraps: e.target.checked })
                    }
                  />
                  <span>Unwrap messy PDF / Word line breaks</span>
                </label>
              </div>
            </div>

            {/* Destination */}
            <div className="pt-4 border-t border-zinc-200 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                Import Destination
              </h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDestination('new-book')}
                  className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg border transition-colors ${
                    destination === 'new-book'
                      ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8]'
                      : 'border-zinc-200 text-zinc-700'
                  }`}
                >
                  Create New Manuscript
                </button>
                <button
                  type="button"
                  disabled={books.length === 0}
                  onClick={() => setDestination('append-book')}
                  className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg border transition-colors disabled:opacity-40 ${
                    destination === 'append-book'
                      ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8]'
                      : 'border-zinc-200 text-zinc-700'
                  }`}
                >
                  Append to Existing Book
                </button>
              </div>

              {destination === 'new-book' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    aria-label="Imported manuscript title"
                    value={bookTitle}
                    onChange={(e) => setBookTitle(e.target.value)}
                    placeholder="Manuscript Title"
                    className="px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md"
                  />
                  <input
                    type="text"
                    aria-label="Imported manuscript author"
                    value={bookAuthor}
                    onChange={(e) => setBookAuthor(e.target.value)}
                    placeholder="Author"
                    className="px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md"
                  />
                  <select
                    aria-label="Imported manuscript writing mode"
                    value={writingMode}
                    onChange={(e) => setWritingMode(e.target.value as WritingMode)}
                    className="px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                  >
                    <option value="prose">Book &amp; Prose</option>
                    <option value="play">Playwriting</option>
                    <option value="lyrics">Lyrical Writing</option>
                  </select>
                </div>
              ) : (
                <select
                  aria-label="Target manuscript to append sections"
                  value={targetBookId}
                  onChange={(e) => setTargetBookId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white"
                >
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title} ({b.sections.length} sections)
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Right Extracted Sections Preview */}
          <div className="lg:col-span-6 bg-[#FAF9F6] p-6 overflow-y-auto flex flex-col justify-between">
            {loading ? (
              <div className="flex-1 flex items-center justify-center text-sm text-zinc-500">
                Extracting document structure, tables, and text breaks...
              </div>
            ) : parseResult ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200">
                  <div>
                    <div className="text-xs font-medium text-[#1D4ED8]">
                      {parseResult.sourceFormat} Extracted
                    </div>
                    <h3 className="font-display text-lg font-semibold text-zinc-900">
                      {parseResult.sections.length} Section(s) Ready
                    </h3>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-zinc-600 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Table2 className="w-3.5 h-3.5" />
                      {parseResult.totalTables} table(s)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="w-3.5 h-3.5" />
                      {parseResult.totalImages} figure(s)
                    </span>
                  </div>
                </div>

                {parseResult.warnings.length > 0 && (
                  <div className="p-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
                    {parseResult.warnings.join(' ')}
                  </div>
                )}

                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {parseResult.sections.map((sec, idx) => {
                    const checked = includedIndices.includes(idx);
                    return (
                      <div
                        key={idx}
                        className={`p-3 rounded-lg border bg-white ${
                          checked ? 'border-zinc-300' : 'border-zinc-200 opacity-60'
                        }`}
                      >
                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSection(idx)}
                            className="mt-0.5"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-zinc-900 truncate">
                                {sec.title}
                              </span>
                              <span className="text-[11px] text-zinc-400 tabular-nums shrink-0">
                                {sec.tableCount > 0 ? `${sec.tableCount} tbl · ` : ''}
                                {sec.imageCount > 0 ? `${sec.imageCount} fig · ` : ''}
                                {sec.content.split(/\s+/).filter(Boolean).length} w
                              </span>
                            </div>
                            <p className="text-xs text-zinc-500 mt-1 line-clamp-3 whitespace-pre-wrap font-mono-script">
                              {sec.content || '(Empty section)'}
                            </p>
                          </div>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-zinc-500">
                <FileUp className="w-8 h-8 text-zinc-300 mb-3" />
                <p className="text-sm font-medium text-zinc-700 mb-1">
                  No document extracted yet
                </p>
                <p className="text-xs max-w-sm leading-relaxed">
                  Upload a Word (.docx), PDF, Excel/CSV spreadsheet, HTML page, or paste markup on the left to preview extracted chapters, tables, and simplified figures.
                </p>
              </div>
            )}

            <div className="pt-4 mt-4 border-t border-zinc-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-zinc-700 hover:text-zinc-900 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!parseResult || includedIndices.length === 0}
                onClick={handleConfirm}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-[#18181B] hover:bg-zinc-800 disabled:opacity-40 rounded-lg transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  Import {includedIndices.length > 0 ? `${includedIndices.length} Section(s)` : ''}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
