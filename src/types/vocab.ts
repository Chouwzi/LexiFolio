export type Accent = 'uk' | 'us';

export type PosCategory =
  | 'noun'
  | 'verb'
  | 'adjective'
  | 'adverb'
  | 'phrasal-verb'
  | 'noun-phrase'
  | 'verb-phrase'
  | 'prepositional-phrase'
  | 'idiom'
  | 'preposition'
  | 'conjunction'
  | 'interjection'
  | 'pronoun'
  | 'other';

export type PosTone =
  | 'noun'
  | 'verb'
  | 'adj'
  | 'adv'
  | 'phrase'
  | 'idiom'
  | 'func'
  | 'other';

export interface PosMeta {
  id: PosCategory;
  labelVi: string;
  shortLabelVi: string;
  labelEn: string;
  abbr: string;
  isPhrase: boolean;
  tone: PosTone;
}

export const POS_META: Record<PosCategory, PosMeta> = {
  noun: {
    id: 'noun',
    labelVi: 'Danh từ',
    shortLabelVi: 'Danh từ',
    labelEn: 'Noun',
    abbr: 'n.',
    isPhrase: false,
    tone: 'noun',
  },
  verb: {
    id: 'verb',
    labelVi: 'Động từ',
    shortLabelVi: 'Động từ',
    labelEn: 'Verb',
    abbr: 'v.',
    isPhrase: false,
    tone: 'verb',
  },
  adjective: {
    id: 'adjective',
    labelVi: 'Tính từ',
    shortLabelVi: 'Tính từ',
    labelEn: 'Adjective',
    abbr: 'adj.',
    isPhrase: false,
    tone: 'adj',
  },
  adverb: {
    id: 'adverb',
    labelVi: 'Trạng từ',
    shortLabelVi: 'Trạng từ',
    labelEn: 'Adverb',
    abbr: 'adv.',
    isPhrase: false,
    tone: 'adv',
  },
  'phrasal-verb': {
    id: 'phrasal-verb',
    labelVi: 'Cụm động từ',
    shortLabelVi: 'Cụm ĐT',
    labelEn: 'Phrasal Verb',
    abbr: 'phr.v.',
    isPhrase: true,
    tone: 'verb',
  },
  'noun-phrase': {
    id: 'noun-phrase',
    labelVi: 'Cụm danh từ',
    shortLabelVi: 'Cụm DT',
    labelEn: 'Noun Phrase',
    abbr: 'n.phr.',
    isPhrase: true,
    tone: 'noun',
  },
  'verb-phrase': {
    id: 'verb-phrase',
    labelVi: 'Cụm động từ / Collocation',
    shortLabelVi: 'Collocation',
    labelEn: 'Verb Phrase',
    abbr: 'v.phr.',
    isPhrase: true,
    tone: 'phrase',
  },
  'prepositional-phrase': {
    id: 'prepositional-phrase',
    labelVi: 'Cụm giới từ',
    shortLabelVi: 'Cụm GT',
    labelEn: 'Prepositional Phrase',
    abbr: 'prep.phr.',
    isPhrase: true,
    tone: 'func',
  },
  idiom: {
    id: 'idiom',
    labelVi: 'Thành ngữ',
    shortLabelVi: 'Thành ngữ',
    labelEn: 'Idiom',
    abbr: 'idm.',
    isPhrase: true,
    tone: 'idiom',
  },
  preposition: {
    id: 'preposition',
    labelVi: 'Giới từ',
    shortLabelVi: 'Giới từ',
    labelEn: 'Preposition',
    abbr: 'prep.',
    isPhrase: false,
    tone: 'func',
  },
  conjunction: {
    id: 'conjunction',
    labelVi: 'Liên từ',
    shortLabelVi: 'Liên từ',
    labelEn: 'Conjunction',
    abbr: 'conj.',
    isPhrase: false,
    tone: 'func',
  },
  interjection: {
    id: 'interjection',
    labelVi: 'Thán từ',
    shortLabelVi: 'Thán từ',
    labelEn: 'Interjection',
    abbr: 'interj.',
    isPhrase: false,
    tone: 'other',
  },
  pronoun: {
    id: 'pronoun',
    labelVi: 'Đại từ',
    shortLabelVi: 'Đại từ',
    labelEn: 'Pronoun',
    abbr: 'pron.',
    isPhrase: false,
    tone: 'func',
  },
  other: {
    id: 'other',
    labelVi: 'Từ / Cụm từ',
    shortLabelVi: 'Khác',
    labelEn: 'Expression',
    abbr: 'expr.',
    isPhrase: false,
    tone: 'other',
  },
};

export const POS_CATEGORIES: PosCategory[] = [
  'noun',
  'verb',
  'adjective',
  'adverb',
  'phrasal-verb',
  'noun-phrase',
  'verb-phrase',
  'prepositional-phrase',
  'idiom',
  'preposition',
  'conjunction',
  'interjection',
  'pronoun',
  'other',
];

/** FSRS Rating: 1 = Again (Quên), 2 = Hard (Khó), 3 = Good (Tốt), 4 = Easy (Dễ) */
export type Rating = 1 | 2 | 3 | 4;

export interface RatingMeta {
  value: Rating;
  labelVi: string;
  labelEn: string;
  shortcut: string;
  descriptionVi: string;
}

export const RATING_META: Record<Rating, RatingMeta> = {
  1: {
    value: 1,
    labelVi: 'Quên',
    labelEn: 'Again',
    shortcut: '1',
    descriptionVi: 'Chưa nhớ, cần ôn lại ngay',
  },
  2: {
    value: 2,
    labelVi: 'Khó',
    labelEn: 'Hard',
    shortcut: '2',
    descriptionVi: 'Nhớ được nhưng tốn nhiều công sức',
  },
  3: {
    value: 3,
    labelVi: 'Tốt',
    labelEn: 'Good',
    shortcut: '3',
    descriptionVi: 'Nhớ chính xác với nhịp ổn định',
  },
  4: {
    value: 4,
    labelVi: 'Dễ',
    labelEn: 'Easy',
    shortcut: '4',
    descriptionVi: 'Nhớ ngay lập tức, giãn lịch xa hơn',
  },
};

export type CardState = 'new' | 'learning' | 'review' | 'relearning';

export type CardMasteryBucket = 'new' | 'learning' | 'due' | 'review' | 'mastered';

export interface FsrsCardState {
  due: number;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: CardState;
  lastReview: number | null;
}

export interface FsrsSyncFeedback {
  cardId: string;
  rating: Rating;
  nextState: FsrsCardState;
  intervalLabelVi: string;
  summaryVi: string;
  tone: 'positive' | 'neutral' | 'relearn';
}

export type FsrsSyncSummary = FsrsSyncFeedback;

export type IpaSource = 'dictionary' | 'offline' | 'estimated' | 'manual';
export type PosConfidence = 'high' | 'medium' | 'low';
export type PosSource = 'auto' | 'manual';

export interface VocabCard {
  id: string;
  deckId: string;
  term: string;
  definition: string;
  ipaUk: string;
  ipaUs: string;
  audioUkUrl?: string;
  audioUsUrl?: string;
  ipaSource: IpaSource;
  pos: PosCategory;
  posConfidence: PosConfidence;
  posSource: PosSource;
  example?: string;
  note?: string;
  imageDataUrl?: string;
  starred: boolean;
  fsrs: FsrsCardState;
  createdAt: number;
  updatedAt: number;
}

export interface Deck {
  id: string;
  parentId?: string | null;
  title: string;
  description: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export type StudyModeId =
  | 'fsrs'
  | 'flashcards'
  | 'learn'
  | 'write'
  | 'choice'
  | 'test'
  | 'match'
  | 'dictation';

export interface StudyModeMeta {
  id: StudyModeId;
  labelVi: string;
  shortLabelVi: string;
  descriptionVi: string;
}

export const STUDY_MODE_META: Record<StudyModeId, StudyModeMeta> = {
  fsrs: {
    id: 'fsrs',
    labelVi: 'Ôn thông minh FSRS',
    shortLabelVi: 'FSRS',
    descriptionVi: 'Lặp lại ngắt quãng thích ứng theo đường cong quên lãng',
  },
  flashcards: {
    id: 'flashcards',
    labelVi: 'Flashcard',
    shortLabelVi: 'Flashcard',
    descriptionVi: 'Lật thẻ tự do kèm phiên âm IPA Anh–Anh / Anh–Mỹ',
  },
  learn: {
    id: 'learn',
    labelVi: 'Luyện tập thích ứng',
    shortLabelVi: 'Luyện tập',
    descriptionVi: 'Học nhanh 2 chặng: nhận diện trước, gõ chủ động sau',
  },
  write: {
    id: 'write',
    labelVi: 'Gõ đáp án',
    shortLabelVi: 'Gõ đáp án',
    descriptionVi: 'Chủ động viết lại từ với chấm thông minh và gợi ý chữ cái',
  },
  choice: {
    id: 'choice',
    labelVi: 'Trắc nghiệm ABCD',
    shortLabelVi: 'Trắc nghiệm',
    descriptionVi: 'Chọn đáp án đúng trong 4 phương án gây nhiễu cùng từ loại',
  },
  test: {
    id: 'test',
    labelVi: 'Kiểm tra tổng hợp',
    shortLabelVi: 'Kiểm tra',
    descriptionVi: 'Đề thi tuỳ chỉnh gồm trắc nghiệm, tự luận, đúng/sai và nối cặp',
  },
  match: {
    id: 'match',
    labelVi: 'Ghép thẻ tốc độ',
    shortLabelVi: 'Ghép thẻ',
    descriptionVi: 'Ghép nhanh cặp từ và nghĩa kèm đồng hồ bấm giờ',
  },
  dictation: {
    id: 'dictation',
    labelVi: 'Nghe & Chép',
    shortLabelVi: 'Nghe chép',
    descriptionVi: 'Luyện nghe chuẩn UK/US và chép chính tả từ vựng',
  },
};

export interface ReviewLog {
  id: string;
  cardId: string;
  deckId: string;
  rating: Rating;
  mode: StudyModeId;
  responseMs: number;
  reviewedAt: number;
  scheduledDays: number;
  stability: number;
  difficulty: number;
}

export interface UserSettings {
  defaultAccent: Accent;
  autoPlayAudio: boolean;
  speechRate: number;
  desiredRetention: number;
  dailyNewLimit: number;
  dailyReviewLimit: number;
  showIpaOnFront: boolean;
  showPosBadge: boolean;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  defaultAccent: 'us',
  autoPlayAudio: true,
  speechRate: 1.0,
  desiredRetention: 0.9,
  dailyNewLimit: 20,
  dailyReviewLimit: 100,
  showIpaOnFront: true,
  showPosBadge: true,
};

export interface LexiFolioBackup {
  version: number;
  exportedAt: number;
  decks: Deck[];
  cards: VocabCard[];
  reviewLogs: ReviewLog[];
  settings: UserSettings;
}
