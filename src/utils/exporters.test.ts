import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { buildEpubBlob, buildMarkdownOrFountain, buildTypesetHtml, buildWordHtml } from './exporters';
import { DEFAULT_TYPESET_OPTIONS, getTrimById } from './publishingCatalog';
import { countWords } from './manuscriptLogic';
import type { BookProject } from '../types/studio';

const sampleBook: BookProject = {
  id: 'sample-1', title: 'The Salt Glass', subtitle: 'A Coastal Novel', author: 'Clara Vance',
  mode: 'prose', trimId: 'kdp-6x9', themeId: 'classic-serif', wordCount: 40, sectionCount: 2,
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
  sections: [
    {
      id: 'sec-1', bookId: 'sample-1', part: 'body', order: 0, title: 'Chapter 1', subtitle: 'Low Tide',
      content: 'The fog lifted slowly over the breakwater.\n\n* * *\n\nShe opened the brass compass.',
      wordCount: countWords('The fog lifted slowly over the breakwater.\n\n* * *\n\nShe opened the brass compass.'),
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'sec-2', bookId: 'sample-1', part: 'body', order: 1, title: 'Chapter 2', subtitle: 'The Lighthouse',
      content: 'Every step up the spiral stair echoed across the stone.',
      wordCount: countWords('Every step up the spiral stair echoed across the stone.'),
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
};

test('buildTypesetHtml embeds exact @page trim size dimensions and drop caps', () => {
  const trim = getTrimById('kdp-5x8');
  const html = buildTypesetHtml(sampleBook, sampleBook.sections, trim, 'classic-serif', DEFAULT_TYPESET_OPTIONS);
  assert.ok(html.includes('size: 5in 8in;'));
  assert.ok(html.includes('The Salt Glass'));
  assert.ok(html.includes('Low Tide'));
  assert.ok(html.includes('scene-break'));
});

test('buildTypesetHtml does not duplicate a chapter title when no subtitle exists', () => {
  const section = { ...sampleBook.sections[0], title: 'Diego', subtitle: undefined };
  const html = buildTypesetHtml({ ...sampleBook, sections: [section] }, [section], getTrimById('kdp-6x9'), 'classic-serif', { ...DEFAULT_TYPESET_OPTIONS, includeTitlePage: false, includeToc: false });
  const chapterHeader = html.match(/<header class="chapter-header">([\s\S]*?)<\/header>/)?.[1] ?? '';
  assert.strictEqual((chapterHeader.match(/>Diego</g) ?? []).length, 1);
  assert.ok(chapterHeader.includes('<h2 class="chapter-title">Diego</h2>'));
});

test('buildWordHtml carries the selected trim into Word page setup', () => {
  const wordHtml = buildWordHtml(sampleBook, [sampleBook.sections[0]], getTrimById('kdp-6x9'), 'classic-serif', DEFAULT_TYPESET_OPTIONS);
  assert.ok(wordHtml.includes('@page Section1'));
  assert.ok(wordHtml.includes('size: 6in 9in;'));
  assert.ok(wordHtml.includes('<w:pgSz w:w="8640" w:h="12960"/>'));
  assert.ok(wordHtml.includes('div.Section1'));
});

test('buildEpubBlob produces a valid EPUB archive with mimetype, OPF, NAV, and chapter XHTML files', async () => {
  const blob = await buildEpubBlob(sampleBook, [sampleBook.sections[0]], 'classic-serif', DEFAULT_TYPESET_OPTIONS);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  assert.ok(zip.file('mimetype'));
  assert.ok(zip.file('META-INF/container.xml'));
  assert.ok(zip.file('OEBPS/content.opf'));
  assert.ok(zip.file('OEBPS/nav.xhtml'));
  assert.ok(zip.file('OEBPS/section-1.xhtml'));
  const opf = await zip.file('OEBPS/content.opf')!.async('string');
  assert.ok(opf.includes('<dc:title>The Salt Glass</dc:title>'));
});

test('buildMarkdownOrFountain formats fountain scripts with title page header', () => {
  const fountain = buildMarkdownOrFountain({ ...sampleBook, mode: 'play' }, [sampleBook.sections[0]], 'fountain');
  assert.ok(fountain.startsWith('Title: The Salt Glass'));
  assert.ok(fountain.includes('# Chapter 1'));
});

test('buildTypesetHtml renders Markdown pipe tables, simplified figures, and expanded typesetting options', () => {
  const richBook: BookProject = {
    ...sampleBook,
    sections: [{ ...sampleBook.sections[0], content: '**Opening** note.\n\n[Figure: Harbor Lighthouse]\n\n| Item | Value |\n| --- | --- |\n| Tide | Low |' }],
  };
  const html = buildTypesetHtml(richBook, richBook.sections, getTrimById('kdp-6x9'), 'classic-serif', {
    ...DEFAULT_TYPESET_OPTIONS, paragraphStyle: 'spaced', textAlign: 'left', lineHeight: 1.85, fontSizePt: 12,
  });
  assert.ok(html.includes('<table class="manuscript-table">'));
  assert.ok(html.includes('<th>Item</th>'));
  assert.ok(html.includes('<td>Low</td>'));
  assert.ok(html.includes('<figure class="manuscript-figure">'));
  assert.ok(html.includes('Harbor Lighthouse'));
  assert.ok(html.includes('<strong>Opening</strong>'));
  assert.ok(html.includes('text-align: left;'));
  assert.ok(html.includes('line-height: 1.85;'));
  assert.ok(html.includes('font-size: 12pt;'));
});

test('buildTypesetHtml preserves intentional leading tab indentation on paragraphs', () => {
  const tabbedBook: BookProject = {
    ...sampleBook,
    sections: [{ ...sampleBook.sections[0], content: 'Normal lead.\n\n\tIndented verse or callout line.' }],
  };
  const html = buildTypesetHtml(tabbedBook, tabbedBook.sections, getTrimById('kdp-6x9'), 'classic-serif', DEFAULT_TYPESET_OPTIONS);
  assert.ok(html.includes('tab-indented'));
  assert.ok(html.includes('padding-left: 2em;'));
});
