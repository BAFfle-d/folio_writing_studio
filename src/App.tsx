import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { BookshelfView } from './components/BookshelfView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ImportDocumentModal } from './components/ImportDocumentModal';
import { NewBookModal } from './components/NewBookModal';
import { PrintExportModal } from './components/PrintExportModal';
import { StudioWorkspace } from './components/StudioWorkspace';
import {
  deleteBookFromCloud,
  deleteSectionFromCloud,
  ensureUserProfile,
  fetchCloudBooks,
  fetchPersonalDictionaryFromCloud,
  saveBookToCloud,
  savePersonalDictionaryToCloud,
  saveSectionToCloud,
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
  testConnection,
} from './services/firebase';
import type {
  BookProject,
  BookSection,
  BookThemeId,
  ImportedSectionDraft,
  SectionPart,
  StudioThemeId,
  WritingMode,
} from './types/studio';
import {
  countWords,
  parsePersonalDictionaryInput,
  sortSections,
} from './utils/manuscriptLogic';
import { createStarterBooks } from './utils/sampleBooks';
import { getNextStudioThemeId, STUDIO_THEMES } from './utils/studioThemes';

const LOCAL_STORAGE_KEY = 'folio_studio_books_v1';
const PERSONAL_DICT_STORAGE_KEY = 'folio_personal_dictionary_v1';
const STUDIO_THEME_STORAGE_KEY = 'folio_studio_theme_v1';

function loadPersonalDictionary(): string[] {
  try {
    const raw = window.localStorage.getItem(PERSONAL_DICT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsePersonalDictionaryInput(parsed.join(' '));
  } catch {
    return [];
  }
}

function savePersonalDictionary(words: string[]): void {
  try {
    window.localStorage.setItem(PERSONAL_DICT_STORAGE_KEY, JSON.stringify(words));
  } catch {
    // Ignore storage quota errors
  }
}

function loadStudioThemeId(): StudioThemeId {
  try {
    const raw = window.localStorage.getItem(STUDIO_THEME_STORAGE_KEY);
    if (raw && STUDIO_THEMES.some((t) => t.id === raw)) {
      return raw as StudioThemeId;
    }
  } catch {
    // Ignore storage errors
  }
  return 'espresso-cream';
}

function loadLocalBooks(): BookProject[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      const starters = createStarterBooks();
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(starters));
      return starters;
    }
    const parsed = JSON.parse(raw) as BookProject[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : createStarterBooks();
  } catch {
    return createStarterBooks();
  }
}

function saveLocalBooks(books: BookProject[]): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(books));
  } catch {
    // Ignore storage quota errors
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function StudioApp() {
  const [books, setBooks] = useState<BookProject[]>(() => loadLocalBooks());
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [personalDictionary, setPersonalDictionary] = useState<string[]>(() =>
    loadPersonalDictionary()
  );
  const [studioThemeId, setStudioThemeId] = useState<StudioThemeId>(() =>
    loadStudioThemeId()
  );

  const [exportState, setExportState] = useState<{
    isOpen: boolean;
    bookId: string | null;
    tab: 'print' | 'export';
    currentSectionId: string | null;
  }>({
    isOpen: false,
    bookId: null,
    tab: 'export',
    currentSectionId: null,
  });

  const [user, setUser] = useState<User | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudNotice, setCloudNotice] = useState('');

  const sectionSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveLocalBooks(books);
  }, [books]);

  useEffect(() => {
    savePersonalDictionary(personalDictionary);
  }, [personalDictionary]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STUDIO_THEME_STORAGE_KEY, studioThemeId);
    } catch {
      // Ignore storage errors
    }
  }, [studioThemeId]);

  useEffect(() => {
    testConnection();
    const unsub = subscribeToAuth(async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        setCloudSyncing(true);
        try {
          await ensureUserProfile(nextUser);
          const remoteDict = await fetchPersonalDictionaryFromCloud(nextUser.uid);
          if (remoteDict.length > 0) {
            setPersonalDictionary((prev) =>
              Array.from(new Set([...prev, ...remoteDict])).sort()
            );
          }
          const remoteBooks = await fetchCloudBooks(nextUser.uid);
          if (remoteBooks.length > 0) {
            setBooks((local) => {
              const byId = new Map<string, BookProject>();
              local.forEach((b) => byId.set(b.id, b));
              remoteBooks.forEach((rb) => byId.set(rb.id, rb));
              return Array.from(byId.values());
            });
          } else {
            // Seed current books to cloud for first sign-in
            const current = loadLocalBooks();
            for (const b of current) {
              await saveBookToCloud(nextUser.uid, b);
            }
          }
        } catch (err) {
          setCloudNotice(
            err instanceof Error ? err.message : 'Cloud sync encountered an issue.'
          );
        } finally {
          setCloudSyncing(false);
        }
      }
    });
    return unsub;
  }, []);

  const handleAddDictionaryWord = (rawInput: string) => {
    const parsed = parsePersonalDictionaryInput(rawInput);
    if (parsed.length === 0) return;
    setPersonalDictionary((prev) => {
      const next = Array.from(new Set([...prev, ...parsed])).sort();
      if (user) {
        savePersonalDictionaryToCloud(user, next).catch((e) =>
          setCloudNotice(String(e))
        );
      }
      return next;
    });
  };

  const handleRemoveDictionaryWord = (word: string) => {
    const target = word.toLowerCase();
    setPersonalDictionary((prev) => {
      const next = prev.filter((w) => w.toLowerCase() !== target);
      if (user) {
        savePersonalDictionaryToCloud(user, next).catch((e) =>
          setCloudNotice(String(e))
        );
      }
      return next;
    });
  };

  const handleCycleStudioTheme = () => {
    setStudioThemeId((prev) => getNextStudioThemeId(prev));
  };

  const handleSignIn = async () => {
    setCloudNotice('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setCloudNotice(
        err instanceof Error ? err.message : 'Google Sign-In did not complete.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleCreateBook = (input: {
    title: string;
    subtitle: string;
    author: string;
    mode: WritingMode;
    trimId: string;
    themeId: BookThemeId;
    synopsis: string;
  }) => {
    const now = new Date().toISOString();
    const bookId = makeId('book');

    const starterContent =
      input.mode === 'play'
        ? 'INT. STAGE - NIGHT\n\nA bare room lit by a single reading lamp.\n\nPROTAGONIST\nWe begin here.'
        : input.mode === 'lyrics'
          ? '[Verse 1]\nFirst light across the windowsill\nThe quiet street is standing still'
          : 'It began on a quiet Tuesday morning, with two suitcases by the front door.';

    const firstSectionTitle =
      input.mode === 'play'
        ? 'Act I, Scene 1'
        : input.mode === 'lyrics'
          ? '01. Opening Track'
          : 'Chapter 1';

    const firstSection: BookSection = {
      id: makeId('sec'),
      bookId,
      part: 'body',
      order: 0,
      title: firstSectionTitle,
      content: starterContent,
      wordCount: countWords(starterContent),
      createdAt: now,
      updatedAt: now,
    };

    const newBook: BookProject = {
      id: bookId,
      title: input.title,
      subtitle: input.subtitle || undefined,
      author: input.author,
      mode: input.mode,
      trimId: input.trimId,
      themeId: input.themeId,
      synopsis: input.synopsis || undefined,
      wordCount: firstSection.wordCount,
      sectionCount: 1,
      createdAt: now,
      updatedAt: now,
      sections: [firstSection],
    };

    setBooks((prev) => [newBook, ...prev]);
    setActiveBookId(bookId);

    if (user) {
      saveBookToCloud(user.uid, newBook).catch((e) => setCloudNotice(String(e)));
    }
  };

  const handleConfirmImport = (payload: {
    destination: 'new-book' | 'append-book';
    targetBookId: string | null;
    title: string;
    author: string;
    mode: WritingMode;
    sections: ImportedSectionDraft[];
  }) => {
    const now = new Date().toISOString();

    if (payload.destination === 'append-book' && payload.targetBookId) {
      const targetBook = books.find((b) => b.id === payload.targetBookId);
      if (!targetBook) return;
      const startOrder = targetBook.sections.filter((s) => s.part === 'body').length;
      const appended: BookSection[] = payload.sections.map((draft, idx) => ({
        id: makeId('sec'),
        bookId: targetBook.id,
        part: 'body',
        order: startOrder + idx,
        title: draft.title,
        subtitle: draft.subtitle,
        content: draft.content,
        wordCount: countWords(draft.content),
        createdAt: now,
        updatedAt: now,
      }));

      const nextBook = updateBookInState(targetBook.id, (b) => {
        const nextSections = sortSections([...b.sections, ...appended]);
        return {
          ...b,
          sections: nextSections,
          wordCount: nextSections.reduce((sum, s) => sum + s.wordCount, 0),
          sectionCount: nextSections.length,
          updatedAt: now,
        };
      });
      setActiveBookId(targetBook.id);
      if (user && nextBook) {
        saveBookToCloud(user.uid, nextBook).catch((e) => setCloudNotice(String(e)));
      }
      return;
    }

    const bookId = makeId('book');
    const createdSections: BookSection[] = payload.sections.map((draft, idx) => ({
      id: makeId('sec'),
      bookId,
      part: 'body',
      order: idx,
      title: draft.title,
      subtitle: draft.subtitle,
      content: draft.content,
      wordCount: countWords(draft.content),
      createdAt: now,
      updatedAt: now,
    }));

    const themeId: BookThemeId =
      payload.mode === 'play'
        ? 'stage-script'
        : payload.mode === 'lyrics'
          ? 'lyric-broadside'
          : 'classic-serif';
    const trimId = payload.mode === 'play' ? 'stage-us-letter' : 'kdp-6x9';

    const importedBook: BookProject = {
      id: bookId,
      title: payload.title,
      author: payload.author,
      mode: payload.mode,
      trimId,
      themeId,
      wordCount: createdSections.reduce((sum, s) => sum + s.wordCount, 0),
      sectionCount: createdSections.length,
      createdAt: now,
      updatedAt: now,
      sections: createdSections,
    };

    setBooks((prev) => [importedBook, ...prev]);
    setActiveBookId(bookId);
    if (user) {
      saveBookToCloud(user.uid, importedBook).catch((e) => setCloudNotice(String(e)));
    }
  };

  const handleDeleteBook = (bookId: string) => {
    const target = books.find((b) => b.id === bookId);
    setBooks((prev) => prev.filter((b) => b.id !== bookId));
    if (activeBookId === bookId) setActiveBookId(null);
    if (user && target) {
      deleteBookFromCloud(target).catch((e) => setCloudNotice(String(e)));
    }
  };

  const updateBookInState = (
    bookId: string,
    updater: (b: BookProject) => BookProject
  ): BookProject | null => {
    let updated: BookProject | null = null;
    setBooks((prev) =>
      prev.map((b) => {
        if (b.id !== bookId) return b;
        updated = updater(b);
        return updated;
      })
    );
    return updated;
  };

  const handleUpdateBookMeta = (bookId: string, patch: Partial<BookProject>) => {
    const next = updateBookInState(bookId, (b) => ({
      ...b,
      ...patch,
      updatedAt: new Date().toISOString(),
    }));
    if (user && next) {
      saveBookToCloud(user.uid, next).catch((e) => setCloudNotice(String(e)));
    }
  };

  const handleSaveSection = (bookId: string, updatedSec: BookSection) => {
    const nextBook = updateBookInState(bookId, (b) => {
      const nextSections = b.sections.map((s) =>
        s.id === updatedSec.id ? updatedSec : s
      );
      const totalWords = nextSections.reduce((sum, s) => sum + s.wordCount, 0);
      return {
        ...b,
        sections: nextSections,
        wordCount: totalWords,
        sectionCount: nextSections.length,
        updatedAt: new Date().toISOString(),
      };
    });

    if (user && nextBook) {
      if (sectionSyncTimerRef.current) {
        window.clearTimeout(sectionSyncTimerRef.current);
      }
      sectionSyncTimerRef.current = window.setTimeout(() => {
        saveSectionToCloud(user.uid, nextBook, updatedSec).catch((e) =>
          setCloudNotice(String(e))
        );
      }, 1200);
    }
  };

  const handleAddSection = (bookId: string, part: SectionPart): string => {
    const newId = makeId('sec');
    const now = new Date().toISOString();
    const targetBook = books.find((b) => b.id === bookId);
    const samePartCount =
      targetBook?.sections.filter((s) => s.part === part).length ?? 0;

    const title =
      part === 'front'
        ? `Front Matter ${samePartCount + 1}`
        : part === 'back'
          ? `Afterword ${samePartCount + 1}`
          : targetBook?.mode === 'play'
            ? `Scene ${samePartCount + 1}`
            : targetBook?.mode === 'lyrics'
              ? `Track ${samePartCount + 1}`
              : `Chapter ${samePartCount + 1}`;

    const newSection: BookSection = {
      id: newId,
      bookId,
      part,
      order: samePartCount,
      title,
      content: '',
      wordCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    const nextBook = updateBookInState(bookId, (b) => {
      const nextSections = sortSections([...b.sections, newSection]);
      return {
        ...b,
        sections: nextSections,
        sectionCount: nextSections.length,
        updatedAt: now,
      };
    });

    if (user && nextBook) {
      saveSectionToCloud(user.uid, nextBook, newSection).catch((e) =>
        setCloudNotice(String(e))
      );
    }
    return newId;
  };

  const handleDuplicateSection = (bookId: string, sectionId: string) => {
    const targetBook = books.find((b) => b.id === bookId);
    const source = targetBook?.sections.find((s) => s.id === sectionId);
    if (!targetBook || !source) return;

    const now = new Date().toISOString();
    const copySec: BookSection = {
      ...source,
      id: makeId('sec'),
      title: `${source.title} (Copy)`,
      order: source.order + 1,
      createdAt: now,
      updatedAt: now,
    };

    const nextBook = updateBookInState(bookId, (b) => {
      const nextSections = sortSections([...b.sections, copySec]).map((s, idx) => ({
        ...s,
        order: idx,
      }));
      const totalWords = nextSections.reduce((sum, s) => sum + s.wordCount, 0);
      return {
        ...b,
        sections: nextSections,
        wordCount: totalWords,
        sectionCount: nextSections.length,
        updatedAt: now,
      };
    });

    if (user && nextBook) {
      saveBookToCloud(user.uid, nextBook).catch((e) => setCloudNotice(String(e)));
    }
  };

  const handleDeleteSection = (bookId: string, sectionId: string) => {
    const nextBook = updateBookInState(bookId, (b) => {
      const nextSections = b.sections.filter((s) => s.id !== sectionId);
      const totalWords = nextSections.reduce((sum, s) => sum + s.wordCount, 0);
      return {
        ...b,
        sections: nextSections,
        wordCount: totalWords,
        sectionCount: nextSections.length,
        updatedAt: new Date().toISOString(),
      };
    });
    if (user && nextBook) {
      deleteSectionFromCloud(bookId, sectionId).catch((e) =>
        setCloudNotice(String(e))
      );
    }
  };

  const handleMoveSection = (
    bookId: string,
    sectionId: string,
    direction: 'up' | 'down'
  ) => {
    const nextBook = updateBookInState(bookId, (b) => {
      const ordered = sortSections(b.sections);
      const target = ordered.find((s) => s.id === sectionId);
      if (!target) return b;
      const group = ordered.filter((s) => s.part === target.part);
      const idx = group.findIndex((s) => s.id === sectionId);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= group.length) return b;

      const swapped = [...group];
      [swapped[idx], swapped[swapIdx]] = [swapped[swapIdx], swapped[idx]];
      const reindexedGroup = swapped.map((s, i) => ({ ...s, order: i }));

      const merged = ordered.map(
        (s) => reindexedGroup.find((g) => g.id === s.id) ?? s
      );
      return {
        ...b,
        sections: sortSections(merged),
        updatedAt: new Date().toISOString(),
      };
    });
    if (user && nextBook) {
      saveBookToCloud(user.uid, nextBook).catch((e) => setCloudNotice(String(e)));
    }
  };

  const activeBook = books.find((b) => b.id === activeBookId) ?? null;
  const modalBook =
    books.find((b) => b.id === exportState.bookId) ?? activeBook ?? books[0] ?? null;

  return (
    <>
      {cloudNotice && (
        <div
          role="status"
          className="bg-amber-50 border-b border-amber-200 px-6 py-2 text-xs text-amber-900 flex items-center justify-between"
        >
          <span>{cloudNotice}</span>
          <button
            type="button"
            onClick={() => setCloudNotice('')}
            className="underline font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeBook ? (
        <StudioWorkspace
          book={activeBook}
          studioThemeId={studioThemeId}
          onCycleStudioTheme={handleCycleStudioTheme}
          personalDictionary={personalDictionary}
          onAddDictionaryWord={handleAddDictionaryWord}
          onRemoveDictionaryWord={handleRemoveDictionaryWord}
          onBackToLibrary={() => setActiveBookId(null)}
          onUpdateBookMeta={(patch) => handleUpdateBookMeta(activeBook.id, patch)}
          onSaveSection={(sec) => handleSaveSection(activeBook.id, sec)}
          onAddSection={(part) => handleAddSection(activeBook.id, part)}
          onDeleteSection={(secId) => handleDeleteSection(activeBook.id, secId)}
          onDuplicateSection={(secId) => handleDuplicateSection(activeBook.id, secId)}
          onMoveSection={(secId, dir) => handleMoveSection(activeBook.id, secId, dir)}
          onOpenPrintExport={(tab, currentSectionId) =>
            setExportState({
              isOpen: true,
              bookId: activeBook.id,
              tab,
              currentSectionId,
            })
          }
          onOpenImport={() => setImportModalOpen(true)}
        />
      ) : (
        <BookshelfView
          books={books}
          user={user}
          cloudSyncing={cloudSyncing}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onOpenNewModal={() => setNewModalOpen(true)}
          onOpenImportModal={() => setImportModalOpen(true)}
          onOpenBook={(bookId) => setActiveBookId(bookId)}
          onOpenExportForBook={(bookId, tab) =>
            setExportState({
              isOpen: true,
              bookId,
              tab,
              currentSectionId: null,
            })
          }
          onDeleteBook={handleDeleteBook}
        />
      )}

      <NewBookModal
        isOpen={newModalOpen}
        onClose={() => setNewModalOpen(false)}
        onCreate={handleCreateBook}
      />

      <ImportDocumentModal
        isOpen={importModalOpen}
        books={books}
        activeBookId={activeBookId}
        onClose={() => setImportModalOpen(false)}
        onConfirmImport={handleConfirmImport}
      />

      {modalBook && (
        <PrintExportModal
          isOpen={exportState.isOpen}
          initialTab={exportState.tab}
          book={modalBook}
          currentSectionId={exportState.currentSectionId}
          onClose={() =>
            setExportState((prev) => ({ ...prev, isOpen: false }))
          }
          onUpdateBookFormatting={(trimId, themeId) =>
            handleUpdateBookMeta(modalBook.id, { trimId, themeId })
          }
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioApp />
    </ErrorBoundary>
  );
}
