import { beforeEach, describe, expect, it } from 'vitest';
import {
  LEGACY_DEMO_DECK_IDS,
  LEGACY_UNIT_DECK_IDS,
  TOA_ROOT_DECK_ID,
  TOEIC_THEMATIC_DECK_IDS,
} from '../data/starterDecks';
import { createEmptyFsrsState } from '../engine/fsrs';
import {
  addReviewLog,
  clearAllData,
  deleteCard,
  deleteDeck,
  exportFullBackup,
  importFullBackup,
  loadAppState,
  resetToStarterData,
  saveCard,
  saveDeck,
  saveSettings,
} from './db';
import {
  DEFAULT_USER_SETTINGS,
  POS_CATEGORIES,
  type Deck,
  type ReviewLog,
  type VocabCard,
} from '../types/vocab';

describe('Persistence Layer, TOEIC Thematic Hierarchy & v3 Migration', () => {
  beforeEach(async () => {
    await clearAllData();
  });

  it('auto-seeds clean TOEIC thematic hierarchy (TOA — TOEIC -> 10 thematic sub-decks, 629 cards, 0 fake logs) on first launch', async () => {
    const state = await loadAppState();
    expect(state.decks).toHaveLength(11);
    expect(state.decks[0]).toMatchObject({
      id: TOA_ROOT_DECK_ID,
      parentId: null,
      title: 'TOA — TOEIC',
    });

    const subDeckIds = state.decks.slice(1).map((d) => d.id);
    expect(subDeckIds).toEqual([...TOEIC_THEMATIC_DECK_IDS]);
    for (const sub of state.decks.slice(1)) {
      expect(sub.parentId).toBe(TOA_ROOT_DECK_ID);
    }

    expect(state.cards).toHaveLength(629);
    expect(state.reviewLogs).toEqual([]);

    for (const removedId of [...LEGACY_DEMO_DECK_IDS, ...LEGACY_UNIT_DECK_IDS]) {
      expect(state.decks.some((d) => d.id === removedId)).toBe(false);
    }

    for (const card of state.cards) {
      expect(TOEIC_THEMATIC_DECK_IDS).toContain(card.deckId);
      expect(card.ipaUk).toMatch(/^\/[^/]+\/$/);
      expect(card.ipaUs).toMatch(/^\/[^/]+\/$/);
      expect(POS_CATEGORIES).toContain(card.pos);
    }
  });

  it('runs idempotent migration v3-toeic-thematic-groups: removes old Unit 5.2 & demo decks, preserves FSRS reps/stability/starred & custom decks, remaps reviewLogs', async () => {
    const now = 1_700_000_000_000;
    const legacyState = {
      appliedMigrations: ['v2-toeic-only-hierarchy'],
      decks: [
        {
          id: TOA_ROOT_DECK_ID,
          parentId: null,
          title: 'TOA — TOEIC',
          description: 'Old unit-based description',
          tags: ['TOA', 'TOEIC'],
          createdAt: now - 20_000,
          updatedAt: now - 2_000,
        },
        {
          id: 'deck-toa-unit-5-2',
          parentId: TOA_ROOT_DECK_ID,
          title: 'Unit 5.2',
          description: 'Old unit sub-deck',
          tags: ['TOA', 'TOEIC', 'Unit 5.2'],
          createdAt: now - 5_000,
          updatedAt: now - 2_000,
        },
        {
          id: 'deck-ielts-academic',
          title: 'IELTS Academic Core',
          description: 'Legacy demo',
          tags: ['IELTS'],
          createdAt: now - 10_000,
          updatedAt: now - 8_000,
        },
        {
          id: 'deck-custom-user',
          parentId: null,
          title: 'My Custom Deck',
          description: 'User created deck',
          tags: ['Personal'],
          createdAt: now - 4_000,
          updatedAt: now - 3_000,
        },
      ],
      cards: [
        {
          id: 'card-toa52-01',
          deckId: 'deck-toa-unit-5-2',
          term: 'tax laws',
          definition: 'luật thuế',
          ipaUk: '/tæks lɔːz/',
          ipaUs: '/tæks lɑːz/',
          ipaSource: 'offline',
          pos: 'noun-phrase',
          posConfidence: 'high',
          posSource: 'auto',
          note: 'Ghi chú riêng của tôi về thuế',
          imageDataUrl: 'data:image/svg+xml;utf8,<svg></svg>',
          starred: true,
          fsrs: {
            due: now + 86_400_000 * 9,
            stability: 9.4,
            difficulty: 4.3,
            elapsedDays: 4,
            scheduledDays: 9,
            reps: 4,
            lapses: 1,
            state: 'review',
            lastReview: now - 86_400_000,
          },
          createdAt: now - 5_000,
          updatedAt: now - 1_000,
        },
        {
          id: 'card-ielts-01',
          deckId: 'deck-ielts-academic',
          term: 'resilient',
          definition: 'kiên cường',
          ipaUk: '/rɪˈzɪl.jənt/',
          ipaUs: '/rɪˈzɪl.jənt/',
          ipaSource: 'offline',
          pos: 'adjective',
          posConfidence: 'high',
          posSource: 'auto',
          starred: false,
          fsrs: createEmptyFsrsState(now),
          createdAt: now - 10_000,
          updatedAt: now - 10_000,
        },
        {
          id: 'card-custom-1',
          deckId: 'deck-custom-user',
          term: 'eloquent',
          definition: 'hùng biện',
          ipaUk: '/ˈel.ə.kwənt/',
          ipaUs: '/ˈel.ə.kwənt/',
          ipaSource: 'offline',
          pos: 'adjective',
          posConfidence: 'high',
          posSource: 'auto',
          starred: false,
          fsrs: createEmptyFsrsState(now),
          createdAt: now - 4_000,
          updatedAt: now - 4_000,
        },
      ],
      reviewLogs: [
        {
          id: 'log-demo-1',
          cardId: 'card-ielts-01',
          deckId: 'deck-ielts-academic',
          rating: 3,
          mode: 'fsrs',
          responseMs: 2000,
          reviewedAt: now - 86_400_000,
          scheduledDays: 3,
          stability: 3.17,
          difficulty: 5.0,
        },
        {
          id: 'log-toa-1',
          cardId: 'card-toa52-01',
          deckId: 'deck-toa-unit-5-2',
          rating: 3,
          mode: 'fsrs',
          responseMs: 1700,
          reviewedAt: now - 86_400_000,
          scheduledDays: 9,
          stability: 9.4,
          difficulty: 4.3,
        },
      ],
      settings: { ...DEFAULT_USER_SETTINGS, defaultAccent: 'uk' as const },
    };

    localStorage.setItem('lexifolio:state:v1', JSON.stringify(legacyState));

    const migrated = await loadAppState();

    // Old unit deck and legacy demo decks are gone
    expect(migrated.decks.some((d) => d.id === 'deck-toa-unit-5-2')).toBe(false);
    for (const legacyId of LEGACY_DEMO_DECK_IDS) {
      expect(migrated.decks.some((d) => d.id === legacyId)).toBe(false);
    }

    // Root + 10 thematic groups + 1 custom deck = 12 decks
    expect(migrated.decks).toHaveLength(12);
    expect(migrated.decks.some((d) => d.id === 'deck-custom-user')).toBe(true);
    expect(migrated.cards.some((c) => c.id === 'card-custom-1')).toBe(true);

    // Reviewed card `tax laws` carried forward its FSRS reps/stability, starred, custom note, and image into deck-toeic-finance!
    const migratedTaxLaws = migrated.cards.find((c) => c.term === 'tax laws');
    expect(migratedTaxLaws).toBeDefined();
    expect(migratedTaxLaws?.deckId).toBe('deck-toeic-finance');
    expect(migratedTaxLaws?.fsrs.reps).toBe(4);
    expect(migratedTaxLaws?.fsrs.stability).toBe(9.4);
    expect(migratedTaxLaws?.fsrs.lapses).toBe(1);
    expect(migratedTaxLaws?.starred).toBe(true);
    expect(migratedTaxLaws?.imageDataUrl).toBe('data:image/svg+xml;utf8,<svg></svg>');
    expect(migratedTaxLaws?.note).toBe('Ghi chú riêng của tôi về thuế');

    // Review log for tax laws was remapped to the new thematic cardId/deckId; demo log was purged
    expect(migrated.reviewLogs).toHaveLength(1);
    expect(migrated.reviewLogs[0]).toMatchObject({
      id: 'log-toa-1',
      cardId: migratedTaxLaws?.id,
      deckId: 'deck-toeic-finance',
    });
    expect(migrated.settings.defaultAccent).toBe('uk');

    // Idempotency: deleting a thematic sub-deck sticks across reload
    await deleteDeck('deck-toeic-prepositions');
    const afterDelete = await loadAppState();
    expect(afterDelete.decks.some((d) => d.id === 'deck-toeic-prepositions')).toBe(false);
    expect(afterDelete.decks.some((d) => d.id === 'deck-custom-user')).toBe(true);
  });

  it('supports hierarchical CRUD, cascading parent delete, settings persistence, backup round-trip, and reset', async () => {
    await loadAppState();
    const now = Date.now();

    const parentDeck: Deck = {
      id: 'deck-parent-1',
      parentId: null,
      title: 'Parent Course',
      description: 'Hierarchy test',
      tags: ['Test'],
      createdAt: now,
      updatedAt: now,
    };
    const subDeck: Deck = {
      id: 'deck-child-1',
      parentId: 'deck-parent-1',
      title: 'Sub Group 1',
      description: 'Child group',
      tags: ['Test'],
      createdAt: now + 100,
      updatedAt: now + 100,
    };
    await saveDeck(parentDeck);
    await saveDeck(subDeck);

    const childCard: VocabCard = {
      id: 'card-child-1',
      deckId: 'deck-child-1',
      term: 'eloquent',
      definition: 'hùng biện, lưu loát',
      ipaUk: '/ˈel.ə.kwənt/',
      ipaUs: '/ˈel.ə.kwənt/',
      ipaSource: 'offline',
      pos: 'adjective',
      posConfidence: 'high',
      posSource: 'auto',
      starred: true,
      fsrs: createEmptyFsrsState(now),
      createdAt: now,
      updatedAt: now,
    };
    await saveCard(childCard);

    const log: ReviewLog = {
      id: 'log-child-1',
      cardId: 'card-child-1',
      deckId: 'deck-child-1',
      rating: 3,
      mode: 'fsrs',
      responseMs: 1500,
      reviewedAt: now,
      scheduledDays: 3,
      stability: 3.173,
      difficulty: 5.2,
    };
    await addReviewLog(log);

    await saveSettings({
      defaultAccent: 'uk',
      autoPlayAudio: false,
      speechRate: 0.75,
      desiredRetention: 0.92,
      dailyNewLimit: 15,
      dailyReviewLimit: 80,
      showIpaOnFront: false,
      showPosBadge: true,
    });

    const reloaded = await loadAppState();
    expect(reloaded.decks.some((d) => d.id === 'deck-parent-1')).toBe(true);
    expect(reloaded.decks.find((d) => d.id === 'deck-child-1')?.parentId).toBe('deck-parent-1');
    expect(reloaded.cards.some((c) => c.id === 'card-child-1')).toBe(true);
    expect(reloaded.reviewLogs.some((l) => l.id === 'log-child-1')).toBe(true);
    expect(reloaded.settings.defaultAccent).toBe('uk');
    expect(reloaded.settings.desiredRetention).toBe(0.92);

    // Export full backup -> wipe -> restore
    const backup = await exportFullBackup();
    await clearAllData();
    const restored = await importFullBackup(backup);
    expect(restored.decks.some((d) => d.id === 'deck-child-1')).toBe(true);
    expect(restored.settings.defaultAccent).toBe('uk');

    // Delete single card
    await deleteCard('card-child-1');
    const afterCardDel = await loadAppState();
    expect(afterCardDel.cards.some((c) => c.id === 'card-child-1')).toBe(false);

    // Re-add card & log under subDeck, then delete parentDeck -> cascades cleanly
    await saveCard(childCard);
    await addReviewLog(log);
    await deleteDeck('deck-parent-1');
    const afterParentDel = await loadAppState();
    expect(afterParentDel.decks.some((d) => d.id === 'deck-parent-1')).toBe(false);
    expect(afterParentDel.decks.some((d) => d.id === 'deck-child-1')).toBe(false);
    expect(afterParentDel.cards.some((c) => c.id === 'card-child-1')).toBe(false);
    expect(afterParentDel.reviewLogs.some((l) => l.deckId === 'deck-child-1')).toBe(false);

    // Reset back to clean thematic TOEIC starter seed (11 decks, 629 cards, 0 logs)
    const reset = await resetToStarterData();
    expect(reset.decks).toHaveLength(11);
    expect(reset.decks[0].id).toBe(TOA_ROOT_DECK_ID);
    expect(reset.cards).toHaveLength(629);
    expect(reset.reviewLogs).toEqual([]);
  });
});
