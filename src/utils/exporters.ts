import JSZip from 'jszip';
import type {
  BookProject,
  BookSection,
  BookThemeId,
  ExportFormat,
  TrimSizePreset,
  TypesetOptions,
} from '../types/studio';
import { getThemeById } from './publishingCatalog';
import { parseLyricLines, parsePlayBlocks } from './manuscriptLogic';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInlineHtml(raw: string): string {
  let out = escapeHtml(raw);
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<u>$1</u>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

function renderSectionBodyHtml(
  book: BookProject,
  section: BookSection,
  options: TypesetOptions
): string {
  if (book.mode === 'play') {
    const blocks = parsePlayBlocks(section.content);
    return blocks
      .map((block) => {
        const safe = formatInlineHtml(block.text);
        switch (block.type) {
          case 'scene':
            return `<h3 class="play-scene">${safe}</h3>`;
          case 'character':
            return `<div class="play-character">${safe}</div>`;
          case 'parenthetical':
            return `<div class="play-paren">${safe}</div>`;
          case 'dialogue':
            return `<div class="play-dialogue">${safe}</div>`;
          case 'transition':
            return `<div class="play-transition">${safe}</div>`;
          default:
            return `<p class="play-action">${safe}</p>`;
        }
      })
      .join('\n');
  }

  if (book.mode === 'lyrics') {
    const analyzed = parseLyricLines(section.content);
    const metaLine =
      section.tempo || section.keySignature
        ? `<div class="lyric-meta">${[
            section.tempo ? `Tempo: ${escapeHtml(section.tempo)}` : '',
            section.keySignature ? `Key: ${escapeHtml(section.keySignature)}` : '',
          ]
            .filter(Boolean)
            .join(' · ')}</div>`
        : '';

    const body = analyzed
      .map((line) => {
        if (line.isBlank) return `<div class="lyric-break"></div>`;
        if (line.isSectionHeader) {
          return `<h3 class="lyric-section">${escapeHtml(line.raw)}</h3>`;
        }
        return `<div class="lyric-line">${formatInlineHtml(line.raw)}</div>`;
      })
      .join('\n');

    return `${metaLine}${body}`;
  }

  // Prose mode with tables, figures, headings, blockquotes, lists, and inline formatting
  const lines = section.content.split(/\r?\n/);
  let isFirstParagraph = true;
  const parts: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const leadingTabMatch = rawLine.match(/^\t+/);
    const tabIndentLevel = leadingTabMatch
      ? leadingTabMatch[0].length
      : rawLine.startsWith('    ')
        ? 1
        : 0;

    // Scene break markers
    if (trimmed === '* * *' || trimmed === '***' || trimmed === '---' || trimmed === '• • •' || trimmed === '❦' || trimmed === '— — —') {
      parts.push(`<div class="scene-break">${escapeHtml(options.sceneOrnament || '* * *')}</div>`);
      isFirstParagraph = true;
      continue;
    }

    // Simplified figure block: [Figure: Caption]
    const figMatch = trimmed.match(/^\[Figure:\s*(.+)\]$/i);
    if (figMatch) {
      parts.push(
        `<figure class="manuscript-figure"><div class="figure-frame">Figure</div><figcaption>${escapeHtml(figMatch[1])}</figcaption></figure>`
      );
      isFirstParagraph = true;
      continue;
    }

    // Pipe table block
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|[\s:-]+\|/.test(lines[i + 1].trim())) {
      const tableRows: string[][] = [];
      let j = i;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        const rowLine = lines[j].trim();
        if (!/^\|[\s|:-]+\|$/.test(rowLine)) {
          const cells = rowLine
            .slice(1, -1)
            .split('|')
            .map((c) => c.trim());
          tableRows.push(cells);
        }
        j++;
      }
      i = j - 1;
      if (tableRows.length > 0) {
        const headRow = tableRows[0]
          .map((c) => `<th>${formatInlineHtml(c)}</th>`)
          .join('');
        const bodyRows = tableRows
          .slice(1)
          .map(
            (r) =>
              `<tr>${r.map((c) => `<td>${formatInlineHtml(c)}</td>`).join('')}</tr>`
          )
          .join('\n');
        parts.push(
          `<table class="manuscript-table"><thead><tr>${headRow}</tr></thead><tbody>${bodyRows}</tbody></table>`
        );
        isFirstParagraph = true;
        continue;
      }
    }

    // Subheadings
    if (/^###\s+/.test(trimmed)) {
      parts.push(`<h4 class="sub-h3">${formatInlineHtml(trimmed.replace(/^###\s+/, ''))}</h4>`);
      isFirstParagraph = true;
      continue;
    }
    if (/^##?\s+/.test(trimmed)) {
      parts.push(`<h3 class="sub-h2">${formatInlineHtml(trimmed.replace(/^##?\s+/, ''))}</h3>`);
      isFirstParagraph = true;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      parts.push(`<blockquote class="manuscript-quote">${formatInlineHtml(trimmed.slice(2))}</blockquote>`);
      isFirstParagraph = true;
      continue;
    }

    // Bullet list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      let j = i;
      while (j < lines.length && /^[-*]\s+/.test(lines[j].trim())) {
        items.push(`<li>${formatInlineHtml(lines[j].trim().replace(/^[-*]\s+/, ''))}</li>`);
        j++;
      }
      i = j - 1;
      parts.push(`<ul class="manuscript-list">${items.join('')}</ul>`);
      isFirstParagraph = true;
      continue;
    }

    // Numbered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      let j = i;
      while (j < lines.length && /^\d+\.\s+/.test(lines[j].trim())) {
        items.push(`<li>${formatInlineHtml(lines[j].trim().replace(/^\d+\.\s+/, ''))}</li>`);
        j++;
      }
      i = j - 1;
      parts.push(`<ol class="manuscript-list">${items.join('')}</ol>`);
      isFirstParagraph = true;
      continue;
    }

    if (tabIndentLevel > 0) {
      parts.push(
        `<p class="prose-p first-para tab-indented" style="padding-left: ${tabIndentLevel * 2}em;">${formatInlineHtml(trimmed)}</p>`
      );
      isFirstParagraph = false;
      continue;
    }

    const cls =
      isFirstParagraph && options.dropCaps
        ? 'prose-p first-para drop-cap'
        : isFirstParagraph || options.paragraphStyle === 'spaced'
          ? 'prose-p first-para'
          : 'prose-p';
    parts.push(`<p class="${cls}">${formatInlineHtml(trimmed)}</p>`);
    isFirstParagraph = false;
  }

  return parts.join('\n');
}

export function buildTypesetHtml(
  book: BookProject,
  sections: BookSection[],
  trim: TrimSizePreset,
  themeId: BookThemeId,
  options: TypesetOptions
): string {
  const theme = getThemeById(themeId);
  const safeTitle = escapeHtml(book.title);
  const safeAuthor = escapeHtml(book.author);
  const safeSubtitle = book.subtitle ? escapeHtml(book.subtitle) : '';

  const innerMargin = options.mirrorMargins ? trim.marginGutterIn : trim.marginOuterIn;
  const outerMargin = trim.marginOuterIn;

  const titlePageHtml = options.includeTitlePage
    ? `
      <section class="title-page">
        <div class="title-page-inner">
          <div class="book-kicker">${book.mode === 'play' ? 'A STAGE PLAY' : book.mode === 'lyrics' ? 'LYRIC FOLIO' : 'MANUSCRIPT EDITION'}</div>
          <h1 class="book-title">${safeTitle}</h1>
          ${safeSubtitle ? `<p class="book-subtitle">${safeSubtitle}</p>` : ''}
          <div class="title-rule"></div>
          <p class="book-author">${safeAuthor}</p>
        </div>
      </section>
    `
    : '';

  const tocHtml =
    options.includeToc && sections.length > 1
      ? `
      <section class="toc-page">
        <h2 class="toc-heading">Contents</h2>
        <ul class="toc-list">
          ${sections
            .map(
              (sec, idx) => `
              <li>
                <span class="toc-part">${sec.part === 'front' ? 'Front' : sec.part === 'back' ? 'Back' : `${idx + 1}.`}</span>
                <span class="toc-title">${escapeHtml(sec.title)}</span>
              </li>`
            )
            .join('\n')}
        </ul>
      </section>
    `
      : '';

  const chaptersHtml = sections
    .map(
      (sec) => `
      <section class="chapter" id="sec-${escapeHtml(sec.id)}">
        <header class="chapter-header">
          ${sec.part === 'body' && book.mode === 'prose' ? `<div class="chapter-label">${escapeHtml(sec.title)}</div>` : `<h2 class="chapter-title">${escapeHtml(sec.title)}</h2>`}
          ${sec.part !== 'body' || book.mode !== 'prose' ? '' : `<h2 class="chapter-title">${escapeHtml(sec.subtitle || sec.title)}</h2>`}
          ${sec.subtitle && (sec.part !== 'body' || book.mode !== 'prose') ? `<div class="chapter-sub">${escapeHtml(sec.subtitle)}</div>` : ''}
        </header>
        <div class="chapter-body">
          ${renderSectionBodyHtml(book, sec, options)}
        </div>
      </section>
    `
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle} — ${safeAuthor}</title>
  <style>
    @page {
      size: ${trim.widthIn}in ${trim.heightIn}in;
      margin: ${trim.marginTopIn}in ${outerMargin}in ${trim.marginBottomIn}in ${innerMargin}in;
      ${
        options.showRunningHeaders
          ? `@top-center { content: "${safeTitle.replace(/"/g, '')}"; font-size: 8.5pt; letter-spacing: 0.08em; color: #6b7280; }`
          : ''
      }
      ${
        options.showPageNumbers
          ? `@bottom-center { content: counter(page); font-size: 9pt; color: #4b5563; }`
          : ''
      }
    }
    @page :first {
      @top-center { content: none; }
      @bottom-center { content: none; }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: ${theme.bodyFont};
      font-size: ${options.fontSizePt}pt;
      line-height: ${options.lineHeight};
      color: #18181b;
      background: #ffffff;
    }
    .manuscript-shell {
      max-width: ${trim.widthIn}in;
      margin: 0 auto;
      padding: ${trim.marginTopIn}in ${outerMargin}in ${trim.marginBottomIn}in ${innerMargin}in;
    }
    @media print {
      .manuscript-shell {
        max-width: none;
        padding: 0;
      }
    }
    .title-page {
      page-break-after: always;
      min-height: ${Math.max(4, trim.heightIn - 2)}in;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
    }
    .book-kicker {
      font-size: 8.5pt;
      letter-spacing: 0.22em;
      color: #71717a;
      margin-bottom: 18pt;
    }
    .book-title {
      font-family: ${theme.headingFont};
      font-size: 26pt;
      line-height: 1.15;
      margin: 0 0 10pt;
      font-weight: 600;
    }
    .book-subtitle {
      font-size: 12pt;
      font-style: italic;
      color: #52525b;
      margin: 0 0 22pt;
    }
    .title-rule {
      width: 48pt;
      height: 1pt;
      background: #d4d4d8;
      margin: 0 auto 20pt;
    }
    .book-author {
      font-size: 12pt;
      letter-spacing: 0.08em;
      margin: 0;
    }
    .toc-page {
      page-break-after: always;
      padding-top: 24pt;
    }
    .toc-heading {
      font-family: ${theme.headingFont};
      font-size: 16pt;
      margin: 0 0 18pt;
      border-bottom: 1px solid #e4e4e7;
      padding-bottom: 6pt;
    }
    .toc-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .toc-list li {
      display: flex;
      gap: 10pt;
      padding: 5pt 0;
      border-bottom: 1px dotted #e4e4e7;
      font-size: 10pt;
    }
    .toc-part {
      color: #71717a;
      min-width: 34pt;
    }
    .chapter {
      page-break-before: always;
    }
    .chapter:first-of-type {
      page-break-before: auto;
    }
    .chapter-header {
      margin: 22pt 0 20pt;
      text-align: center;
    }
    .chapter-label {
      font-size: 8.5pt;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #71717a;
      margin-bottom: 6pt;
    }
    .chapter-title {
      font-family: ${theme.headingFont};
      font-size: 18pt;
      line-height: 1.25;
      margin: 0;
      font-weight: 600;
    }
    .chapter-sub {
      font-size: 10pt;
      font-style: italic;
      color: #52525b;
      margin-top: 4pt;
    }
    .prose-p {
      margin: ${options.paragraphStyle === 'spaced' ? '0 0 0.9em' : '0'};
      text-indent: ${options.paragraphStyle === 'spaced' ? '0' : '1.35em'};
      text-align: ${options.textAlign};
      orphans: 2;
      widows: 2;
    }
    .prose-p.first-para {
      text-indent: 0;
    }
    .prose-p.drop-cap::first-letter {
      float: left;
      font-family: ${theme.headingFont};
      font-size: 3.1em;
      line-height: 0.85;
      padding-right: 6pt;
      padding-top: 2pt;
      font-weight: 600;
    }
    .sub-h2 {
      font-family: ${theme.headingFont};
      font-size: 13pt;
      margin: 16pt 0 8pt;
      font-weight: 600;
    }
    .sub-h3 {
      font-family: ${theme.headingFont};
      font-size: 11.5pt;
      margin: 12pt 0 6pt;
      font-weight: 600;
    }
    .manuscript-quote {
      margin: 12pt 1.5em;
      padding-left: 10pt;
      border-left: 1.5pt solid #d4d4d8;
      font-style: italic;
      color: #3f3f46;
    }
    .manuscript-list {
      margin: 8pt 0 12pt;
      padding-left: 1.6em;
    }
    .manuscript-list li {
      margin-bottom: 4pt;
    }
    .manuscript-table {
      width: 100%;
      border-collapse: collapse;
      margin: 14pt 0;
      font-size: 0.9em;
    }
    .manuscript-table th, .manuscript-table td {
      border: 1px solid #d4d4d8;
      padding: 5pt 7pt;
      text-align: left;
      vertical-align: top;
    }
    .manuscript-table th {
      background: #f4f4f5;
      font-weight: 600;
    }
    .manuscript-figure {
      margin: 14pt 0;
      padding: 10pt 12pt;
      border: 1px dashed #d4d4d8;
      text-align: center;
      font-size: 9.5pt;
      color: #52525b;
    }
    .figure-frame {
      font-size: 8pt;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #71717a;
      margin-bottom: 3pt;
    }
    .scene-break {
      text-align: center;
      margin: 16pt 0;
      letter-spacing: 0.2em;
      color: #52525b;
    }
    /* Playwriting typesetting */
    .play-scene {
      font-size: 10.5pt;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin: 18pt 0 8pt;
      font-weight: 700;
    }
    .play-action {
      margin: 0 0 9pt;
    }
    .play-character {
      margin: 10pt 0 2pt 36%;
      font-weight: 700;
      letter-spacing: 0.05em;
    }
    .play-paren {
      margin: 0 0 2pt 26%;
      font-style: italic;
    }
    .play-dialogue {
      margin: 0 14% 6pt 18%;
    }
    .play-transition {
      text-align: right;
      margin: 12pt 0;
      font-weight: 700;
    }
    /* Lyric typesetting */
    .lyric-meta {
      text-align: center;
      font-size: 9pt;
      color: #52525b;
      margin-bottom: 16pt;
    }
    .lyric-section {
      font-size: 9.5pt;
      letter-spacing: 0.08em;
      color: #52525b;
      margin: 16pt 0 6pt;
      font-weight: 600;
    }
    .lyric-line {
      margin: 0 0 3pt;
    }
    .lyric-break {
      height: 10pt;
    }
  </style>
</head>
<body>
  <main class="manuscript-shell">
    ${titlePageHtml}
    ${tocHtml}
    ${chaptersHtml}
  </main>
</body>
</html>`;
}

export function buildMarkdownOrFountain(
  book: BookProject,
  sections: BookSection[],
  format: 'md' | 'fountain'
): string {
  const header =
    format === 'fountain'
      ? `Title: ${book.title}\nCredit: Written by\nAuthor: ${book.author}\n\n===\n\n`
      : `# ${book.title}\n${book.subtitle ? `_${book.subtitle}_\n` : ''}**By ${book.author}**\n\n---\n\n`;

  const body = sections
    .map((sec) => {
      if (format === 'fountain') {
        return `# ${sec.title}\n\n${sec.content.trim()}`;
      }
      return `## ${sec.title}${sec.subtitle ? ` — ${sec.subtitle}` : ''}\n\n${sec.content.trim()}`;
    })
    .join('\n\n\n');

  return `${header}${body}\n`;
}

export function buildPlainText(book: BookProject, sections: BookSection[]): string {
  const header = `${book.title.toUpperCase()}\nby ${book.author}\n${'='.repeat(40)}\n\n`;
  const body = sections
    .map((sec) => `${sec.title}\n${'-'.repeat(sec.title.length)}\n\n${sec.content.trim()}`)
    .join('\n\n\n');
  return `${header}${body}\n`;
}

export async function buildEpubBlob(
  book: BookProject,
  sections: BookSection[],
  themeId: BookThemeId,
  options: TypesetOptions
): Promise<Blob> {
  const zip = new JSZip();
  const theme = getThemeById(themeId);
  const safeTitle = escapeHtml(book.title);
  const safeAuthor = escapeHtml(book.author);
  const bookUid = `urn:uuid:${book.id}`;

  // 1. mimetype MUST be stored uncompressed first
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  // 2. META-INF/container.xml
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  // 3. OEBPS/styles.css
  zip.file(
    'OEBPS/styles.css',
    `body { font-family: ${theme.bodyFont}; line-height: ${options.lineHeight}; margin: 5%; color: #18181b; }
h1, h2, h3 { font-family: ${theme.headingFont}; font-weight: 600; }
.chapter-header { text-align: center; margin: 2em 0 1.5em; }
.prose-p { margin: ${options.paragraphStyle === 'spaced' ? '0 0 0.85em' : '0'}; text-indent: ${options.paragraphStyle === 'spaced' ? '0' : '1.25em'}; text-align: ${options.textAlign}; }
.prose-p.first-para { text-indent: 0; }
.scene-break { text-align: center; margin: 1.4em 0; }
.manuscript-table { width: 100%; border-collapse: collapse; margin: 1em 0; font-size: 0.9em; }
.manuscript-table th, .manuscript-table td { border: 1px solid #d4d4d8; padding: 0.4em 0.6em; text-align: left; }
.manuscript-table th { background: #f4f4f5; }
.manuscript-figure { margin: 1em 0; padding: 0.8em; border: 1px dashed #d4d4d8; text-align: center; font-size: 0.9em; }
.manuscript-quote { margin: 1em 1.2em; padding-left: 0.8em; border-left: 2px solid #d4d4d8; font-style: italic; }
.play-scene { text-transform: uppercase; margin: 1.4em 0 0.5em; font-weight: 700; }
.play-character { margin: 1em 0 0.15em 30%; font-weight: 700; }
.play-paren { margin: 0 0 0.15em 22%; font-style: italic; }
.play-dialogue { margin: 0 12% 0.6em 15%; }
.play-transition { text-align: right; font-weight: 700; margin: 1em 0; }
.lyric-section { font-weight: 600; margin: 1.2em 0 0.4em; color: #52525b; }
.lyric-line { margin: 0 0 0.2em; }
.lyric-break { height: 0.9em; }`
  );

  const manifestItems: string[] = [
    `<item id="css" href="styles.css" media-type="text/css"/>`,
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
  ];
  const spineItems: string[] = [];
  const navLinks: string[] = [];
  const ncxPoints: string[] = [];

  if (options.includeTitlePage) {
    zip.file(
      'OEBPS/title.xhtml',
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>${safeTitle}</title><link rel="stylesheet" href="styles.css"/></head>
<body>
  <div style="text-align:center; margin-top: 20%;">
    <h1>${safeTitle}</h1>
    ${book.subtitle ? `<p><em>${escapeHtml(book.subtitle)}</em></p>` : ''}
    <p>${safeAuthor}</p>
  </div>
</body>
</html>`
    );
    manifestItems.push(
      `<item id="titlepage" href="title.xhtml" media-type="application/xhtml+xml"/>`
    );
    spineItems.push(`<itemref idref="titlepage"/>`);
  }

  sections.forEach((sec, idx) => {
    const filename = `section-${idx + 1}.xhtml`;
    const itemId = `sec-${idx + 1}`;
    const safeSecTitle = escapeHtml(sec.title);
    const bodyHtml = renderSectionBodyHtml(book, sec, options);

    zip.file(
      `OEBPS/${filename}`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>${safeSecTitle}</title><link rel="stylesheet" href="styles.css"/></head>
<body>
  <div class="chapter-header">
    <h2>${safeSecTitle}</h2>
    ${sec.subtitle ? `<p><em>${escapeHtml(sec.subtitle)}</em></p>` : ''}
  </div>
  ${bodyHtml}
</body>
</html>`
    );

    manifestItems.push(
      `<item id="${itemId}" href="${filename}" media-type="application/xhtml+xml"/>`
    );
    spineItems.push(`<itemref idref="${itemId}"/>`);
    navLinks.push(`<li><a href="${filename}">${safeSecTitle}</a></li>`);
    ncxPoints.push(
      `<navPoint id="navPoint-${idx + 1}" playOrder="${idx + 1}"><navLabel><text>${safeSecTitle}</text></navLabel><content src="${filename}"/></navPoint>`
    );
  });

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Table of Contents</title><link rel="stylesheet" href="styles.css"/></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
    <ol>${navLinks.join('\n')}</ol>
  </nav>
</body>
</html>`
  );

  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="${bookUid}"/></head>
  <docTitle><text>${safeTitle}</text></docTitle>
  <navMap>${ncxPoints.join('\n')}</navMap>
</ncx>`
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">${bookUid}</dc:identifier>
    <dc:title>${safeTitle}</dc:title>
    <dc:creator>${safeAuthor}</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>${manifestItems.join('\n    ')}</manifest>
  <spine toc="ncx">${spineItems.join('\n    ')}</spine>
</package>`
  );

  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
}

export async function generateExportPayload(
  book: BookProject,
  sections: BookSection[],
  format: ExportFormat,
  trim: TrimSizePreset,
  themeId: BookThemeId,
  options: TypesetOptions
): Promise<{ blob: Blob; filename: string }> {
  const slug = book.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'manuscript';

  const suffix =
    sections.length === book.sections.length
      ? 'complete'
      : sections.length === 1
        ? sections[0].title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)
        : `${sections.length}-sections`;

  if (format === 'epub') {
    const blob = await buildEpubBlob(book, sections, themeId, options);
    return { blob, filename: `${slug}-${suffix}.epub` };
  }

  if (format === 'html') {
    const html = buildTypesetHtml(book, sections, trim, themeId, options);
    return {
      blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
      filename: `${slug}-${suffix}-${trim.id}.html`,
    };
  }

  if (format === 'doc') {
    const html = buildTypesetHtml(book, sections, trim, themeId, options);
    const wordHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">${html.replace(/^<!DOCTYPE html>\s*<html[^>]*>/i, '')}`;
    return {
      blob: new Blob([wordHtml], { type: 'application/msword;charset=utf-8' }),
      filename: `${slug}-${suffix}-${trim.id}.doc`,
    };
  }

  if (format === 'md' || format === 'fountain') {
    const text = buildMarkdownOrFountain(book, sections, format);
    return {
      blob: new Blob([text], { type: 'text/plain;charset=utf-8' }),
      filename: `${slug}-${suffix}.${format}`,
    };
  }

  const txt = buildPlainText(book, sections);
  return {
    blob: new Blob([txt], { type: 'text/plain;charset=utf-8' }),
    filename: `${slug}-${suffix}.txt`,
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function triggerDedicatedPrint(
  book: BookProject,
  sections: BookSection[],
  trim: TrimSizePreset,
  themeId: BookThemeId,
  options: TypesetOptions
): void {
  const html = buildTypesetHtml(book, sections, trim, themeId, options);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    window.print();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const runPrint = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  setTimeout(runPrint, 250);
}
