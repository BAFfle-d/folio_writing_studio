import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { BookProject, BookSection } from '../types/studio';
import { countWords, sortSections } from '../utils/manuscriptLogic';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `id-${Date.now()}`;
}

function timestampToIso(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function ensureUserProfile(user: User): Promise<void> {
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName: (user.displayName || user.email || 'Writer').slice(0, 120),
        preferredTrimId: 'kdp-6x9',
        customDictionaryWords: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchPersonalDictionaryFromCloud(uid: string): Promise<string[]> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid));
    if (!snap.exists()) return [];
    const raw = snap.data().customDictionaryWords;
    if (typeof raw !== 'string' || !raw.trim()) return [];
    return raw
      .split('\n')
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePersonalDictionaryToCloud(
  user: User,
  words: string[]
): Promise<void> {
  const safeUid = sanitizeId(user.uid);
  const path = `users/${safeUid}`;
  try {
    const ref = doc(db, 'users', safeUid);
    const snap = await getDoc(ref);
    const serialized = words.join('\n').slice(0, 32000);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: safeUid,
        displayName: (user.displayName || user.email || 'Writer').slice(0, 120),
        preferredTrimId: 'kdp-6x9',
        customDictionaryWords: serialized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }
    const prev = snap.data();
    await setDoc(ref, {
      uid: safeUid,
      displayName: String(prev.displayName || user.displayName || user.email || 'Writer').slice(0, 120),
      preferredTrimId: String(prev.preferredTrimId || 'kdp-6x9').slice(0, 64),
      customDictionaryWords: serialized,
      createdAt: prev.createdAt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudBooks(uid: string): Promise<BookProject[]> {
  const safeUid = sanitizeId(uid);
  const path = 'books';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', safeUid),
      limit(50)
    );
    const snap = await getDocs(q);
    const books: BookProject[] = [];

    for (const bookDoc of snap.docs) {
      const data = bookDoc.data();
      const bookId = sanitizeId(bookDoc.id);
      const secPath = `books/${bookId}/sections`;
      let sections: BookSection[] = [];
      try {
        const secQuery = query(
          collection(db, secPath),
          where('ownerId', '==', safeUid),
          limit(200)
        );
        const secSnap = await getDocs(secQuery);
        sections = sortSections(
          secSnap.docs.map((sDoc) => {
            const sd = sDoc.data();
            return {
              id: sDoc.id,
              bookId,
              part: sd.part ?? 'body',
              order: Number(sd.order ?? 0),
              title: String(sd.title ?? 'Untitled Section'),
              subtitle: sd.subtitle ? String(sd.subtitle) : undefined,
              notes: sd.notes ? String(sd.notes) : undefined,
              content: String(sd.content ?? ''),
              tempo: sd.tempo ? String(sd.tempo) : undefined,
              keySignature: sd.keySignature ? String(sd.keySignature) : undefined,
              targetWords: sd.targetWords !== undefined ? Number(sd.targetWords) : undefined,
              wordCount: Number(sd.wordCount ?? countWords(String(sd.content ?? ''))),
              createdAt: timestampToIso(sd.createdAt),
              updatedAt: timestampToIso(sd.updatedAt),
            };
          })
        );
      } catch (secError) {
        handleFirestoreError(secError, OperationType.LIST, secPath);
      }

      const partLabels =
        data.partLabelFront || data.partLabelBody || data.partLabelBack
          ? {
              front: data.partLabelFront ? String(data.partLabelFront) : undefined,
              body: data.partLabelBody ? String(data.partLabelBody) : undefined,
              back: data.partLabelBack ? String(data.partLabelBack) : undefined,
            }
          : undefined;

      books.push({
        id: bookId,
        title: String(data.title ?? 'Untitled Manuscript'),
        subtitle: data.subtitle ? String(data.subtitle) : undefined,
        author: String(data.author ?? 'Author'),
        mode: data.mode === 'play' || data.mode === 'lyrics' ? data.mode : 'prose',
        trimId: String(data.trimId ?? 'kdp-6x9'),
        themeId: data.themeId ?? 'classic-serif',
        partLabels,
        coverImage: data.coverImage ? String(data.coverImage) : undefined,
        synopsis: data.synopsis ? String(data.synopsis) : undefined,
        wordCount: Number(data.wordCount ?? 0),
        sectionCount: Number(data.sectionCount ?? sections.length),
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
        sections,
      });
    }

    return books;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveBookToCloud(uid: string, book: BookProject): Promise<void> {
  const safeUid = sanitizeId(uid);
  const bookId = sanitizeId(book.id);
  const bookPath = `books/${bookId}`;

  try {
    const bookRef = doc(db, 'books', bookId);
    const existingSnap = await getDoc(bookRef);

    const bookPayload: Record<string, unknown> = {
      id: bookId,
      ownerId: safeUid,
      title: (book.title.trim() || 'Untitled').slice(0, 160),
      author: (book.author.trim() || 'Author').slice(0, 120),
      mode: book.mode,
      trimId: book.trimId.slice(0, 64),
      themeId: book.themeId.slice(0, 64),
      wordCount: Math.max(0, Math.min(5000000, book.wordCount)),
      sectionCount: Math.max(0, Math.min(5000, book.sections.length)),
      createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (book.subtitle) bookPayload.subtitle = book.subtitle.slice(0, 200);
    if (book.coverImage) bookPayload.coverImage = book.coverImage.slice(0, 500);
    if (book.synopsis) bookPayload.synopsis = book.synopsis.slice(0, 2000);
    if (book.partLabels?.front) bookPayload.partLabelFront = book.partLabels.front.slice(0, 80);
    if (book.partLabels?.body) bookPayload.partLabelBody = book.partLabels.body.slice(0, 80);
    if (book.partLabels?.back) bookPayload.partLabelBack = book.partLabels.back.slice(0, 80);

    await setDoc(bookRef, bookPayload);

    // Save sections in chunks of <= 20
    const batch = writeBatch(db);
    for (const sec of book.sections) {
      const secId = sanitizeId(sec.id);
      const secRef = doc(db, 'books', bookId, 'sections', secId);
      const secSnap = await getDoc(secRef);
      const secPayload: Record<string, unknown> = {
        id: secId,
        bookId,
        ownerId: safeUid,
        part: sec.part,
        order: Math.max(0, Math.min(5000, sec.order)),
        title: (sec.title.trim() || 'Untitled Section').slice(0, 160),
        content: sec.content.slice(0, 250000),
        wordCount: Math.max(0, Math.min(1000000, sec.wordCount)),
        createdAt: secSnap.exists() ? secSnap.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (sec.subtitle) secPayload.subtitle = sec.subtitle.slice(0, 200);
      if (sec.notes) secPayload.notes = sec.notes.slice(0, 4000);
      if (sec.tempo) secPayload.tempo = sec.tempo.slice(0, 40);
      if (sec.keySignature) secPayload.keySignature = sec.keySignature.slice(0, 40);
      if (typeof sec.targetWords === 'number') {
        secPayload.targetWords = Math.max(0, Math.min(1000000, sec.targetWords));
      }
      batch.set(secRef, secPayload);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, bookPath);
  }
}

export async function saveSectionToCloud(
  uid: string,
  book: BookProject,
  section: BookSection
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const bookId = sanitizeId(book.id);
  const secId = sanitizeId(section.id);
  const secPath = `books/${bookId}/sections/${secId}`;

  try {
    const bookRef = doc(db, 'books', bookId);
    const bookSnap = await getDoc(bookRef);
    if (!bookSnap.exists()) {
      await saveBookToCloud(uid, book);
      return;
    }

    const secRef = doc(db, 'books', bookId, 'sections', secId);
    const secSnap = await getDoc(secRef);
    const secPayload: Record<string, unknown> = {
      id: secId,
      bookId,
      ownerId: safeUid,
      part: section.part,
      order: Math.max(0, Math.min(5000, section.order)),
      title: (section.title.trim() || 'Untitled Section').slice(0, 160),
      content: section.content.slice(0, 250000),
      wordCount: Math.max(0, Math.min(1000000, section.wordCount)),
      createdAt: secSnap.exists() ? secSnap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (section.subtitle) secPayload.subtitle = section.subtitle.slice(0, 200);
    if (section.notes) secPayload.notes = section.notes.slice(0, 4000);
    if (section.tempo) secPayload.tempo = section.tempo.slice(0, 40);
    if (section.keySignature) secPayload.keySignature = section.keySignature.slice(0, 40);
    if (typeof section.targetWords === 'number') {
      secPayload.targetWords = Math.max(0, Math.min(1000000, section.targetWords));
    }

    await setDoc(secRef, secPayload);

    await setDoc(
      bookRef,
      {
        ...bookSnap.data(),
        wordCount: Math.max(0, Math.min(5000000, book.wordCount)),
        sectionCount: Math.max(0, Math.min(5000, book.sections.length)),
        updatedAt: serverTimestamp(),
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, secPath);
  }
}

export async function deleteSectionFromCloud(
  bookId: string,
  sectionId: string
): Promise<void> {
  const safeBookId = sanitizeId(bookId);
  const safeSecId = sanitizeId(sectionId);
  const path = `books/${safeBookId}/sections/${safeSecId}`;
  try {
    await deleteDoc(doc(db, 'books', safeBookId, 'sections', safeSecId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteBookFromCloud(book: BookProject): Promise<void> {
  const safeBookId = sanitizeId(book.id);
  const path = `books/${safeBookId}`;
  try {
    for (const sec of book.sections) {
      await deleteDoc(doc(db, 'books', safeBookId, 'sections', sanitizeId(sec.id)));
    }
    await deleteDoc(doc(db, 'books', safeBookId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
