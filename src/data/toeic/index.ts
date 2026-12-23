import { TOEIC_CARDS_PART_1 } from './cardsPart1';
import { TOEIC_CARDS_PART_2 } from './cardsPart2';
import { TOEIC_THEMATIC_DECK_IDS, TOEIC_THEMATIC_GROUPS } from './groups';
import type { ToeicSeedCard, ToeicThematicGroup } from './types';

export type { ToeicSeedCard, ToeicThematicGroup };
export { TOEIC_THEMATIC_GROUPS, TOEIC_THEMATIC_DECK_IDS };

export const TOEIC_MASTER_CARDS: readonly ToeicSeedCard[] = [
  ...TOEIC_CARDS_PART_1,
  ...TOEIC_CARDS_PART_2,
];

export const TOEIC_LEXICON_ENTRIES: Record<
  string,
  { ipaUk: string; ipaUs: string; pos: ToeicSeedCard['pos']; example?: string }
> = Object.fromEntries(
  TOEIC_MASTER_CARDS.map((card) => [
    card.term.trim().toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' '),
    {
      ipaUk: card.ipaUk,
      ipaUs: card.ipaUs,
      pos: card.pos,
      example: card.example,
    },
  ]),
);
