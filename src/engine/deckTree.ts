import type { Deck, VocabCard } from '../types/vocab';

const naturalCollator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

/**
 * Returns root-level decks (decks without a parentId, or whose parent deck no longer exists).
 */
export function getRootDecks(decks: Deck[]): Deck[] {
  const byId = new Set(decks.map((d) => d.id));
  return decks.filter((d) => !d.parentId || d.parentId === d.id || !byId.has(d.parentId));
}

/**
 * Returns direct child sub-decks of `parentId`, sorted cleanly by createdAt ascending
 * (falling back to natural Vietnamese title order when timestamps match).
 */
export function getChildDecks(decks: Deck[], parentId: string): Deck[] {
  return decks
    .filter((d) => d.parentId === parentId && d.id !== parentId)
    .sort((a, b) => {
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return naturalCollator.compare(a.title, b.title);
    });
}

/**
 * Cycle-safe DFS returning `[deckId, ...descendantIds]`.
 */
export function getDescendantDeckIds(decks: Deck[], deckId: string): string[] {
  const result: string[] = [];
  const visited = new Set<string>();

  const visit = (id: string) => {
    if (visited.has(id)) return;
    visited.add(id);
    result.push(id);
    for (const child of getChildDecks(decks, id)) {
      visit(child.id);
    }
  };

  visit(deckId);
  return result;
}

/**
 * Returns all cards belonging to `deckId` OR any of its descendant sub-decks.
 */
export function getDeckCardsRecursive(
  decks: Deck[],
  cards: VocabCard[],
  deckId: string,
): VocabCard[] {
  const allowedIds = new Set(getDescendantDeckIds(decks, deckId));
  return cards.filter((c) => allowedIds.has(c.deckId));
}

/**
 * Returns the breadcrumb chain `[root, ..., deck]` for `deckId` (cycle-safe).
 */
export function getDeckAncestors(decks: Deck[], deckId: string): Deck[] {
  const byId = new Map(decks.map((d) => [d.id, d]));
  const chain: Deck[] = [];
  const visited = new Set<string>();

  let current = byId.get(deckId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    chain.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }

  return chain;
}

/**
 * Returns depth of `deckId` in the hierarchy (`0` for root deck, `1` for direct sub-deck).
 */
export function getDeckDepth(decks: Deck[], deckId: string): number {
  const ancestors = getDeckAncestors(decks, deckId);
  return Math.max(0, ancestors.length - 1);
}

/**
 * Validates whether `deckId` (or a brand-new deck when `deckId === null`) can be assigned
 * under `candidateParentId` while enforcing a clean max 2-level hierarchy:
 * - `null` (root deck) is always valid.
 * - `candidateParentId` must exist and be a root deck (`depth === 0`).
 * - Cannot be self (`candidateParentId === deckId`).
 * - If `deckId` already has child sub-decks, it cannot be nested under another parent.
 */
export function canAssignParent(
  decks: Deck[],
  deckId: string | null,
  candidateParentId: string | null,
): boolean {
  if (candidateParentId === null) return true;
  if (deckId !== null && candidateParentId === deckId) return false;

  const parent = decks.find((d) => d.id === candidateParentId);
  if (!parent) return false;

  // Enforce max 2-level hierarchy: parent itself must be a root deck (depth === 0)
  if (getDeckDepth(decks, parent.id) !== 0) return false;

  // A deck that already owns child sub-decks cannot become a sub-deck itself
  if (deckId !== null && getChildDecks(decks, deckId).length > 0) {
    return false;
  }

  return true;
}
