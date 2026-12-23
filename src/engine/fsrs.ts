import type {
  CardMasteryBucket,
  FsrsCardState,
  FsrsSyncFeedback,
  Rating,
  VocabCard,
} from '../types/vocab';

/**
 * Official FSRS-5 default 19 parameters (open-spaced-repetition).
 * w[0..3]:  Initial stability S0(G) for Again, Hard, Good, Easy
 * w[4..5]:  Initial difficulty D0(G)
 * w[6..7]:  Difficulty update step & mean-reversion weight
 * w[8..10]: Recall stability increase parameters
 * w[11..14]: Lapse / forgetting stability parameters
 * w[15]:    Hard penalty
 * w[16]:    Easy bonus
 * w[17..18]: Same-day / short-term stability parameters
 */
export const FSRS5_DEFAULT_WEIGHTS: readonly number[] = [
  0.40255, // w0: S0(Again)
  1.18385, // w1: S0(Hard)
  3.173,   // w2: S0(Good)
  15.69105,// w3: S0(Easy)
  7.1949,  // w4: D0 base
  0.5345,  // w5: D0 slope
  1.4604,  // w6: delta D
  0.0046,  // w7: mean reversion weight
  1.54575, // w8: S'_r factor
  0.1192,  // w9: S'_r stability power
  1.01925, // w10: S'_r retrievability sensitivity
  1.9395,  // w11: S'_f base
  0.11,    // w12: S'_f difficulty power
  0.29605, // w13: S'_f stability power
  2.2698,  // w14: S'_f retrievability factor
  0.2315,  // w15: Hard penalty
  2.9898,  // w16: Easy bonus
  0.51655, // w17: short-term rate
  0.6621,  // w18: short-term offset
] as const;

/** Power-law forgetting curve constants such that R(S, S) = 0.9 */
export const FSRS_DECAY = -0.5;
export const FSRS_FACTOR = 19 / 81;

export const MS_PER_MINUTE = 60_000;
export const MS_PER_DAY = 86_400_000;
export const MIN_RETENTION = 0.7;
export const MAX_RETENTION = 0.97;
export const DEFAULT_RETENTION = 0.9;
export const MAX_INTERVAL_DAYS = 36_500;
export const LEECH_LAPSE_THRESHOLD = 4;
export const MASTERED_STABILITY_DAYS = 21;

export interface FsrsOptions {
  desiredRetention?: number;
  weights?: readonly number[];
  maxIntervalDays?: number;
  enableFuzz?: boolean;
  /** Optional deterministic RNG in [0, 1) for reproducible fuzzing in tests */
  rng?: () => number;
}

export interface ScheduleOption {
  rating: Rating;
  nextState: FsrsCardState;
  intervalDays: number;
  intervalMinutes: number;
  intervalLabelVi: string;
}

export type SchedulePreview = Record<Rating, ScheduleOption>;

export interface MemoryStats {
  total: number;
  dueNow: number;
  newCount: number;
  learningCount: number;
  reviewCount: number;
  relearningCount: number;
  masteredCount: number;
  leechCount: number;
  averageRetrievability: number;
  averageStability: number;
  averageDifficulty: number;
}

export interface ForecastDay {
  dayOffset: number;
  dateKey: string;
  labelVi: string;
  dueCount: number;
}

export interface RetentionPoint {
  day: number;
  retrievability: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampRetention(desiredRetention?: number): number {
  if (desiredRetention === undefined || Number.isNaN(desiredRetention)) {
    return DEFAULT_RETENTION;
  }
  return clamp(desiredRetention, MIN_RETENTION, MAX_RETENTION);
}

export function constrainDifficulty(d: number): number {
  return clamp(Number(d.toFixed(6)), 1, 10);
}

export function constrainStability(s: number): number {
  return Math.max(0.1, Number(s.toFixed(6)));
}

/**
 * Creates a brand-new FSRS card state ready for first study.
 */
export function createEmptyFsrsState(now: number = Date.now()): FsrsCardState {
  return {
    due: now,
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    state: 'new',
    lastReview: null,
  };
}

/**
 * FSRS-5 power-law forgetting curve:
 * R(t, S) = (1 + FACTOR * t / S)^DECAY, with R(S, S) = 0.9.
 */
export function forgettingCurve(elapsedDays: number, stability: number): number {
  if (stability <= 0) return 0;
  const safeElapsed = Math.max(0, elapsedDays);
  return Math.pow(1 + (FSRS_FACTOR * safeElapsed) / stability, FSRS_DECAY);
}

/**
 * Calculates current recall probability R in [0, 1] for a card at timestamp `now`.
 */
export function calculateRetrievability(
  cardOrState: VocabCard | FsrsCardState,
  now: number = Date.now(),
): number {
  const state = 'fsrs' in cardOrState ? cardOrState.fsrs : cardOrState;
  if (state.state === 'new' || state.stability <= 0 || state.lastReview === null) {
    return 0;
  }
  const elapsedDays = Math.max(0, (now - state.lastReview) / MS_PER_DAY);
  return clamp(forgettingCurve(elapsedDays, state.stability), 0, 1);
}

/**
 * Initial stability S0(G) = w[G - 1]
 */
export function initStability(
  rating: Rating,
  w: readonly number[] = FSRS5_DEFAULT_WEIGHTS,
): number {
  return constrainStability(w[rating - 1]);
}

/**
 * Initial difficulty D0(G) = constrain(w[4] - exp(w[5] * (G - 1)) + 1)
 */
export function initDifficulty(
  rating: Rating,
  w: readonly number[] = FSRS5_DEFAULT_WEIGHTS,
): number {
  return constrainDifficulty(w[4] - Math.exp(w[5] * (rating - 1)) + 1);
}

/**
 * FSRS-5 difficulty update with linear damping and mean reversion toward D0(4).
 */
export function nextDifficulty(
  currentD: number,
  rating: Rating,
  w: readonly number[] = FSRS5_DEFAULT_WEIGHTS,
): number {
  const deltaD = -w[6] * (rating - 3);
  const dampedNextD = currentD + (deltaD * (10 - currentD)) / 9;
  const targetD0 = initDifficulty(4, w);
  return constrainDifficulty(w[7] * targetD0 + (1 - w[7]) * dampedNextD);
}

/**
 * FSRS-5 short-term / same-day stability formula:
 * S'(S, G) = S * exp(w[17] * (G - 3 + w[18]))
 */
export function nextShortTermStability(
  currentS: number,
  rating: Rating,
  w: readonly number[] = FSRS5_DEFAULT_WEIGHTS,
): number {
  const baseS = Math.max(0.01, currentS);
  const multiplier = Math.exp(w[17] * (rating - 3 + w[18]));
  return constrainStability(baseS * multiplier);
}

/**
 * FSRS-5 stability after successful recall (Hard, Good, Easy) on a review card.
 */
export function nextRecallStability(
  d: number,
  s: number,
  r: number,
  rating: Rating,
  w: readonly number[] = FSRS5_DEFAULT_WEIGHTS,
): number {
  const hardPenalty = rating === 2 ? w[15] : 1;
  const easyBonus = rating === 4 ? w[16] : 1;
  const gain =
    Math.exp(w[8]) *
    (11 - d) *
    Math.pow(Math.max(0.01, s), -w[9]) *
    (Math.exp((1 - r) * w[10]) - 1) *
    hardPenalty *
    easyBonus;
  return constrainStability(s * (1 + gain));
}

/**
 * FSRS-5 stability after forgetting / lapse (Again on a review card).
 * Clamped so post-lapse stability never exceeds pre-lapse stability.
 */
export function nextForgetStability(
  d: number,
  s: number,
  r: number,
  w: readonly number[] = FSRS5_DEFAULT_WEIGHTS,
): number {
  const raw =
    w[11] *
    Math.pow(d, -w[12]) *
    (Math.pow(Math.max(0.01, s) + 1, w[13]) - 1) *
    Math.exp((1 - r) * w[14]);
  return constrainStability(Math.min(s, raw));
}

/**
 * Optimal next interval in days for stability S and desired retention r:
 * I(r, S) = (S / FACTOR) * (r^(1 / DECAY) - 1)
 */
export function calculateNextIntervalDays(
  stability: number,
  desiredRetention: number = DEFAULT_RETENTION,
  maxIntervalDays: number = MAX_INTERVAL_DAYS,
): number {
  const r = clampRetention(desiredRetention);
  const rawDays = (Math.max(0.01, stability) / FSRS_FACTOR) * (Math.pow(r, 1 / FSRS_DECAY) - 1);
  return clamp(Math.round(rawDays), 1, maxIntervalDays);
}

function applyIntervalFuzz(days: number, rng: () => number): number {
  if (days < 2.5) return days;
  const delta =
    1 +
    0.15 * Math.max(0, Math.min(days, 7) - 2.5) +
    0.1 * Math.max(0, Math.min(days, 20) - 7) +
    0.05 * Math.max(0, days - 20);
  const minI = Math.max(2, Math.round(days - delta));
  const maxI = Math.max(minI, Math.round(days + delta));
  return Math.round(minI + rng() * (maxI - minI));
}

/**
 * Formats an interval (specified in minutes) into concise natural Vietnamese labels.
 */
export function formatIntervalVi(minutes: number): string {
  if (minutes < 1.5) return '< 1 phút';
  if (minutes < 60) return `${Math.round(minutes)} phút`;
  const hours = minutes / 60;
  if (hours < 23.5) return `${Math.round(hours)} giờ`;
  const days = Math.round(minutes / (60 * 24));
  if (days === 1) return '1 ngày';
  if (days < 14) return `${days} ngày`;
  if (days < 30) {
    const weeks = Math.round(days / 7);
    return `${weeks} tuần`;
  }
  if (days < 365) {
    const months = Math.max(1, Math.round(days / 30));
    return `${months} tháng`;
  }
  const years = days / 365;
  const formatted = years >= 10 ? Math.round(years).toString() : years.toFixed(1).replace('.', ',');
  return `${formatted} năm`;
}

function computeOptionForRating(
  prev: FsrsCardState,
  rating: Rating,
  now: number,
  opts: Required<Pick<FsrsOptions, 'desiredRetention' | 'weights' | 'maxIntervalDays' | 'enableFuzz' | 'rng'>>,
): ScheduleOption {
  const { desiredRetention, weights: w, maxIntervalDays, enableFuzz, rng } = opts;
  const elapsedDays =
    prev.lastReview === null ? 0 : Math.max(0, (now - prev.lastReview) / MS_PER_DAY);

  // Case 1: New card (first exposure)
  if (prev.state === 'new' || prev.reps === 0) {
    const s = initStability(rating, w);
    const d = initDifficulty(rating, w);

    if (rating === 1) {
      const mins = 1;
      return {
        rating,
        intervalDays: 0,
        intervalMinutes: mins,
        intervalLabelVi: '< 1 phút',
        nextState: {
          due: now + mins * MS_PER_MINUTE,
          stability: s,
          difficulty: d,
          elapsedDays: 0,
          scheduledDays: 0,
          reps: 1,
          lapses: prev.lapses,
          state: 'learning',
          lastReview: now,
        },
      };
    }

    if (rating === 2) {
      const mins = 10;
      return {
        rating,
        intervalDays: 0,
        intervalMinutes: mins,
        intervalLabelVi: '10 phút',
        nextState: {
          due: now + mins * MS_PER_MINUTE,
          stability: s,
          difficulty: d,
          elapsedDays: 0,
          scheduledDays: 0,
          reps: 1,
          lapses: prev.lapses,
          state: 'learning',
          lastReview: now,
        },
      };
    }

    // Good (3) or Easy (4) graduate directly with FSRS-5 S0 intervals
    let days = calculateNextIntervalDays(s, desiredRetention, maxIntervalDays);
    if (enableFuzz) days = applyIntervalFuzz(days, rng);

    return {
      rating,
      intervalDays: days,
      intervalMinutes: days * 24 * 60,
      intervalLabelVi: formatIntervalVi(days * 24 * 60),
      nextState: {
        due: now + days * MS_PER_DAY,
        stability: s,
        difficulty: d,
        elapsedDays: 0,
        scheduledDays: days,
        reps: 1,
        lapses: prev.lapses,
        state: 'review',
        lastReview: now,
      },
    };
  }

  // Case 2: Learning or Relearning card (short-term same-day phase)
  if (prev.state === 'learning' || prev.state === 'relearning') {
    const s = nextShortTermStability(prev.stability, rating, w);
    const d = nextDifficulty(prev.difficulty || initDifficulty(3, w), rating, w);

    if (rating === 1) {
      const mins = 1;
      return {
        rating,
        intervalDays: 0,
        intervalMinutes: mins,
        intervalLabelVi: '< 1 phút',
        nextState: {
          due: now + mins * MS_PER_MINUTE,
          stability: s,
          difficulty: d,
          elapsedDays,
          scheduledDays: 0,
          reps: prev.reps + 1,
          lapses: prev.lapses,
          state: prev.state,
          lastReview: now,
        },
      };
    }

    if (rating === 2) {
      const mins = 10;
      return {
        rating,
        intervalDays: 0,
        intervalMinutes: mins,
        intervalLabelVi: '10 phút',
        nextState: {
          due: now + mins * MS_PER_MINUTE,
          stability: s,
          difficulty: d,
          elapsedDays,
          scheduledDays: 0,
          reps: prev.reps + 1,
          lapses: prev.lapses,
          state: prev.state,
          lastReview: now,
        },
      };
    }

    let days = calculateNextIntervalDays(s, desiredRetention, maxIntervalDays);
    if (enableFuzz) days = applyIntervalFuzz(days, rng);

    return {
      rating,
      intervalDays: days,
      intervalMinutes: days * 24 * 60,
      intervalLabelVi: formatIntervalVi(days * 24 * 60),
      nextState: {
        due: now + days * MS_PER_DAY,
        stability: s,
        difficulty: d,
        elapsedDays,
        scheduledDays: days,
        reps: prev.reps + 1,
        lapses: prev.lapses,
        state: 'review',
        lastReview: now,
      },
    };
  }

  // Case 3: Review card (long-term memory)
  const currentD = prev.difficulty || initDifficulty(3, w);
  const currentS = Math.max(0.01, prev.stability || initStability(3, w));
  const r = forgettingCurve(elapsedDays, currentS);
  const d = nextDifficulty(currentD, rating, w);

  if (rating === 1) {
    // Lapse: card enters relearning with reduced post-lapse stability
    const s = elapsedDays < 1
      ? nextShortTermStability(currentS, 1, w)
      : nextForgetStability(currentD, currentS, r, w);
    const mins = 5;
    return {
      rating,
      intervalDays: 0,
      intervalMinutes: mins,
      intervalLabelVi: '5 phút',
      nextState: {
        due: now + mins * MS_PER_MINUTE,
        stability: s,
        difficulty: d,
        elapsedDays,
        scheduledDays: 0,
        reps: prev.reps + 1,
        lapses: prev.lapses + 1,
        state: 'relearning',
        lastReview: now,
      },
    };
  }

  // Successful recall (Hard=2, Good=3, Easy=4)
  const s =
    elapsedDays < 1
      ? nextShortTermStability(currentS, rating, w)
      : nextRecallStability(currentD, currentS, r, rating, w);

  let days = calculateNextIntervalDays(s, desiredRetention, maxIntervalDays);
  if (enableFuzz) days = applyIntervalFuzz(days, rng);

  return {
    rating,
    intervalDays: days,
    intervalMinutes: days * 24 * 60,
    intervalLabelVi: formatIntervalVi(days * 24 * 60),
    nextState: {
      due: now + days * MS_PER_DAY,
      stability: s,
      difficulty: d,
      elapsedDays,
      scheduledDays: days,
      reps: prev.reps + 1,
      lapses: prev.lapses,
      state: 'review',
      lastReview: now,
    },
  };
}

/**
 * Generates FSRS-5 scheduling previews for all 4 ratings (1..4),
 * guaranteeing monotonic interval ordering (Again < Hard <= Good < Easy).
 */
export function previewSchedule(
  cardOrState: VocabCard | FsrsCardState,
  now: number = Date.now(),
  desiredRetention: number = DEFAULT_RETENTION,
  options: Omit<FsrsOptions, 'desiredRetention'> = {},
): SchedulePreview {
  const prev = 'fsrs' in cardOrState ? cardOrState.fsrs : cardOrState;
  const resolvedOpts = {
    desiredRetention: clampRetention(desiredRetention),
    weights: options.weights ?? FSRS5_DEFAULT_WEIGHTS,
    maxIntervalDays: options.maxIntervalDays ?? MAX_INTERVAL_DAYS,
    enableFuzz: options.enableFuzz ?? false,
    rng: options.rng ?? Math.random,
  };

  const opt1 = computeOptionForRating(prev, 1, now, resolvedOpts);
  const opt2 = computeOptionForRating(prev, 2, now, resolvedOpts);
  const opt3 = computeOptionForRating(prev, 3, now, resolvedOpts);
  const opt4 = computeOptionForRating(prev, 4, now, resolvedOpts);

  // Enforce monotonic day ordering for review graduations (Hard <= Good < Easy)
  if (opt2.nextState.state === 'review' && opt3.nextState.state === 'review') {
    if (opt3.intervalDays < opt2.intervalDays) {
      const adjusted = opt2.intervalDays;
      opt3.intervalDays = adjusted;
      opt3.intervalMinutes = adjusted * 24 * 60;
      opt3.intervalLabelVi = formatIntervalVi(opt3.intervalMinutes);
      opt3.nextState.scheduledDays = adjusted;
      opt3.nextState.due = now + adjusted * MS_PER_DAY;
    }
  }

  if (opt3.nextState.state === 'review' && opt4.nextState.state === 'review') {
    if (opt4.intervalDays <= opt3.intervalDays) {
      const adjusted = Math.min(resolvedOpts.maxIntervalDays, opt3.intervalDays + 1);
      opt4.intervalDays = adjusted;
      opt4.intervalMinutes = adjusted * 24 * 60;
      opt4.intervalLabelVi = formatIntervalVi(opt4.intervalMinutes);
      opt4.nextState.scheduledDays = adjusted;
      opt4.nextState.due = now + adjusted * MS_PER_DAY;
    }
  }

  return {
    1: opt1,
    2: opt2,
    3: opt3,
    4: opt4,
  };
}

/**
 * Applies a review rating (1..4) to a card or FsrsCardState and returns the updated FsrsCardState.
 */
export function reviewCard(
  cardOrState: VocabCard | FsrsCardState,
  rating: Rating,
  now: number = Date.now(),
  desiredRetention: number = DEFAULT_RETENTION,
  options: Omit<FsrsOptions, 'desiredRetention'> = {},
): FsrsCardState {
  const preview = previewSchedule(cardOrState, now, desiredRetention, options);
  return preview[rating].nextState;
}

/**
 * Returns cards due for review right now, prioritizing:
 * 1. Overdue learning/relearning cards
 * 2. Due review cards (lowest retrievability first)
 * 3. New cards (up to dailyNewLimit)
 */
export function getDueCards(
  cards: VocabCard[],
  now: number = Date.now(),
  limits: { dailyNewLimit?: number; dailyReviewLimit?: number } = {},
): VocabCard[] {
  const newLimit = limits.dailyNewLimit ?? Number.POSITIVE_INFINITY;
  const reviewLimit = limits.dailyReviewLimit ?? Number.POSITIVE_INFINITY;

  const learningDue: VocabCard[] = [];
  const reviewDue: VocabCard[] = [];
  const newCards: VocabCard[] = [];

  for (const card of cards) {
    const { state, due } = card.fsrs;
    if (state === 'new') {
      newCards.push(card);
    } else if (due <= now) {
      if (state === 'learning' || state === 'relearning') {
        learningDue.push(card);
      } else {
        reviewDue.push(card);
      }
    }
  }

  learningDue.sort((a, b) => a.fsrs.due - b.fsrs.due);
  reviewDue.sort(
    (a, b) =>
      calculateRetrievability(a, now) - calculateRetrievability(b, now),
  );
  newCards.sort((a, b) => a.createdAt - b.createdAt);

  return [
    ...learningDue,
    ...reviewDue.slice(0, reviewLimit),
    ...newCards.slice(0, newLimit),
  ];
}

/**
 * Computes aggregate FSRS memory health statistics across a set of cards.
 */
export function getMemoryStats(
  cards: VocabCard[],
  now: number = Date.now(),
): MemoryStats {
  let dueNow = 0;
  let newCount = 0;
  let learningCount = 0;
  let reviewCount = 0;
  let relearningCount = 0;
  let masteredCount = 0;
  let leechCount = 0;

  let rSum = 0;
  let sSum = 0;
  let dSum = 0;
  let activeCount = 0;

  for (const card of cards) {
    const f = card.fsrs;
    if (f.state === 'new') {
      newCount++;
      dueNow++;
    } else {
      activeCount++;
      if (f.due <= now) dueNow++;
      if (f.state === 'learning') learningCount++;
      else if (f.state === 'relearning') relearningCount++;
      else if (f.state === 'review') {
        reviewCount++;
        if (f.stability >= MASTERED_STABILITY_DAYS) masteredCount++;
      }
      if (f.lapses >= LEECH_LAPSE_THRESHOLD) leechCount++;

      rSum += calculateRetrievability(f, now);
      sSum += f.stability;
      dSum += f.difficulty;
    }
  }

  return {
    total: cards.length,
    dueNow,
    newCount,
    learningCount,
    reviewCount,
    relearningCount,
    masteredCount,
    leechCount,
    averageRetrievability: activeCount > 0 ? rSum / activeCount : 0,
    averageStability: activeCount > 0 ? sSum / activeCount : 0,
    averageDifficulty: activeCount > 0 ? dSum / activeCount : 0,
  };
}

/**
 * Forecasts how many reviewed cards come due on each of the next `days` days.
 * Day 0 includes already overdue active cards (excluding untouched new cards).
 */
export function getForecast(
  cards: VocabCard[],
  days: number = 14,
  now: number = Date.now(),
): ForecastDay[] {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const baseMs = startOfToday.getTime();

  const buckets: ForecastDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = new Date(baseMs + i * MS_PER_DAY);
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    buckets.push({
      dayOffset: i,
      dateKey: `${yyyy}-${mm}-${dd}`,
      labelVi: i === 0 ? 'Hôm nay' : i === 1 ? 'Ngày mai' : `${dd}/${mm}`,
      dueCount: 0,
    });
  }

  for (const card of cards) {
    if (card.fsrs.state === 'new') continue;
    const deltaDays = Math.floor((card.fsrs.due - baseMs) / MS_PER_DAY);
    if (deltaDays <= 0) {
      if (buckets[0]) buckets[0].dueCount++;
    } else if (deltaDays < days) {
      buckets[deltaDays].dueCount++;
    }
  }

  return buckets;
}

/**
 * Generates sample points along the FSRS forgetting curve for a given stability S (in days).
 */
export function getRetentionCurve(
  stability: number,
  maxDays: number = 30,
  steps: number = 30,
): RetentionPoint[] {
  const safeS = Math.max(0.2, stability);
  const safeSteps = Math.max(2, steps);
  const points: RetentionPoint[] = [];

  for (let i = 0; i <= safeSteps; i++) {
    const day = (maxDays * i) / safeSteps;
    points.push({
      day: Number(day.toFixed(2)),
      retrievability: Number(forgettingCurve(day, safeS).toFixed(4)),
    });
  }

  return points;
}

/**
 * Identifies "leech" cards (cards repeatedly forgotten) that deserve extra attention,
 * imagery, or mnemonic notes.
 */
export function getLeechCards(
  cards: VocabCard[],
  threshold: number = LEECH_LAPSE_THRESHOLD,
): VocabCard[] {
  return cards
    .filter((c) => c.fsrs.lapses >= threshold)
    .sort((a, b) => b.fsrs.lapses - a.fsrs.lapses);
}

/**
 * Classifies a card into one of 5 learner-facing FSRS mastery buckets.
 */
export function getCardMasteryBucket(
  card: VocabCard,
  now: number = Date.now(),
): CardMasteryBucket {
  const f = card.fsrs;
  if (f.state === 'new' || f.reps === 0) return 'new';
  if (f.state === 'learning' || f.state === 'relearning') return 'learning';
  if (f.due <= now) return 'due';
  if (f.stability >= MASTERED_STABILITY_DAYS) return 'mastered';
  return 'review';
}

/**
 * Prioritizes cards in cognitive-science FSRS order across ALL practice & test modes:
 * 1. Overdue learning/relearning cards (earliest `due` first)
 * 2. Due review cards (lowest retrievability `R` first)
 * 3. Non-due learning/relearning or weak cards (`lapses > 0` & low stability)
 * 4. New cards (oldest `createdAt` first)
 * 5. Future review cards (lowest retrievability `R` first — mastered cards last)
 */
export function sortCardsByFsrsPriority(
  cards: VocabCard[],
  now: number = Date.now(),
): VocabCard[] {
  const WEAK_STABILITY_THRESHOLD = 7;

  const getTier = (card: VocabCard): number => {
    const f = card.fsrs;
    if (f.state === 'new' || f.reps === 0) return 4;
    if (f.state === 'learning' || f.state === 'relearning') {
      return f.due <= now ? 1 : 3;
    }
    // review state
    if (f.due <= now) return 2;
    if (f.lapses > 0 && f.stability < WEAK_STABILITY_THRESHOLD) return 3;
    return 5;
  };

  return [...cards].sort((a, b) => {
    const tierA = getTier(a);
    const tierB = getTier(b);
    if (tierA !== tierB) return tierA - tierB;

    if (tierA === 1) {
      return a.fsrs.due - b.fsrs.due;
    }
    if (tierA === 2) {
      const rDiff = calculateRetrievability(a, now) - calculateRetrievability(b, now);
      if (Math.abs(rDiff) > 1e-6) return rDiff;
      return a.fsrs.due - b.fsrs.due;
    }
    if (tierA === 3) {
      // Learning/relearning scheduled sooner first, then weaker stability / more lapses
      const isLearnA = a.fsrs.state === 'learning' || a.fsrs.state === 'relearning';
      const isLearnB = b.fsrs.state === 'learning' || b.fsrs.state === 'relearning';
      if (isLearnA !== isLearnB) return isLearnA ? -1 : 1;
      if (isLearnA && isLearnB) return a.fsrs.due - b.fsrs.due;
      if (a.fsrs.stability !== b.fsrs.stability) return a.fsrs.stability - b.fsrs.stability;
      return b.fsrs.lapses - a.fsrs.lapses;
    }
    if (tierA === 4) {
      return a.createdAt - b.createdAt;
    }
    // Tier 5: future review cards — lowest retrievability first, mastered (highest stability) last
    const rDiff = calculateRetrievability(a, now) - calculateRetrievability(b, now);
    if (Math.abs(rDiff) > 1e-6) return rDiff;
    return a.fsrs.stability - b.fsrs.stability;
  });
}

/**
 * Formats a concise, learner-friendly Vietnamese FSRS sync feedback object
 * for inline display across Flashcard, Learn, Write, Choice, Dictation, Match, and Test modes.
 */
export function describeFsrsSyncFeedback(
  cardId: string,
  rating: Rating,
  nextState: FsrsCardState,
  now: number = Date.now(),
): FsrsSyncFeedback {
  const remainingMinutes = Math.max(
    1,
    Math.round((nextState.due - now) / MS_PER_MINUTE),
  );

  if (rating === 1) {
    const label =
      nextState.scheduledDays === 0
        ? remainingMinutes <= 1
          ? '1 phút'
          : formatIntervalVi(remainingMinutes)
        : formatIntervalVi(nextState.scheduledDays * 24 * 60);
    return {
      cardId,
      rating,
      nextState,
      intervalLabelVi: label,
      summaryVi: `FSRS: Đưa về ôn lại · ${label}`,
      tone: 'relearn',
    };
  }

  if (rating === 2 && nextState.scheduledDays === 0) {
    const label = formatIntervalVi(remainingMinutes);
    return {
      cardId,
      rating,
      nextState,
      intervalLabelVi: label,
      summaryVi: `FSRS: Ôn lại sau ${label}`,
      tone: 'neutral',
    };
  }

  const intervalLabelVi =
    nextState.scheduledDays >= 1
      ? formatIntervalVi(nextState.scheduledDays * 24 * 60)
      : formatIntervalVi(remainingMinutes);

  return {
    cardId,
    rating,
    nextState,
    intervalLabelVi,
    summaryVi: `FSRS: Ôn sau ${intervalLabelVi}`,
    tone: rating >= 3 ? 'positive' : 'neutral',
  };
}
