import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Bold,
  BookOpen,
  Check,
  Copy,
  Download,
  FileUp,
  Heading2,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Palette,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  Quote,
  Redo2,
  RotateCcw,
  Search,
  SkipBack,
  SkipForward,
  SpellCheck,
  Square,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Volume2,
  FileText,
  X,
} from 'lucide-react';
import type {
  BookProject,
  BookSection,
  BookThemeId,
  DictionaryLookupResult,
  ExtractionScope,
  ProofreadIssue,
  SectionPart,
  SpeechSegment,
  StudioThemeId,
  WritingMode,
} from '../types/studio';
import {
  applyProofreadFix,
  buildSpeechQueue,
  countWords,
  estimateReadingMinutes,
  filterIssuesByPersonalDictionary,
  indentTextSelection,
  parseLyricLines,
  parsePlayBlocks,
  runLocalProofread,
  selectSectionsForExtraction,
  sortSections,
} from '../utils/manuscriptLogic';
import {
  TRIM_SIZE_PRESETS,
  estimatePageCount,
  getTrimById,
} from '../utils/publishingCatalog';
import { getStudioTheme } from '../utils/studioThemes';
import { RichProsePreview } from './RichProsePreview';

interface StudioWorkspaceProps {
  book: BookProject;
  studioThemeId: StudioThemeId;
  onCycleStudioTheme: () => void;
  personalDictionary: string[];
  onAddDictionaryWord: (word: string) => void;
  onRemoveDictionaryWord: (word: string) => void;
  onBackToLibrary: () => void;
  onUpdateBookMeta: (patch: Partial<BookProject>) => void;
  onSaveSection: (section: BookSection) => void;
  onAddSection: (part: SectionPart) => string;
  onDeleteSection: (sectionId: string) => void;
  onDuplicateSection: (sectionId: string) => void;
  onMoveSection: (sectionId: string, direction: 'up' | 'down') => void;
  onOpenPrintExport: (tab: 'print' | 'export', currentSectionId: string | null) => void;
  onOpenImport: () => void;
}

type InspectorTab = 'proofread' | 'read-aloud' | 'notes';

interface HistorySnapshot {
  title: string;
  subtitle: string;
  content: string;
}

interface SectionHistory {
  past: HistorySnapshot[];
  future: HistorySnapshot[];
  lastTypingAt: number;
  burstStartedAt: number;
}

const MAX_UNDO_STEPS = 60;

function toSnapshot(sec: BookSection): HistorySnapshot {
  return {
    title: sec.title,
    subtitle: sec.subtitle ?? '',
    content: sec.content,
  };
}

function snapshotsEqual(a: HistorySnapshot, b: HistorySnapshot): boolean {
  return a.title === b.title && a.subtitle === b.subtitle && a.content === b.content;
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  book,
  studioThemeId,
  onCycleStudioTheme,
  personalDictionary,
  onAddDictionaryWord,
  onRemoveDictionaryWord,
  onBackToLibrary,
  onUpdateBookMeta,
  onSaveSection,
  onAddSection,
  onDeleteSection,
  onDuplicateSection,
  onMoveSection,
  onOpenPrintExport,
  onOpenImport,
}) => {
  const palette = getStudioTheme(studioThemeId);
  const orderedSections = useMemo(() => sortSections(book.sections), [book.sections]);

  const [activeSectionId, setActiveSectionId] = useState<string>(
    orderedSections.find((s) => s.part === 'body')?.id ?? orderedSections[0]?.id ?? ''
  );
  const [editorView, setEditorView] = useState<'write' | 'formatted'>('write');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('proofread');

  // Binder renaming state (big group headers + individual chapters/sections)
  const [editingPart, setEditingPart] = useState<SectionPart | null>(null);
  const [partLabelDraft, setPartLabelDraft] = useState('');
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [sectionTitleDraft, setSectionTitleDraft] = useState('');

  // Proofreading & Dictionary state
  const [serverIssues, setServerIssues] = useState<ProofreadIssue[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [proofLoading, setProofLoading] = useState(false);
  const [dictCheckLoading, setDictCheckLoading] = useState(false);
  const [proofError, setProofError] = useState('');
  const [proofNotice, setProofNotice] = useState('');
  const [customWordInput, setCustomWordInput] = useState('');
  const [dictQuery, setDictQuery] = useState('');
  const [dictLoading, setDictLoading] = useState(false);
  const [dictResult, setDictResult] = useState<DictionaryLookupResult | null>(null);
  const [dictLookupError, setDictLookupError] = useState('');

  // Undo / Redo history (per section, up to MAX_UNDO_STEPS)
  const historyMapRef = useRef<Record<string, SectionHistory>>({});
  const [historyTick, setHistoryTick] = useState(0);

  // Read-Aloud state
  const [readScope, setReadScope] = useState<ExtractionScope>('current');
  const [rangeStartId, setRangeStartId] = useState<string>(orderedSections[0]?.id ?? '');
  const [rangeEndId, setRangeEndId] = useState<string>(
    orderedSections[orderedSections.length - 1]?.id ?? ''
  );
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>('');
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [speechPitch, setSpeechPitch] = useState<number>(1.0);
  const [includeStageDirections, setIncludeStageDirections] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [activeSegmentIdx, setActiveSegmentIdx] = useState<number>(0);
  const [audioFallbackNotice, setAudioFallbackNotice] = useState<string>('');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const playbackCancelRef = useRef<boolean>(false);
  const fallbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!orderedSections.some((s) => s.id === activeSectionId)) {
      setActiveSectionId(orderedSections[0]?.id ?? '');
    }
  }, [orderedSections, activeSectionId]);

  useEffect(() => {
    setServerIssues([]);
    setDismissedIds([]);
    setProofError('');
    setProofNotice('');
  }, [activeSectionId]);

  // Populate Web Speech API voices
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      if (list.length > 0 && !selectedVoiceUri) {
        const english = list.find((v) => v.lang.startsWith('en')) ?? list[0];
        setSelectedVoiceUri(english.voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (fallbackTimerRef.current) {
        window.clearTimeout(fallbackTimerRef.current);
      }
    };
  }, [selectedVoiceUri]);

  const activeSection =
    orderedSections.find((s) => s.id === activeSectionId) ?? orderedSections[0] ?? null;

  const activeTrim = getTrimById(book.trimId);
  const totalBookPages = estimatePageCount(book.wordCount, activeTrim, book.mode);

  const getHistoryEntry = (sectionId: string): SectionHistory => {
    if (!historyMapRef.current[sectionId]) {
      historyMapRef.current[sectionId] = {
        past: [],
        future: [],
        lastTypingAt: 0,
        burstStartedAt: 0,
      };
    }
    return historyMapRef.current[sectionId];
  };

  const pushImmediateSnapshot = (sec: BookSection) => {
    const entry = getHistoryEntry(sec.id);
    const snap = toSnapshot(sec);
    const last = entry.past[entry.past.length - 1];
    if (!last || !snapshotsEqual(last, snap)) {
      entry.past.push(snap);
      if (entry.past.length > MAX_UNDO_STEPS) {
        entry.past.shift();
      }
    }
    entry.future = [];
    entry.lastTypingAt = 0;
    entry.burstStartedAt = 0;
    setHistoryTick((t) => t + 1);
  };

  const recordTypingSnapshot = (sec: BookSection) => {
    const entry = getHistoryEntry(sec.id);
    const now = Date.now();
    const isNewBurst =
      entry.lastTypingAt === 0 ||
      now - entry.lastTypingAt > 650 ||
      now - entry.burstStartedAt > 3500;

    if (isNewBurst) {
      const snap = toSnapshot(sec);
      const last = entry.past[entry.past.length - 1];
      if (!last || !snapshotsEqual(last, snap)) {
        entry.past.push(snap);
        if (entry.past.length > MAX_UNDO_STEPS) {
          entry.past.shift();
        }
      }
      entry.burstStartedAt = now;
    }
    entry.lastTypingAt = now;
    entry.future = [];
    setHistoryTick((t) => t + 1);
  };

  const activeHistory = useMemo(() => {
    void historyTick;
    if (!activeSection) return { canUndo: false, canRedo: false, undoCount: 0, redoCount: 0 };
    const entry = historyMapRef.current[activeSection.id];
    const undoCount = entry?.past.length ?? 0;
    const redoCount = entry?.future.length ?? 0;
    return {
      canUndo: undoCount > 0,
      canRedo: redoCount > 0,
      undoCount,
      redoCount,
    };
  }, [activeSection, historyTick]);

  const handleUndo = () => {
    if (!activeSection) return;
    const entry = getHistoryEntry(activeSection.id);
    const previous = entry.past.pop();
    if (!previous) return;

    entry.future.push(toSnapshot(activeSection));
    if (entry.future.length > MAX_UNDO_STEPS) {
      entry.future.shift();
    }
    entry.lastTypingAt = 0;
    entry.burstStartedAt = 0;

    onSaveSection({
      ...activeSection,
      title: previous.title,
      subtitle: previous.subtitle || undefined,
      content: previous.content,
      wordCount: countWords(previous.content),
      updatedAt: new Date().toISOString(),
    });
    setHistoryTick((t) => t + 1);
  };

  const handleRedo = () => {
    if (!activeSection) return;
    const entry = getHistoryEntry(activeSection.id);
    const next = entry.future.pop();
    if (!next) return;

    entry.past.push(toSnapshot(activeSection));
    if (entry.past.length > MAX_UNDO_STEPS) {
      entry.past.shift();
    }
    entry.lastTypingAt = 0;
    entry.burstStartedAt = 0;

    onSaveSection({
      ...activeSection,
      title: next.title,
      subtitle: next.subtitle || undefined,
      content: next.content,
      wordCount: countWords(next.content),
      updatedAt: new Date().toISOString(),
    });
    setHistoryTick((t) => t + 1);
  };

  // Local instant grammar & spelling issues (filtered against personal dictionary)
  const localIssues = useMemo(() => {
    if (!activeSection) return [];
    return runLocalProofread(activeSection.content, personalDictionary);
  }, [activeSection, personalDictionary]);

  const allIssues = useMemo(() => {
    const filteredServer = filterIssuesByPersonalDictionary(
      serverIssues,
      personalDictionary
    );
    const seen = new Set<string>();
    const merged: ProofreadIssue[] = [];
    for (const issue of [...localIssues, ...filteredServer]) {
      if (dismissedIds.includes(issue.id)) continue;
      const key = `${issue.category}:${issue.paragraphIndex}:${issue.original.trim().toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(issue);
    }
    return merged.sort((a, b) => a.paragraphIndex - b.paragraphIndex);
  }, [localIssues, serverIssues, dismissedIds, personalDictionary]);

  const lyricAnalysis = useMemo(() => {
    if (!activeSection || book.mode !== 'lyrics') return [];
    return parseLyricLines(activeSection.content);
  }, [activeSection, book.mode]);

  const playBlocks = useMemo(() => {
    if (!activeSection || book.mode !== 'play') return [];
    return parsePlayBlocks(activeSection.content);
  }, [activeSection, book.mode]);

  const speechQueue: SpeechSegment[] = useMemo(() => {
    const scopeSections = selectSectionsForExtraction(orderedSections, readScope, {
      currentSectionId: activeSection?.id ?? null,
      rangeStartId,
      rangeEndId,
    });
    return buildSpeechQueue(book, scopeSections, {
      includeHeadings: true,
      includeStageDirections,
    });
  }, [book, orderedSections, readScope, activeSection?.id, rangeStartId, rangeEndId, includeStageDirections]);

  const stopReadAloud = () => {
    playbackCancelRef.current = true;
    if (fallbackTimerRef.current) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setIsPaused(false);
    setAudioFallbackNotice('');
  };

  const speakSegmentAt = (idx: number) => {
    if (idx >= speechQueue.length) {
      stopReadAloud();
      setActiveSegmentIdx(0);
      return;
    }
    const seg = speechQueue[idx];
    setActiveSegmentIdx(idx);
    if (seg.sectionId !== activeSectionId) {
      setActiveSectionId(seg.sectionId);
    }

    const canSpeak =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined';

    if (!canSpeak) {
      setAudioFallbackNotice('Speech synthesis unavailable — advancing read-along highlight.');
      const durationMs = Math.max(1200, Math.min(5000, (seg.text.length * 45) / speechRate));
      fallbackTimerRef.current = window.setTimeout(() => {
        if (!playbackCancelRef.current) {
          speakSegmentAt(idx + 1);
        }
      }, durationMs);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(seg.text);
    const chosenVoice = voices.find((v) => v.voiceURI === selectedVoiceUri);
    if (chosenVoice) utterance.voice = chosenVoice;
    utterance.rate = speechRate;
    utterance.pitch =
      seg.role === 'character'
        ? Math.min(1.5, speechPitch + 0.1)
        : seg.role === 'stage'
          ? Math.max(0.7, speechPitch - 0.1)
          : speechPitch;

    let started = false;
    utterance.onstart = () => {
      started = true;
      setAudioFallbackNotice('');
    };
    utterance.onend = () => {
      if (!playbackCancelRef.current) {
        speakSegmentAt(idx + 1);
      }
    };
    utterance.onerror = () => {
      if (!playbackCancelRef.current) {
        setAudioFallbackNotice('Audio output device unavailable — advancing live read-along.');
        fallbackTimerRef.current = window.setTimeout(() => {
          if (!playbackCancelRef.current) {
            speakSegmentAt(idx + 1);
          }
        }, 1600);
      }
    };

    window.speechSynthesis.speak(utterance);

    fallbackTimerRef.current = window.setTimeout(() => {
      if (!started && !playbackCancelRef.current) {
        setAudioFallbackNotice('Browser voice engine silent — advancing live read-along highlight.');
        const durationMs = Math.max(1300, Math.min(4500, (seg.text.length * 40) / speechRate));
        fallbackTimerRef.current = window.setTimeout(() => {
          if (!playbackCancelRef.current) {
            speakSegmentAt(idx + 1);
          }
        }, durationMs);
      }
    }, 450);
  };

  const handlePlayReadAloud = () => {
    if (speechQueue.length === 0) return;
    if (isPaused && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.resume();
      setIsPaused(false);
      setIsPlaying(true);
      return;
    }
    playbackCancelRef.current = false;
    setIsPlaying(true);
    setIsPaused(false);
    speakSegmentAt(activeSegmentIdx < speechQueue.length ? activeSegmentIdx : 0);
  };

  const handlePauseReadAloud = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.pause();
    }
    if (fallbackTimerRef.current) {
      window.clearTimeout(fallbackTimerRef.current);
    }
    setIsPaused(true);
    setIsPlaying(false);
  };

  const handleRunDeepProofread = async () => {
    if (!activeSection || !activeSection.content.trim()) return;
    setProofLoading(true);
    setProofError('');
    setProofNotice('');
    try {
      const res = await fetch('/api/proofread', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: activeSection.content,
          mode: book.mode,
          personalDictionary,
        }),
      });
      const data = (await res.json()) as {
        issues?: ProofreadIssue[];
        warning?: string;
        chunksProcessed?: number;
        error?: string;
      };
      if (!res.ok) {
        setProofError(data.error || 'Grammar check service unavailable.');
      } else {
        setServerIssues(data.issues ?? []);
        if (data.warning) {
          setProofNotice(data.warning);
        } else if (data.chunksProcessed && data.chunksProcessed > 1) {
          setProofNotice(
            `Proofread ${activeSection.content.length.toLocaleString()} characters across ${data.chunksProcessed} passes.`
          );
        }
      }
    } catch {
      setProofError('Could not reach grammar checker service.');
    } finally {
      setProofLoading(false);
    }
  };

  const handleRunDictionaryCheck = async () => {
    if (!activeSection || !activeSection.content.trim()) return;
    setDictCheckLoading(true);
    setProofError('');
    setProofNotice('');
    try {
      const res = await fetch('/api/dictionary/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: activeSection.content,
          mode: book.mode,
          personalDictionary,
        }),
      });
      const data = (await res.json()) as { issues?: ProofreadIssue[]; error?: string };
      if (!res.ok) {
        setProofError(data.error || 'Dictionary spellcheck unavailable.');
      } else {
        setServerIssues(data.issues ?? []);
        setProofNotice(
          `English dictionary checked ${activeSection.content.length.toLocaleString()} characters.`
        );
      }
    } catch {
      setProofError('Could not reach English dictionary service.');
    } finally {
      setDictCheckLoading(false);
    }
  };

  const handleLookupDictionaryWord = async (wordToLookup: string) => {
    const cleaned = wordToLookup.trim();
    if (!cleaned) return;
    setDictQuery(cleaned);
    setDictLoading(true);
    setDictLookupError('');
    try {
      const res = await fetch(`/api/dictionary/define/${encodeURIComponent(cleaned)}`);
      const data = (await res.json()) as DictionaryLookupResult & { error?: string };
      if (!res.ok) {
        setDictLookupError(data.error || 'Dictionary lookup failed.');
        setDictResult(null);
      } else {
        setDictResult(data);
      }
    } catch {
      setDictLookupError('Could not reach free dictionary lookup.');
      setDictResult(null);
    } finally {
      setDictLoading(false);
    }
  };

  const handleApplyIssueFix = (issue: ProofreadIssue) => {
    if (!activeSection || !issue.suggestion || issue.suggestion === issue.original) return;
    pushImmediateSnapshot(activeSection);
    const nextContent = applyProofreadFix(activeSection.content, issue);
    onSaveSection({
      ...activeSection,
      content: nextContent,
      wordCount: countWords(nextContent),
      updatedAt: new Date().toISOString(),
    });
    setDismissedIds((prev) => [...prev, issue.id]);
  };

  const insertSnippet = (snippet: string) => {
    if (!activeSection) return;
    pushImmediateSnapshot(activeSection);
    const el = textareaRef.current;
    if (!el) {
      const next = `${activeSection.content}\n${snippet}`;
      onSaveSection({
        ...activeSection,
        content: next,
        wordCount: countWords(next),
        updatedAt: new Date().toISOString(),
      });
      return;
    }
    const start = el.selectionStart ?? activeSection.content.length;
    const end = el.selectionEnd ?? start;
    const nextContent =
      activeSection.content.slice(0, start) + snippet + activeSection.content.slice(end);
    onSaveSection({
      ...activeSection,
      content: nextContent,
      wordCount: countWords(nextContent),
      updatedAt: new Date().toISOString(),
    });
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const wrapSelection = (prefix: string, suffix: string, placeholder: string) => {
    if (!activeSection) return;
    if (editorView !== 'write') setEditorView('write');
    const el = textareaRef.current;
    if (!el) {
      insertSnippet(`${prefix}${placeholder}${suffix}`);
      return;
    }
    pushImmediateSnapshot(activeSection);
    const start = el.selectionStart ?? activeSection.content.length;
    const end = el.selectionEnd ?? start;
    const selected = activeSection.content.slice(start, end) || placeholder;
    const inserted = `${prefix}${selected}${suffix}`;
    const nextContent =
      activeSection.content.slice(0, start) + inserted + activeSection.content.slice(end);
    onSaveSection({
      ...activeSection,
      content: nextContent,
      wordCount: countWords(nextContent),
      updatedAt: new Date().toISOString(),
    });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  };

  const handleApplyIndent = (outdent: boolean) => {
    if (!activeSection) return;
    if (editorView !== 'write') setEditorView('write');
    pushImmediateSnapshot(activeSection);
    const el = textareaRef.current;
    const start = el?.selectionStart ?? activeSection.content.length;
    const end = el?.selectionEnd ?? start;
    const result = indentTextSelection(activeSection.content, start, end, outdent);
    onSaveSection({
      ...activeSection,
      content: result.content,
      wordCount: countWords(result.content),
      updatedAt: new Date().toISOString(),
    });
    if (el) {
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(result.selectionStart, result.selectionEnd);
      });
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      handleApplyIndent(e.shiftKey);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        handleRedo();
      } else {
        handleUndo();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedo();
    }
  };

  const handleSavePartLabel = (part: SectionPart, defaultLabel: string) => {
    const trimmed = partLabelDraft.trim();
    const nextPartLabels = {
      ...(book.partLabels ?? {}),
      [part]: trimmed && trimmed !== defaultLabel ? trimmed.slice(0, 80) : undefined,
    };
    onUpdateBookMeta({ partLabels: nextPartLabels });
    setEditingPart(null);
  };

  const handleSaveSectionRename = (sec: BookSection) => {
    const trimmed = sectionTitleDraft.trim();
    if (trimmed && trimmed !== sec.title) {
      if (sec.id === activeSection?.id) {
        pushImmediateSnapshot(sec);
      }
      onSaveSection({
        ...sec,
        title: trimmed.slice(0, 160),
        updatedAt: new Date().toISOString(),
      });
    }
    setEditingSectionId(null);
  };

  const currentSpokenSegment = isPlaying || isPaused ? speechQueue[activeSegmentIdx] : null;

  const defaultBodyLabel =
    book.mode === 'play'
      ? 'Acts & Scenes'
      : book.mode === 'lyrics'
        ? 'Tracks & Songs'
        : 'Chapters';

  const partGroups: Array<{
    part: SectionPart;
    defaultLabel: string;
    label: string;
    addLabel: string;
  }> = [
    {
      part: 'front',
      defaultLabel: 'Front Matter',
      label: book.partLabels?.front || 'Front Matter',
      addLabel: 'Add Front Page',
    },
    {
      part: 'body',
      defaultLabel: defaultBodyLabel,
      label: book.partLabels?.body || defaultBodyLabel,
      addLabel:
        book.mode === 'play'
          ? 'Add Scene'
          : book.mode === 'lyrics'
            ? 'Add Song'
            : 'Add Chapter',
    },
    {
      part: 'back',
      defaultLabel: 'Back Matter',
      label: book.partLabels?.back || 'Back Matter',
      addLabel: 'Add Back Page',
    },
  ];

  const activeGroupLabel =
    partGroups.find((g) => g.part === activeSection?.part)?.label ?? 'Section';

  const inspectorCardClass = palette.isDarkChrome
    ? 'bg-black/25 border-[#4D372B] text-[#F5ECE0]'
    : 'bg-white border-zinc-200 text-zinc-900';

  const inspectorInputClass = `${palette.chromeInputBg} ${palette.chromeBorder} ${palette.chromeText}`;

  const optionClass = palette.isDarkChrome
    ? 'bg-[#2B1D16] text-[#F5ECE0]'
    : 'bg-white text-zinc-900';

  const toolbarBtnClass = `p-1.5 rounded-md border transition-colors ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.toolbarText} ${palette.toolbarBtnHover}`;

  const toolbarChipBtnClass = `px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.toolbarText} ${palette.toolbarBtnHover}`;

  return (
    <div
      className={`min-h-screen lg:h-screen flex flex-col lg:overflow-hidden overflow-x-hidden ${palette.outerBg} ${palette.chromeText}`}
    >
      {/* Top Studio Bar */}
      <header
        className={`min-h-14 ${palette.headerBg} border-b ${palette.chromeBorder} px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3 shrink-0`}
      >
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              stopReadAloud();
              onBackToLibrary();
            }}
            aria-label="Back to bookshelf"
            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium ${palette.chromeText} ${palette.chromeHoverBg} rounded-md transition-colors whitespace-nowrap shrink-0`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Bookshelf</span>
          </button>

          <span className={`hidden sm:inline ${palette.chromeMuted}`} aria-hidden="true">
            /
          </span>

          <input
            type="text"
            aria-label="Manuscript title"
            value={book.title}
            onChange={(e) => onUpdateBookMeta({ title: e.target.value })}
            className={`font-display text-sm sm:text-base font-semibold ${palette.chromeText} bg-transparent border border-transparent hover:border-current/25 focus:border-current/50 rounded px-1.5 sm:px-2 py-1 min-w-0 max-w-[130px] sm:max-w-[230px] truncate focus:outline-none`}
          />

          <select
            aria-label="Writing mode"
            value={book.mode}
            onChange={(e) => {
              const nextMode = e.target.value as WritingMode;
              const nextTheme: BookThemeId =
                nextMode === 'play'
                  ? 'stage-script'
                  : nextMode === 'lyrics'
                    ? 'lyric-broadside'
                    : 'classic-serif';
              onUpdateBookMeta({ mode: nextMode, themeId: nextTheme });
            }}
            className={`hidden sm:block text-xs font-medium border rounded-md px-2 py-1 focus:outline-none ${inspectorInputClass}`}
          >
            <option value="prose" className={optionClass}>
              Book &amp; Prose
            </option>
            <option value="play" className={optionClass}>
              Playwriting
            </option>
            <option value="lyrics" className={optionClass}>
              Lyrical Writing
            </option>
          </select>
        </div>

        <div
          className={`hidden 2xl:flex items-center gap-2 text-xs ${palette.chromeMuted} tabular-nums whitespace-nowrap`}
        >
          <span>{book.wordCount.toLocaleString()} words</span>
          <span aria-hidden="true">·</span>
          <span>~{totalBookPages} pp</span>
          <span aria-hidden="true">·</span>
          <span>
            {activeTrim.publisher} {activeTrim.widthIn}"×{activeTrim.heightIn}"
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Contrast Theme Cycler */}
          <button
            type="button"
            onClick={onCycleStudioTheme}
            aria-label={`Workspace theme: ${palette.name}. Click to cycle theme.`}
            title={`Theme: ${palette.name} (click to switch contrast mix)`}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.chromeText} ${palette.toolbarBtnHover}`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{palette.name}</span>
          </button>

          <button
            type="button"
            onClick={onOpenImport}
            aria-label="Import document"
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.chromeText} ${palette.toolbarBtnHover}`}
          >
            <FileUp className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Import</span>
          </button>

          <button
            type="button"
            onClick={() => setInspectorTab('read-aloud')}
            aria-label="Read Aloud"
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              inspectorTab === 'read-aloud' || isPlaying
                ? `${palette.chromeActiveCard} ${palette.chromeActiveBorder} ${palette.chromeActiveText}`
                : `${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.chromeText} ${palette.toolbarBtnHover}`
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Read Aloud</span>
          </button>

          <button
            type="button"
            onClick={() => setInspectorTab('proofread')}
            aria-label="Proofread"
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              inspectorTab === 'proofread'
                ? `${palette.chromeActiveCard} ${palette.chromeActiveBorder} ${palette.chromeActiveText}`
                : `${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.chromeText} ${palette.toolbarBtnHover}`
            }`}
          >
            <SpellCheck className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              Proofread{allIssues.length > 0 ? ` (${allIssues.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenPrintExport('print', activeSection?.id ?? null)}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.chromeText} ${palette.toolbarBtnHover}`}
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Print</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenPrintExport('export', activeSection?.id ?? null)}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${palette.accentBg} ${palette.accentHoverBg} ${palette.accentText}`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Main 3-Pane Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* Left Binder */}
        <aside
          aria-label="Manuscript binder"
          className={`lg:col-span-3 xl:col-span-2 ${palette.chromeSurface} border-b lg:border-b-0 lg:border-r ${palette.chromeBorder} overflow-y-auto p-3 space-y-5 max-h-60 lg:max-h-none`}
        >
          {partGroups.map((group) => {
            const items = orderedSections.filter((s) => s.part === group.part);
            const isEditingGroup = editingPart === group.part;
            return (
              <div key={group.part} className="space-y-1.5">
                <div className="flex items-center justify-between gap-1 px-2">
                  {isEditingGroup ? (
                    <div className="flex items-center gap-1 flex-1 min-w-0">
                      <input
                        type="text"
                        aria-label={`Edit ${group.defaultLabel} header label`}
                        value={partLabelDraft}
                        onChange={(e) => setPartLabelDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSavePartLabel(group.part, group.defaultLabel);
                          } else if (e.key === 'Escape') {
                            setEditingPart(null);
                          }
                        }}
                        autoFocus
                        className={`min-w-0 flex-1 text-xs font-semibold px-1.5 py-0.5 rounded border ${inspectorInputClass} focus:outline-none`}
                      />
                      <button
                        type="button"
                        aria-label={`Save ${group.defaultLabel} header`}
                        onClick={() => handleSavePartLabel(group.part, group.defaultLabel)}
                        className={`p-1 rounded ${palette.chromeHoverBg} ${palette.chromeActiveText}`}
                      >
                        <Check className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel header rename"
                        onClick={() => setEditingPart(null)}
                        className={`p-1 rounded ${palette.chromeHoverBg} ${palette.chromeMuted}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span
                        className={`text-[11px] font-semibold tracking-wide uppercase truncate ${palette.chromeMuted}`}
                      >
                        {group.label}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPart(group.part);
                            setPartLabelDraft(group.label);
                          }}
                          aria-label={`Rename ${group.label} header`}
                          title={`Rename ${group.label} header`}
                          className={`p-1 ${palette.chromeMuted} ${palette.chromeHoverBg} rounded transition-colors`}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const createdId = onAddSection(group.part);
                            setActiveSectionId(createdId);
                          }}
                          aria-label={group.addLabel}
                          title={group.addLabel}
                          className={`p-1 ${palette.chromeMuted} ${palette.chromeHoverBg} rounded transition-colors`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {items.length === 0 ? (
                  <p className={`px-2 text-xs italic ${palette.chromeMuted}`}>None</p>
                ) : (
                  <ul className="space-y-1">
                    {items.map((sec, idx) => {
                      const active = sec.id === activeSection?.id;
                      const isRenaming = editingSectionId === sec.id;
                      return (
                        <li
                          key={sec.id}
                          className={`group rounded-lg border transition-colors ${
                            active
                              ? `${palette.chromeActiveCard} ${palette.chromeActiveBorder}`
                              : `border-transparent ${palette.chromeHoverBg}`
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 px-2.5 py-2">
                            {isRenaming ? (
                              <div className="flex items-center gap-1 flex-1 min-w-0">
                                <input
                                  type="text"
                                  aria-label={`Rename ${sec.title} title`}
                                  value={sectionTitleDraft}
                                  onChange={(e) => setSectionTitleDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveSectionRename(sec);
                                    } else if (e.key === 'Escape') {
                                      setEditingSectionId(null);
                                    }
                                  }}
                                  autoFocus
                                  className={`min-w-0 flex-1 text-xs font-medium px-1.5 py-0.5 rounded border ${inspectorInputClass} focus:outline-none`}
                                />
                                <button
                                  type="button"
                                  aria-label={`Save ${sec.title} rename`}
                                  onClick={() => handleSaveSectionRename(sec)}
                                  className={`p-1 rounded ${palette.chromeActiveText}`}
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setActiveSectionId(sec.id)}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div
                                    className={`text-xs font-medium truncate ${
                                      active ? palette.chromeActiveText : palette.chromeText
                                    }`}
                                  >
                                    {sec.title}
                                  </div>
                                  <div
                                    className={`text-[11px] tabular-nums truncate ${palette.chromeMuted}`}
                                  >
                                    {sec.wordCount} words
                                    {sec.subtitle ? ` · ${sec.subtitle}` : ''}
                                  </div>
                                </button>

                                <div className="flex items-center gap-0.5 opacity-80 lg:opacity-0 lg:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingSectionId(sec.id);
                                      setSectionTitleDraft(sec.title);
                                    }}
                                    aria-label={`Rename ${sec.title}`}
                                    title="Rename heading"
                                    className={`p-1 ${palette.chromeMuted} hover:opacity-100 rounded`}
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => onMoveSection(sec.id, 'up')}
                                    aria-label={`Move ${sec.title} up`}
                                    className={`p-1 ${palette.chromeMuted} disabled:opacity-30 rounded`}
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === items.length - 1}
                                    onClick={() => onMoveSection(sec.id, 'down')}
                                    aria-label={`Move ${sec.title} down`}
                                    className={`p-1 ${palette.chromeMuted} disabled:opacity-30 rounded`}
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDuplicateSection(sec.id)}
                                    aria-label={`Duplicate ${sec.title}`}
                                    className={`p-1 ${palette.chromeMuted} rounded`}
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                  {orderedSections.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => onDeleteSection(sec.id)}
                                      aria-label={`Delete ${sec.title}`}
                                      className={`p-1 ${palette.chromeMuted} hover:text-rose-400 rounded`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </aside>

        {/* Center Manuscript Desk & Contrasting Cream Sheet */}
        <main
          className={`lg:col-span-6 xl:col-span-7 flex flex-col min-h-[540px] lg:min-h-0 ${palette.canvasDeskBg} lg:overflow-hidden`}
        >
          {activeSection ? (
            <>
              {/* Formatting, Undo/Redo, Indent & Mode Toolbar */}
              <div
                className={`px-4 sm:px-6 py-2.5 border-b ${palette.toolbarBorder} ${palette.toolbarBg} flex flex-wrap items-center justify-between gap-2.5`}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Undo / Redo */}
                  <div
                    className={`inline-flex items-center gap-1 pr-2 mr-1 border-r ${palette.toolbarBorder}`}
                  >
                    <button
                      type="button"
                      disabled={!activeHistory.canUndo}
                      onClick={handleUndo}
                      aria-label="Undo"
                      title={
                        activeHistory.canUndo
                          ? `Undo (${activeHistory.undoCount} step${activeHistory.undoCount === 1 ? '' : 's'} available, Ctrl+Z)`
                          : 'Nothing to undo'
                      }
                      className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border transition-colors disabled:opacity-40 whitespace-nowrap ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.toolbarText} ${palette.toolbarBtnHover}`}
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      disabled={!activeHistory.canRedo}
                      onClick={handleRedo}
                      aria-label="Redo"
                      title={
                        activeHistory.canRedo
                          ? `Redo (${activeHistory.redoCount} available, Ctrl+Shift+Z)`
                          : 'Nothing to redo'
                      }
                      className={`p-1.5 rounded-md border transition-colors disabled:opacity-40 ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.toolbarText} ${palette.toolbarBtnHover}`}
                    >
                      <Redo2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Bold / Italic / Underline + Tab Indent / Outdent */}
                  <div
                    className={`inline-flex items-center gap-1 pr-2 mr-1 border-r ${palette.toolbarBorder}`}
                  >
                    <button
                      type="button"
                      onClick={() => wrapSelection('**', '**', 'bold text')}
                      aria-label="Bold"
                      title="Bold (**text**)"
                      className={toolbarBtnClass}
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => wrapSelection('*', '*', 'italic text')}
                      aria-label="Italic"
                      title="Italic (*text*)"
                      className={toolbarBtnClass}
                    >
                      <Italic className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => wrapSelection('__', '__', 'underlined text')}
                      aria-label="Underline"
                      title="Underline (__text__)"
                      className={toolbarBtnClass}
                    >
                      <Underline className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyIndent(false)}
                      aria-label="Indent tab"
                      title="Indent line or insert Tab (Tab)"
                      className={toolbarBtnClass}
                    >
                      <IndentIncrease className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyIndent(true)}
                      aria-label="Outdent"
                      title="Remove leading indent (Shift+Tab)"
                      className={toolbarBtnClass}
                    >
                      <IndentDecrease className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {book.mode === 'prose' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (editorView !== 'write') setEditorView('write');
                          insertSnippet('\n\n## Subheading\n\n');
                        }}
                        aria-label="Subheading"
                        title="Insert Subheading"
                        className={toolbarBtnClass}
                      >
                        <Heading2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editorView !== 'write') setEditorView('write');
                          insertSnippet('\n\n> Quoted passage\n\n');
                        }}
                        aria-label="Blockquote"
                        title="Insert Blockquote"
                        className={toolbarBtnClass}
                      >
                        <Quote className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editorView !== 'write') setEditorView('write');
                          insertSnippet('\n- First item\n- Second item\n');
                        }}
                        aria-label="Bullet list"
                        title="Insert Bullet List"
                        className={toolbarBtnClass}
                      >
                        <List className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editorView !== 'write') setEditorView('write');
                          insertSnippet('\n1. First item\n2. Second item\n');
                        }}
                        aria-label="Numbered list"
                        title="Insert Numbered List"
                        className={toolbarBtnClass}
                      >
                        <ListOrdered className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editorView !== 'write') setEditorView('write');
                          insertSnippet(
                            '\n\n| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| Value A | Value B | Value C |\n\n'
                          );
                        }}
                        aria-label="Insert table"
                        title="Insert Table"
                        className={`inline-flex items-center gap-1 p-1.5 2xl:px-2 2xl:py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.toolbarText} ${palette.toolbarBtnHover}`}
                      >
                        <Table2 className="w-3.5 h-3.5" />
                        <span className="hidden 2xl:inline">Table</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editorView !== 'write') setEditorView('write');
                          insertSnippet('\n\n[Figure: Caption or illustration note]\n\n');
                        }}
                        aria-label="Insert figure"
                        title="Insert Simplified Figure Marker"
                        className={`inline-flex items-center gap-1 p-1.5 2xl:px-2 2xl:py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.toolbarText} ${palette.toolbarBtnHover}`}
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span className="hidden 2xl:inline">Figure</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => insertSnippet('\n\n* * *\n\n')}
                        className={toolbarChipBtnClass}
                      >
                        + Scene Break
                      </button>
                      <button
                        type="button"
                        onClick={() => insertSnippet('—')}
                        className={toolbarChipBtnClass}
                      >
                        + Em Dash
                      </button>
                    </>
                  )}

                  {book.mode === 'play' && (
                    <>
                      <button
                        type="button"
                        onClick={() => insertSnippet('\n\nINT. LOCATION - DAY\n\n')}
                        className={toolbarChipBtnClass}
                      >
                        + Scene Heading
                      </button>
                      <button
                        type="button"
                        onClick={() => insertSnippet('\n\nCHARACTER\nDialogue line here.\n')}
                        className={toolbarChipBtnClass}
                      >
                        + Character &amp; Dialogue
                      </button>
                      <button
                        type="button"
                        onClick={() => insertSnippet('\n(beat)\n')}
                        className={toolbarChipBtnClass}
                      >
                        + Parenthetical
                      </button>
                      <button
                        type="button"
                        onClick={() => insertSnippet('\n\nBLACKOUT.\n')}
                        className={toolbarChipBtnClass}
                      >
                        + Transition
                      </button>
                    </>
                  )}

                  {book.mode === 'lyrics' && (
                    <>
                      {['[Verse 1]', '[Pre-Chorus]', '[Chorus]', '[Bridge]', '[Outro]'].map(
                        (tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => insertSnippet(`\n\n${tag}\n`)}
                            className={toolbarChipBtnClass}
                          >
                            + {tag}
                          </button>
                        )
                      )}
                    </>
                  )}
                </div>

                {/* Write vs Formatted View Switch */}
                <div
                  className={`inline-flex items-center gap-1 p-0.5 rounded-md border ${palette.toolbarBorder} ${palette.chromeInputBg}`}
                >
                  <button
                    type="button"
                    onClick={() => setEditorView('write')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      editorView === 'write'
                        ? `${palette.accentBg} ${palette.accentText}`
                        : `${palette.chromeMuted}`
                    }`}
                  >
                    Write
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorView('formatted')}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      editorView === 'formatted'
                        ? `${palette.accentBg} ${palette.accentText}`
                        : `${palette.chromeMuted}`
                    }`}
                  >
                    {book.mode === 'lyrics'
                      ? 'Syllables & Rhymes'
                      : book.mode === 'play'
                        ? 'Formatted Script'
                        : 'Reading View'}
                  </button>
                </div>
              </div>

              {/* Active Read-Aloud Banner */}
              {currentSpokenSegment && (
                <div
                  className={`px-6 py-2 border-b ${palette.chromeBorder} ${palette.chromeActiveCard} flex items-center justify-between gap-4 text-xs`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Volume2 className={`w-3.5 h-3.5 shrink-0 ${palette.chromeActiveText}`} />
                    <span className={`font-medium whitespace-nowrap ${palette.chromeActiveText}`}>
                      Reading ({activeSegmentIdx + 1}/{speechQueue.length}):
                    </span>
                    <span className={`truncate ${palette.chromeText}`}>
                      {currentSpokenSegment.text}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={stopReadAloud}
                    className={`font-medium whitespace-nowrap ${palette.chromeActiveText}`}
                  >
                    Stop
                  </button>
                </div>
              )}

              {/* Desk Desk Surround + Cream Writing Paper Sheet */}
              <div className="flex-1 overflow-y-auto px-3 sm:px-8 py-6">
                <div
                  className={`max-w-3xl mx-auto rounded-xl border shadow-xl px-6 sm:px-12 py-8 min-h-[600px] ${palette.sheetBg} ${palette.sheetBorder} ${palette.sheetText}`}
                >
                  <div className="space-y-6">
                    {/* Labeled Section / Chapter Heading */}
                    <div className="text-center space-y-2 pb-4 border-b border-black/10">
                      <label
                        htmlFor="section-heading-input"
                        className={`block text-[11px] font-semibold uppercase tracking-[0.14em] ${palette.sheetMuted}`}
                      >
                        {activeGroupLabel} Heading
                      </label>
                      <input
                        id="section-heading-input"
                        type="text"
                        aria-label="Section title"
                        value={activeSection.title}
                        onChange={(e) => {
                          recordTypingSnapshot(activeSection);
                          onSaveSection({
                            ...activeSection,
                            title: e.target.value,
                            updatedAt: new Date().toISOString(),
                          });
                        }}
                        className={`w-full text-center font-display text-2xl sm:text-3xl font-semibold ${palette.sheetText} bg-transparent border border-transparent hover:border-black/15 focus:border-black/30 focus:bg-black/[0.02] focus:outline-none rounded-md px-2 py-1`}
                      />
                      <input
                        type="text"
                        aria-label="Section subtitle"
                        value={activeSection.subtitle ?? ''}
                        placeholder="Add chapter subtitle or scene note..."
                        onChange={(e) => {
                          recordTypingSnapshot(activeSection);
                          onSaveSection({
                            ...activeSection,
                            subtitle: e.target.value,
                            updatedAt: new Date().toISOString(),
                          });
                        }}
                        className={`w-full text-center text-sm italic ${palette.sheetMuted} bg-transparent border border-transparent hover:border-black/10 focus:border-black/25 focus:outline-none rounded-md px-2 py-0.5`}
                      />

                      {book.mode === 'lyrics' && (
                        <div className="flex items-center justify-center gap-3 pt-2">
                          <input
                            type="text"
                            aria-label="Tempo BPM"
                            value={activeSection.tempo ?? ''}
                            placeholder="Tempo (e.g. 96 BPM)"
                            onChange={(e) =>
                              onSaveSection({
                                ...activeSection,
                                tempo: e.target.value,
                                updatedAt: new Date().toISOString(),
                              })
                            }
                            className={`w-36 text-center text-xs font-mono-script border border-black/15 bg-white/60 rounded-md px-2 py-1 ${palette.sheetText}`}
                          />
                          <input
                            type="text"
                            aria-label="Key signature"
                            value={activeSection.keySignature ?? ''}
                            placeholder="Key (e.g. D Minor)"
                            onChange={(e) =>
                              onSaveSection({
                                ...activeSection,
                                keySignature: e.target.value,
                                updatedAt: new Date().toISOString(),
                              })
                            }
                            className={`w-36 text-center text-xs font-mono-script border border-black/15 bg-white/60 rounded-md px-2 py-1 ${palette.sheetText}`}
                          />
                        </div>
                      )}
                    </div>

                    {/* Editor or Formatted View */}
                    {editorView === 'write' ? (
                      <textarea
                        ref={textareaRef}
                        aria-label="Manuscript editor"
                        value={activeSection.content}
                        onKeyDown={handleTextareaKeyDown}
                        onChange={(e) => {
                          const val = e.target.value;
                          recordTypingSnapshot(activeSection);
                          onSaveSection({
                            ...activeSection,
                            content: val,
                            wordCount: countWords(val),
                            updatedAt: new Date().toISOString(),
                          });
                        }}
                        placeholder={
                          book.mode === 'play'
                            ? 'INT. STAGE - NIGHT\n\nCHARACTER\n(quietly)\nWrite dialogue or stage directions... (Press Tab to indent)'
                            : book.mode === 'lyrics'
                              ? '[Verse 1]\nWrite your first line here... (Press Tab to indent)'
                              : 'Begin writing your chapter here... (Press Tab to indent a paragraph)'
                        }
                        rows={22}
                        className={`w-full min-h-[480px] resize-none bg-transparent focus:outline-none [tab-size:4] ${palette.sheetText} ${
                          book.mode === 'play'
                            ? 'font-mono-script text-[14px] leading-relaxed'
                            : book.mode === 'lyrics'
                              ? 'font-sans-ui text-[15px] leading-7'
                              : 'font-display text-[17px] leading-[1.78]'
                        }`}
                      />
                    ) : book.mode === 'play' ? (
                      <div className="font-mono-script text-sm leading-relaxed space-y-2 pb-12">
                        {playBlocks.map((b) => {
                          const isSpoken =
                            currentSpokenSegment?.sectionId === activeSection.id &&
                            currentSpokenSegment?.paragraphIndex === b.index;
                          return (
                            <div
                              key={b.index}
                              className={`rounded px-2 py-0.5 transition-colors ${
                                isSpoken ? 'bg-[#1D4ED8]/10 ring-1 ring-[#1D4ED8]/30' : ''
                              } ${
                                b.type === 'scene'
                                  ? 'font-bold uppercase pt-3'
                                  : b.type === 'character'
                                    ? 'pl-[34%] font-bold pt-2'
                                    : b.type === 'parenthetical'
                                      ? `pl-[25%] italic ${palette.sheetMuted}`
                                      : b.type === 'dialogue'
                                        ? 'pl-[16%] pr-[12%]'
                                        : b.type === 'transition'
                                          ? 'text-right font-bold pt-2'
                                          : palette.sheetText
                              }`}
                            >
                              {b.text}
                            </div>
                          );
                        })}
                      </div>
                    ) : book.mode === 'lyrics' ? (
                      <div className="space-y-1.5 pb-12">
                        {lyricAnalysis.map((line) => {
                          const isSpoken =
                            currentSpokenSegment?.sectionId === activeSection.id &&
                            currentSpokenSegment?.paragraphIndex === line.index;
                          if (line.isBlank) {
                            return <div key={line.index} className="h-4" />;
                          }
                          if (line.isSectionHeader) {
                            return (
                              <div
                                key={line.index}
                                className="text-xs font-semibold tracking-wide text-[#1D4ED8] pt-3 pb-1"
                              >
                                {line.raw}
                              </div>
                            );
                          }
                          return (
                            <div
                              key={line.index}
                              className={`flex items-center justify-between gap-4 px-2 py-1 rounded transition-colors ${
                                isSpoken ? 'bg-[#1D4ED8]/10' : 'hover:bg-black/[0.03]'
                              }`}
                            >
                              <span className={`text-[15px] whitespace-pre-wrap ${palette.sheetText}`}>
                                {line.raw}
                              </span>
                              <span
                                className={`text-xs font-mono-script tabular-nums shrink-0 ${palette.sheetMuted}`}
                              >
                                {line.syllables} syl
                                {line.rhymeGroup ? ` · [${line.rhymeGroup}]` : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="font-display text-[17px] leading-[1.8] pb-12">
                        <RichProsePreview
                          content={activeSection.content}
                          sectionId={activeSection.id}
                          activeSectionId={currentSpokenSegment?.sectionId}
                          spokenParagraphIndex={currentSpokenSegment?.paragraphIndex ?? null}
                          paragraphStyle="spaced"
                          textAlign="left"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom Section Footer */}
              <div
                className={`px-6 py-2 ${palette.toolbarBg} border-t ${palette.toolbarBorder} flex items-center justify-between text-xs ${palette.chromeMuted} tabular-nums`}
              >
                <span>
                  {activeSection.wordCount.toLocaleString()} words ·{' '}
                  {estimateReadingMinutes(activeSection.wordCount)} min read
                </span>
                <span>
                  {activeSection.content.length.toLocaleString()} / 200,000 chars
                </span>
              </div>
            </>
          ) : (
            <div className={`flex-1 flex items-center justify-center p-8 text-sm ${palette.chromeMuted}`}>
              Select or add a section from the binder to begin writing.
            </div>
          )}
        </main>

        {/* Right Inspector Drawer */}
        <aside
          aria-label="Writing tools inspector"
          className={`lg:col-span-3 ${palette.chromeSurface} border-t lg:border-t-0 lg:border-l ${palette.chromeBorder} flex flex-col min-h-0 overflow-hidden`}
        >
          {/* Inspector Tabs */}
          <div className={`grid grid-cols-3 border-b ${palette.chromeBorder} ${palette.headerBg}`}>
            {(
              [
                { id: 'proofread', label: 'Proofread', icon: SpellCheck },
                { id: 'read-aloud', label: 'Read Aloud', icon: Volume2 },
                { id: 'notes', label: 'Notes & Trim', icon: FileText },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                    active
                      ? `${palette.chromeActiveBorder} ${palette.chromeActiveText}`
                      : `border-transparent ${palette.chromeMuted}`
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* PROOFREAD & DICTIONARY TAB */}
            {inspectorTab === 'proofread' && (
              <div className="space-y-4">
                <div>
                  <h3 className={`text-sm font-semibold ${palette.chromeText}`}>
                    Grammar, Spelling &amp; Dictionary
                  </h3>
                  <p className={`text-xs mt-0.5 leading-relaxed ${palette.chromeMuted}`}>
                    Supports up to 200,000 characters per check using our English dictionary and grammar engine—no text generation.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    disabled={proofLoading || !activeSection?.content.trim()}
                    onClick={handleRunDeepProofread}
                    className={`w-full py-2 px-3 text-xs font-medium disabled:opacity-50 rounded-lg transition-colors ${palette.accentBg} ${palette.accentHoverBg} ${palette.accentText}`}
                  >
                    {proofLoading
                      ? 'Checking Grammar & Dictionary...'
                      : 'Run Full Grammar & Dictionary Check'}
                  </button>

                  <button
                    type="button"
                    disabled={dictCheckLoading || !activeSection?.content.trim()}
                    onClick={handleRunDictionaryCheck}
                    className={`w-full py-1.5 px-3 text-xs font-medium border disabled:opacity-50 rounded-lg transition-colors ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.chromeText} ${palette.toolbarBtnHover}`}
                  >
                    {dictCheckLoading
                      ? 'Checking English Dictionary...'
                      : 'Quick English Dictionary Spellcheck'}
                  </button>
                </div>

                {proofError && (
                  <div
                    role="alert"
                    className="p-2.5 text-xs text-amber-950 bg-amber-100 border border-amber-300 rounded-lg"
                  >
                    {proofError}
                  </div>
                )}

                {proofNotice && (
                  <div
                    role="status"
                    className={`p-2.5 text-xs rounded-lg border ${inspectorCardClass}`}
                  >
                    {proofNotice}
                  </div>
                )}

                {/* Detected Issues */}
                <div className="space-y-2.5">
                  <div className={`flex items-center justify-between text-xs ${palette.chromeMuted}`}>
                    <span>Detected Issues</span>
                    <span className="tabular-nums font-medium">{allIssues.length}</span>
                  </div>

                  {allIssues.length === 0 ? (
                    <div className={`p-3.5 rounded-lg border text-xs text-center ${inspectorCardClass}`}>
                      No spelling or grammar issues spotted in this section.
                    </div>
                  ) : (
                    allIssues.map((issue) => (
                      <div
                        key={issue.id}
                        className={`p-3 rounded-lg border space-y-2 ${inspectorCardClass}`}
                      >
                        <div className={`flex items-center justify-between text-[11px] ${palette.chromeMuted}`}>
                          <span className={`capitalize font-medium ${palette.chromeText}`}>
                            {issue.category}
                            {issue.source === 'dictionary' ? ' · Dictionary' : ''}
                          </span>
                          <span>Line {issue.paragraphIndex + 1}</span>
                        </div>
                        <div className="text-xs space-y-1">
                          <div
                            className={`line-through ${
                              palette.isDarkChrome ? 'text-rose-300' : 'text-rose-700'
                            }`}
                          >
                            {issue.original}
                          </div>
                          {issue.suggestion && issue.suggestion !== issue.original && (
                            <div
                              className={`font-medium ${
                                palette.isDarkChrome ? 'text-emerald-300' : 'text-emerald-800'
                              }`}
                            >
                              {issue.suggestion}
                            </div>
                          )}
                        </div>
                        <p className={`text-xs leading-snug ${palette.chromeMuted}`}>
                          {issue.explanation}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {issue.suggestion && issue.suggestion !== issue.original && (
                            <button
                              type="button"
                              onClick={() => handleApplyIssueFix(issue)}
                              className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${palette.accentBg} ${palette.accentHoverBg} ${palette.accentText}`}
                            >
                              Apply Fix
                            </button>
                          )}
                          {issue.category === 'spelling' && !issue.original.includes(' ') && (
                            <button
                              type="button"
                              onClick={() => onAddDictionaryWord(issue.original)}
                              className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.chromeText} ${palette.toolbarBtnHover}`}
                            >
                              Add to Dictionary
                            </button>
                          )}
                          {!issue.original.includes(' ') && (
                            <button
                              type="button"
                              onClick={() => handleLookupDictionaryWord(issue.original)}
                              className={`px-1.5 py-0.5 text-[11px] font-medium rounded ${palette.chromeMuted} ${palette.chromeHoverBg}`}
                            >
                              Define
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setDismissedIds((prev) => [...prev, issue.id])
                            }
                            className={`px-1.5 py-0.5 text-[11px] font-medium rounded ${palette.chromeMuted} ${palette.chromeHoverBg}`}
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Free English Dictionary Lookup */}
                <div className={`pt-3 border-t ${palette.chromeBorder} space-y-2.5`}>
                  <div className="flex items-center gap-1.5">
                    <BookOpen className={`w-3.5 h-3.5 ${palette.chromeActiveText}`} />
                    <h4 className={`text-xs font-semibold ${palette.chromeText}`}>
                      English Dictionary Lookup
                    </h4>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleLookupDictionaryWord(dictQuery);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      aria-label="Dictionary word lookup"
                      value={dictQuery}
                      onChange={(e) => setDictQuery(e.target.value)}
                      placeholder="Look up spelling or meaning..."
                      className={`min-w-0 flex-1 px-2.5 py-1.5 text-xs rounded-md border ${inspectorInputClass} focus:outline-none`}
                    />
                    <button
                      type="submit"
                      disabled={dictLoading || !dictQuery.trim()}
                      aria-label="Look up word"
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors disabled:opacity-50 ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.chromeText} ${palette.toolbarBtnHover}`}
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Define</span>
                    </button>
                  </form>

                  {dictLookupError && (
                    <p className="text-xs text-rose-400">{dictLookupError}</p>
                  )}

                  {dictResult && (
                    <div className={`p-3 rounded-lg border space-y-2 ${inspectorCardClass}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-semibold">{dictResult.word}</span>
                          {dictResult.phonetic && (
                            <span className={`ml-2 text-xs ${palette.chromeMuted}`}>
                              {dictResult.phonetic}
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-[11px] font-medium ${
                            dictResult.validInEnglishDictionary
                              ? palette.isDarkChrome
                                ? 'text-emerald-300'
                                : 'text-emerald-700'
                              : palette.isDarkChrome
                                ? 'text-amber-300'
                                : 'text-amber-700'
                          }`}
                        >
                          {dictResult.validInEnglishDictionary ? 'Valid EN' : 'Not in EN'}
                        </span>
                      </div>

                      {dictResult.definitions.length > 0 ? (
                        <ul className="space-y-1.5 text-xs">
                          {dictResult.definitions.map((d, i) => (
                            <li key={i} className="leading-snug">
                              <span className={`italic mr-1 ${palette.chromeMuted}`}>
                                ({d.partOfSpeech})
                              </span>
                              <span>{d.definition}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className={`text-xs ${palette.chromeMuted}`}>
                          {dictResult.suggestions.length > 0
                            ? `Closest English words: ${dictResult.suggestions.join(', ')}`
                            : 'No definition found in the English dictionary.'}
                        </p>
                      )}

                      {!dictResult.validInEnglishDictionary && (
                        <button
                          type="button"
                          onClick={() => onAddDictionaryWord(dictResult.word)}
                          className={`px-2 py-1 text-xs font-medium rounded border ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.chromeText}`}
                        >
                          Add "{dictResult.word}" to Personal Dictionary
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Personal Author Dictionary */}
                <div className={`pt-3 border-t ${palette.chromeBorder} space-y-2.5`}>
                  <div className="flex items-center justify-between">
                    <h4 className={`text-xs font-semibold ${palette.chromeText}`}>
                      Personal Dictionary
                    </h4>
                    <span className={`text-[11px] tabular-nums ${palette.chromeMuted}`}>
                      {personalDictionary.length} words
                    </span>
                  </div>
                  <p className={`text-[11px] leading-snug ${palette.chromeMuted}`}>
                    Character names, coined terms, and custom spellings saved here will never be flagged.
                  </p>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!customWordInput.trim()) return;
                      onAddDictionaryWord(customWordInput);
                      setCustomWordInput('');
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      aria-label="Add custom dictionary word"
                      value={customWordInput}
                      onChange={(e) => setCustomWordInput(e.target.value)}
                      placeholder="Add name or term..."
                      className={`min-w-0 flex-1 px-2.5 py-1.5 text-xs rounded-md border ${inspectorInputClass} focus:outline-none`}
                    />
                    <button
                      type="submit"
                      disabled={!customWordInput.trim()}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md disabled:opacity-40 transition-colors ${palette.accentBg} ${palette.accentHoverBg} ${palette.accentText}`}
                    >
                      Add
                    </button>
                  </form>

                  {personalDictionary.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {personalDictionary.map((word) => (
                        <button
                          key={word}
                          type="button"
                          onClick={() => onRemoveDictionaryWord(word)}
                          aria-label={`Remove ${word} from personal dictionary`}
                          title="Click to remove from personal dictionary"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded border transition-colors ${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.chromeText} ${palette.toolbarBtnHover}`}
                        >
                          <span>{word}</span>
                          <X className="w-3 h-3 opacity-70" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* READ ALOUD TAB */}
            {inspectorTab === 'read-aloud' && (
              <div className="space-y-4">
                <div>
                  <h3 className={`text-sm font-semibold ${palette.chromeText}`}>
                    Read-Aloud Narration
                  </h3>
                  <p className={`text-xs mt-0.5 leading-relaxed ${palette.chromeMuted}`}>
                    Listen to a single section, a chapter range, or your entire manuscript read aloud with live line highlighting.
                  </p>
                </div>

                {/* Scope */}
                <div className="space-y-2">
                  <label className={`block text-xs font-medium ${palette.chromeText}`}>
                    Read-Aloud Scope
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'current', label: 'Section' },
                        { id: 'range', label: 'Range' },
                        { id: 'entire', label: 'Entire Book' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          stopReadAloud();
                          setReadScope(opt.id);
                          setActiveSegmentIdx(0);
                        }}
                        className={`py-1.5 text-xs font-medium rounded-md border transition-colors ${
                          readScope === opt.id
                            ? `${palette.chromeActiveCard} ${palette.chromeActiveBorder} ${palette.chromeActiveText}`
                            : `${palette.toolbarBtnBg} ${palette.toolbarBtnBorder} ${palette.chromeText}`
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {readScope === 'range' && orderedSections.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <select
                        aria-label="Read aloud start section"
                        value={rangeStartId}
                        onChange={(e) => {
                          stopReadAloud();
                          setRangeStartId(e.target.value);
                        }}
                        className={`px-2 py-1.5 text-xs border rounded ${inspectorInputClass}`}
                      >
                        {orderedSections.map((s) => (
                          <option key={s.id} value={s.id} className={optionClass}>
                            {s.title}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Read aloud end section"
                        value={rangeEndId}
                        onChange={(e) => {
                          stopReadAloud();
                          setRangeEndId(e.target.value);
                        }}
                        className={`px-2 py-1.5 text-xs border rounded ${inspectorInputClass}`}
                      >
                        {orderedSections.map((s) => (
                          <option key={s.id} value={s.id} className={optionClass}>
                            {s.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Controls */}
                <div className={`p-3.5 rounded-lg border space-y-3 ${inspectorCardClass}`}>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const prev = Math.max(0, activeSegmentIdx - 1);
                        setActiveSegmentIdx(prev);
                        if (isPlaying) speakSegmentAt(prev);
                      }}
                      aria-label="Previous paragraph"
                      className={`p-2 rounded-md ${palette.chromeMuted} ${palette.chromeHoverBg}`}
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>

                    {isPlaying ? (
                      <button
                        type="button"
                        onClick={handlePauseReadAloud}
                        aria-label="Pause read aloud"
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-lg ${palette.accentBg} ${palette.accentHoverBg} ${palette.accentText}`}
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handlePlayReadAloud}
                        aria-label="Play read aloud"
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-lg ${palette.accentBg} ${palette.accentHoverBg} ${palette.accentText}`}
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{isPaused ? 'Resume' : 'Listen Now'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={stopReadAloud}
                      aria-label="Stop read aloud"
                      className={`p-2 rounded-md ${palette.chromeMuted} ${palette.chromeHoverBg}`}
                    >
                      <Square className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.min(speechQueue.length - 1, activeSegmentIdx + 1);
                        setActiveSegmentIdx(next);
                        if (isPlaying) speakSegmentAt(next);
                      }}
                      aria-label="Next paragraph"
                      className={`p-2 rounded-md ${palette.chromeMuted} ${palette.chromeHoverBg}`}
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>

                  <div className={`flex items-center justify-between text-[11px] tabular-nums ${palette.chromeMuted}`}>
                    <span>
                      Segment {speechQueue.length === 0 ? 0 : activeSegmentIdx + 1} of{' '}
                      {speechQueue.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        stopReadAloud();
                        setActiveSegmentIdx(0);
                      }}
                      className={`inline-flex items-center gap-1 ${palette.chromeMuted}`}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restart</span>
                    </button>
                  </div>

                  {audioFallbackNotice && (
                    <p className={`text-[11px] rounded p-2 border ${palette.chromeBorder} ${palette.chromeMuted}`}>
                      {audioFallbackNotice}
                    </p>
                  )}
                </div>

                {/* Voice & Speed */}
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="voice-select"
                      className={`block text-xs font-medium mb-1 ${palette.chromeText}`}
                    >
                      Narrator Voice
                    </label>
                    <select
                      id="voice-select"
                      value={selectedVoiceUri}
                      onChange={(e) => setSelectedVoiceUri(e.target.value)}
                      className={`w-full px-2.5 py-1.5 text-xs border rounded-md ${inspectorInputClass}`}
                    >
                      {voices.length === 0 ? (
                        <option value="" className={optionClass}>
                          System Default Narrator
                        </option>
                      ) : (
                        voices.map((v) => (
                          <option key={v.voiceURI} value={v.voiceURI} className={optionClass}>
                            {v.name} ({v.lang})
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <div className={`flex justify-between text-xs mb-1 ${palette.chromeText}`}>
                      <span>Reading Speed</span>
                      <span className="font-mono-script tabular-nums">{speechRate.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Reading speed"
                      min={0.75}
                      max={1.75}
                      step={0.05}
                      value={speechRate}
                      onChange={(e) => setSpeechRate(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className={`flex justify-between text-xs mb-1 ${palette.chromeText}`}>
                      <span>Voice Pitch</span>
                      <span className="font-mono-script tabular-nums">{speechPitch.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Voice pitch"
                      min={0.8}
                      max={1.2}
                      step={0.05}
                      value={speechPitch}
                      onChange={(e) => setSpeechPitch(Number(e.target.value))}
                      className="w-full"
                    />
                  </div>

                  {book.mode === 'play' && (
                    <label className={`flex items-center gap-2 text-xs cursor-pointer pt-1 ${palette.chromeText}`}>
                      <input
                        type="checkbox"
                        checked={includeStageDirections}
                        onChange={(e) => setIncludeStageDirections(e.target.checked)}
                      />
                      <span>Read stage directions aloud</span>
                    </label>
                  )}
                </div>
              </div>
            )}

            {/* NOTES & TRIM TAB */}
            {inspectorTab === 'notes' && activeSection && (
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="section-notes"
                    className={`block text-xs font-semibold mb-1.5 ${palette.chromeText}`}
                  >
                    Section Notes &amp; Outline
                  </label>
                  <textarea
                    id="section-notes"
                    rows={5}
                    value={activeSection.notes ?? ''}
                    onChange={(e) =>
                      onSaveSection({
                        ...activeSection,
                        notes: e.target.value,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    placeholder="Beat sheet, research links, or revision reminders..."
                    className={`w-full p-2.5 text-xs border rounded-lg focus:outline-none ${inspectorInputClass}`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="section-target-words"
                    className={`block text-xs font-medium mb-1 ${palette.chromeText}`}
                  >
                    Section Word Goal
                  </label>
                  <input
                    id="section-target-words"
                    type="number"
                    min={0}
                    max={50000}
                    value={activeSection.targetWords ?? ''}
                    onChange={(e) =>
                      onSaveSection({
                        ...activeSection,
                        targetWords: e.target.value ? Number(e.target.value) : undefined,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    placeholder="e.g. 1500"
                    className={`w-full px-2.5 py-1.5 text-xs border rounded-md tabular-nums ${inspectorInputClass}`}
                  />
                  {activeSection.targetWords && activeSection.targetWords > 0 && (
                    <div className="mt-2 space-y-1">
                      <div className="h-1.5 w-full bg-black/20 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${palette.accentBg}`}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                (activeSection.wordCount / activeSection.targetWords) * 100
                              )
                            )}%`,
                          }}
                        />
                      </div>
                      <div className={`text-[11px] tabular-nums ${palette.chromeMuted}`}>
                        {activeSection.wordCount} / {activeSection.targetWords} words
                      </div>
                    </div>
                  )}
                </div>

                <div className={`pt-3 border-t ${palette.chromeBorder} space-y-2`}>
                  <label
                    htmlFor="studio-trim-select"
                    className={`block text-xs font-semibold ${palette.chromeText}`}
                  >
                    Manuscript Trim Size
                  </label>
                  <select
                    id="studio-trim-select"
                    value={book.trimId}
                    onChange={(e) => onUpdateBookMeta({ trimId: e.target.value })}
                    className={`w-full px-2.5 py-1.5 text-xs border rounded-md ${inspectorInputClass}`}
                  >
                    {TRIM_SIZE_PRESETS.map((t) => (
                      <option key={t.id} value={t.id} className={optionClass}>
                        {t.publisher} — {t.label}
                      </option>
                    ))}
                  </select>
                  <p className={`text-[11px] tabular-nums ${palette.chromeMuted}`}>
                    Estimated full manuscript: ~{totalBookPages} pages at{' '}
                    {activeTrim.widthIn}" × {activeTrim.heightIn}".
                  </p>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
