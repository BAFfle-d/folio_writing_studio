import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyProofreadFix,
  buildSpeechQueue,
  countLineSyllables,
  countWords,
  filterIssuesByPersonalDictionary,
  indentTextSelection,
  parseLyricLines,
  parsePersonalDictionaryInput,
  parsePlayBlocks,
  runLocalProofread,
  selectSectionsForExtraction,
} from './manuscriptLogic';
import {
  TRIM_SIZE_PRESETS,
  estimatePageCount,
  getTrimById,
} from './publishingCatalog';
import { getNextStudioThemeId } from './studioThemes';
import type { BookSection } from '../types/studio';

const makeSection = (
  id: string,
  part: BookSection['part'],
  order: number,
  title: string,
  content: string
): BookSection => ({
  id,
  bookId: 'book-1',
  part,
  order,
  title,
  content,
  wordCount: countWords(content),
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

test('publishing catalog includes comprehensive KDP and multi-publisher trim sizes', () => {
  const kdpCount = TRIM_SIZE_PRESETS.filter((t) => t.publisher === 'KDP').length;
  assert.ok(kdpCount >= 15, `Expected at least 15 KDP trim sizes, found ${kdpCount}`);
  const publishers = new Set(TRIM_SIZE_PRESETS.map((t) => t.publisher));
  assert.ok(publishers.has('IngramSpark'));
  assert.ok(publishers.has('Barnes & Noble'));
  assert.ok(publishers.has('Draft2Digital & Lulu'));
  assert.ok(publishers.has('Stage & Screen'));
  assert.ok(publishers.has('Digital Reflowable'));

  const kdp6x9 = getTrimById('kdp-6x9');
  assert.equal(estimatePageCount(2800, kdp6x9, 'prose'), 10);
  assert.ok(estimatePageCount(2800, kdp6x9, 'play') > 10);
});

test('selectSectionsForExtraction extracts current, selected, range, and entire book accurately', () => {
  const sections: BookSection[] = [
    makeSection('s-back', 'back', 0, 'Afterword', 'Thank you.'),
    makeSection('s-front', 'front', 0, 'Prologue', 'Before the storm.'),
    makeSection('s-ch1', 'body', 0, 'Chapter 1', 'One.'),
    makeSection('s-ch2', 'body', 1, 'Chapter 2', 'Two.'),
    makeSection('s-ch3', 'body', 2, 'Chapter 3', 'Three.'),
  ];

  const entire = selectSectionsForExtraction(sections, 'entire');
  assert.deepEqual(
    entire.map((s) => s.id),
    ['s-front', 's-ch1', 's-ch2', 's-ch3', 's-back']
  );

  const current = selectSectionsForExtraction(sections, 'current', {
    currentSectionId: 's-ch2',
  });
  assert.deepEqual(current.map((s) => s.id), ['s-ch2']);

  const selected = selectSectionsForExtraction(sections, 'selected', {
    selectedIds: ['s-ch3', 's-front'],
  });
  assert.deepEqual(selected.map((s) => s.id), ['s-front', 's-ch3']);

  const range = selectSectionsForExtraction(sections, 'range', {
    rangeStartId: 's-ch1',
    rangeEndId: 's-ch3',
  });
  assert.deepEqual(range.map((s) => s.id), ['s-ch1', 's-ch2', 's-ch3']);
});

test('parsePlayBlocks classifies scene headings, character cues, parentheticals, dialogue, and transitions', () => {
  const script = [
    'INT. HARBOR CAFE - NIGHT',
    '',
    'Rain taps against frosted glass.',
    '',
    'MARA',
    '(quietly)',
    'You brought the ledger.',
    '',
    'CUT TO:',
  ].join('\n');

  const blocks = parsePlayBlocks(script);
  assert.deepEqual(
    blocks.map((b) => b.type),
    ['scene', 'action', 'character', 'parenthetical', 'dialogue', 'transition']
  );
  assert.equal(blocks[2].text, 'MARA');
  assert.equal(blocks[4].text, 'You brought the ledger.');
});

test('parseLyricLines counts syllables and detects end rhymes per stanza', () => {
  const lyrics = [
    '[Verse 1]',
    'Silver harbor in the night',
    'Lanterns burning warm and bright',
    '',
    '[Chorus]',
    'Hold the line until the dawn',
  ].join('\n');

  assert.equal(countLineSyllables('Silver harbor in the night'), 7);
  const analyzed = parseLyricLines(lyrics);
  const verseLines = analyzed.filter((l) => !l.isSectionHeader && !l.isBlank);
  assert.equal(verseLines[0].rhymeGroup, 'A');
  assert.equal(verseLines[1].rhymeGroup, 'A');
  assert.equal(verseLines[2].rhymeGroup, null);
});

test('local proofreader detects and fixes spelling, repeated words, and lowercase i', () => {
  const text = 'i went to teh harbor and saw the the boat.';
  const issues = runLocalProofread(text);
  assert.ok(issues.some((i) => i.original === 'teh' && i.suggestion === 'the'));
  assert.ok(issues.some((i) => i.original === 'the the' && i.suggestion === 'the'));
  assert.ok(issues.some((i) => i.suggestion.includes('I')));

  const first = issues.find((i) => i.original === 'teh')!;
  const fixed = applyProofreadFix(text, first);
  assert.ok(fixed.includes('to the harbor'));
});

test('buildSpeechQueue creates ordered speech segments and optionally skips stage directions in plays', () => {
  const playSection = makeSection(
    'act1',
    'body',
    0,
    'Act I, Scene 1',
    'INT. STUDIO - DAY\n\nA piano sits alone.\n\nELI\nPlay the chord.'
  );
  const fullQueue = buildSpeechQueue({ mode: 'play' }, [playSection], {
    includeHeadings: true,
    includeStageDirections: true,
  });
  assert.ok(fullQueue.some((s) => s.role === 'stage'));
  assert.ok(fullQueue.some((s) => s.role === 'dialogue'));

  const dialogueOnly = buildSpeechQueue({ mode: 'play' }, [playSection], {
    includeHeadings: false,
    includeStageDirections: false,
  });
  assert.equal(dialogueOnly.some((s) => s.role === 'stage'), false);
  assert.equal(dialogueOnly.some((s) => s.role === 'dialogue'), true);
});

test('personal dictionary filters out custom words and ignores intentional leading tabs', () => {
  const text = '\tKestrelwood was teh secret word.';
  const unfiltered = runLocalProofread(text, []);
  assert.ok(unfiltered.some((i) => i.original === 'teh'));

  const filtered = runLocalProofread(text, ['teh']);
  assert.equal(filtered.some((i) => i.original === 'teh'), false);

  const parsedWords = parsePersonalDictionaryInput('Kestrelwood, Brinewell; Mara-7');
  assert.deepEqual(parsedWords, ['kestrelwood', 'brinewell', 'mara-7']);

  const extraFiltered = filterIssuesByPersonalDictionary(
    [
      {
        id: 'd1',
        category: 'spelling',
        original: 'Kestrelwood',
        suggestion: 'Kestrel',
        explanation: 'Unknown word',
        source: 'dictionary',
        paragraphIndex: 0,
      },
    ],
    parsedWords
  );
  assert.equal(extraFiltered.length, 0);
});

test('indentTextSelection inserts tabs, indents multiple lines, and outdents cleanly', () => {
  const single = indentTextSelection('Hello world', 0, 0, false);
  assert.equal(single.content, '\tHello world');
  assert.equal(single.selectionStart, 1);

  const multi = indentTextSelection('Line one\nLine two', 2, 14, false);
  assert.equal(multi.content, '\tLine one\n\tLine two');

  const outdented = indentTextSelection(multi.content, 1, 16, true);
  assert.equal(outdented.content, 'Line one\nLine two');
});

test('studio theme cycler rotates cleanly through espresso, midnight, forest, and daylight mixes', () => {
  const s1 = getNextStudioThemeId('espresso-cream');
  const s2 = getNextStudioThemeId(s1);
  const s3 = getNextStudioThemeId(s2);
  const s4 = getNextStudioThemeId(s3);
  assert.equal(s1, 'midnight-paper');
  assert.equal(s2, 'forest-parchment');
  assert.equal(s3, 'daylight-paper');
  assert.equal(s4, 'espresso-cream');
});
