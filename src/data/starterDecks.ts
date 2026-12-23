import { createEmptyFsrsState } from '../engine/fsrs';
import {
  TOEIC_MASTER_CARDS,
  TOEIC_THEMATIC_DECK_IDS,
  TOEIC_THEMATIC_GROUPS,
} from './toeic';
import type { Deck, ReviewLog, VocabCard } from '../types/vocab';

export interface StarterSeedBundle {
  decks: Deck[];
  cards: VocabCard[];
  reviewLogs: ReviewLog[];
}

export const TOA_ROOT_DECK_ID = 'deck-toa-toeic';
export const LEGACY_UNIT_DECK_IDS = ['deck-toa-unit-5-2'] as const;
export const LEGACY_DEMO_DECK_IDS = [
  'deck-ielts-academic',
  'deck-phrasal-idioms',
  'deck-tech-workplace',
] as const;

export { TOEIC_THEMATIC_DECK_IDS, TOEIC_THEMATIC_GROUPS };

export function createToaRootDeck(now: number = Date.now()): Deck {
  return {
    id: TOA_ROOT_DECK_ID,
    parentId: null,
    title: 'TOA — TOEIC',
    description:
      'Kho 629 từ vựng & ngữ pháp TOEIC chuẩn ETS — phân loại theo 10 nhóm chủ đề chuyên sâu (Giới từ, Liên từ, Tài chính, Nhân sự, Kinh doanh, Marketing, Vận hành, Văn phòng–Du lịch, Động từ & Tính/Trạng từ) để học tập trung từng nhóm hoặc ôn tổng hợp toàn bộ bằng FSRS-5.',
    tags: ['TOA', 'TOEIC', 'ETS'],
    createdAt: now - 10_000,
    updatedAt: now,
  };
}

export function createToeicThematicDecks(now: number = Date.now()): Deck[] {
  return TOEIC_THEMATIC_GROUPS.map((group, idx) => ({
    id: group.id,
    parentId: TOA_ROOT_DECK_ID,
    title: group.title,
    description: group.description,
    tags: [...group.tags],
    createdAt: now - 9_000 + idx * 100,
    updatedAt: now,
  }));
}

export function createToeicThematicCards(now: number = Date.now()): VocabCard[] {
  return TOEIC_MASTER_CARDS.map((seed, idx) => ({
    id: seed.id,
    deckId: seed.groupId,
    term: seed.term,
    definition: seed.definition,
    ipaUk: seed.ipaUk,
    ipaUs: seed.ipaUs,
    ipaSource: 'offline',
    pos: seed.pos,
    posConfidence: 'high',
    posSource: 'auto',
    example: seed.example,
    note: seed.note,
    starred: false,
    fsrs: createEmptyFsrsState(now + idx),
    createdAt: now + idx,
    updatedAt: now + idx,
  }));
}

export const SYNCABLE_CURATED_DECK_IDS: readonly string[] = [
  TOA_ROOT_DECK_ID,
  ...TOEIC_THEMATIC_DECK_IDS,
];

/**
 * Clean TOEIC-only thematic starter dataset:
 * `TOA — TOEIC` (root) -> 10 thematic sub-decks (629 verified cards, 0 fake logs).
 */
export function createStarterData(now: number = Date.now()): StarterSeedBundle {
  const toaRoot = createToaRootDeck(now);
  const subDecks = createToeicThematicDecks(now);
  const cards = createToeicThematicCards(now);

  return {
    decks: [toaRoot, ...subDecks],
    cards,
    reviewLogs: [],
  };
}
