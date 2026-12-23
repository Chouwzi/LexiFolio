import {
  createStarterData,
  createToaRootDeck,
  createToeicThematicCards,
  createToeicThematicDecks,
  LEGACY_DEMO_DECK_IDS,
  LEGACY_UNIT_DECK_IDS,
  SYNCABLE_CURATED_DECK_IDS,
  TOA_ROOT_DECK_ID,
  TOEIC_THEMATIC_DECK_IDS,
} from '../data/starterDecks';
import { getDescendantDeckIds } from '../engine/deckTree';
import {
  DEFAULT_USER_SETTINGS,
  type Deck,
  type LexiFolioBackup,
  type ReviewLog,
  type UserSettings,
  type VocabCard,
} from '../types/vocab';

export interface AppPersistedState {
  decks: Deck[];
  cards: VocabCard[];
  reviewLogs: ReviewLog[];
  settings: UserSettings;
}

const DB_NAME = 'lexifolio-db';
const DB_VERSION = 1;
const STORE_DECKS = 'decks';
const STORE_CARDS = 'cards';
const STORE_LOGS = 'reviewLogs';
const STORE_META = 'meta';

const LS_KEY = 'lexifolio:state:v1';
const META_SYNCED_DECK_IDS = 'syncedDeckIds';
const META_APPLIED_MIGRATIONS = 'appliedMigrations';

export const MIGRATION_V2_TOEIC_ONLY_HIERARCHY = 'v2-toeic-only-hierarchy';
export const MIGRATION_V3_TOEIC_THEMATIC_GROUPS = 'v3-toeic-thematic-groups';
const ALL_MIGRATIONS: readonly string[] = [
  MIGRATION_V2_TOEIC_ONLY_HIERARCHY,
  MIGRATION_V3_TOEIC_THEMATIC_GROUPS,
];

interface PersistedFallbackEnvelope extends AppPersistedState {
  syncedDeckIds?: string[];
  appliedMigrations?: string[];
}

// In-memory fallback for environments where both IndexedDB & localStorage are restricted
let memoryStore: PersistedFallbackEnvelope | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function hasLocalStorage(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const probe = '__lexifolio_probe__';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DECKS)) {
        db.createObjectStore(STORE_DECKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CARDS)) {
        const cardStore = db.createObjectStore(STORE_CARDS, { keyPath: 'id' });
        cardStore.createIndex('deckId', 'deckId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_LOGS)) {
        const logStore = db.createObjectStore(STORE_LOGS, { keyPath: 'id' });
        logStore.createIndex('cardId', 'cardId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function txGetAll<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

function txGet<T>(db: IDBDatabase, storeName: string, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

function normalizeStringList(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(
    new Set(ids.filter((id): id is string => typeof id === 'string' && id.length > 0)),
  );
}

function normalizeTermKey(term: string): string {
  return term
    .trim()
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ');
}

function toPublicState(envelope: PersistedFallbackEnvelope): AppPersistedState {
  return {
    decks: envelope.decks,
    cards: envelope.cards,
    reviewLogs: envelope.reviewLogs,
    settings: envelope.settings,
  };
}

function readLocalFallbackEnvelope(): PersistedFallbackEnvelope | null {
  if (hasLocalStorage()) {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedFallbackEnvelope>;
        return {
          decks: Array.isArray(parsed.decks) ? parsed.decks : [],
          cards: Array.isArray(parsed.cards) ? parsed.cards : [],
          reviewLogs: Array.isArray(parsed.reviewLogs) ? parsed.reviewLogs : [],
          settings: { ...DEFAULT_USER_SETTINGS, ...(parsed.settings ?? {}) },
          syncedDeckIds: normalizeStringList(parsed.syncedDeckIds),
          appliedMigrations: normalizeStringList(parsed.appliedMigrations),
        };
      }
    } catch {
      // fall through
    }
  }
  return memoryStore;
}

function writeLocalFallback(
  state: AppPersistedState,
  meta?: { syncedDeckIds?: string[]; appliedMigrations?: string[] },
): void {
  const prev = readLocalFallbackEnvelope();
  const resolvedSynced =
    meta?.syncedDeckIds !== undefined
      ? normalizeStringList(meta.syncedDeckIds)
      : normalizeStringList(prev?.syncedDeckIds);
  const resolvedMigrations =
    meta?.appliedMigrations !== undefined
      ? normalizeStringList(meta.appliedMigrations)
      : normalizeStringList(prev?.appliedMigrations);

  const envelope: PersistedFallbackEnvelope = {
    decks: state.decks,
    cards: state.cards,
    reviewLogs: state.reviewLogs,
    settings: state.settings,
    syncedDeckIds: resolvedSynced,
    appliedMigrations: resolvedMigrations,
  };
  memoryStore = envelope;
  if (hasLocalStorage()) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(envelope));
    } catch {
      // Ignore quota errors; memoryStore still keeps state alive
    }
  }
}

async function writeFullStateToIdb(
  state: AppPersistedState,
  meta: { syncedDeckIds?: string[]; appliedMigrations?: string[] } = {},
): Promise<void> {
  const syncedDeckIds = normalizeStringList(
    meta.syncedDeckIds ?? [...SYNCABLE_CURATED_DECK_IDS],
  );
  const appliedMigrations = normalizeStringList(
    meta.appliedMigrations ?? [...ALL_MIGRATIONS],
  );

  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_DECKS, STORE_CARDS, STORE_LOGS, STORE_META],
        'readwrite',
      );
      const deckStore = tx.objectStore(STORE_DECKS);
      const cardStore = tx.objectStore(STORE_CARDS);
      const logStore = tx.objectStore(STORE_LOGS);
      const metaStore = tx.objectStore(STORE_META);

      deckStore.clear();
      cardStore.clear();
      logStore.clear();

      for (const d of state.decks) deckStore.put(d);
      for (const c of state.cards) cardStore.put(c);
      for (const l of state.reviewLogs) logStore.put(l);
      metaStore.put({ key: 'settings', value: state.settings });
      metaStore.put({ key: 'seeded', value: true });
      metaStore.put({ key: META_SYNCED_DECK_IDS, value: syncedDeckIds });
      metaStore.put({ key: META_APPLIED_MIGRATIONS, value: appliedMigrations });

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function readFullStateFromIdb(): Promise<{
  seeded: boolean;
  syncedDeckIds: string[];
  appliedMigrations: string[];
  state: AppPersistedState;
}> {
  const db = await openDatabase();
  try {
    const [decks, cards, reviewLogs, settingsMeta, seededMeta, syncedMeta, migrationsMeta] =
      await Promise.all([
        txGetAll<Deck>(db, STORE_DECKS),
        txGetAll<VocabCard>(db, STORE_CARDS),
        txGetAll<ReviewLog>(db, STORE_LOGS),
        txGet<{ key: string; value: UserSettings }>(db, STORE_META, 'settings'),
        txGet<{ key: string; value: boolean }>(db, STORE_META, 'seeded'),
        txGet<{ key: string; value: string[] }>(db, STORE_META, META_SYNCED_DECK_IDS),
        txGet<{ key: string; value: string[] }>(db, STORE_META, META_APPLIED_MIGRATIONS),
      ]);

    return {
      seeded: Boolean(seededMeta?.value) || decks.length > 0,
      syncedDeckIds: normalizeStringList(syncedMeta?.value),
      appliedMigrations: normalizeStringList(migrationsMeta?.value),
      state: {
        decks,
        cards,
        reviewLogs,
        settings: { ...DEFAULT_USER_SETTINGS, ...(settingsMeta?.value ?? {}) },
      },
    };
  } finally {
    db.close();
  }
}

/**
 * Idempotent progress-preserving migration `v3-toeic-thematic-groups`:
 * 1. Snapshots user progress on existing TOEIC/unit cards by normalized lowercase term
 *    (`fsrs`, `starred`, `imageDataUrl`, custom `note`, and old `id` for reviewLog remapping).
 * 2. Purges legacy demo decks (`LEGACY_DEMO_DECK_IDS`) and legacy unit deck (`deck-toa-unit-5-2`),
 *    while preserving ALL unrelated custom user-created decks, cards, and review logs.
 * 3. Upserts root `TOA — TOEIC` (`deck-toa-toeic`) + all 10 thematic TOEIC sub-decks + all 629 cards,
 *    carrying forward any matched FSRS progress/stars/images and remapping reviewLogs seamlessly.
 * 4. Records `'v3-toeic-thematic-groups'` in `appliedMigrations` so subsequent user edits/deletes stick.
 */
function applyMigrations(
  state: AppPersistedState,
  syncedDeckIds: string[],
  appliedMigrations: string[],
): {
  changed: boolean;
  nextState: AppPersistedState;
  nextSyncedDeckIds: string[];
  nextAppliedMigrations: string[];
} {
  const migrationSet = new Set(appliedMigrations);
  if (migrationSet.has(MIGRATION_V3_TOEIC_THEMATIC_GROUPS)) {
    return {
      changed: false,
      nextState: state,
      nextSyncedDeckIds: syncedDeckIds,
      nextAppliedMigrations: appliedMigrations,
    };
  }

  const now = Date.now();
  const legacyDemoSet = new Set<string>(LEGACY_DEMO_DECK_IDS);
  const legacyUnitSet = new Set<string>(LEGACY_UNIT_DECK_IDS);
  const thematicDeckSet = new Set<string>(TOEIC_THEMATIC_DECK_IDS);
  const managedDeckSet = new Set<string>([
    TOA_ROOT_DECK_ID,
    ...LEGACY_DEMO_DECK_IDS,
    ...LEGACY_UNIT_DECK_IDS,
    ...TOEIC_THEMATIC_DECK_IDS,
  ]);

  // 1. Snapshot progress from existing TOEIC / unit / thematic cards by normalized term
  const progressByTerm = new Map<string, VocabCard>();
  for (const card of state.cards) {
    if (legacyDemoSet.has(card.deckId)) continue;
    const isToeicManaged =
      legacyUnitSet.has(card.deckId) ||
      thematicDeckSet.has(card.deckId) ||
      card.deckId === TOA_ROOT_DECK_ID;
    if (!isToeicManaged) continue;

    const key = normalizeTermKey(card.term);
    if (!key) continue;
    const existing = progressByTerm.get(key);
    // Prefer the card with more FSRS reps / starred / image if duplicates existed
    if (
      !existing ||
      card.fsrs.reps > existing.fsrs.reps ||
      (card.fsrs.reps === existing.fsrs.reps && card.updatedAt > existing.updatedAt)
    ) {
      progressByTerm.set(key, card);
    }
  }

  // 2. Preserve all unrelated custom user decks & their cards
  const customDecks = state.decks.filter((d) => !managedDeckSet.has(d.id));
  const customDeckIds = new Set(customDecks.map((d) => d.id));
  const customCards = state.cards.filter((c) => customDeckIds.has(c.deckId));
  // Also preserve any cards placed directly on TOA_ROOT_DECK_ID that aren't in the thematic seed
  const freshThematicCards = createToeicThematicCards(now);
  const thematicTermSet = new Set(freshThematicCards.map((c) => normalizeTermKey(c.term)));
  const customRootCards = state.cards.filter(
    (c) => c.deckId === TOA_ROOT_DECK_ID && !thematicTermSet.has(normalizeTermKey(c.term)),
  );

  // 3. Build thematic cards carrying forward matched FSRS progress + remap old cardIds -> new IDs
  const remappedCardIdMap = new Map<string, { cardId: string; deckId: string }>();

  const mergedThematicCards: VocabCard[] = freshThematicCards.map((fresh) => {
    const key = normalizeTermKey(fresh.term);
    const prev = progressByTerm.get(key);
    if (!prev) return fresh;

    remappedCardIdMap.set(prev.id, { cardId: fresh.id, deckId: fresh.deckId });

    const hasUserProgress = prev.fsrs.reps > 0 || prev.fsrs.state !== 'new';
    const preserveCustomNote =
      prev.note &&
      prev.note.trim().length > 0 &&
      !prev.note.startsWith('File PDF gốc') &&
      !prev.note.startsWith('Lưu ý: File PDF gốc');

    return {
      ...fresh,
      starred: prev.starred,
      imageDataUrl: prev.imageDataUrl ?? fresh.imageDataUrl,
      note: preserveCustomNote ? prev.note : fresh.note,
      fsrs: hasUserProgress ? prev.fsrs : fresh.fsrs,
      updatedAt: Math.max(fresh.updatedAt, prev.updatedAt),
    };
  });

  // Also map any other old unit cards matching by normalized term in case of duplicate old IDs
  for (const oldCard of state.cards) {
    if (legacyUnitSet.has(oldCard.deckId) && !remappedCardIdMap.has(oldCard.id)) {
      const key = normalizeTermKey(oldCard.term);
      const matched = mergedThematicCards.find((c) => normalizeTermKey(c.term) === key);
      if (matched) {
        remappedCardIdMap.set(oldCard.id, { cardId: matched.id, deckId: matched.deckId });
      }
    }
  }

  // 4. Preserve & remap reviewLogs (dropping only legacy demo logs)
  const keptCardIds = new Set([
    ...mergedThematicCards.map((c) => c.id),
    ...customCards.map((c) => c.id),
    ...customRootCards.map((c) => c.id),
  ]);
  const legacyDemoCardIds = new Set(
    state.cards.filter((c) => legacyDemoSet.has(c.deckId)).map((c) => c.id),
  );

  const nextLogs: ReviewLog[] = [];
  for (const log of state.reviewLogs) {
    if (legacyDemoSet.has(log.deckId) || legacyDemoCardIds.has(log.cardId)) continue;
    const remapped = remappedCardIdMap.get(log.cardId);
    if (remapped) {
      nextLogs.push({
        ...log,
        cardId: remapped.cardId,
        deckId: remapped.deckId,
      });
    } else if (keptCardIds.has(log.cardId)) {
      nextLogs.push(log);
    }
  }

  // 5. Assemble root TOA — TOEIC + 10 thematic sub-decks + custom user decks
  const existingRoot = state.decks.find((d) => d.id === TOA_ROOT_DECK_ID);
  const freshRoot = createToaRootDeck(now);
  const rootDeck: Deck = existingRoot
    ? {
        ...freshRoot,
        createdAt: Math.min(existingRoot.createdAt, freshRoot.createdAt),
        updatedAt: now,
      }
    : freshRoot;

  const thematicSubDecks = createToeicThematicDecks(now);

  migrationSet.add(MIGRATION_V2_TOEIC_ONLY_HIERARCHY);
  migrationSet.add(MIGRATION_V3_TOEIC_THEMATIC_GROUPS);
  const syncedSet = new Set([...syncedDeckIds, ...SYNCABLE_CURATED_DECK_IDS]);

  return {
    changed: true,
    nextState: {
      ...state,
      decks: [rootDeck, ...thematicSubDecks, ...customDecks],
      cards: [...mergedThematicCards, ...customRootCards, ...customCards],
      reviewLogs: nextLogs,
    },
    nextSyncedDeckIds: Array.from(syncedSet),
    nextAppliedMigrations: Array.from(migrationSet),
  };
}

/**
 * Loads full application state from IndexedDB (or localStorage fallback).
 * Seeds clean TOEIC-only thematic hierarchy (`TOA — TOEIC` -> 10 thematic groups, 629 cards)
 * on first launch, and runs idempotent migration `v3-toeic-thematic-groups` on existing DBs.
 */
export async function loadAppState(): Promise<AppPersistedState> {
  const freshMeta = {
    syncedDeckIds: [...SYNCABLE_CURATED_DECK_IDS],
    appliedMigrations: [...ALL_MIGRATIONS],
  };

  if (hasIndexedDb()) {
    try {
      const { seeded, syncedDeckIds, appliedMigrations, state } = await readFullStateFromIdb();
      if (seeded) {
        const migrated = applyMigrations(state, syncedDeckIds, appliedMigrations);
        if (migrated.changed) {
          await writeFullStateToIdb(migrated.nextState, {
            syncedDeckIds: migrated.nextSyncedDeckIds,
            appliedMigrations: migrated.nextAppliedMigrations,
          });
        }
        writeLocalFallback(migrated.nextState, {
          syncedDeckIds: migrated.nextSyncedDeckIds,
          appliedMigrations: migrated.nextAppliedMigrations,
        });
        return migrated.nextState;
      }
      // First launch — seed clean thematic TOEIC curriculum
      const seed = createStarterData();
      const initial: AppPersistedState = {
        decks: seed.decks,
        cards: seed.cards,
        reviewLogs: seed.reviewLogs,
        settings: { ...DEFAULT_USER_SETTINGS },
      };
      await writeFullStateToIdb(initial, freshMeta);
      writeLocalFallback(initial, freshMeta);
      return initial;
    } catch {
      // Gracefully fall back to localStorage / memory
    }
  }

  const existing = readLocalFallbackEnvelope();
  if (existing) {
    const migrated = applyMigrations(
      toPublicState(existing),
      existing.syncedDeckIds ?? [],
      existing.appliedMigrations ?? [],
    );
    if (migrated.changed) {
      writeLocalFallback(migrated.nextState, {
        syncedDeckIds: migrated.nextSyncedDeckIds,
        appliedMigrations: migrated.nextAppliedMigrations,
      });
    }
    return migrated.nextState;
  }

  const seed = createStarterData();
  const initial: AppPersistedState = {
    decks: seed.decks,
    cards: seed.cards,
    reviewLogs: seed.reviewLogs,
    settings: { ...DEFAULT_USER_SETTINGS },
  };
  writeLocalFallback(initial, freshMeta);
  return initial;
}

async function mutateFallback(updater: (state: AppPersistedState) => AppPersistedState): Promise<void> {
  const existing = readLocalFallbackEnvelope();
  const current: AppPersistedState = existing
    ? toPublicState(existing)
    : {
        decks: [],
        cards: [],
        reviewLogs: [],
        settings: { ...DEFAULT_USER_SETTINGS },
      };
  writeLocalFallback(updater(current), {
    syncedDeckIds: existing?.syncedDeckIds,
    appliedMigrations: existing?.appliedMigrations,
  });
}

export async function saveDeck(deck: Deck): Promise<void> {
  await mutateFallback((s) => ({
    ...s,
    decks: [...s.decks.filter((d) => d.id !== deck.id), deck],
  }));

  if (hasIndexedDb()) {
    try {
      const db = await openDatabase();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_DECKS, 'readwrite');
          tx.objectStore(STORE_DECKS).put(deck);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    } catch {
      // localStorage fallback already persisted
    }
  }
}

/**
 * Deletes `deckId` AND cascades cleanly to all descendant sub-decks, their cards,
 * and their review logs.
 */
export async function deleteDeck(deckId: string): Promise<void> {
  await mutateFallback((s) => {
    const removedDeckIds = new Set(getDescendantDeckIds(s.decks, deckId));
    const removedCardIds = new Set(
      s.cards.filter((c) => removedDeckIds.has(c.deckId)).map((c) => c.id),
    );
    return {
      ...s,
      decks: s.decks.filter((d) => !removedDeckIds.has(d.id)),
      cards: s.cards.filter((c) => !removedDeckIds.has(c.deckId)),
      reviewLogs: s.reviewLogs.filter(
        (l) => !removedDeckIds.has(l.deckId) && !removedCardIds.has(l.cardId),
      ),
    };
  });

  if (hasIndexedDb()) {
    try {
      const db = await openDatabase();
      try {
        const [allDecks, allCards, allLogs] = await Promise.all([
          txGetAll<Deck>(db, STORE_DECKS),
          txGetAll<VocabCard>(db, STORE_CARDS),
          txGetAll<ReviewLog>(db, STORE_LOGS),
        ]);
        const removedDeckIds = new Set(getDescendantDeckIds(allDecks, deckId));
        const removedCardIds = new Set(
          allCards.filter((c) => removedDeckIds.has(c.deckId)).map((c) => c.id),
        );

        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction([STORE_DECKS, STORE_CARDS, STORE_LOGS], 'readwrite');
          const deckStore = tx.objectStore(STORE_DECKS);
          for (const id of removedDeckIds) deckStore.delete(id);

          const cardStore = tx.objectStore(STORE_CARDS);
          for (const c of allCards) {
            if (removedDeckIds.has(c.deckId)) cardStore.delete(c.id);
          }

          const logStore = tx.objectStore(STORE_LOGS);
          for (const l of allLogs) {
            if (removedDeckIds.has(l.deckId) || removedCardIds.has(l.cardId)) {
              logStore.delete(l.id);
            }
          }

          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    } catch {
      // localStorage fallback already persisted
    }
  }
}

export async function saveCard(card: VocabCard): Promise<void> {
  await saveCards([card]);
}

export async function saveCards(cards: VocabCard[]): Promise<void> {
  if (cards.length === 0) return;
  const incomingIds = new Set(cards.map((c) => c.id));

  await mutateFallback((s) => ({
    ...s,
    cards: [...s.cards.filter((c) => !incomingIds.has(c.id)), ...cards],
  }));

  if (hasIndexedDb()) {
    try {
      const db = await openDatabase();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_CARDS, 'readwrite');
          const store = tx.objectStore(STORE_CARDS);
          for (const card of cards) store.put(card);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    } catch {
      // localStorage fallback already persisted
    }
  }
}

export async function deleteCard(cardId: string): Promise<void> {
  await mutateFallback((s) => ({
    ...s,
    cards: s.cards.filter((c) => c.id !== cardId),
    reviewLogs: s.reviewLogs.filter((l) => l.cardId !== cardId),
  }));

  if (hasIndexedDb()) {
    try {
      const db = await openDatabase();
      try {
        const allLogs = await txGetAll<ReviewLog>(db, STORE_LOGS);
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction([STORE_CARDS, STORE_LOGS], 'readwrite');
          tx.objectStore(STORE_CARDS).delete(cardId);
          const logStore = tx.objectStore(STORE_LOGS);
          for (const l of allLogs) {
            if (l.cardId === cardId) logStore.delete(l.id);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    } catch {
      // localStorage fallback already persisted
    }
  }
}

export async function addReviewLog(log: ReviewLog): Promise<void> {
  await mutateFallback((s) => ({
    ...s,
    reviewLogs: [...s.reviewLogs, log],
  }));

  if (hasIndexedDb()) {
    try {
      const db = await openDatabase();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_LOGS, 'readwrite');
          tx.objectStore(STORE_LOGS).put(log);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    } catch {
      // localStorage fallback already persisted
    }
  }
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  const merged = { ...DEFAULT_USER_SETTINGS, ...settings };
  await mutateFallback((s) => ({
    ...s,
    settings: merged,
  }));

  if (hasIndexedDb()) {
    try {
      const db = await openDatabase();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_META, 'readwrite');
          tx.objectStore(STORE_META).put({ key: 'settings', value: merged });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    } catch {
      // localStorage fallback already persisted
    }
  }
}

export async function exportFullBackup(): Promise<LexiFolioBackup> {
  const state = await loadAppState();
  return {
    version: 1,
    exportedAt: Date.now(),
    decks: state.decks,
    cards: state.cards,
    reviewLogs: state.reviewLogs,
    settings: state.settings,
  };
}

export async function importFullBackup(backup: LexiFolioBackup): Promise<AppPersistedState> {
  const next: AppPersistedState = {
    decks: Array.isArray(backup.decks) ? backup.decks : [],
    cards: Array.isArray(backup.cards) ? backup.cards : [],
    reviewLogs: Array.isArray(backup.reviewLogs) ? backup.reviewLogs : [],
    settings: { ...DEFAULT_USER_SETTINGS, ...(backup.settings ?? {}) },
  };
  const meta = {
    syncedDeckIds: [...SYNCABLE_CURATED_DECK_IDS],
    appliedMigrations: [...ALL_MIGRATIONS],
  };

  if (hasIndexedDb()) {
    try {
      await writeFullStateToIdb(next, meta);
    } catch {
      // fall back to localStorage
    }
  }
  writeLocalFallback(next, meta);
  return next;
}

export async function resetToStarterData(): Promise<AppPersistedState> {
  const seed = createStarterData();
  const next: AppPersistedState = {
    decks: seed.decks,
    cards: seed.cards,
    reviewLogs: seed.reviewLogs,
    settings: { ...DEFAULT_USER_SETTINGS },
  };
  const meta = {
    syncedDeckIds: [...SYNCABLE_CURATED_DECK_IDS],
    appliedMigrations: [...ALL_MIGRATIONS],
  };

  if (hasIndexedDb()) {
    try {
      await writeFullStateToIdb(next, meta);
    } catch {
      // fall back to localStorage
    }
  }
  writeLocalFallback(next, meta);
  return next;
}

export async function clearAllData(): Promise<void> {
  memoryStore = null;
  if (hasLocalStorage()) {
    try {
      localStorage.removeItem(LS_KEY);
    } catch {
      // ignore
    }
  }
  if (hasIndexedDb()) {
    try {
      const db = await openDatabase();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(
            [STORE_DECKS, STORE_CARDS, STORE_LOGS, STORE_META],
            'readwrite',
          );
          tx.objectStore(STORE_DECKS).clear();
          tx.objectStore(STORE_CARDS).clear();
          tx.objectStore(STORE_LOGS).clear();
          tx.objectStore(STORE_META).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    } catch {
      // ignore
    }
  }
}
