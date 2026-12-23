import type { PosCategory } from '../../types/vocab';

export interface ToeicThematicGroup {
  id: string;
  title: string;
  description: string;
  tags: string[];
}

export interface ToeicSeedCard {
  id: string;
  groupId: string;
  term: string;
  definition: string;
  ipaUk: string;
  ipaUs: string;
  pos: PosCategory;
  example: string;
  note?: string;
}
