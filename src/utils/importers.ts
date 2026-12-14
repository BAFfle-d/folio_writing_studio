import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import type {
  ImportImagePolicy,
  ImportParseResult,
  ImportSplitStrategy,
  ImportedSectionDraft,
} from '../types/studio';

export interface ImportOptions {
  imagePolicy: ImportImagePolicy;
  splitStrategy: ImportSplitStrategy;
  normalizeLineWraps: boolean;
  sectionBreakMarker: string;
}

export const DEFAULT_IMPORT_OPTIONS: ImportOptions = {
  imagePolicy: 'simplified',
  splitStrategy: 'auto-headings',
  normalizeLineWraps: true,
  sectionBreakMarker: '* * *',
};

function cleanFilenameToTitle(filename: string): string {
  return (
    filename
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Imported Manuscript'
  );
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '…')
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)));
}

function stripTagsKeepInlineFormat(html: string): string {
  let out = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<u[^>]*>([\s\S]*?)<\/u>/gi, '__$1__')
    .replace(/<[^>]+>/g, '');
  out = decodeHtmlEntities(out);
  return out.replace(/[ \t]+/g, ' ').trim();
}

export function htmlTableToMarkdown(tableHtml: string): string {
  const rowMatches = tableHtml.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
  const rows: string[][] = [];

  for (const rowHtml of rowMatches) {
    const cellMatches = rowHtml.match(/<(th|td)[^>]*>[\s\S]*?<\/\1>/gi) ?? [];
    const cells = cellMatches.map((cellHtml) =>
      stripTagsKeepInlineFormat(cellHtml).replace(/\|/g, '\\|').replace(/\n+/g, ' ')
    );
    if (cells.length > 0) {
      rows.push(cells);
    }
  }

  return rowsToMarkdownTable(rows);
}

export function rowsToMarkdownTable(rows: string[][]): string {
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  if (colCount === 0) return '';

  const normalized = rows.map((r) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push('');
    return padded.map((cell) => String(cell ?? '').replace(/\|/g, '\\|').trim());
  });

  const header = `| ${normalized[0].join(' | ')} |`;
  const separator = `| ${Array(colCount).fill('---').join(' | ')} |`;
  const body = normalized.slice(1).map((r) => `| ${r.join(' | ')} |`);
  return [header, separator, ...body].join('\n');
}

export function normalizeParagraphSpacing(
  rawText: string,
  normalizeLineWraps: boolean,
  sectionBreakMarker = '* * *'
): string {
  const unified = rawText.replace(/\r\n?/g, '\n');
  const rawBlocks = unified.split(/\n{2,}/);
  const cleanedBlocks: string[] = [];

  for (const block of rawBlocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l, idx, arr) => l.trim().length > 0 || (idx > 0 && idx < arr.length - 1));

    if (lines.length === 0) continue;

    // Preserve markdown tables, lists, blockquotes, and explicit markers verbatim
    const firstTrim = lines[0].trim();
    const isStructured =
      firstTrim.startsWith('|') ||
      firstTrim.startsWith('- ') ||
      firstTrim.startsWith('* ') ||
      firstTrim.startsWith('> ') ||
      /^\d+\.\s/.test(firstTrim) ||
      /^\[[^\]]+\]$/.test(firstTrim) ||
      /^(\*\s*\*\s*\*|---|===)$/.test(firstTrim);

    if (isStructured) {
      const normalizedLines = lines.map((l) => {
        const t = l.trim();
        if (/^(\*\s*\*\s*\*|---|===)$/.test(t)) return sectionBreakMarker;
        return t;
      });
      cleanedBlocks.push(normalizedLines.join('\n'));
    } else if (normalizeLineWraps && lines.length > 1) {
      // Join awkward wrapped lines unless a line looks like a short lyric/cue
      const avgLen = lines.reduce((s, l) => s + l.trim().length, 0) / lines.length;
      if (avgLen > 38) {
        cleanedBlocks.push(
          lines
            .map((l) => l.trim())
            .join(' ')
            .replace(/\s{2,}/g, ' ')
        );
      } else {
        cleanedBlocks.push(lines.map((l) => l.trim()).join('\n'));
      }
    } else {
      cleanedBlocks.push(lines.map((l) => l.trim()).join('\n'));
    }
  }

  return cleanedBlocks.join('\n\n').trim();
}

const HEADING_SPLIT_RE = /^(?:#{1,3}\s+(.+)|(?:CHAPTER|PART|ACT|BOOK)\s+(?:[IVXLC]+|\d+)(?:\s*[:.—-]\s*(.+))?|(?:PROLOGUE|EPILOGUE|INTRODUCTION|PREFACE|FOREWORD|AFTERWORD|APPENDIX)\b.*)$/i;
const EXPLICIT_BREAK_RE = /^(?:---|===|\*\s*\*\s*\*|PAGE\s*BREAK)$/i;

export function splitTextIntoSections(
  text: string,
  fallbackTitle: string,
  options: ImportOptions
): ImportedSectionDraft[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const drafts: Array<{ title: string; subtitle?: string; lines: string[] }> = [];

  let currentTitle = fallbackTitle;
  let currentSubtitle: string | undefined;
  let currentLines: string[] = [];

  const flush = () => {
    const joined = normalizeParagraphSpacing(
      currentLines.join('\n'),
      options.normalizeLineWraps,
      options.sectionBreakMarker
    );
    if (joined.length > 0 || drafts.length === 0) {
      const tableCount = (joined.match(/^\|.+\|\n\|[\s:-]+\|/gm) ?? []).length;
      const imageCount = (joined.match(/\[Figure:[^\]]+\]|!\[[^\]]*\]\([^)]*\)/g) ?? []).length;
      drafts.push({
        title: currentTitle || `Section ${drafts.length + 1}`,
        subtitle: currentSubtitle,
        content: joined,
        tableCount,
        imageCount,
      } as unknown as { title: string; subtitle?: string; lines: string[] });
    }
    currentLines = [];
  };

  if (options.splitStrategy === 'single-section') {
    const cleaned = normalizeParagraphSpacing(
      text,
      options.normalizeLineWraps,
      options.sectionBreakMarker
    );
    const tableCount = (cleaned.match(/^\|.+\|\n\|[\s:-]+\|/gm) ?? []).length;
    const imageCount = (cleaned.match(/\[Figure:[^\]]+\]|!\[[^\]]*\]\([^)]*\)/g) ?? []).length;
    return [
      {
        title: fallbackTitle,
        content: cleaned,
        tableCount,
        imageCount,
      },
    ];
  }

  const outSections: ImportedSectionDraft[] = [];
  const pushCurrent = () => {
    const joined = normalizeParagraphSpacing(
      currentLines.join('\n'),
      options.normalizeLineWraps,
      options.sectionBreakMarker
    );
    if (joined.length > 0) {
      const tableCount = (joined.match(/^\|.+\|\n\|[\s:-]+\|/gm) ?? []).length;
      const imageCount = (joined.match(/\[Figure:[^\]]+\]|!\[[^\]]*\]\([^)]*\)/g) ?? []).length;
      outSections.push({
        title: currentTitle || `Section ${outSections.length + 1}`,
        subtitle: currentSubtitle,
        content: joined,
        tableCount,
        imageCount,
      });
    }
    currentLines = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (options.splitStrategy === 'breaks-only' && EXPLICIT_BREAK_RE.test(trimmed)) {
      if (currentLines.some((l) => l.trim().length > 0)) {
        pushCurrent();
        currentTitle = `Section ${outSections.length + 1}`;
        currentSubtitle = undefined;
      }
      continue;
    }

    if (options.splitStrategy === 'auto-headings') {
      const headingMatch = trimmed.match(HEADING_SPLIT_RE);
      if (headingMatch && trimmed.length <= 120) {
        if (currentLines.some((l) => l.trim().length > 0)) {
          pushCurrent();
        }
        if (headingMatch[1]) {
          currentTitle = headingMatch[1].trim();
          currentSubtitle = undefined;
        } else if (headingMatch[2]) {
          currentTitle = trimmed.split(/[:.—-]/)[0].trim();
          currentSubtitle = headingMatch[2].trim();
        } else {
          currentTitle = trimmed;
          currentSubtitle = undefined;
        }
        continue;
      }
    }

    currentLines.push(rawLine);
  }

  pushCurrent();

  if (outSections.length === 0) {
    return [
      {
        title: fallbackTitle,
        content: '',
        tableCount: 0,
        imageCount: 0,
      },
    ];
  }

  return outSections;
}

export function extractFromHtmlString(
  html: string,
  filenameOrTitle: string,
  options: ImportOptions = DEFAULT_IMPORT_OPTIONS
): ImportParseResult {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const detectedTitle =
    (titleMatch && stripTagsKeepInlineFormat(titleMatch[1])) ||
    (h1Match && stripTagsKeepInlineFormat(h1Match[1])) ||
    cleanFilenameToTitle(filenameOrTitle);

  // Strip scripts, styles, head, comments
  let body = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<head[^>]*>[\s\S]*?<\/head>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');

  const bodyTag = body.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyTag) body = bodyTag[1];

  let totalImages = 0;
  let totalTables = 0;

  // 1. Simplify images before general tag stripping
  body = body.replace(/<img\b([^>]*)>/gi, (_m, attrs: string) => {
    totalImages += 1;
    if (options.imagePolicy === 'strip') return '';
    const altMatch = attrs.match(/alt\s*=\s*["']([^"']*)["']/i);
    const srcMatch = attrs.match(/src\s*=\s*["']([^"']*)["']/i);
    const alt = altMatch?.[1]?.trim();
    let label = alt || '';
    if (!label && srcMatch?.[1]) {
      const rawSrc = srcMatch[1];
      label = rawSrc.startsWith('data:')
        ? `Embedded Figure ${totalImages}`
        : rawSrc.split('/').pop()?.split('?')[0] || `Figure ${totalImages}`;
    }
    return `\n\n[Figure: ${label || `Image ${totalImages}`}]\n\n`;
  });

  // 2. Convert HTML tables to Markdown pipe tables
  body = body.replace(/<table[^>]*>[\s\S]*?<\/table>/gi, (tableHtml) => {
    const mdTable = htmlTableToMarkdown(tableHtml);
    if (!mdTable) return '';
    totalTables += 1;
    return `\n\n${mdTable}\n\n`;
  });

  // 3. Convert headings, blockquotes, lists, hrs, and paragraphs cleanly
  body = body
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_m, inner) => `\n\n# ${stripTagsKeepInlineFormat(inner)}\n\n`)
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_m, inner) => `\n\n## ${stripTagsKeepInlineFormat(inner)}\n\n`)
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_m, inner) => `\n\n### ${stripTagsKeepInlineFormat(inner)}\n\n`)
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => `\n\n> ${stripTagsKeepInlineFormat(inner)}\n\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner) => `\n- ${stripTagsKeepInlineFormat(inner)}`)
    .replace(/<hr\s*\/?>/gi, `\n\n${options.sectionBreakMarker}\n\n`)
    .replace(/<\/(p|div|section|article|ul|ol|header|footer)>/gi, '\n\n');

  // Preserve bold/italic/underline tags cleanly while stripping remaining tags
  const markdownish = body
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<u[^>]*>([\s\S]*?)<\/u>/gi, '__$1__')
    .replace(/<[^>]+>/g, '');

  const decoded = decodeHtmlEntities(markdownish);
  const sections = splitTextIntoSections(decoded, detectedTitle, options);

  return {
    detectedTitle,
    sourceFormat: 'HTML',
    sections,
    totalTables,
    totalImages,
    warnings: [],
  };
}

export function extractFromCsvOrTsv(
  rawText: string,
  delimiter: ',' | '\t',
  filename: string
): ImportParseResult {
  const title = cleanFilenameToTitle(filename);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const text = rawText.replace(/\r\n?/g, '\n');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim().length > 0)) rows.push(row);
  }

  const mdTable = rowsToMarkdownTable(rows);
  return {
    detectedTitle: title,
    sourceFormat: delimiter === '\t' ? 'TSV Spreadsheet' : 'CSV Spreadsheet',
    sections: [
      {
        title,
        content: mdTable,
        tableCount: mdTable ? 1 : 0,
        imageCount: 0,
      },
    ],
    totalTables: mdTable ? 1 : 0,
    totalImages: 0,
    warnings: [],
  };
}

export function extractFromSpreadsheetBuffer(
  buffer: ArrayBuffer,
  filename: string
): ImportParseResult {
  const title = cleanFilenameToTitle(filename);
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sections: ImportedSectionDraft[] = [];
  let totalTables = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
    });
    const stringRows = rows
      .map((r) => r.map((cell) => String(cell ?? '').trim()))
      .filter((r) => r.some((cell) => cell.length > 0));

    if (stringRows.length === 0) continue;
    const mdTable = rowsToMarkdownTable(stringRows);
    totalTables += 1;
    sections.push({
      title: sheetName,
      content: mdTable,
      tableCount: 1,
      imageCount: 0,
    });
  }

  if (sections.length === 0) {
    sections.push({
      title,
      content: '',
      tableCount: 0,
      imageCount: 0,
    });
  }

  return {
    detectedTitle: title,
    sourceFormat: 'Excel / Spreadsheet',
    sections,
    totalTables,
    totalImages: 0,
    warnings: [],
  };
}

export async function extractFromDocxBuffer(
  buffer: ArrayBuffer,
  filename: string,
  options: ImportOptions = DEFAULT_IMPORT_OPTIONS
): Promise<ImportParseResult> {
  const warnings: string[] = [];
  let imageIdx = 0;

  const result = await mammoth.convertToHtml(
    { arrayBuffer: buffer },
    {
      convertImage: mammoth.images.imgElement(async (image) => {
        imageIdx += 1;
        const ext = (image.contentType || 'image/png').split('/').pop() || 'png';
        const altText = (image as unknown as { altText?: string }).altText;
        return {
          src: `figure-${imageIdx}.${ext}`,
          alt: altText || `Embedded Figure ${imageIdx}`,
        };
      }),
    }
  );

  for (const msg of result.messages ?? []) {
    if (msg.type === 'warning' && msg.message) {
      warnings.push(msg.message);
    }
  }

  const parsed = extractFromHtmlString(result.value, filename, options);
  return {
    ...parsed,
    sourceFormat: 'Word (.docx)',
    warnings: warnings.slice(0, 5),
  };
}

export async function extractFromPdfBuffer(
  buffer: ArrayBuffer,
  filename: string,
  options: ImportOptions = DEFAULT_IMPORT_OPTIONS
): Promise<ImportParseResult> {
  const pdfjsLib = await import('pdfjs-dist');
  if (typeof window !== 'undefined' && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
  }

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageTexts: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const linesByY: Array<{ y: number; items: Array<{ x: number; str: string }> }> = [];

    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str) continue;
      const x = rawItem.transform?.[4] ?? 0;
      const y = rawItem.transform?.[5] ?? 0;
      let line = linesByY.find((l) => Math.abs(l.y - y) < 3.5);
      if (!line) {
        line = { y, items: [] };
        linesByY.push(line);
      }
      line.items.push({ x, str: rawItem.str });
    }

    linesByY.sort((a, b) => b.y - a.y);

    const pageLines: string[] = [];
    let prevY: number | null = null;
    for (const line of linesByY) {
      line.items.sort((a, b) => a.x - b.x);
      const joined = line.items
        .map((i) => i.str)
        .join(' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (!joined) continue;
      if (prevY !== null && Math.abs(prevY - line.y) > 18) {
        pageLines.push('');
      }
      pageLines.push(joined);
      prevY = line.y;
    }

    if (pageLines.length > 0) {
      pageTexts.push(pageLines.join('\n'));
    }
  }

  const fullText = pageTexts.join('\n\n');
  const title = cleanFilenameToTitle(filename);
  const sections = splitTextIntoSections(fullText, title, options);

  return {
    detectedTitle: title,
    sourceFormat: 'PDF Text',
    sections,
    totalTables: sections.reduce((sum, s) => sum + s.tableCount, 0),
    totalImages: 0,
    warnings:
      pdf.numPages > 0 && fullText.trim().length === 0
        ? ['This PDF appears to contain scanned images without selectable text.']
        : [],
  };
}

export async function importDocumentFile(
  file: File,
  options: ImportOptions = DEFAULT_IMPORT_OPTIONS
): Promise<ImportParseResult> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.docx')) {
    const buffer = await file.arrayBuffer();
    return extractFromDocxBuffer(buffer, file.name, options);
  }

  if (lower.endsWith('.pdf')) {
    const buffer = await file.arrayBuffer();
    return extractFromPdfBuffer(buffer, file.name, options);
  }

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.ods')) {
    const buffer = await file.arrayBuffer();
    return extractFromSpreadsheetBuffer(buffer, file.name);
  }

  const text = await file.text();

  if (lower.endsWith('.csv')) {
    return extractFromCsvOrTsv(text, ',', file.name);
  }
  if (lower.endsWith('.tsv')) {
    return extractFromCsvOrTsv(text, '\t', file.name);
  }
  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    return extractFromHtmlString(text, file.name, options);
  }
  if (lower.endsWith('.doc')) {
    // Word HTML-based .doc exports contain <html tags; fall back to plain text if binary
    if (/<html|<body|<p\b|<table\b/i.test(text)) {
      return {
        ...extractFromHtmlString(text, file.name, options),
        sourceFormat: 'Word (.doc HTML)',
      };
    }
  }

  const title = cleanFilenameToTitle(file.name);
  const sections = splitTextIntoSections(text, title, options);
  return {
    detectedTitle: title,
    sourceFormat: lower.endsWith('.fountain')
      ? 'Fountain Script'
      : lower.endsWith('.md')
        ? 'Markdown'
        : 'Plain Text',
    sections,
    totalTables: sections.reduce((sum, s) => sum + s.tableCount, 0),
    totalImages: sections.reduce((sum, s) => sum + s.imageCount, 0),
    warnings: [],
  };
}
