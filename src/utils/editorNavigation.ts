import type { ProofreadIssue } from '../types/studio';

export interface EditorSelectionRange {
  start: number;
  end: number;
}

/** Locate the exact result on its reported line, including repeated words. */
export function findProofreadIssueRange(
  content: string,
  issue: Pick<ProofreadIssue, 'paragraphIndex' | 'original'>
): EditorSelectionRange {
  const lines = content.split(/\r?\n/);
  const lineIndex = Math.max(0, Math.min(lines.length - 1, issue.paragraphIndex));
  const lineStart = lines
    .slice(0, lineIndex)
    .reduce((offset, line) => offset + line.length + 1, 0);
  const line = lines[lineIndex] ?? '';

  if (issue.original) {
    const column = line.indexOf(issue.original);
    if (column >= 0) {
      return { start: lineStart + column, end: lineStart + column + issue.original.length };
    }
    const fallbackStart = content.indexOf(issue.original);
    if (fallbackStart >= 0) {
      return { start: fallbackStart, end: fallbackStart + issue.original.length };
    }
  }

  // A stale result still goes to its original line rather than another word.
  return { start: lineStart, end: lineStart + line.length };
}

export function getCenteredTextareaScrollTop(
  content: string,
  selectionStart: number,
  lineHeight: number,
  viewportHeight: number
): number {
  const safeStart = Math.max(0, Math.min(content.length, selectionStart));
  const lineIndex = content.slice(0, safeStart).split('\n').length - 1;
  return Math.max(0, lineIndex * lineHeight - viewportHeight / 2 + lineHeight);
}
