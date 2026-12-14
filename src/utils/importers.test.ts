import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  DEFAULT_IMPORT_OPTIONS,
  extractFromCsvOrTsv,
  extractFromHtmlString,
  extractFromSpreadsheetBuffer,
  splitTextIntoSections,
} from './importers';

test('extractFromHtmlString extracts tables, simplifies images, and splits chapters cleanly', () => {
  const html = `<!doctype html>
  <html>
    <head><title>Harbor Almanac</title></head>
    <body>
      <h1>Chapter 1: Tide Tables</h1>
      <p>Morning soundings along the north pier.</p>
      <img src="data:image/png;base64,AAAA" alt="Pier Sketch" />
      <table>
        <tr><th>Time</th><th>Depth</th></tr>
        <tr><td>06:00</td><td>4.2m</td></tr>
        <tr><td>12:00</td><td>6.8m</td></tr>
      </table>
      <h2>Chapter 2: The Signal</h2>
      <p>Fog lifted at noon.</p>
    </body>
  </html>`;

  const result = extractFromHtmlString(html, 'almanac.html', DEFAULT_IMPORT_OPTIONS);
  assert.equal(result.detectedTitle, 'Harbor Almanac');
  assert.equal(result.totalImages, 1);
  assert.equal(result.totalTables, 1);
  assert.equal(result.sections.length, 2);
  assert.equal(result.sections[0].title, 'Chapter 1: Tide Tables');
  assert.ok(result.sections[0].content.includes('[Figure: Pier Sketch]'));
  assert.ok(result.sections[0].content.includes('| Time | Depth |'));
  assert.ok(result.sections[0].content.includes('| 06:00 | 4.2m |'));
  assert.equal(result.sections[1].title, 'Chapter 2: The Signal');
});

test('extractFromHtmlString strips images when imagePolicy is strip', () => {
  const html = `<p>Intro text</p><img src="photo.jpg" alt="Cover" /><p>Closing</p>`;
  const result = extractFromHtmlString(html, 'doc.html', {
    ...DEFAULT_IMPORT_OPTIONS,
    imagePolicy: 'strip',
  });
  assert.equal(result.totalImages, 1);
  assert.equal(result.sections[0].content.includes('[Figure:'), false);
});

test('extractFromCsvOrTsv converts quoted spreadsheet rows into Markdown table', () => {
  const csv = `Character,Scene,"Stage Cue"\nMara,Act I,"Enters with lantern"\nArthur,Act II,"Opens ledger"`;
  const result = extractFromCsvOrTsv(csv, ',', 'cue-sheet.csv');
  assert.equal(result.totalTables, 1);
  assert.ok(result.sections[0].content.includes('| Character | Scene | Stage Cue |'));
  assert.ok(result.sections[0].content.includes('| Mara | Act I | Enters with lantern |'));
});

test('extractFromSpreadsheetBuffer extracts multi-sheet Excel workbooks into sections with tables', () => {
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet([
    ['Track', 'BPM'],
    ['Copper Wire Waltz', '96'],
  ]);
  const ws2 = XLSX.utils.aoa_to_sheet([
    ['Chapter', 'Target'],
    ['Chapter 1', '1200'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws1, 'Tracklist');
  XLSX.utils.book_append_sheet(wb, ws2, 'Outline');
  const u8 = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const result = extractFromSpreadsheetBuffer(u8, 'book-plan.xlsx');
  assert.equal(result.sections.length, 2);
  assert.equal(result.totalTables, 2);
  assert.equal(result.sections[0].title, 'Tracklist');
  assert.ok(result.sections[0].content.includes('| Copper Wire Waltz | 96 |'));
});

test('splitTextIntoSections normalizes awkward hard line wraps and preserves section breaks', () => {
  const messyText = [
    'Chapter 1: Arrival',
    'This is a long sentence that was wrapped awkwardly across multiple lines inside',
    'a PDF document without real paragraph spacing between them.',
    '',
    '***',
    '',
    'Chapter 2: Departure',
    'A second clean paragraph.',
  ].join('\n');

  const sections = splitTextIntoSections(messyText, 'Book', DEFAULT_IMPORT_OPTIONS);
  assert.equal(sections.length, 2);
  assert.equal(sections[0].title, 'Chapter 1');
  assert.equal(sections[0].subtitle, 'Arrival');
  assert.ok(
    sections[0].content.includes(
      'wrapped awkwardly across multiple lines inside a PDF document'
    )
  );
  assert.equal(sections[1].title, 'Chapter 2');
});
