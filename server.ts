import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import nspell from 'nspell';

const moduleDir = typeof __dirname !== 'undefined' ? __dirname : process.cwd();
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST || '0.0.0.0';
const isProduction = process.env.NODE_ENV === 'production';
const MAX_PROOFREAD_CHARS = 200_000;
const MAX_DICTIONARY_CHARS = 250_000;
const PROOFREAD_CHUNK_CHARS = 22_000;

type WritingMode = 'prose' | 'play' | 'lyrics';
interface ServerProofreadIssue { id: string; category: 'spelling' | 'grammar' | 'punctuation'; original: string; suggestion: string; explanation: string; source: 'dictionary' | 'gemini'; paragraphIndex: number; }
let cachedSpell: ReturnType<typeof nspell> | null = null;
function getSpellChecker(): ReturnType<typeof nspell> {
  if (!cachedSpell) {
    const dictionaryDir = process.env.FOLIO_DICTIONARY_PATH
      ? path.resolve(process.env.FOLIO_DICTIONARY_PATH)
      : path.dirname(createRequire(path.join(process.cwd(), 'package.json')).resolve('dictionary-en'));
    const aff = fs.readFileSync(path.join(dictionaryDir, 'index.aff'));
    const dic = fs.readFileSync(path.join(dictionaryDir, 'index.dic'));
    cachedSpell = nspell(aff, dic);
  }
  return cachedSpell;
}
function normalizeDictWord(raw: string): string {
  return raw.trim().replace(/^[^a-zA-Z0-9'-]+|[^a-zA-Z0-9'-]+$/g, '').toLowerCase();
}
function buildPersonalSet(rawList: unknown): Set<string> {
  const set = new Set<string>();
  if (!Array.isArray(rawList)) return set;
  for (const item of rawList) if (typeof item === 'string') {
    const norm = normalizeDictWord(item);
    if (norm) set.add(norm);
  }
  return set;
}
function isSpellCorrectWithNorm(spell: ReturnType<typeof nspell>, word: string, personalSet: Set<string>): boolean {
  const normalized = word.replace(/[’‘]/g, "'");
  const lower = normalized.toLowerCase();
  if (personalSet.has(lower) || spell.correct(normalized)) return true;
  if (normalized[0] === normalized[0].toUpperCase() && spell.correct(lower)) return true;
  if (lower.endsWith("'s") && normalized.length > 2) {
    const base = normalized.slice(0, -2);
    if (personalSet.has(base.toLowerCase()) || spell.correct(base) || spell.correct(base.toLowerCase())) return true;
  }
  if (normalized.includes('-')) {
    const parts = normalized.split('-').filter(Boolean);
    if (parts.length > 1 && parts.every((p) => isSpellCorrectWithNorm(spell, p, personalSet))) return true;
  }
  return false;
}
function checkDictionaryMisspellings(text: string, mode: WritingMode, personalSet: Set<string>): ServerProofreadIssue[] {
  const spell = getSpellChecker();
  const lines = text.split(/\r?\n/);
  const issues: ServerProofreadIssue[] = [];
  const seenPerLine = new Set<string>();
  let seq = 1;
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    if (issues.length >= 120) break;
    const line = lines[lineIdx];
    const trimmed = line.trim();
    if (!trimmed || /^\|[\s|:-]+\|$/.test(trimmed) || /^\[Figure:.*\]$/i.test(trimmed)) continue;
    if (mode === 'lyrics' && /^\[[^\]]+\]$/.test(trimmed)) continue;
    if (mode === 'play' && /^(INT\.|EXT\.|INT\.\/EXT\.|I\/E\.|ACT\s+[IVX\d]+|SCENE\s+[IVX\d]+|CUT TO:|FADE IN:|FADE OUT\.|BLACKOUT\.|CURTAIN\.)/i.test(trimmed)) continue;
    const tokenRe = /\b([A-Za-z][A-Za-z'’-]{1,40})\b/g;
    let match: RegExpExecArray | null;
    while ((match = tokenRe.exec(line)) !== null) {
      if (issues.length >= 120) break;
      const rawToken = match[1];
      const normalized = rawToken.replace(/[’‘]/g, "'");
      if (normalized.length < 2 || (normalized === normalized.toUpperCase() && normalized.length <= 16)) continue;
      if (isSpellCorrectWithNorm(spell, normalized, personalSet)) continue;
      const dedupeKey = `${lineIdx}:${normalized.toLowerCase()}`;
      if (seenPerLine.has(dedupeKey)) continue;
      seenPerLine.add(dedupeKey);
      let suggestions = spell.suggest(normalized);
      if (suggestions.length === 0 && normalized[0] === normalized[0].toUpperCase()) suggestions = spell.suggest(normalized.toLowerCase());
      const topSuggestions = suggestions.slice(0, 3);
      let primary = topSuggestions[0] ?? '';
      if (primary && rawToken[0] === rawToken[0].toUpperCase()) primary = primary.charAt(0).toUpperCase() + primary.slice(1);
      issues.push({ id: `dict-${lineIdx}-${seq++}`, category: 'spelling', original: rawToken, suggestion: primary, explanation: topSuggestions.length > 0 ? `Not in standard English dictionary. Suggestions: ${topSuggestions.join(', ')}.` : `"${rawToken}" was not found in the English dictionary.`, source: 'dictionary', paragraphIndex: lineIdx });
    }
  }
  return issues;
}
function splitIntoLineChunks(text: string, maxChars = PROOFREAD_CHUNK_CHARS): Array<{ startLineIndex: number; lines: string[] }> {
  const allLines = text.split(/\r?\n/);
  const chunks: Array<{ startLineIndex: number; lines: string[] }> = [];
  let currentLines: string[] = [];
  let currentStart = 0;
  let currentLen = 0;
  for (let i = 0; i < allLines.length; i++) {
    const line = allLines[i];
    const addition = line.length + 12;
    if (currentLines.length > 0 && currentLen + addition > maxChars) {
      chunks.push({ startLineIndex: currentStart, lines: currentLines });
      currentLines = []; currentStart = i; currentLen = 0;
    }
    currentLines.push(line.slice(0, maxChars));
    currentLen += Math.min(line.length, maxChars) + 12;
  }
  if (currentLines.length > 0) chunks.push({ startLineIndex: currentStart, lines: currentLines });
  return chunks;
}
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'folio-writing-studio' } } });
}
async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));
  app.get('/api/health', (_req, res) => { res.json({ ok: true }); });
  app.post('/api/dictionary/check', (req, res) => {
    try {
      const { text, mode, personalDictionary } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) { res.status(400).json({ error: 'Text content is required for spellcheck.' }); return; }
      if (text.length > MAX_DICTIONARY_CHARS) { res.status(400).json({ error: `Section exceeds ${MAX_DICTIONARY_CHARS.toLocaleString()} character spellcheck limit.` }); return; }
      const writingMode: WritingMode = mode === 'play' || mode === 'lyrics' ? mode : 'prose';
      const issues = checkDictionaryMisspellings(text, writingMode, buildPersonalSet(personalDictionary));
      res.json({ issues, checkedChars: text.length });
    } catch (err) { res.status(500).json({ error: err instanceof Error ? err.message : 'Dictionary check failed.' }); }
  });
  app.get('/api/dictionary/define/:word', async (req, res) => {
    const cleaned = String(req.params.word ?? '').trim().replace(/[^a-zA-Z'-]/g, '').slice(0, 64);
    if (!cleaned) { res.status(400).json({ error: 'A valid word is required.' }); return; }
    const spell = getSpellChecker();
    const validInEnglishDictionary = spell.correct(cleaned) || spell.correct(cleaned.toLowerCase());
    const suggestions = validInEnglishDictionary ? [] : spell.suggest(cleaned).slice(0, 5);
    let phonetic: string | undefined;
    const definitions: Array<{ partOfSpeech: string; definition: string; example?: string }> = [];
    let source = 'Hunspell English Dictionary';
    try {
      const apiRes = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleaned.toLowerCase())}`, { signal: AbortSignal.timeout(4000) });
      if (apiRes.ok) {
        const entries = (await apiRes.json()) as Array<{ phonetic?: string; phonetics?: Array<{ text?: string }>; meanings?: Array<{ partOfSpeech?: string; definitions?: Array<{ definition?: string; example?: string }> }>; }>;
        const first = entries[0];
        if (first) {
          phonetic = first.phonetic || first.phonetics?.find((p) => typeof p.text === 'string' && p.text.trim())?.text;
          for (const meaning of first.meanings ?? []) for (const def of meaning.definitions ?? []) {
            if (def.definition && definitions.length < 4) definitions.push({ partOfSpeech: meaning.partOfSpeech || 'word', definition: def.definition, example: def.example });
          }
          if (definitions.length > 0) source = 'Free Dictionary API & Hunspell EN';
        }
      }
    } catch { /* Local dictionary remains available offline. */ }
    res.json({ word: cleaned, validInEnglishDictionary, suggestions, phonetic, definitions, source });
  });
  app.post('/api/proofread', async (req, res) => {
    try {
      const { text, mode, personalDictionary } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) { res.status(400).json({ error: 'Text content is required for proofreading.' }); return; }
      if (text.length > MAX_PROOFREAD_CHARS) { res.status(400).json({ error: `Section exceeds ${MAX_PROOFREAD_CHARS.toLocaleString()} character proofreading limit.` }); return; }
      const writingMode: WritingMode = mode === 'play' || mode === 'lyrics' ? mode : 'prose';
      const personalSet = buildPersonalSet(personalDictionary);
      const dictIssues = checkDictionaryMisspellings(text, writingMode, personalSet);
      const ai = getGeminiClient();
      if (!ai) { res.json({ issues: dictIssues, warning: 'Deep AI grammar checker is not configured; English dictionary spellcheck results are shown.', chunksProcessed: 0 }); return; }
      const modeRules = writingMode === 'play'
        ? 'The text is a stage play / screenplay. Ignore intentional ALL-CAPS character cues, scene headings (INT./EXT.), transitions (CUT TO:), and parentheticals unless there is an actual spelling or grammatical mistake inside dialogue or action.'
        : writingMode === 'lyrics' ? 'The text is song lyrics / poetry. Ignore section markers like [Verse 1] or [Chorus], poetic sentence fragments, and intentional rhyme phrasing. Only flag genuine spelling, grammar, or clear punctuation errors.'
        : 'The text is creative prose. Ignore scene break markers like * * *.';
      const chunks = splitIntoLineChunks(text, PROOFREAD_CHUNK_CHARS);
      const geminiIssues: ServerProofreadIssue[] = [];
      for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
        const chunk = chunks[cIdx];
        const numberedParagraphs = chunk.lines.map((line, localIdx) => `[${localIdx}] ${line}`).join('\n');
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Check the following numbered lines strictly for spelling, grammar, and punctuation errors. Return an empty issues array if the text is clean.\n\n${numberedParagraphs}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: `You are strictly a deterministic copyeditor performing ONLY spelling, grammar, and punctuation checks. Never rewrite prose style, never invent new sentences, and never offer creative suggestions. ${modeRules} For every issue found, return the exact substring as "original", the minimal fix as "suggestion", a brief factual explanation, category ("spelling" | "grammar" | "punctuation"), and the 0-based local line index as "paragraphIndex".`,
            responseMimeType: 'application/json',
            responseSchema: { type: Type.OBJECT, properties: { issues: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { category: { type: Type.STRING, enum: ['spelling', 'grammar', 'punctuation'] }, original: { type: Type.STRING }, suggestion: { type: Type.STRING }, explanation: { type: Type.STRING }, paragraphIndex: { type: Type.INTEGER } }, required: ['category', 'original', 'suggestion', 'explanation', 'paragraphIndex'] } } }, required: ['issues'] },
          },
        });
        const parsed = JSON.parse((response.text ?? '{"issues":[]}').trim()) as { issues?: Array<{ category: 'spelling' | 'grammar' | 'punctuation'; original: string; suggestion: string; explanation: string; paragraphIndex: number; }>; };
        for (let idx = 0; idx < (parsed.issues ?? []).length; idx++) {
          const item = parsed.issues![idx];
          if (!item || typeof item.original !== 'string' || typeof item.suggestion !== 'string' || item.original === item.suggestion) continue;
          if (item.category === 'spelling' && personalSet.has(normalizeDictWord(item.original))) continue;
          const localLine = Number.isFinite(item.paragraphIndex) ? item.paragraphIndex : 0;
          geminiIssues.push({ id: `gemini-${Date.now()}-${cIdx}-${idx}`, category: item.category, original: item.original, suggestion: item.suggestion, explanation: item.explanation, source: 'gemini', paragraphIndex: chunk.startLineIndex + Math.max(0, localLine) });
        }
      }
      const seenKeys = new Set(geminiIssues.map((i) => `${i.paragraphIndex}:${i.original.trim().toLowerCase()}`));
      res.json({ issues: [...geminiIssues, ...dictIssues.filter((d) => !seenKeys.has(`${d.paragraphIndex}:${d.original.trim().toLowerCase()}`))], chunksProcessed: chunks.length });
    } catch (err) { res.status(500).json({ error: err instanceof Error ? err.message : 'Proofreading request failed.' }); }
  });
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const defaultDist = path.basename(moduleDir) === 'dist-server' ? path.resolve(moduleDir, '../dist') : path.resolve(moduleDir, 'dist');
    const distPath = process.env.FOLIO_DIST_PATH ? path.resolve(process.env.FOLIO_DIST_PATH) : defaultDist;
    app.use(express.static(distPath));
    app.get('*', (_req, res) => { res.sendFile(path.join(distPath, 'index.html')); });
  }
  const server = app.listen(PORT, HOST, () => {
    const address = server.address();
    const actualPort = typeof address === 'object' && address ? address.port : PORT;
    const displayHost = HOST === '127.0.0.1' ? 'localhost' : HOST;
    console.log(`Folio Studio server listening on http://${displayHost}:${actualPort}`);
  });
}
startServer().catch((error) => {
  console.error('Folio Studio failed to start:', error);
  process.exitCode = 1;
});
