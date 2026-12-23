import type { VocabCard } from '../types/vocab';

export type GradeStatus = 'exact' | 'almost' | 'wrong';

export interface GradeResult {
  status: GradeStatus;
  isCorrect: boolean;
  matchedTarget: string;
  distance: number;
  expectedDisplay: string;
  feedbackVi: string;
}

export type ChoiceDirection = 'meaning-to-term' | 'term-to-meaning' | 'audio-to-meaning';

export interface ChoiceOption {
  id: string;
  cardId: string;
  label: string;
  sublabel?: string;
  isCorrect: boolean;
}

export interface ChoiceQuestion {
  card: VocabCard;
  direction: ChoiceDirection;
  prompt: string;
  promptIpaUk?: string;
  promptIpaUs?: string;
  options: ChoiceOption[];
  correctOptionId: string;
}

export type TestQuestionType = 'choice' | 'written' | 'true-false' | 'match';

export interface TestConfig {
  questionCount: number;
  types: TestQuestionType[];
  direction: 'meaning-to-term' | 'term-to-meaning' | 'mixed';
  timeLimitSeconds?: number | null;
}

export interface ChoiceTestQuestion {
  id: string;
  type: 'choice';
  cardId: string;
  card: VocabCard;
  direction: 'meaning-to-term' | 'term-to-meaning';
  prompt: string;
  options: ChoiceOption[];
  correctOptionId: string;
}

export interface WrittenTestQuestion {
  id: string;
  type: 'written';
  cardId: string;
  card: VocabCard;
  direction: 'meaning-to-term' | 'term-to-meaning';
  prompt: string;
  expectedAnswer: string;
}

export interface TrueFalseTestQuestion {
  id: string;
  type: 'true-false';
  cardId: string;
  card: VocabCard;
  promptTerm: string;
  shownDefinition: string;
  actualDefinition: string;
  isStatementTrue: boolean;
}

export interface MatchTestPair {
  cardId: string;
  term: string;
  definition: string;
}

export interface MatchTestQuestion {
  id: string;
  type: 'match';
  cardIds: string[];
  leftTerms: Array<{ cardId: string; term: string }>;
  rightDefinitions: Array<{ id: string; cardId: string; definition: string }>;
  pairs: MatchTestPair[];
}

export type TestQuestion =
  | ChoiceTestQuestion
  | WrittenTestQuestion
  | TrueFalseTestQuestion
  | MatchTestQuestion;

export interface ComprehensiveTest {
  id: string;
  createdAt: number;
  config: TestConfig;
  questions: TestQuestion[];
  totalPoints: number;
}

export type TestAnswerValue =
  | string // choice optionId, written text, or 'true'/'false'
  | boolean
  | Record<string, string>; // match: { [termCardId]: chosenDefCardId }

export type TestAnswerMap = Record<string, TestAnswerValue>;

export interface GradedQuestionResult {
  questionId: string;
  type: TestQuestionType;
  cardId: string;
  cardIds: string[];
  isCorrect: boolean;
  isAlmost?: boolean;
  earnedPoints: number;
  maxPoints: number;
  userAnswerDisplay: string;
  correctAnswerDisplay: string;
  feedbackVi: string;
}

export interface TypeScoreBreakdown {
  type: TestQuestionType;
  earned: number;
  total: number;
  percentage: number;
}

export interface ComprehensiveTestResult {
  testId: string;
  earnedPoints: number;
  totalPoints: number;
  percentage: number;
  results: GradedQuestionResult[];
  breakdownByType: TypeScoreBreakdown[];
  missedCardIds: string[];
}

export type LearnStage = 'choice' | 'write' | 'mastered';

export interface LearnCardProgress {
  cardId: string;
  stage: LearnStage;
  attempts: number;
  mistakes: number;
}

export interface LearnSessionState {
  queue: string[];
  progress: Record<string, LearnCardProgress>;
  currentCardId: string | null;
  totalCards: number;
  masteredCount: number;
  round: number;
  isComplete: boolean;
}

export interface MatchTile {
  id: string;
  pairId: string;
  cardId: string;
  side: 'term' | 'definition';
  text: string;
  ipaUk?: string;
  ipaUs?: string;
}

function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Normalizes user input or expected answer for fair, frustration-free comparison.
 */
export function normalizeAnswer(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\([^)]*\)/g, ' ') // ignore optional parenthetical notes
    .replace(/[^\p{L}\p{N}'\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits multi-meaning definitions like "kiên cường, bền bỉ; phục hồi nhanh"
 * into acceptable candidate targets alongside the full definition.
 */
function extractAcceptableTargets(expected: string, alternatives: string[] = []): string[] {
  const candidates = new Set<string>();
  const add = (val: string) => {
    const norm = normalizeAnswer(val);
    if (norm) candidates.add(norm);
  };

  add(expected);
  // Split on semicolons, slashes, or commas when separating distinct glosses
  for (const part of expected.split(/[;/,]/)) {
    const trimmed = part.trim();
    if (trimmed.length >= 2) add(trimmed);
  }
  for (const alt of alternatives) {
    add(alt);
  }

  return Array.from(candidates);
}

/**
 * Standard iterative Levenshtein edit distance.
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }

  return prev[b.length];
}

/**
 * Fuzzy typed answer grader supporting multi-gloss definitions, case/whitespace normalization,
 * ignored parenthetical hints, and gentle typo tolerance ('almost').
 */
export function gradeTypedAnswer(
  userInput: string,
  expected: string,
  alternatives: string[] = [],
): GradeResult {
  const normalizedInput = normalizeAnswer(userInput);
  const targets = extractAcceptableTargets(expected, alternatives);

  if (!normalizedInput) {
    return {
      status: 'wrong',
      isCorrect: false,
      matchedTarget: expected,
      distance: expected.length,
      expectedDisplay: expected,
      feedbackVi: 'Bạn chưa nhập đáp án.',
    };
  }

  let bestTarget = targets[0] ?? normalizeAnswer(expected);
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const target of targets) {
    if (normalizedInput === target) {
      return {
        status: 'exact',
        isCorrect: true,
        matchedTarget: target,
        distance: 0,
        expectedDisplay: expected,
        feedbackVi: 'Chính xác!',
      };
    }
    const dist = levenshteinDistance(normalizedInput, target);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestTarget = target;
    }
  }

  const maxTypoTolerance = bestTarget.length >= 9 ? 2 : bestTarget.length >= 5 ? 1 : 0;
  if (maxTypoTolerance > 0 && bestDistance <= maxTypoTolerance) {
    return {
      status: 'almost',
      isCorrect: true,
      matchedTarget: bestTarget,
      distance: bestDistance,
      expectedDisplay: expected,
      feedbackVi: 'Gần chính xác — chú ý lỗi chính tả nhỏ.',
    };
  }

  return {
    status: 'wrong',
    isCorrect: false,
    matchedTarget: bestTarget,
    distance: bestDistance,
    expectedDisplay: expected,
    feedbackVi: 'Chưa đúng, hãy xem lại đáp án chuẩn.',
  };
}

/**
 * Produces progressive letter hints for active typing recall:
 * - level 1: first letter of each word + masked underscores
 * - level 2: ~40% of letters revealed
 * - level 3: ~70% of letters revealed
 * - level 4+: full target revealed
 */
export function getProgressiveHint(target: string, level: number): string {
  const clean = target.trim();
  if (!clean) return '';
  if (level <= 0) return '';
  if (level >= 4) return clean;

  const words = clean.split(/(\s+)/);
  return words
    .map((segment) => {
      if (/^\s+$/.test(segment)) return '   ';
      const chars = Array.from(segment);
      const len = chars.length;
      if (len <= 1) return segment;

      let revealCount = 1;
      if (level === 2) revealCount = Math.max(2, Math.ceil(len * 0.4));
      if (level === 3) revealCount = Math.max(3, Math.ceil(len * 0.7));
      revealCount = Math.min(len, revealCount);

      return chars
        .map((ch, idx) => {
          if (!/[\p{L}\p{N}]/u.test(ch)) return ch;
          if (idx < revealCount) return ch;
          return '_';
        })
        .join(' ');
    })
    .join('');
}

/**
 * Builds a 4-option ABCD multiple-choice question with smart distractors
 * prioritizing the same POS category, similar text length, and distinct labels.
 */
export function generateChoiceQuestion(
  targetCard: VocabCard,
  allCards: VocabCard[],
  direction: ChoiceDirection = 'meaning-to-term',
  rng: () => number = Math.random,
): ChoiceQuestion {
  const answerIsTerm = direction === 'meaning-to-term';
  const targetLabel = answerIsTerm ? targetCard.term : targetCard.definition;
  const targetNorm = normalizeAnswer(targetLabel);

  const candidates = allCards.filter((c) => {
    if (c.id === targetCard.id) return false;
    const candidateLabel = answerIsTerm ? c.term : c.definition;
    return normalizeAnswer(candidateLabel) !== targetNorm;
  });

  // Score distractor quality: same POS (+10), similar character length (up to +5), jitter
  const scored = candidates.map((c) => {
    const candidateLabel = answerIsTerm ? c.term : c.definition;
    const samePosBonus = c.pos === targetCard.pos ? 10 : 0;
    const lenDiff = Math.abs(candidateLabel.length - targetLabel.length);
    const lengthBonus = Math.max(0, 5 - lenDiff * 0.25);
    return {
      card: c,
      score: samePosBonus + lengthBonus + rng() * 3,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const chosenDistractors: VocabCard[] = [];
  const seenLabels = new Set<string>([targetNorm]);
  for (const entry of scored) {
    if (chosenDistractors.length >= 3) break;
    const label = answerIsTerm ? entry.card.term : entry.card.definition;
    const norm = normalizeAnswer(label);
    if (seenLabels.has(norm)) continue;
    seenLabels.add(norm);
    chosenDistractors.push(entry.card);
  }

  const rawOptions: ChoiceOption[] = [
    {
      id: `opt-${targetCard.id}`,
      cardId: targetCard.id,
      label: targetLabel,
      sublabel: answerIsTerm ? targetCard.ipaUs || targetCard.ipaUk : undefined,
      isCorrect: true,
    },
    ...chosenDistractors.map((c) => ({
      id: `opt-${c.id}`,
      cardId: c.id,
      label: answerIsTerm ? c.term : c.definition,
      sublabel: answerIsTerm ? c.ipaUs || c.ipaUk : undefined,
      isCorrect: false,
    })),
  ];

  const shuffled = shuffleArray(rawOptions, rng);

  const prompt =
    direction === 'meaning-to-term'
      ? targetCard.definition
      : direction === 'audio-to-meaning'
        ? 'Nghe phát âm và chọn nghĩa đúng'
        : targetCard.term;

  return {
    card: targetCard,
    direction,
    prompt,
    promptIpaUk: direction === 'term-to-meaning' ? targetCard.ipaUk : undefined,
    promptIpaUs: direction === 'term-to-meaning' ? targetCard.ipaUs : undefined,
    options: shuffled,
    correctOptionId: `opt-${targetCard.id}`,
  };
}

/**
 * Generates a customizable comprehensive exam combining Multiple Choice, Written,
 * True/False, and Matching sections.
 */
export function generateComprehensiveTest(
  cards: VocabCard[],
  config: TestConfig,
  rng: () => number = Math.random,
  distractorPool?: VocabCard[],
): ComprehensiveTest {
  const activeTypes: TestQuestionType[] =
    config.types.length > 0 ? config.types : ['choice', 'written'];

  const poolForDistractors =
    distractorPool && distractorPool.length >= cards.length ? distractorPool : cards;

  const pool = shuffleArray(cards, rng);
  const targetCount = Math.max(1, Math.min(config.questionCount, pool.length));
  const selected = pool.slice(0, targetCount);

  const questions: TestQuestion[] = [];
  let cursor = 0;

  const resolveDirection = (idx: number): 'meaning-to-term' | 'term-to-meaning' => {
    if (config.direction === 'mixed') {
      return idx % 2 === 0 ? 'meaning-to-term' : 'term-to-meaning';
    }
    return config.direction;
  };

  // Reserve up to 4 cards for a Match section if 'match' is selected and enough cards exist
  const hasMatch = activeTypes.includes('match') && selected.length >= 3;
  const nonMatchTypes = activeTypes.filter((t) => t !== 'match');

  let matchCardCount = 0;
  if (hasMatch) {
    matchCardCount =
      nonMatchTypes.length === 0
        ? Math.min(6, selected.length)
        : Math.min(4, Math.max(3, Math.floor(selected.length / Math.max(2, activeTypes.length))));
  }

  const individualCount = selected.length - matchCardCount;

  for (let i = 0; i < individualCount; i++) {
    const card = selected[cursor++];
    let qType: TestQuestionType =
      nonMatchTypes.length > 0
        ? nonMatchTypes[i % nonMatchTypes.length]
        : 'choice';
    // Downgrade choice/true-false to written when fewer than 2 distinct cards exist for distractors
    if (poolForDistractors.length < 2 && (qType === 'choice' || qType === 'true-false')) {
      qType = 'written';
    }
    const dir = resolveDirection(i);

    if (qType === 'choice') {
      const cq = generateChoiceQuestion(card, poolForDistractors, dir, rng);
      questions.push({
        id: `q-choice-${i}-${card.id}`,
        type: 'choice',
        cardId: card.id,
        card,
        direction: dir,
        prompt: cq.prompt,
        options: cq.options,
        correctOptionId: cq.correctOptionId,
      });
    } else if (qType === 'written') {
      questions.push({
        id: `q-written-${i}-${card.id}`,
        type: 'written',
        cardId: card.id,
        card,
        direction: dir,
        prompt: dir === 'meaning-to-term' ? card.definition : card.term,
        expectedAnswer: dir === 'meaning-to-term' ? card.term : card.definition,
      });
    } else if (qType === 'true-false') {
      const others = poolForDistractors.filter((c) => c.id !== card.id);
      const makeTrue = others.length === 0 ? true : rng() >= 0.5;
      const fakeCard =
        !makeTrue && others.length > 0
          ? others[Math.floor(rng() * others.length)]
          : card;

      questions.push({
        id: `q-tf-${i}-${card.id}`,
        type: 'true-false',
        cardId: card.id,
        card,
        promptTerm: card.term,
        shownDefinition: makeTrue ? card.definition : fakeCard.definition,
        actualDefinition: card.definition,
        isStatementTrue: makeTrue || normalizeAnswer(fakeCard.definition) === normalizeAnswer(card.definition),
      });
    }
  }

  if (hasMatch && matchCardCount > 0) {
    const matchCards = selected.slice(cursor, cursor + matchCardCount);
    const pairs: MatchTestPair[] = matchCards.map((c) => ({
      cardId: c.id,
      term: c.term,
      definition: c.definition,
    }));
    questions.push({
      id: `q-match-${Date.now().toString(36)}`,
      type: 'match',
      cardIds: matchCards.map((c) => c.id),
      leftTerms: matchCards.map((c) => ({ cardId: c.id, term: c.term })),
      rightDefinitions: shuffleArray(
        matchCards.map((c) => ({
          id: `def-${c.id}`,
          cardId: c.id,
          definition: c.definition,
        })),
        rng,
      ),
      pairs,
    });
  }

  const totalPoints = questions.reduce(
    (sum, q) => sum + (q.type === 'match' ? q.pairs.length : 1),
    0,
  );

  return {
    id: `test-${Date.now().toString(36)}`,
    createdAt: Date.now(),
    config,
    questions,
    totalPoints,
  };
}

/**
 * Grades a completed comprehensive exam, returning total score, percentage,
 * per-type breakdown, detailed per-question feedback, and missed card IDs for re-study.
 */
export function gradeComprehensiveTest(
  test: ComprehensiveTest,
  answers: TestAnswerMap,
): ComprehensiveTestResult {
  const results: GradedQuestionResult[] = [];
  const missedSet = new Set<string>();
  const typeTotals = new Map<TestQuestionType, { earned: number; total: number }>();

  const trackType = (type: TestQuestionType, earned: number, total: number) => {
    const prev = typeTotals.get(type) ?? { earned: 0, total: 0 };
    typeTotals.set(type, { earned: prev.earned + earned, total: prev.total + total });
  };

  for (const q of test.questions) {
    const rawAns = answers[q.id];

    if (q.type === 'choice') {
      const chosenId = typeof rawAns === 'string' ? rawAns : '';
      const chosenOpt = q.options.find((o) => o.id === chosenId);
      const correctOpt = q.options.find((o) => o.id === q.correctOptionId);
      const isCorrect = chosenId === q.correctOptionId;
      if (!isCorrect) missedSet.add(q.cardId);
      trackType('choice', isCorrect ? 1 : 0, 1);

      results.push({
        questionId: q.id,
        type: 'choice',
        cardId: q.cardId,
        cardIds: [q.cardId],
        isCorrect,
        earnedPoints: isCorrect ? 1 : 0,
        maxPoints: 1,
        userAnswerDisplay: chosenOpt?.label ?? '(Chưa chọn)',
        correctAnswerDisplay: correctOpt?.label ?? '',
        feedbackVi: isCorrect ? 'Chính xác!' : 'Chưa đúng.',
      });
    } else if (q.type === 'written') {
      const text = typeof rawAns === 'string' ? rawAns : '';
      const graded = gradeTypedAnswer(text, q.expectedAnswer);
      if (!graded.isCorrect) missedSet.add(q.cardId);
      trackType('written', graded.isCorrect ? 1 : 0, 1);

      results.push({
        questionId: q.id,
        type: 'written',
        cardId: q.cardId,
        cardIds: [q.cardId],
        isCorrect: graded.isCorrect,
        isAlmost: graded.status === 'almost',
        earnedPoints: graded.isCorrect ? 1 : 0,
        maxPoints: 1,
        userAnswerDisplay: text.trim() || '(Bỏ trống)',
        correctAnswerDisplay: q.expectedAnswer,
        feedbackVi: graded.feedbackVi,
      });
    } else if (q.type === 'true-false') {
      const answered =
        typeof rawAns === 'boolean'
          ? rawAns
          : rawAns === 'true'
            ? true
            : rawAns === 'false'
              ? false
              : null;
      const isCorrect = answered !== null && answered === q.isStatementTrue;
      if (!isCorrect) missedSet.add(q.cardId);
      trackType('true-false', isCorrect ? 1 : 0, 1);

      results.push({
        questionId: q.id,
        type: 'true-false',
        cardId: q.cardId,
        cardIds: [q.cardId],
        isCorrect,
        earnedPoints: isCorrect ? 1 : 0,
        maxPoints: 1,
        userAnswerDisplay:
          answered === null ? '(Chưa chọn)' : answered ? 'Đúng' : 'Sai',
        correctAnswerDisplay: q.isStatementTrue
          ? 'Đúng'
          : `Sai — Nghĩa đúng: ${q.actualDefinition}`,
        feedbackVi: isCorrect ? 'Chính xác!' : 'Chưa đúng.',
      });
    } else if (q.type === 'match') {
      const mapping =
        rawAns && typeof rawAns === 'object' ? (rawAns as Record<string, string>) : {};
      let earned = 0;
      const max = q.pairs.length;
      const mismatchedTerms: string[] = [];

      for (const pair of q.pairs) {
        if (mapping[pair.cardId] === pair.cardId) {
          earned++;
        } else {
          missedSet.add(pair.cardId);
          mismatchedTerms.push(`${pair.term} → ${pair.definition}`);
        }
      }

      const isCorrect = earned === max;
      trackType('match', earned, max);

      results.push({
        questionId: q.id,
        type: 'match',
        cardId: q.cardIds[0] ?? '',
        cardIds: q.cardIds,
        isCorrect,
        earnedPoints: earned,
        maxPoints: max,
        userAnswerDisplay: `Đúng ${earned}/${max} cặp`,
        correctAnswerDisplay: q.pairs.map((p) => `${p.term} → ${p.definition}`).join(' · '),
        feedbackVi: isCorrect
          ? 'Ghép chính xác tất cả các cặp!'
          : `Cần xem lại: ${mismatchedTerms.join('; ')}`,
      });
    }
  }

  const earnedPoints = results.reduce((sum, r) => sum + r.earnedPoints, 0);
  const totalPoints = results.reduce((sum, r) => sum + r.maxPoints, 0);
  const percentage = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;

  const breakdownByType: TypeScoreBreakdown[] = Array.from(typeTotals.entries()).map(
    ([type, stats]) => ({
      type,
      earned: stats.earned,
      total: stats.total,
      percentage: stats.total > 0 ? Math.round((stats.earned / stats.total) * 100) : 0,
    }),
  );

  return {
    testId: test.id,
    earnedPoints,
    totalPoints,
    percentage,
    results,
    breakdownByType,
    missedCardIds: Array.from(missedSet),
  };
}

/**
 * Initializes an adaptive 2-stage progressive mastery queue (Quizlet Learn-style):
 * Stage 1 ('choice'): Recognition via 4-option ABCD
 * Stage 2 ('write'): Active production recall via typing
 * Stage 3 ('mastered'): Completed for this session
 */
export function createLearnQueue(cards: VocabCard[]): LearnSessionState {
  // Prioritize unmastered / higher-difficulty / new cards first
  const ordered = [...cards].sort((a, b) => {
    const score = (c: VocabCard) => {
      if (c.fsrs.state === 'relearning') return 0;
      if (c.fsrs.state === 'learning') return 1;
      if (c.fsrs.state === 'new') return 2;
      return 3 + c.fsrs.stability;
    };
    return score(a) - score(b);
  });

  const queue = ordered.map((c) => c.id);
  const initialStage: LearnStage = ordered.length < 2 ? 'write' : 'choice';
  const progress: Record<string, LearnCardProgress> = {};
  for (const card of ordered) {
    progress[card.id] = {
      cardId: card.id,
      stage: initialStage,
      attempts: 0,
      mistakes: 0,
    };
  }

  return {
    queue,
    progress,
    currentCardId: queue[0] ?? null,
    totalCards: ordered.length,
    masteredCount: 0,
    round: 1,
    isComplete: ordered.length === 0,
  };
}

/**
 * Advances the adaptive Learn queue after answering the active card.
 * Correct answers promote choice -> write -> mastered; wrong answers re-insert the card
 * 2-3 positions ahead for spaced intra-session reinforcement.
 */
export function advanceLearnQueue(
  state: LearnSessionState,
  cardId: string,
  isCorrect: boolean,
): LearnSessionState {
  const existing = state.progress[cardId];
  if (!existing) return state;

  const remaining = state.queue.filter((id) => id !== cardId);
  const updatedProgress: Record<string, LearnCardProgress> = { ...state.progress };

  let nextStage: LearnStage = existing.stage;
  let mistakes = existing.mistakes;

  if (isCorrect) {
    if (existing.stage === 'choice') {
      nextStage = 'write';
      // Re-insert near the back of the current batch so user sees other cards before typing
      const insertAt = Math.min(remaining.length, Math.max(3, Math.min(6, remaining.length)));
      remaining.splice(insertAt, 0, cardId);
    } else if (existing.stage === 'write') {
      nextStage = 'mastered';
    }
  } else {
    mistakes += 1;
    // Drop back to choice if missed repeatedly on typing (only when >= 2 cards exist for distractors)
    nextStage =
      existing.stage === 'write' && mistakes >= 2 && state.totalCards >= 2
        ? 'choice'
        : existing.stage;
    const reinsertAt = Math.min(remaining.length, 2);
    remaining.splice(reinsertAt, 0, cardId);
  }

  updatedProgress[cardId] = {
    cardId,
    stage: nextStage,
    attempts: existing.attempts + 1,
    mistakes,
  };

  const masteredCount = Object.values(updatedProgress).filter(
    (p) => p.stage === 'mastered',
  ).length;

  return {
    queue: remaining,
    progress: updatedProgress,
    currentCardId: remaining[0] ?? null,
    totalCards: state.totalCards,
    masteredCount,
    round: remaining.length > 0 && nextStage !== 'mastered' ? state.round + 1 : state.round,
    isComplete: remaining.length === 0,
  };
}

/**
 * Creates a shuffled board of term + definition tile pairs for Speed Match mode.
 */
export function createMatchRound(
  cards: VocabCard[],
  pairCount: number = 6,
  rng: () => number = Math.random,
): MatchTile[] {
  const chosen = shuffleArray(cards, rng).slice(0, Math.min(pairCount, cards.length));
  const tiles: MatchTile[] = [];

  for (const card of chosen) {
    tiles.push({
      id: `tile-term-${card.id}`,
      pairId: card.id,
      cardId: card.id,
      side: 'term',
      text: card.term,
      ipaUk: card.ipaUk,
      ipaUs: card.ipaUs,
    });
    tiles.push({
      id: `tile-def-${card.id}`,
      pairId: card.id,
      cardId: card.id,
      side: 'definition',
      text: card.definition,
    });
  }

  return shuffleArray(tiles, rng);
}
