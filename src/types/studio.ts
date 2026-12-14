export type WritingMode = 'prose' | 'play' | 'lyrics';

export type SectionPart = 'front' | 'body' | 'back';

export type BookThemeId =
  | 'classic-serif'
  | 'editorial-modern'
  | 'stage-script'
  | 'lyric-broadside';

export type StudioThemeId =
  | 'espresso-cream'
  | 'midnight-paper'
  | 'forest-parchment'
  | 'daylight-paper';

export type PublisherSource =
  | 'KDP'
  | 'IngramSpark'
  | 'Barnes & Noble'
  | 'Draft2Digital & Lulu'
  | 'Stage & Screen'
  | 'Digital Reflowable';

export interface TrimSizePreset {
  id: string;
  label: string;
  publisher: PublisherSource;
  category: string;
  widthIn: number;
  heightIn: number;
  widthMm: number;
  heightMm: number;
  marginTopIn: number;
  marginBottomIn: number;
  marginOuterIn: number;
  marginGutterIn: number;
  wordsPerPage: number;
  description: string;
  isDefault?: boolean;
}

export interface BookSection {
  id: string;
  bookId: string;
  part: SectionPart;
  order: number;
  title: string;
  subtitle?: string;
  notes?: string;
  content: string;
  tempo?: string;
  keySignature?: string;
  targetWords?: number;
  wordCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BookProject {
  id: string;
  title: string;
  subtitle?: string;
  author: string;
  mode: WritingMode;
  trimId: string;
  themeId: BookThemeId;
  partLabels?: {
    front?: string;
    body?: string;
    back?: string;
  };
  coverImage?: string;
  synopsis?: string;
  wordCount: number;
  sectionCount: number;
  createdAt: string;
  updatedAt: string;
  sections: BookSection[];
}

export type ExtractionScope = 'current' | 'selected' | 'range' | 'entire';

export type ExportFormat = 'epub' | 'doc' | 'html' | 'md' | 'fountain' | 'txt';

export interface TypesetOptions {
  includeTitlePage: boolean;
  includeToc: boolean;
  dropCaps: boolean;
  sceneOrnament: string;
  showPageNumbers: boolean;
  showRunningHeaders: boolean;
  mirrorMargins: boolean;
  fontSizePt: number;
  paragraphStyle: 'indented' | 'spaced';
  textAlign: 'justify' | 'left';
  lineHeight: number;
}

export type ImportImagePolicy = 'simplified' | 'strip';

export type ImportSplitStrategy = 'auto-headings' | 'breaks-only' | 'single-section';

export interface ImportedSectionDraft {
  title: string;
  subtitle?: string;
  content: string;
  tableCount: number;
  imageCount: number;
}

export interface ImportParseResult {
  detectedTitle: string;
  sourceFormat: string;
  sections: ImportedSectionDraft[];
  totalTables: number;
  totalImages: number;
  warnings: string[];
}

export type PlayBlockType =
  | 'scene'
  | 'action'
  | 'character'
  | 'parenthetical'
  | 'dialogue'
  | 'transition';

export interface PlayBlock {
  index: number;
  type: PlayBlockType;
  text: string;
}

export interface LyricLineAnalysis {
  index: number;
  raw: string;
  isSectionHeader: boolean;
  isBlank: boolean;
  syllables: number;
  rhymeGroup: string | null;
}

export interface ProofreadIssue {
  id: string;
  category: 'spelling' | 'grammar' | 'punctuation';
  original: string;
  suggestion: string;
  explanation: string;
  source: 'local' | 'dictionary' | 'gemini';
  paragraphIndex: number;
}

export interface DictionaryLookupResult {
  word: string;
  validInEnglishDictionary: boolean;
  suggestions: string[];
  phonetic?: string;
  definitions: Array<{
    partOfSpeech: string;
    definition: string;
    example?: string;
  }>;
  source: string;
}

export interface SpeechSegment {
  id: string;
  sectionId: string;
  sectionTitle: string;
  paragraphIndex: number;
  text: string;
  role: 'heading' | 'character' | 'stage' | 'dialogue' | 'lyric' | 'prose';
}
