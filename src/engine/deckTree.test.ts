import { describe, expect, it } from 'vitest';
import { createEmptyFsrsState } from './fsrs';
import {
  canAssignParent,
  getChildDecks,
  getDeckAncestors,
  getDeckCardsRecursive,
  getDeckDepth,
  getDescendantDeckIds,
  getRootDecks,
} from './deckTree';
import type { Deck, VocabCard } from '../types/vocab';

function makeDeck(id: string, title: string, parentId: string | null = null, createdAt = 1000): Deck {
  return {
    id,
    parentId,
    title,
    description: '',
    tags: [],
    createdAt,
    updatedAt: createdAt,
  };
}

function makeCard(id: string, deckId: string): VocabCard {
  const now = 1_700_000_000_000;
  return {
    id,
    deckId,
    term: `term-${id}`,
    definition: `def-${id}`,
    ipaUk: '/tɜːm/',
    ipaUs: '/tɝːm/',
    ipaSource: 'offline',
    pos: 'noun',
    posConfidence: 'high',
    posSource: 'auto',
    starred: false,
    fsrs: createEmptyFsrsState(now),
    createdAt: now,
    updatedAt: now,
  };
}

describe('Hierarchical Deck Tree Engine (deckTree)', () => {
  const rootToeic = makeDeck('deck-toa-toeic', 'TOA — TOEIC', null, 100);
  const unit52 = makeDeck('deck-unit-5-2', 'Unit 5.2', 'deck-toa-toeic', 200);
  const unit53 = makeDeck('deck-unit-5-3', 'Unit 5.3', 'deck-toa-toeic', 300);
  const rootOther = makeDeck('deck-personal', 'Personal Notes', null, 400);
  const decks = [rootToeic, unit53, unit52, rootOther];

  it('lists root decks and sorted direct child sub-decks cleanly', () => {
    expect(getRootDecks(decks).map((d) => d.id)).toEqual(['deck-toa-toeic', 'deck-personal']);
    expect(getChildDecks(decks, 'deck-toa-toeic').map((d) => d.id)).toEqual([
      'deck-unit-5-2',
      'deck-unit-5-3',
    ]);
    expect(getChildDecks(decks, 'deck-personal')).toEqual([]);
  });

  it('treats orphaned decks whose parent no longer exists as root decks', () => {
    const orphan = makeDeck('deck-orphan', 'Orphan Unit', 'missing-parent', 500);
    const roots = getRootDecks([...decks, orphan]);
    expect(roots.map((d) => d.id)).toContain('deck-orphan');
  });

  it('computes descendant deck IDs and recursive card collections (cycle-safe)', () => {
    expect(getDescendantDeckIds(decks, 'deck-toa-toeic')).toEqual([
      'deck-toa-toeic',
      'deck-unit-5-2',
      'deck-unit-5-3',
    ]);
    expect(getDescendantDeckIds(decks, 'deck-unit-5-2')).toEqual(['deck-unit-5-2']);

    const cards = [
      makeCard('c0', 'deck-toa-toeic'),
      makeCard('c1', 'deck-unit-5-2'),
      makeCard('c2', 'deck-unit-5-3'),
      makeCard('c3', 'deck-personal'),
    ];
    expect(getDeckCardsRecursive(decks, cards, 'deck-toa-toeic').map((c) => c.id)).toEqual([
      'c0',
      'c1',
      'c2',
    ]);
    expect(getDeckCardsRecursive(decks, cards, 'deck-unit-5-2').map((c) => c.id)).toEqual(['c1']);

    // Cycle safety guard
    const cyclicA = makeDeck('a', 'A', 'b', 1);
    const cyclicB = makeDeck('b', 'B', 'a', 2);
    expect(getDescendantDeckIds([cyclicA, cyclicB], 'a')).toEqual(['a', 'b']);
    expect(getDeckAncestors([cyclicA, cyclicB], 'a').map((d) => d.id)).toEqual(['b', 'a']);
  });

  it('returns accurate breadcrumb ancestors and depth levels', () => {
    expect(getDeckAncestors(decks, 'deck-toa-toeic').map((d) => d.title)).toEqual(['TOA — TOEIC']);
    expect(getDeckAncestors(decks, 'deck-unit-5-2').map((d) => d.title)).toEqual([
      'TOA — TOEIC',
      'Unit 5.2',
    ]);
    expect(getDeckDepth(decks, 'deck-toa-toeic')).toBe(0);
    expect(getDeckDepth(decks, 'deck-unit-5-2')).toBe(1);
  });

  it('enforces strict max 2-level hierarchy rules in canAssignParent', () => {
    // Promoting any deck to root (null) is always allowed
    expect(canAssignParent(decks, 'deck-unit-5-2', null)).toBe(true);
    expect(canAssignParent(decks, null, null)).toBe(true);

    // Brand-new deck can be nested under a root deck, NOT under a sub-deck or missing deck
    expect(canAssignParent(decks, null, 'deck-toa-toeic')).toBe(true);
    expect(canAssignParent(decks, null, 'deck-personal')).toBe(true);
    expect(canAssignParent(decks, null, 'deck-unit-5-2')).toBe(false);
    expect(canAssignParent(decks, null, 'nonexistent')).toBe(false);

    // Leaf root deck can be moved under another root deck, but not under itself
    expect(canAssignParent(decks, 'deck-personal', 'deck-toa-toeic')).toBe(true);
    expect(canAssignParent(decks, 'deck-personal', 'deck-personal')).toBe(false);

    // Parent deck that already owns children CANNOT be nested under another parent
    expect(canAssignParent(decks, 'deck-toa-toeic', 'deck-personal')).toBe(false);
  });
});
