import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findProofreadIssueRange,
  getCenteredTextareaScrollTop,
} from './editorNavigation';

const content = 'The opening line.\n\nA repeated teh word.\nLater, teh appears again.';

test('findProofreadIssueRange selects the issue on its reported line', () => {
  const range = findProofreadIssueRange(content, { paragraphIndex: 2, original: 'teh' });
  assert.equal(content.slice(range.start, range.end), 'teh');
  assert.equal(range.start, content.indexOf('teh'));
});

test('findProofreadIssueRange distinguishes repeated text on different lines', () => {
  const range = findProofreadIssueRange(content, { paragraphIndex: 3, original: 'teh' });
  assert.equal(range.start, content.lastIndexOf('teh'));
  assert.equal(content.slice(range.start, range.end), 'teh');
});

test('findProofreadIssueRange falls back to exact text when a line number is stale', () => {
  const range = findProofreadIssueRange(content, { paragraphIndex: 99, original: 'opening' });
  assert.equal(content.slice(range.start, range.end), 'opening');
});

test('findProofreadIssueRange selects only the stale line when text no longer exists', () => {
  const range = findProofreadIssueRange(content, { paragraphIndex: 0, original: 'missing' });
  assert.equal(content.slice(range.start, range.end), 'The opening line.');
});

test('getCenteredTextareaScrollTop centers the reported line and clamps at the top', () => {
  const longContent = Array.from({ length: 20 }, (_, index) => `Line ${index}`).join('\n');
  const start = longContent.indexOf('Line 10');
  assert.equal(getCenteredTextareaScrollTop(longContent, start, 24, 200), 164);
  assert.equal(getCenteredTextareaScrollTop(longContent, 0, 24, 200), 0);
});
