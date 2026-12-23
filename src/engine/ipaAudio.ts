import { lookupOfflineLexicon, normalizeLexiconKey } from '../data/offlineLexicon';
import { detectPos } from './posDetector';
import type { Accent, IpaSource, PosCategory, PosConfidence, VocabCard } from '../types/vocab';

export interface WordEnrichment {
  term: string;
  ipaUk: string;
  ipaUs: string;
  audioUkUrl?: string;
  audioUsUrl?: string;
  ipaSource: IpaSource;
  pos: PosCategory;
  posConfidence: PosConfidence;
  example?: string;
}

export interface SpeakOptions {
  audioUrl?: string;
  rate?: number;
  onStart?: () => void;
  onEnd?: () => void;
}

export interface SpeakResult {
  used: 'audio' | 'speech-synthesis' | 'unavailable';
  accent: Accent;
  voiceName?: string;
}

export interface BatchEnrichOptions {
  concurrency?: number;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number, updatedCard: VocabCard) => void;
}

const DICTIONARY_API_BASE = 'https://api.dictionaryapi.dev/api/v2/entries/en/';
const WIKTIONARY_API_BASE = 'https://en.wiktionary.org/w/api.php';
const API_TIMEOUT_MS = 4500;

const enrichmentCache = new Map<string, WordEnrichment>();

/** Clears the in-memory dictionary enrichment cache (useful for testing). */
export function clearEnrichmentCache(): void {
  enrichmentCache.clear();
}

function wrapSlashes(ipa: string): string {
  const trimmed = ipa.trim().replace(/^\/+|\/+$/g, '').replace(/^\[+|\]+$/g, '').trim();
  return trimmed ? `/${trimmed}/` : '';
}

function stripSlashes(ipa: string): string {
  return ipa.trim().replace(/^\/+|\/+$/g, '').replace(/^\[+|\]+$/g, '').trim();
}

/**
 * Derives an approximate US (General American) IPA transcription from a UK (RP) IPA string.
 */
export function deriveUsFromUkIpa(ukIpa: string): string {
  let s = stripSlashes(ukIpa);
  if (!s) return '';
  s = s
    .replace(/əʊ/g, 'oʊ')
    .replace(/ɒ/g, 'ɑː')
    .replace(/ɜː(?!r)/g, 'ɝː')
    .replace(/ɪə(?!r)/g, 'ɪr')
    .replace(/eə(?!r)/g, 'er')
    .replace(/ʊə(?!r)/g, 'ʊr')
    .replace(/ə$/g, 'ɚ');
  return wrapSlashes(s);
}

/**
 * Derives an approximate UK (RP) IPA transcription from a US (General American) IPA string.
 */
export function deriveUkFromUsIpa(usIpa: string): string {
  let s = stripSlashes(usIpa);
  if (!s) return '';
  s = s
    .replace(/oʊ/g, 'əʊ')
    .replace(/ɝː?/g, 'ɜː')
    .replace(/ɚ/g, 'ə')
    .replace(/t̬/g, 't')
    .replace(/ɑːr/g, 'ɑː')
    .replace(/ɔːr/g, 'ɔː')
    .replace(/ɪr/g, 'ɪə')
    .replace(/er(?=[.\s]|$)/g, 'eə');
  return wrapSlashes(s);
}

/**
 * Deterministic rule-based English grapheme-to-phoneme estimator for unknown / rare words
 * when offline or absent from the dictionary API, producing readable UK & US IPA.
 */
export function estimateSingleWordIpa(rawWord: string): { ipaUk: string; ipaUs: string } {
  const clean = rawWord
    .toLowerCase()
    .replace(/[^a-z'-]/g, '')
    .replace(/^'+|'+$/g, '');
  if (!clean) return { ipaUk: '', ipaUs: '' };

  if (clean.includes('-')) {
    const parts = clean.split('-').filter(Boolean).map(estimateSingleWordIpa);
    return {
      ipaUk: wrapSlashes(parts.map((p) => stripSlashes(p.ipaUk)).join('-')),
      ipaUs: wrapSlashes(parts.map((p) => stripSlashes(p.ipaUs)).join('-')),
    };
  }

  let body = clean;
  let ukSuffix = '';
  let usSuffix = '';

  const suffixRules: Array<[RegExp, string, string]> = [
    [/tion$/, 'ʃən', 'ʃən'],
    [/sion$/, 'ʒən', 'ʒən'],
    [/ment$/, 'mənt', 'mənt'],
    [/ness$/, 'nəs', 'nəs'],
    [/able$/, 'ə.bəl', 'ə.bəl'],
    [/ible$/, 'ə.bəl', 'ə.bəl'],
    [/ious$/, 'i.əs', 'i.əs'],
    [/eous$/, 'i.əs', 'i.əs'],
    [/ous$/, 'əs', 'əs'],
    [/ive$/, 'ɪv', 'ɪv'],
    [/ful$/, 'fʊl', 'fʊl'],
    [/less$/, 'ləs', 'ləs'],
    [/ity$/, 'ə.ti', 'ə.t̬i'],
    [/ize$/, 'aɪz', 'aɪz'],
    [/ise$/, 'aɪz', 'aɪz'],
    [/ify$/, 'ɪ.faɪ', 'ə.faɪ'],
    [/ing$/, 'ɪŋ', 'ɪŋ'],
    [/er$/, 'ər', 'ɚ'],
    [/or$/, 'ər', 'ɚ'],
    [/ly$/, 'li', 'li'],
    [/al$/, 'əl', 'əl'],
    [/ic$/, 'ɪk', 'ɪk'],
  ];

  for (const [regex, uk, us] of suffixRules) {
    if (body.length > 4 && regex.test(body)) {
      body = body.replace(regex, '');
      ukSuffix = uk;
      usSuffix = us;
      break;
    }
  }

  const convertCore = (src: string, accent: Accent): string => {
    let out = '';
    let i = 0;
    const silentFinalE = src.length > 2 && src.endsWith('e') && !/[aeiou]e$/.test(src);
    const limit = silentFinalE ? src.length - 1 : src.length;

    while (i < limit) {
      const rest = src.slice(i);

      if (rest.startsWith('tch')) { out += 'tʃ'; i += 3; continue; }
      if (rest.startsWith('igh')) { out += 'aɪ'; i += 3; continue; }
      if (rest.startsWith('ear')) { out += accent === 'uk' ? 'ɪə' : 'ɪr'; i += 3; continue; }
      if (rest.startsWith('air')) { out += accent === 'uk' ? 'eə' : 'er'; i += 3; continue; }
      if (rest.startsWith('our')) { out += accent === 'uk' ? 'aʊə' : 'aʊr'; i += 3; continue; }
      if (rest.startsWith('ch')) { out += 'tʃ'; i += 2; continue; }
      if (rest.startsWith('sh')) { out += 'ʃ'; i += 2; continue; }
      if (rest.startsWith('th')) { out += 'θ'; i += 2; continue; }
      if (rest.startsWith('ph')) { out += 'f'; i += 2; continue; }
      if (rest.startsWith('wh')) { out += 'w'; i += 2; continue; }
      if (rest.startsWith('ck')) { out += 'k'; i += 2; continue; }
      if (rest.startsWith('ng')) { out += 'ŋ'; i += 2; continue; }
      if (rest.startsWith('qu')) { out += 'kw'; i += 2; continue; }
      if (rest.startsWith('ee') || rest.startsWith('ea')) { out += 'iː'; i += 2; continue; }
      if (rest.startsWith('oo')) { out += 'uː'; i += 2; continue; }
      if (rest.startsWith('ai') || rest.startsWith('ay')) { out += 'eɪ'; i += 2; continue; }
      if (rest.startsWith('oa') || rest.startsWith('ow')) { out += accent === 'uk' ? 'əʊ' : 'oʊ'; i += 2; continue; }
      if (rest.startsWith('ou')) { out += 'aʊ'; i += 2; continue; }
      if (rest.startsWith('oi') || rest.startsWith('oy')) { out += 'ɔɪ'; i += 2; continue; }
      if (rest.startsWith('au') || rest.startsWith('aw')) { out += accent === 'uk' ? 'ɔː' : 'ɑː'; i += 2; continue; }
      if (rest.startsWith('ar')) { out += accent === 'uk' ? 'ɑː' : 'ɑːr'; i += 2; continue; }
      if (rest.startsWith('or')) { out += accent === 'uk' ? 'ɔː' : 'ɔːr'; i += 2; continue; }
      if (rest.startsWith('er') || rest.startsWith('ir') || rest.startsWith('ur')) {
        out += accent === 'uk' ? 'ɜː' : 'ɝː';
        i += 2;
        continue;
      }

      const ch = src[i];
      const next = src[i + 1] ?? '';

      // Skip doubled consonants
      if (ch === next && /[bcdfghjklmnpqrstvwxyz]/.test(ch)) {
        i += 1;
        continue;
      }

      switch (ch) {
        case 'a':
          out += silentFinalE && i >= limit - 2 ? 'eɪ' : 'æ';
          break;
        case 'e':
          out += silentFinalE && i >= limit - 2 ? 'iː' : 'e';
          break;
        case 'i':
          out += silentFinalE && i >= limit - 2 ? 'aɪ' : 'ɪ';
          break;
        case 'o':
          out += silentFinalE && i >= limit - 2 ? (accent === 'uk' ? 'əʊ' : 'oʊ') : (accent === 'uk' ? 'ɒ' : 'ɑː');
          break;
        case 'u':
          out += silentFinalE && i >= limit - 2 ? (accent === 'uk' ? 'juː' : 'uː') : 'ʌ';
          break;
        case 'y':
          out += i === 0 ? 'j' : i === limit - 1 ? 'i' : 'ɪ';
          break;
        case 'c':
          out += /[eiy]/.test(next) ? 's' : 'k';
          break;
        case 'g':
          out += /[eiy]/.test(next) ? 'dʒ' : 'ɡ';
          break;
        case 'j':
          out += 'dʒ';
          break;
        case 'q':
          out += 'k';
          break;
        case 'x':
          out += 'ks';
          break;
        case "'":
          break;
        default:
          out += ch;
      }
      i += 1;
    }

    return out;
  };

  const ukCore = convertCore(body, 'uk') + ukSuffix;
  const usCore = convertCore(body, 'us') + usSuffix;

  return {
    ipaUk: wrapSlashes(ukCore),
    ipaUs: wrapSlashes(usCore),
  };
}

/**
 * Composes UK & US IPA synchronously using offline lexicon + G2P fallback.
 * Never blocks on the network — ideal for instant Quizlet import previews!
 */
export function getInstantEnrichment(term: string, definition?: string): WordEnrichment {
  const posResult = detectPos(term, definition);
  const cleanTerm = posResult.cleanTerm;
  const cacheKey = normalizeLexiconKey(cleanTerm);

  const cached = enrichmentCache.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      pos: posResult.explicitMarker ? posResult.pos : cached.pos,
      posConfidence: posResult.explicitMarker ? 'high' : cached.posConfidence,
    };
  }

  const offline = lookupOfflineLexicon(cleanTerm);
  if (offline) {
    return {
      term: cleanTerm,
      ipaUk: offline.ipaUk,
      ipaUs: offline.ipaUs,
      ipaSource: 'offline',
      pos: posResult.explicitMarker ? posResult.pos : offline.pos,
      posConfidence: 'high',
      example: offline.example,
    };
  }

  // Multi-word phrase composition: check each word in offline lexicon before G2P
  const words = cleanTerm.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    let offlineHits = 0;
    const ukParts: string[] = [];
    const usParts: string[] = [];

    for (const w of words) {
      const hit = lookupOfflineLexicon(w);
      if (hit) {
        offlineHits++;
        ukParts.push(stripSlashes(hit.ipaUk));
        usParts.push(stripSlashes(hit.ipaUs));
      } else {
        const est = estimateSingleWordIpa(w);
        if (est.ipaUk) ukParts.push(stripSlashes(est.ipaUk));
        if (est.ipaUs) usParts.push(stripSlashes(est.ipaUs));
      }
    }

    return {
      term: cleanTerm,
      ipaUk: wrapSlashes(ukParts.join(' ')),
      ipaUs: wrapSlashes(usParts.join(' ')),
      ipaSource: offlineHits === words.length ? 'offline' : 'estimated',
      pos: posResult.pos,
      posConfidence: posResult.confidence,
    };
  }

  const estimated = estimateSingleWordIpa(cleanTerm);
  return {
    term: cleanTerm,
    ipaUk: estimated.ipaUk,
    ipaUs: estimated.ipaUs,
    ipaSource: 'estimated',
    pos: posResult.pos,
    posConfidence: posResult.confidence,
  };
}

interface DictionaryApiPhonetic {
  text?: string;
  audio?: string;
}

interface DictionaryApiEntry {
  word?: string;
  phonetic?: string;
  phonetics?: DictionaryApiPhonetic[];
  meanings?: Array<{
    partOfSpeech?: string;
    definitions?: Array<{
      definition?: string;
      example?: string;
    }>;
  }>;
}

interface ParsedApiWord {
  ipaUk?: string;
  ipaUs?: string;
  audioUkUrl?: string;
  audioUsUrl?: string;
  posList: string[];
  example?: string;
}

function looksUkIpa(text: string): boolean {
  return /[ɒ]|əʊ|ɪə|eə|ʊə|ɜː(?!r)|ɑː(?!r)/.test(text);
}

function looksUsIpa(text: string): boolean {
  return /oʊ|ɝ|ɚ|t̬|ɑːr|ɔːr/.test(text);
}

async function fetchDictionaryApiWord(
  word: string,
  externalSignal?: AbortSignal,
): Promise<ParsedApiWord | null> {
  if (typeof fetch !== 'function') return null;
  const encoded = encodeURIComponent(word.trim().toLowerCase());
  if (!encoded) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch(`${DICTIONARY_API_BASE}${encoded}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    if (!Array.isArray(json) || json.length === 0) return null;

    let ipaUk: string | undefined;
    let ipaUs: string | undefined;
    let genericIpa: string | undefined;
    let audioUkUrl: string | undefined;
    let audioUsUrl: string | undefined;
    const posList: string[] = [];
    let example: string | undefined;

    for (const rawEntry of json as DictionaryApiEntry[]) {
      if (rawEntry.phonetic && !genericIpa) {
        genericIpa = wrapSlashes(rawEntry.phonetic);
      }

      for (const p of rawEntry.phonetics ?? []) {
        const audio = p.audio?.trim() || '';
        const text = p.text ? wrapSlashes(p.text) : '';
        const lowerAudio = audio.toLowerCase();

        const isUkAudio = /-uk\.mp3|uk\.mp3|\/uk\//.test(lowerAudio);
        const isUsAudio = /-us\.mp3|us\.mp3|\/us\//.test(lowerAudio);

        if (isUkAudio) {
          if (!audioUkUrl) audioUkUrl = audio;
          if (text && !ipaUk) ipaUk = text;
        } else if (isUsAudio) {
          if (!audioUsUrl) audioUsUrl = audio;
          if (text && !ipaUs) ipaUs = text;
        } else if (text) {
          if (!ipaUk && looksUkIpa(text)) ipaUk = text;
          else if (!ipaUs && looksUsIpa(text)) ipaUs = text;
          else if (!genericIpa) genericIpa = text;
        }
      }

      for (const meaning of rawEntry.meanings ?? []) {
        if (meaning.partOfSpeech && !posList.includes(meaning.partOfSpeech)) {
          posList.push(meaning.partOfSpeech);
        }
        if (!example) {
          const foundEx = meaning.definitions?.find((d) => d.example)?.example;
          if (foundEx) example = foundEx;
        }
      }
    }

    if (!ipaUk && genericIpa) {
      ipaUk = looksUsIpa(genericIpa) ? deriveUkFromUsIpa(genericIpa) : genericIpa;
    }
    if (!ipaUs && genericIpa) {
      ipaUs = looksUkIpa(genericIpa) ? deriveUsFromUkIpa(genericIpa) : genericIpa;
    }
    if (ipaUk && !ipaUs) {
      ipaUs = deriveUsFromUkIpa(ipaUk);
    }
    if (ipaUs && !ipaUk) {
      ipaUk = deriveUkFromUsIpa(ipaUs);
    }

    return { ipaUk, ipaUs, audioUkUrl, audioUsUrl, posList, example };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Secondary CORS-enabled Wiktionary API fallback (especially useful for multi-word idioms,
 * phrasal verbs, and UK RP vs US GA IPA contrast when Free Dictionary API misses).
 */
async function fetchWiktionaryIpa(
  term: string,
  externalSignal?: AbortSignal,
): Promise<{ ipaUk?: string; ipaUs?: string } | null> {
  if (typeof fetch !== 'function') return null;
  const page = term.trim().toLowerCase().replace(/\s+/g, '_');
  if (!page) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const url = `${WIKTIONARY_API_BASE}?action=parse&page=${encodeURIComponent(page)}&prop=wikitext&format=json&origin=*`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { parse?: { wikitext?: { '*'?: string } } };
    const wikitext = data?.parse?.wikitext?.['*'];
    if (!wikitext) return null;

    // Limit scan to the English section if present
    const enMatch = wikitext.match(/==English==([\s\S]*?)(?:\n==[^=]|$)/);
    const section = enMatch ? enMatch[1] : wikitext.slice(0, 6000);

    let ipaUk: string | undefined;
    let ipaUs: string | undefined;
    let generic: string | undefined;

    for (const line of section.split('\n')) {
      if (!line.includes('{{IPA|en|')) continue;
      const ipaMatch = line.match(/\{\{IPA\|en\|(\/[^|}\]]+\/)/);
      if (!ipaMatch) continue;
      const ipa = wrapSlashes(ipaMatch[1]);
      if (/\b(RP|UK|Received Pronunciation)\b/i.test(line) && !ipaUk) {
        ipaUk = ipa;
      } else if (/\b(GA|US|General American)\b/i.test(line) && !ipaUs) {
        ipaUs = ipa;
      } else if (!generic) {
        generic = ipa;
      }
    }

    if (!ipaUk && !ipaUs && !generic) return null;
    if (!ipaUk) ipaUk = ipaUs ? deriveUkFromUsIpa(ipaUs) : generic;
    if (!ipaUs) ipaUs = ipaUk ? deriveUsFromUkIpa(ipaUk) : generic;
    return { ipaUk, ipaUs };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Asynchronous full dictionary enrichment:
 * 1. Checks local cache & offline curated lexicon
 * 2. Queries Free Dictionary API (with timeout & abort safety) for verified UK/US IPA,
 *    native MP3 audio URLs, POS, and example sentence
 * 3. For multi-word phrases, assembles word-by-word IPA
 * 4. Always falls back gracefully to deterministic UK/US IPA estimation offline
 */
export async function lookupWordEnrichment(
  term: string,
  definition?: string,
  signal?: AbortSignal,
): Promise<WordEnrichment> {
  const instant = getInstantEnrichment(term, definition);
  const cleanTerm = instant.term;
  if (!cleanTerm) return instant;

  const cacheKey = normalizeLexiconKey(cleanTerm);
  const cached = enrichmentCache.get(cacheKey);
  if (cached) return cached;

  const offline = lookupOfflineLexicon(cleanTerm);
  const words = cleanTerm.split(/\s+/).filter(Boolean);

  // Try direct API lookup for single words (and short phrases to also grab native MP3s if available)
  if (words.length === 1) {
    const api = await fetchDictionaryApiWord(cleanTerm, signal);
    if (api && (api.ipaUk || api.ipaUs || api.audioUkUrl || api.audioUsUrl)) {
      const posRes = detectPos(term, definition, api.posList);
      const result: WordEnrichment = {
        term: cleanTerm,
        ipaUk: offline?.ipaUk || api.ipaUk || instant.ipaUk,
        ipaUs: offline?.ipaUs || api.ipaUs || instant.ipaUs,
        audioUkUrl: api.audioUkUrl,
        audioUsUrl: api.audioUsUrl,
        ipaSource: offline ? 'offline' : 'dictionary',
        pos: posRes.explicitMarker ? posRes.pos : offline?.pos ?? posRes.pos,
        posConfidence: offline || api.posList.length > 0 ? 'high' : posRes.confidence,
        example: offline?.example || api.example,
      };
      enrichmentCache.set(cacheKey, result);
      return result;
    }

    if (!offline) {
      const wiki = await fetchWiktionaryIpa(cleanTerm, signal);
      if (wiki && (wiki.ipaUk || wiki.ipaUs)) {
        const result: WordEnrichment = {
          ...instant,
          ipaUk: wiki.ipaUk || instant.ipaUk,
          ipaUs: wiki.ipaUs || instant.ipaUs,
          ipaSource: 'dictionary',
        };
        enrichmentCache.set(cacheKey, result);
        return result;
      }
    }

    if (offline) {
      enrichmentCache.set(cacheKey, instant);
    }
    return instant;
  }

  // Multi-word phrase: if exact offline entry exists, keep its curated IPA
  if (offline) {
    enrichmentCache.set(cacheKey, instant);
    return instant;
  }

  // Try direct Wiktionary phrase lookup before word-by-word assembly
  const phraseWiki = await fetchWiktionaryIpa(cleanTerm, signal);
  if (phraseWiki && (phraseWiki.ipaUk || phraseWiki.ipaUs)) {
    const result: WordEnrichment = {
      ...instant,
      ipaUk: phraseWiki.ipaUk || instant.ipaUk,
      ipaUs: phraseWiki.ipaUs || instant.ipaUs,
      ipaSource: 'dictionary',
    };
    enrichmentCache.set(cacheKey, result);
    return result;
  }

  // Otherwise compose multi-word phrase IPA using offline + API per constituent word
  const ukParts: string[] = [];
  const usParts: string[] = [];
  let dictOrOfflineHits = 0;

  for (const word of words) {
    if (signal?.aborted) break;
    const wordHit = lookupOfflineLexicon(word);
    if (wordHit) {
      dictOrOfflineHits++;
      ukParts.push(stripSlashes(wordHit.ipaUk));
      usParts.push(stripSlashes(wordHit.ipaUs));
      continue;
    }
    const api = await fetchDictionaryApiWord(word, signal);
    if (api && (api.ipaUk || api.ipaUs)) {
      dictOrOfflineHits++;
      ukParts.push(stripSlashes(api.ipaUk || deriveUkFromUsIpa(api.ipaUs || '')));
      usParts.push(stripSlashes(api.ipaUs || deriveUsFromUkIpa(api.ipaUk || '')));
    } else {
      const est = estimateSingleWordIpa(word);
      ukParts.push(stripSlashes(est.ipaUk));
      usParts.push(stripSlashes(est.ipaUs));
    }
  }

  const composed: WordEnrichment = {
    term: cleanTerm,
    ipaUk: wrapSlashes(ukParts.filter(Boolean).join(' ')) || instant.ipaUk,
    ipaUs: wrapSlashes(usParts.filter(Boolean).join(' ')) || instant.ipaUs,
    ipaSource: dictOrOfflineHits > 0 ? 'dictionary' : 'estimated',
    pos: instant.pos,
    posConfidence: instant.posConfidence,
  };
  enrichmentCache.set(cacheKey, composed);
  return composed;
}

/**
 * Batch enriches an array of cards with concurrency cap (default 4) so bulk Quizlet imports
 * resolve IPA, audio URLs, and POS swiftly without triggering API rate limits.
 */
export async function enrichCardsBatch(
  cards: VocabCard[],
  options: BatchEnrichOptions = {},
): Promise<VocabCard[]> {
  const concurrency = Math.max(1, Math.min(8, options.concurrency ?? 4));
  const results = [...cards];
  let nextIndex = 0;
  let completed = 0;

  async function worker(): Promise<void> {
    while (nextIndex < cards.length) {
      if (options.signal?.aborted) return;
      const idx = nextIndex++;
      const card = cards[idx];
      const enriched = await lookupWordEnrichment(card.term, card.definition, options.signal);

      const updated: VocabCard = {
        ...card,
        ipaUk: card.ipaSource === 'manual' && card.ipaUk ? card.ipaUk : enriched.ipaUk || card.ipaUk,
        ipaUs: card.ipaSource === 'manual' && card.ipaUs ? card.ipaUs : enriched.ipaUs || card.ipaUs,
        audioUkUrl: enriched.audioUkUrl ?? card.audioUkUrl,
        audioUsUrl: enriched.audioUsUrl ?? card.audioUsUrl,
        ipaSource: card.ipaSource === 'manual' ? 'manual' : enriched.ipaSource,
        pos: card.posSource === 'manual' ? card.pos : enriched.pos,
        posConfidence: card.posSource === 'manual' ? 'high' : enriched.posConfidence,
        example: card.example || enriched.example,
        updatedAt: Date.now(),
      };

      results[idx] = updated;
      completed++;
      options.onProgress?.(completed, cards.length, updated);
    }
  }

  const workerCount = Math.min(concurrency, cards.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

// === Dual-Accent Audio Playback (Native MP3 + Web Speech API) ===

let activeAudioElement: HTMLAudioElement | null = null;

export function stopSpeaking(): void {
  if (activeAudioElement) {
    try {
      activeAudioElement.pause();
      activeAudioElement.currentTime = 0;
    } catch {
      // ignore pause errors
    }
    activeAudioElement = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore cancel errors in restricted environments
    }
  }
}

const UK_PREFERRED_VOICE_PATTERNS = [
  /google uk english female/i,
  /google uk english male/i,
  /microsoft (sonia|libby|ryan).*online/i,
  /serena|arthur|martha|daniel/i,
  /en[-_]gb/i,
];

const US_PREFERRED_VOICE_PATTERNS = [
  /google us english/i,
  /microsoft (aria|jenny|guy|ava).*online/i,
  /samantha|ava|allison|alex|nicky/i,
  /en[-_]us/i,
];

export function selectBestVoice(
  voices: SpeechSynthesisVoice[],
  accent: Accent,
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const targetLangPrefix = accent === 'uk' ? 'en-gb' : 'en-us';
  const patterns = accent === 'uk' ? UK_PREFERRED_VOICE_PATTERNS : US_PREFERRED_VOICE_PATTERNS;

  const matchingLocale = voices.filter((v) =>
    v.lang.toLowerCase().replace('_', '-').startsWith(targetLangPrefix),
  );
  const pool =
    matchingLocale.length > 0
      ? matchingLocale
      : voices.filter((v) => v.lang.toLowerCase().startsWith('en'));

  if (!pool.length) return null;

  let bestVoice = pool[0];
  let bestScore = -1;

  for (const voice of pool) {
    let score = 0;
    const haystack = `${voice.name} ${voice.lang}`;
    if (voice.lang.toLowerCase().replace('_', '-').startsWith(targetLangPrefix)) {
      score += 50;
    }
    patterns.forEach((pattern, idx) => {
      if (pattern.test(haystack)) {
        score += 30 - idx * 4;
      }
    });
    if (/natural|neural|enhanced|premium/i.test(voice.name)) {
      score += 15;
    }
    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  return bestVoice;
}

function playAudioUrl(url: string, options: SpeakOptions): Promise<boolean> {
  if (typeof Audio === 'undefined') return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    try {
      const audio = new Audio(url);
      activeAudioElement = audio;
      let settled = false;

      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (activeAudioElement === audio) activeAudioElement = null;
        if (ok) options.onEnd?.();
        resolve(ok);
      };

      audio.onplaying = () => options.onStart?.();
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.catch(() => finish(false));
      }
    } catch {
      resolve(false);
    }
  });
}

/**
 * Pronounces `term` in British English (`'uk'` / `en-GB`) or American English (`'us'` / `en-US`).
 * Uses native dictionary MP3 audio when provided at 1.0x speed, automatically falling back
 * to the highest-quality Web Speech API voice for the requested accent.
 */
export async function speakTerm(
  term: string,
  accent: Accent,
  options: SpeakOptions = {},
): Promise<SpeakResult> {
  const text = term.trim();
  if (!text) return { used: 'unavailable', accent };

  stopSpeaking();
  const rate = Math.min(2, Math.max(0.5, options.rate ?? 1.0));

  // Prefer native dictionary MP3 at normal speed
  if (options.audioUrl && Math.abs(rate - 1.0) < 0.05) {
    const played = await playAudioUrl(options.audioUrl, options);
    if (played) {
      return { used: 'audio', accent };
    }
  }

  // Fallback to Web Speech API
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    options.onEnd?.();
    return { used: 'unavailable', accent };
  }

  const synth = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = accent === 'uk' ? 'en-GB' : 'en-US';
  utterance.rate = rate;

  const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
  const voice = selectBestVoice(voices, accent);
  if (voice) {
    utterance.voice = voice;
  }

  return new Promise<SpeakResult>((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      options.onEnd?.();
      resolve({ used: 'speech-synthesis', accent, voiceName: voice?.name });
    };

    utterance.onstart = () => options.onStart?.();
    utterance.onend = done;
    utterance.onerror = done;

    try {
      synth.speak(utterance);
      // Safety timeout in headless browsers where speech events may not fire
      setTimeout(done, Math.max(2500, text.length * 140));
    } catch {
      done();
    }
  });
}
