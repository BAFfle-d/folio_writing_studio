import type {
  BookProject,
  BookSection,
  ExtractionScope,
  LyricLineAnalysis,
  PlayBlock,
  PlayBlockType,
  ProofreadIssue,
  SpeechSegment,
  WritingMode,
} from '../types/studio';

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function estimateReadingMinutes(wordCount: number): number {
  if (wordCount <= 0) return 0;
  return Math.max(1, Math.ceil(wordCount / 225));
}

export function sortSections(sections: BookSection[]): BookSection[] {
  const partRank: Record<BookSection['part'], number> = {
    front: 0,
    body: 1,
    back: 2,
  };
  return [...sections].sort((a, b) => {
    const partDiff = partRank[a.part] - partRank[b.part];
    if (partDiff !== 0) return partDiff;
    return a.order - b.order;
  });
}

export function selectSectionsForExtraction(
  sections: BookSection[],
  scope: ExtractionScope,
  options: {
    currentSectionId?: string | null;
    selectedIds?: string[];
    rangeStartId?: string | null;
    rangeEndId?: string | null;
  } = {}
): BookSection[] {
  const ordered = sortSections(sections);
  if (ordered.length === 0) return [];

  if (scope === 'entire') {
    return ordered;
  }

  if (scope === 'current') {
    const match = ordered.find((s) => s.id === options.currentSectionId);
    return match ? [match] : [ordered[0]];
  }

  if (scope === 'selected') {
    const idSet = new Set(options.selectedIds ?? []);
    return ordered.filter((s) => idSet.has(s.id));
  }

  if (scope === 'range') {
    const startIdx = ordered.findIndex((s) => s.id === options.rangeStartId);
    const endIdx = ordered.findIndex((s) => s.id === options.rangeEndId);
    if (startIdx === -1 && endIdx === -1) return ordered;
    const from = startIdx === -1 ? 0 : startIdx;
    const to = endIdx === -1 ? ordered.length - 1 : endIdx;
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    return ordered.slice(lo, hi + 1);
  }

  return ordered;
}

// ============================================================================
// Playwriting Parser (Fountain-compatible stage & screenplay conventions)
// ============================================================================

const SCENE_PREFIX_RE = /^(INT\.|EXT\.|INT\.\/EXT\.|I\/E\.|ACT\s+[IVX\d]+|SCENE\s+[IVX\d]+|AT RISE:|PROLOGUE\b|#\s+)/i;
const TRANSITION_RE = /^([A-Z\s]{2,}TO:|FADE IN:|FADE OUT\.|BLACKOUT\.|CURTAIN\.|LIGHTS UP\.|LIGHTS DOWN\.|END OF ACT.*|END OF SCENE.*)$/;

function isLikelyCharacterCue(line: string, nextLine?: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 48) return false;
  if (SCENE_PREFIX_RE.test(trimmed) || TRANSITION_RE.test(trimmed)) return false;
  if (trimmed.startsWith('(') || trimmed.startsWith('[')) return false;
  // Explicit @ cue or uppercase name with optional (V.O.)/(O.S.)/(CONT'D)
  if (trimmed.startsWith('@')) return true;
  const cleaned = trimmed.replace(/\s*\([^)]+\)\s*$/, '');
  const hasLetters = /[A-Z]/.test(cleaned);
  const isAllUpper = cleaned === cleaned.toUpperCase() && !/[a-z]/.test(cleaned);
  if (!hasLetters || !isAllUpper) return false;
  if (cleaned.endsWith('.') || cleaned.endsWith('!') || cleaned.endsWith('?')) {
    return false;
  }
  return Boolean(nextLine && nextLine.trim().length > 0);
}

export function parsePlayBlocks(content: string): PlayBlock[] {
  const lines = content.split(/\r?\n/);
  const blocks: PlayBlock[] = [];
  let inDialogueBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      inDialogueBlock = false;
      continue;
    }

    let type: PlayBlockType = 'action';
    let text = trimmed;

    if (SCENE_PREFIX_RE.test(trimmed)) {
      type = 'scene';
      text = trimmed.replace(/^#\s+/, '');
      inDialogueBlock = false;
    } else if (TRANSITION_RE.test(trimmed)) {
      type = 'transition';
      inDialogueBlock = false;
    } else if (isLikelyCharacterCue(trimmed, lines[i + 1])) {
      type = 'character';
      text = trimmed.replace(/^@/, '');
      inDialogueBlock = true;
    } else if (inDialogueBlock && trimmed.startsWith('(') && trimmed.endsWith(')')) {
      type = 'parenthetical';
    } else if (inDialogueBlock) {
      type = 'dialogue';
    } else {
      type = 'action';
    }

    blocks.push({ index: i, type, text });
  }

  return blocks;
}

// ============================================================================
// Lyrical Writing Syllable & Rhyme Engine
// ============================================================================

const SECTION_HEADER_RE = /^\[([^\]]+)\]$/;

export function countSyllablesInWord(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;

  let processed = clean
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '')
    .replace(/^y/, '');
  const vowelGroups = processed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, vowelGroups ? vowelGroups.length : 1);
}

export function countLineSyllables(line: string): number {
  const trimmed = line.trim();
  if (!trimmed || SECTION_HEADER_RE.test(trimmed)) return 0;
  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.reduce((sum, w) => sum + countSyllablesInWord(w), 0);
}

function getEndRhymeSuffix(line: string): string | null {
  const words = line
    .toLowerCase()
    .replace(/[^a-z\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return null;
  const last = words[words.length - 1];
  if (last.length <= 2) return last;
  const match = last.match(/[aeiouy]+[^aeiouy]*$/);
  return match ? match[0] : last.slice(-2);
}

export function parseLyricLines(content: string): LyricLineAnalysis[] {
  const lines = content.split(/\r?\n/);
  const result: LyricLineAnalysis[] = [];

  // Process stanza by stanza so rhyme letters reset per stanza
  let stanzaStart = 0;
  const flushStanza = (endIdx: number) => {
    const suffixCounts = new Map<string, number>();
    const stanzaSuffixes: (string | null)[] = [];

    for (let i = stanzaStart; i < endIdx; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed || SECTION_HEADER_RE.test(trimmed)) {
        stanzaSuffixes.push(null);
      } else {
        const sfx = getEndRhymeSuffix(trimmed);
        stanzaSuffixes.push(sfx);
        if (sfx) {
          suffixCounts.set(sfx, (suffixCounts.get(sfx) ?? 0) + 1);
        }
      }
    }

    const suffixToLetter = new Map<string, string>();
    let nextCode = 65; // 'A'

    for (let i = stanzaStart; i < endIdx; i++) {
      const raw = lines[i];
      const trimmed = raw.trim();
      const isBlank = trimmed.length === 0;
      const isSectionHeader = SECTION_HEADER_RE.test(trimmed);
      const sfx = stanzaSuffixes[i - stanzaStart];

      let rhymeGroup: string | null = null;
      if (sfx && (suffixCounts.get(sfx) ?? 0) >= 2) {
        if (!suffixToLetter.has(sfx)) {
          suffixToLetter.set(sfx, String.fromCharCode(nextCode));
          nextCode = Math.min(90, nextCode + 1);
        }
        rhymeGroup = suffixToLetter.get(sfx) ?? null;
      }

      result.push({
        index: i,
        raw,
        isSectionHeader,
        isBlank,
        syllables: isBlank || isSectionHeader ? 0 : countLineSyllables(trimmed),
        rhymeGroup,
      });
    }
  };

  for (let i = 0; i <= lines.length; i++) {
    const isEnd = i === lines.length;
    const isBreak = !isEnd && (lines[i].trim() === '' || SECTION_HEADER_RE.test(lines[i].trim()));
    if (isEnd || (isBreak && i > stanzaStart)) {
      flushStanza(i);
      stanzaStart = i;
    }
  }

  return result;
}

// ============================================================================
// Offline Deterministic Grammar & Spelling Checker
// ============================================================================

const COMMON_MISSPELLINGS: Record<string, string> = {
  teh: 'the',
  recieve: 'receive',
  recieved: 'received',
  seperate: 'separate',
  seperated: 'separated',
  definately: 'definitely',
  occured: 'occurred',
  untill: 'until',
  accomodate: 'accommodate',
  embarass: 'embarrass',
  goverment: 'government',
  wierd: 'weird',
  acheive: 'achieve',
  becuase: 'because',
  thier: 'their',
  alot: 'a lot',
  neccessary: 'necessary',
  begining: 'beginning',
  beleive: 'believe',
  calender: 'calendar',
  existance: 'existence',
  foriegn: 'foreign',
  independant: 'independent',
  occurence: 'occurrence',
  priviledge: 'privilege',
  publically: 'publicly',
  refered: 'referred',
  rythm: 'rhythm',
  tommorow: 'tomorrow',
  writting: 'writing',
};

export function normalizePersonalDictionaryWord(raw: string): string {
  return raw
    .trim()
    .replace(/^[^a-zA-Z0-9'-]+|[^a-zA-Z0-9'-]+$/g, '')
    .toLowerCase();
}

export function parsePersonalDictionaryInput(raw: string): string[] {
  const words = raw
    .split(/[\s,;]+/)
    .map(normalizePersonalDictionaryWord)
    .filter((w) => w.length >= 2 && w.length <= 64);
  return Array.from(new Set(words));
}

export function filterIssuesByPersonalDictionary(
  issues: ProofreadIssue[],
  personalDictionary: string[] = []
): ProofreadIssue[] {
  if (personalDictionary.length === 0) return issues;
  const dictSet = new Set(personalDictionary.map((w) => w.toLowerCase()));
  return issues.filter((issue) => {
    if (issue.category !== 'spelling') return true;
    const cleaned = normalizePersonalDictionaryWord(issue.original);
    return !dictSet.has(cleaned) && !dictSet.has(issue.original.trim().toLowerCase());
  });
}

export function runLocalProofread(
  content: string,
  personalDictionary: string[] = []
): ProofreadIssue[] {
  const dictSet = new Set(personalDictionary.map((w) => w.toLowerCase()));
  const paragraphs = content.split(/\r?\n/);
  const issues: ProofreadIssue[] = [];
  let seq = 1;

  paragraphs.forEach((para, paragraphIndex) => {
    if (!para.trim()) return;

    // 1. Repeated adjacent words ("the the")
    const dupRe = /\b([a-zA-Z]+)\s+\1\b/gi;
    let dupMatch: RegExpExecArray | null;
    while ((dupMatch = dupRe.exec(para)) !== null) {
      issues.push({
        id: `local-${seq++}`,
        category: 'grammar',
        original: dupMatch[0],
        suggestion: dupMatch[1],
        explanation: `Repeated word "${dupMatch[1]}".`,
        source: 'local',
        paragraphIndex,
      });
    }

    // 2. Common misspellings
    const wordRe = /\b([a-zA-Z]+)\b/g;
    let wordMatch: RegExpExecArray | null;
    while ((wordMatch = wordRe.exec(para)) !== null) {
      const token = wordMatch[1];
      const lower = token.toLowerCase();
      if (dictSet.has(lower)) continue;
      const correction = COMMON_MISSPELLINGS[lower];
      if (correction) {
        const casedCorrection =
          token[0] === token[0].toUpperCase()
            ? correction.charAt(0).toUpperCase() + correction.slice(1)
            : correction;
        issues.push({
          id: `local-${seq++}`,
          category: 'spelling',
          original: token,
          suggestion: casedCorrection,
          explanation: `Possible misspelling of "${casedCorrection}".`,
          source: 'local',
          paragraphIndex,
        });
      }
    }

    // 3. Lowercase standalone "i"
    const lowerIRe = /(^|\s)i(\s|[.,!?;:'"]|$)/g;
    let lowerIMatch: RegExpExecArray | null;
    while ((lowerIMatch = lowerIRe.exec(para)) !== null) {
      issues.push({
        id: `local-${seq++}`,
        category: 'grammar',
        original: `${lowerIMatch[1]}i${lowerIMatch[2]}`,
        suggestion: `${lowerIMatch[1]}I${lowerIMatch[2]}`,
        explanation: 'First-person pronoun "I" should be capitalized.',
        source: 'local',
        paragraphIndex,
      });
    }

    // 4. Double spaces inside line (ignoring intentional leading indentation)
    const contentAfterIndent = para.replace(/^[\t ]+/, '');
    if (/[^\s] {2,}[^\s]/.test(contentAfterIndent)) {
      const m = contentAfterIndent.match(/[^\s] {2,}[^\s]/);
      if (m) {
        issues.push({
          id: `local-${seq++}`,
          category: 'punctuation',
          original: m[0],
          suggestion: m[0].replace(/ {2,}/, ' '),
          explanation: 'Extra whitespace between words.',
          source: 'local',
          paragraphIndex,
        });
      }
    }
  });

  return issues;
}

export function applyProofreadFix(content: string, issue: ProofreadIssue): string {
  const lines = content.split(/\r?\n/);
  if (
    issue.paragraphIndex >= 0 &&
    issue.paragraphIndex < lines.length &&
    lines[issue.paragraphIndex].includes(issue.original)
  ) {
    lines[issue.paragraphIndex] = lines[issue.paragraphIndex].replace(
      issue.original,
      issue.suggestion
    );
    return lines.join('\n');
  }
  return content.replace(issue.original, issue.suggestion);
}

export function indentTextSelection(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  outdent = false
): { content: string; selectionStart: number; selectionEnd: number } {
  if (!outdent && selectionStart === selectionEnd) {
    const next = content.slice(0, selectionStart) + '\t' + content.slice(selectionEnd);
    return {
      content: next,
      selectionStart: selectionStart + 1,
      selectionEnd: selectionStart + 1,
    };
  }

  const lineStart = content.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const lineEndIdx = content.indexOf('\n', selectionEnd);
  const blockEnd = lineEndIdx === -1 ? content.length : lineEndIdx;
  const selectedBlock = content.slice(lineStart, blockEnd);
  const lines = selectedBlock.split('\n');

  let startDelta = 0;
  let totalDelta = 0;

  const updatedLines = lines.map((line, idx) => {
    if (!outdent) {
      if (idx === 0) startDelta = 1;
      totalDelta += 1;
      return `\t${line}`;
    }
    if (line.startsWith('\t')) {
      if (idx === 0) startDelta = -1;
      totalDelta -= 1;
      return line.slice(1);
    }
    const spaceMatch = line.match(/^ {1,4}/);
    if (spaceMatch) {
      const len = spaceMatch[0].length;
      if (idx === 0) startDelta = -len;
      totalDelta -= len;
      return line.slice(len);
    }
    return line;
  });

  const nextContent =
    content.slice(0, lineStart) + updatedLines.join('\n') + content.slice(blockEnd);

  return {
    content: nextContent,
    selectionStart: Math.max(lineStart, selectionStart + startDelta),
    selectionEnd: Math.max(lineStart, selectionEnd + totalDelta),
  };
}

// ============================================================================
// Read-Aloud Speech Queue Builder
// ============================================================================

export function buildSpeechQueue(
  book: Pick<BookProject, 'mode'>,
  sections: BookSection[],
  options: { includeHeadings?: boolean; includeStageDirections?: boolean } = {}
): SpeechSegment[] {
  const includeHeadings = options.includeHeadings ?? true;
  const includeStageDirections = options.includeStageDirections ?? true;
  const ordered = sortSections(sections);
  const segments: SpeechSegment[] = [];

  for (const section of ordered) {
    if (includeHeadings) {
      segments.push({
        id: `${section.id}-heading`,
        sectionId: section.id,
        sectionTitle: section.title,
        paragraphIndex: -1,
        text: section.subtitle ? `${section.title}. ${section.subtitle}` : section.title,
        role: 'heading',
      });
    }

    if (book.mode === 'play') {
      const blocks = parsePlayBlocks(section.content);
      for (const block of blocks) {
        if (!includeStageDirections && (block.type === 'action' || block.type === 'parenthetical')) {
          continue;
        }
        if (!includeHeadings && (block.type === 'scene' || block.type === 'transition')) {
          continue;
        }
        const role: SpeechSegment['role'] =
          block.type === 'character'
            ? 'character'
            : block.type === 'dialogue'
              ? 'dialogue'
              : block.type === 'scene' || block.type === 'transition'
                ? 'heading'
                : 'stage';
        segments.push({
          id: `${section.id}-p-${block.index}`,
          sectionId: section.id,
          sectionTitle: section.title,
          paragraphIndex: block.index,
          text: block.text,
          role,
        });
      }
    } else if (book.mode === 'lyrics') {
      const lines = section.content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const isMarker = SECTION_HEADER_RE.test(trimmed);
        if (isMarker && !includeHeadings) return;
        segments.push({
          id: `${section.id}-p-${idx}`,
          sectionId: section.id,
          sectionTitle: section.title,
          paragraphIndex: idx,
          text: isMarker ? trimmed.slice(1, -1) : trimmed,
          role: isMarker ? 'heading' : 'lyric',
        });
      });
    } else {
      const lines = section.content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed === '* * *' || trimmed === '***') return;
        segments.push({
          id: `${section.id}-p-${idx}`,
          sectionId: section.id,
          sectionTitle: section.title,
          paragraphIndex: idx,
          text: trimmed,
          role: 'prose',
        });
      });
    }
  }

  return segments;
}
