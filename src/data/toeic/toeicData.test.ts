import { describe, expect, it } from 'vitest';
import { lookupOfflineLexicon } from '../offlineLexicon';
import {
  createStarterData,
  LEGACY_DEMO_DECK_IDS,
  LEGACY_UNIT_DECK_IDS,
  TOA_ROOT_DECK_ID,
  TOEIC_THEMATIC_DECK_IDS,
  TOEIC_THEMATIC_GROUPS,
} from '../starterDecks';
import { TOEIC_MASTER_CARDS } from './index';
import { detectPos } from '../../engine/posDetector';
import { POS_CATEGORIES } from '../../types/vocab';

describe('Master Thematic TOEIC Curriculum & UK/US IPA Integrity', () => {
  it('organizes all 629 TOEIC cards across 10 thematic sub-decks under TOA — TOEIC with zero unit or legacy demo decks', () => {
    const seed = createStarterData(1_700_000_000_000);
    expect(TOEIC_THEMATIC_GROUPS).toHaveLength(10);
    expect(TOEIC_THEMATIC_DECK_IDS).toHaveLength(10);
    expect(TOEIC_MASTER_CARDS).toHaveLength(629);

    expect(seed.decks).toHaveLength(11); // 1 root + 10 thematic sub-decks
    expect(seed.decks[0]).toMatchObject({
      id: TOA_ROOT_DECK_ID,
      parentId: null,
      title: 'TOA — TOEIC',
    });

    const subDecks = seed.decks.slice(1);
    for (const sub of subDecks) {
      expect(sub.parentId).toBe(TOA_ROOT_DECK_ID);
      expect(sub.title.toLowerCase()).not.toContain('unit');
    }

    for (const legacyId of [...LEGACY_DEMO_DECK_IDS, ...LEGACY_UNIT_DECK_IDS]) {
      expect(seed.decks.some((d) => d.id === legacyId)).toBe(false);
    }

    expect(seed.cards).toHaveLength(629);
    expect(seed.reviewLogs).toEqual([]);
  });

  it('has 0 duplicate normalized terms, 100% valid POS, 100% valid UK & US IPA, and 0ms offline lexicon parity', () => {
    const groupIdSet = new Set(TOEIC_THEMATIC_DECK_IDS);
    const seenTerms = new Set<string>();
    const seenIds = new Set<string>();

    for (const card of TOEIC_MASTER_CARDS) {
      expect(seenIds.has(card.id)).toBe(false);
      seenIds.add(card.id);

      expect(groupIdSet.has(card.groupId)).toBe(true);
      expect(card.term.trim().length).toBeGreaterThan(0);
      expect(card.definition.trim().length).toBeGreaterThan(0);
      expect(card.example.trim().length).toBeGreaterThan(10);
      expect(POS_CATEGORIES).toContain(card.pos);

      const norm = card.term.trim().toLowerCase().replace(/\s+/g, ' ');
      expect(seenTerms.has(norm)).toBe(false);
      seenTerms.add(norm);

      // Strict UK & US IPA format check
      expect(card.ipaUk).toMatch(/^\/[^/]+\/$/);
      expect(card.ipaUs).toMatch(/^\/[^/]+\/$/);
      expect(card.ipaUk).not.toMatch(/[(){}|[\]0-9]/);
      expect(card.ipaUs).not.toMatch(/[(){}|[\]0-9]/);

      // Instant 0ms offline lookup availability
      const hit = lookupOfflineLexicon(card.term);
      expect(hit).not.toBeNull();
      expect(hit?.ipaUk).toMatch(/^\/[^/]+\/$/);
      expect(hit?.ipaUs).toMatch(/^\/[^/]+\/$/);
    }
  });

  it('includes key user terms from TOA.xlsx, Reading A, Unit 5.1, Unit 5.2 plus ETS Prepositions & Conjunctions', () => {
    const byTerm = new Map(TOEIC_MASTER_CARDS.map((c) => [c.term.toLowerCase(), c]));

    // Unit 5.2 & audited fixes
    expect(byTerm.get('tax laws')?.groupId).toBe('deck-toeic-finance');
    expect(byTerm.get('customer service desk')?.definition).toContain('quầy dịch vụ khách hàng');
    expect(byTerm.get('sales figures')?.definition).toContain('doanh số');
    expect(byTerm.get('q&a session')?.ipaUk).toBe('/ˌkjuː.əndˈeɪ ˈseʃ.ən/');
    expect(byTerm.get('operations & infrastructure')?.groupId).toBe('deck-toeic-operations');

    // Unit 5.1, Reading A & TOA.xlsx terms
    expect(byTerm.get('hiring committee')).toBeDefined();
    expect(byTerm.get('headquarters')).toBeDefined();
    expect(byTerm.get('aisle seat')?.ipaUk).toBe('/aɪl siːt/');
    expect(byTerm.get('brochure')?.ipaUk).toBe('/ˈbrəʊ.ʃər/');
    expect(byTerm.get('brochure')?.ipaUs).toBe('/broʊˈʃʊr/');
    expect(byTerm.get('inventory')?.ipaUk).not.toBe(byTerm.get('inventory')?.ipaUs);

    // ETS Prepositions & Conjunctions
    expect(byTerm.get('in accordance with')?.groupId).toBe('deck-toeic-prepositions');
    expect(byTerm.get('on behalf of')?.groupId).toBe('deck-toeic-prepositions');
    expect(byTerm.get('due to')?.groupId).toBe('deck-toeic-prepositions');
    expect(byTerm.get('not only ... but also')?.groupId).toBe('deck-toeic-conjunctions');
    expect(byTerm.get('although')?.groupId).toBe('deck-toeic-conjunctions');
    expect(byTerm.get('provided that')?.groupId).toBe('deck-toeic-conjunctions');
    expect(byTerm.get('however')?.groupId).toBe('deck-toeic-conjunctions');

    // Auto POS detector cleanly identifies prepositions, prepositional phrases & conjunctions
    expect(detectPos('in accordance with').pos).toBe('prepositional-phrase');
    expect(detectPos('provided that').pos).toBe('conjunction');
    expect(detectPos('not only ... but also').pos).toBe('conjunction');
    expect(detectPos('despite').pos).toBe('preposition');
  });
});
