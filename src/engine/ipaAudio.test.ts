import { afterEach, describe, expect, it, vi } from 'vitest';
import { OFFLINE_LEXICON } from '../data/offlineLexicon';
import { createEmptyFsrsState } from './fsrs';
import {
  clearEnrichmentCache,
  deriveUkFromUsIpa,
  deriveUsFromUkIpa,
  enrichCardsBatch,
  estimateSingleWordIpa,
  getInstantEnrichment,
  lookupWordEnrichment,
  selectBestVoice,
  speakTerm,
} from './ipaAudio';
import type { VocabCard } from '../types/vocab';

describe('IPA, Offline Lexicon & Dual-Accent Audio Engine', () => {
  afterEach(() => {
    clearEnrichmentCache();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('ships 250+ curated offline lexicon entries with valid UK & US IPA', () => {
    const entries = Object.entries(OFFLINE_LEXICON);
    expect(entries.length).toBeGreaterThanOrEqual(250);
    for (const [, entry] of entries) {
      expect(entry.ipaUk.startsWith('/') && entry.ipaUk.endsWith('/')).toBe(true);
      expect(entry.ipaUs.startsWith('/') && entry.ipaUs.endsWith('/')).toBe(true);
      expect(entry.pos).toBeTruthy();
    }
  });

  it('resolves distinct UK vs US IPA immediately from offline lexicon and composes unseen phrases', () => {
    const schedule = getInstantEnrichment('schedule');
    expect(schedule.ipaSource).toBe('offline');
    expect(schedule.ipaUk).toBe('/ˈʃed.juːl/');
    expect(schedule.ipaUs).toBe('/ˈskedʒ.uːl/');
    expect(schedule.ipaUk).not.toBe(schedule.ipaUs);

    const opportunity = getInstantEnrichment('opportunity');
    expect(opportunity.ipaSource).toBe('offline');
    expect(opportunity.ipaUk).toBe('/ˌɒp.əˈtʃuː.nə.ti/');
    expect(opportunity.ipaUs).toBe('/ˌɑː.pɚˈtuː.nə.t̬i/');

    const putOff = getInstantEnrichment('put off');
    expect(putOff.ipaSource).toBe('offline');
    expect(putOff.pos).toBe('phrasal-verb');
    expect(putOff.ipaUk).toBe('/pʊt ɒf/');
    expect(putOff.ipaUs).toBe('/pʊt ɑːf/');

    // Unseen phrase composed from offline lexicon words
    const composed = getInstantEnrichment('modern coffee process');
    expect(composed.ipaSource).toBe('offline');
    expect(composed.ipaUk).toContain('ˈkɒf.i');
    expect(composed.ipaUs).toContain('ˈkɑː.fi');

    // Rare unseen single word falls back to deterministic G2P estimator
    const rare = getInstantEnrichment('hyperbolization');
    expect(rare.ipaSource).toBe('estimated');
    expect(rare.ipaUk.startsWith('/') && rare.ipaUk.endsWith('/')).toBe(true);
    expect(rare.ipaUs.startsWith('/') && rare.ipaUs.endsWith('/')).toBe(true);

    const est = estimateSingleWordIpa('starlight');
    expect(est.ipaUk).toContain('ɑː');
    expect(est.ipaUs).toContain('ɑːr');
  });

  it('derives UK/US counterpart IPA accurately when only one accent is returned', () => {
    expect(deriveUsFromUkIpa('/ˈfəʊ.kəs/')).toBe('/ˈfoʊ.kəs/');
    expect(deriveUkFromUsIpa('/ˈfoʊ.kəs/')).toBe('/ˈfəʊ.kəs/');
  });

  it('parses Free Dictionary API UK & US phonetics, audio URLs, POS, and example', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          word: 'serendipity',
          phonetics: [
            {
              text: '/ˌser.ənˈdɪp.ə.ti/',
              audio: 'https://api.dictionaryapi.dev/media/pronunciations/en/serendipity-uk.mp3',
            },
            {
              text: '/ˌser.ənˈdɪp.ə.t̬i/',
              audio: 'https://api.dictionaryapi.dev/media/pronunciations/en/serendipity-us.mp3',
            },
          ],
          meanings: [
            {
              partOfSpeech: 'noun',
              definitions: [{ definition: 'fortunate discovery', example: 'Finding that café was pure serendipity.' }],
            },
          ],
        },
      ],
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await lookupWordEnrichment('serendipity', 'sự tình cờ may mắn');
    expect(res.ipaSource).toBe('dictionary');
    expect(res.ipaUk).toBe('/ˌser.ənˈdɪp.ə.ti/');
    expect(res.ipaUs).toBe('/ˌser.ənˈdɪp.ə.t̬i/');
    expect(res.audioUkUrl).toContain('-uk.mp3');
    expect(res.audioUsUrl).toContain('-us.mp3');
    expect(res.pos).toBe('noun');
    expect(res.example).toContain('serendipity');
  });

  it('falls back to Wiktionary API when Free Dictionary API misses, and degrades cleanly offline', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('dictionaryapi.dev')) {
        return { ok: false, status: 404 };
      }
      if (url.includes('wiktionary.org')) {
        return {
          ok: true,
          json: async () => ({
            parse: {
              wikitext: {
                '*': '==English==\n* {{a|RP}} {{IPA|en|/ˈbɑːθ/}}\n* {{a|GA}} {{IPA|en|/ˈbæθ/}}\n',
              },
            },
          }),
        };
      }
      return { ok: false };
    });
    vi.stubGlobal('fetch', fetchMock);

    const wikiRes = await lookupWordEnrichment('bath');
    expect(wikiRes.ipaSource).toBe('dictionary');
    expect(wikiRes.ipaUk).toBe('/ˈbɑːθ/');
    expect(wikiRes.ipaUs).toBe('/ˈbæθ/');

    // Total network failure still produces estimated IPA
    clearEnrichmentCache();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const offlineFallback = await lookupWordEnrichment('quasar');
    expect(offlineFallback.ipaSource).toBe('estimated');
    expect(offlineFallback.ipaUk).toMatch(/^\/.+\/$/);
  });

  it('batch enriches cards with concurrency and respects manual POS/IPA overrides', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const now = Date.now();
    const cards: VocabCard[] = [
      {
        id: 'c1',
        deckId: 'd1',
        term: 'ubiquitous',
        definition: 'phổ biến',
        ipaUk: '',
        ipaUs: '',
        ipaSource: 'estimated',
        pos: 'other',
        posConfidence: 'low',
        posSource: 'auto',
        starred: false,
        fsrs: createEmptyFsrsState(now),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'c2',
        deckId: 'd1',
        term: 'resilient',
        definition: 'kiên cường',
        ipaUk: '/custom-uk/',
        ipaUs: '/custom-us/',
        ipaSource: 'manual',
        pos: 'noun',
        posConfidence: 'high',
        posSource: 'manual',
        starred: false,
        fsrs: createEmptyFsrsState(now),
        createdAt: now,
        updatedAt: now,
      },
    ];

    const progressSteps: number[] = [];
    const enriched = await enrichCardsBatch(cards, {
      concurrency: 2,
      onProgress: (done) => progressSteps.push(done),
    });

    expect(progressSteps).toEqual([1, 2]);
    expect(enriched[0].ipaUk).toBe('/juːˈbɪk.wɪ.təs/');
    expect(enriched[0].pos).toBe('adjective');
    // Manual card stays untouched
    expect(enriched[1].ipaUk).toBe('/custom-uk/');
    expect(enriched[1].pos).toBe('noun');
  });

  it('selects optimal UK vs US voices and handles speech playback gracefully', async () => {
    const fakeVoices = [
      { name: 'Microsoft David', lang: 'en-US' },
      { name: 'Google US English', lang: 'en-US' },
      { name: 'Google UK English Female', lang: 'en-GB' },
      { name: 'Daniel', lang: 'en-GB' },
    ] as unknown as SpeechSynthesisVoice[];

    expect(selectBestVoice(fakeVoices, 'uk')?.name).toBe('Google UK English Female');
    expect(selectBestVoice(fakeVoices, 'us')?.name).toBe('Google US English');

    // In jsdom without speechSynthesis, returns 'unavailable' cleanly without throwing
    const result = await speakTerm('ubiquitous', 'uk');
    expect(result.accent).toBe('uk');
    expect(['unavailable', 'speech-synthesis', 'audio']).toContain(result.used);
  });
});
