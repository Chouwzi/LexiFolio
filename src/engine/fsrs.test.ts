import { describe, expect, it } from 'vitest';
import {
  calculateNextIntervalDays,
  calculateRetrievability,
  createEmptyFsrsState,
  describeFsrsSyncFeedback,
  forgettingCurve,
  formatIntervalVi,
  FSRS5_DEFAULT_WEIGHTS,
  getCardMasteryBucket,
  getDueCards,
  getForecast,
  getLeechCards,
  getMemoryStats,
  getRetentionCurve,
  initDifficulty,
  initStability,
  MS_PER_DAY,
  MS_PER_MINUTE,
  nextDifficulty,
  nextForgetStability,
  nextRecallStability,
  nextShortTermStability,
  previewSchedule,
  reviewCard,
  sortCardsByFsrsPriority,
} from './fsrs';
import type { VocabCard } from '../types/vocab';

function makeTestCard(id: string, overrides: Partial<VocabCard> = {}): VocabCard {
  const now = 1_700_000_000_000;
  return {
    id,
    deckId: 'deck-1',
    term: `word-${id}`,
    definition: `meaning-${id}`,
    ipaUk: '/wɜːd/',
    ipaUs: '/wɝːd/',
    ipaSource: 'offline',
    pos: 'noun',
    posConfidence: 'high',
    posSource: 'auto',
    starred: false,
    fsrs: createEmptyFsrsState(now),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('FSRS-5 Engine', () => {
  const BASE_NOW = 1_700_000_000_000;

  it('has 19 official FSRS-5 default weights and satisfies R(S, S) = 0.9', () => {
    expect(FSRS5_DEFAULT_WEIGHTS).toHaveLength(19);
    expect(forgettingCurve(0, 10)).toBeCloseTo(1, 6);
    expect(forgettingCurve(10, 10)).toBeCloseTo(0.9, 6);
    expect(forgettingCurve(3.173, 3.173)).toBeCloseTo(0.9, 6);
    expect(forgettingCurve(20, 10)).toBeLessThan(forgettingCurve(10, 10));
    expect(forgettingCurve(10, 20)).toBeGreaterThan(forgettingCurve(10, 10));
  });

  it('computes initial stability S0 and exponential initial difficulty D0 within bounds', () => {
    expect(initStability(1)).toBeCloseTo(0.40255, 5);
    expect(initStability(2)).toBeCloseTo(1.18385, 5);
    expect(initStability(3)).toBeCloseTo(3.173, 5);
    expect(initStability(4)).toBeCloseTo(15.69105, 5);

    const d1 = initDifficulty(1);
    const d2 = initDifficulty(2);
    const d3 = initDifficulty(3);
    const d4 = initDifficulty(4);
    expect(d1).toBeGreaterThan(d2);
    expect(d2).toBeGreaterThan(d3);
    expect(d3).toBeGreaterThan(d4);
    for (const d of [d1, d2, d3, d4]) {
      expect(d).toBeGreaterThanOrEqual(1);
      expect(d).toBeLessThanOrEqual(10);
    }
  });

  it('updates difficulty with linear damping and mean reversion within [1, 10]', () => {
    const startD = 5.5;
    expect(nextDifficulty(startD, 1)).toBeGreaterThan(startD);
    expect(nextDifficulty(startD, 2)).toBeGreaterThan(startD);
    expect(nextDifficulty(startD, 4)).toBeLessThan(startD);
    expect(nextDifficulty(10, 1)).toBeLessThanOrEqual(10);
    expect(nextDifficulty(1, 4)).toBeGreaterThanOrEqual(1);
  });

  it('enforces monotonic 4-rating intervals on new, learning, and review cards', () => {
    const empty = createEmptyFsrsState(BASE_NOW);
    const newPreview = previewSchedule(empty, BASE_NOW, 0.9);

    expect(newPreview[1].intervalMinutes).toBeLessThan(newPreview[2].intervalMinutes);
    expect(newPreview[2].intervalMinutes).toBeLessThan(newPreview[3].intervalMinutes);
    expect(newPreview[3].intervalDays).toBeLessThan(newPreview[4].intervalDays);
    expect(newPreview[1].intervalLabelVi).toBe('< 1 phút');
    expect(newPreview[2].intervalLabelVi).toBe('10 phút');

    // Review card due after its scheduled interval
    const afterFirstGood = reviewCard(empty, 3, BASE_NOW, 0.9);
    const reviewTime = afterFirstGood.due;
    const reviewPreview = previewSchedule(afterFirstGood, reviewTime, 0.9);

    expect(reviewPreview[1].nextState.state).toBe('relearning');
    expect(reviewPreview[1].nextState.lapses).toBe(1);
    expect(reviewPreview[2].intervalDays).toBeLessThanOrEqual(reviewPreview[3].intervalDays);
    expect(reviewPreview[3].intervalDays).toBeLessThan(reviewPreview[4].intervalDays);
  });

  it('grows stability exponentially across consecutive Good reviews and drops stability on lapse', () => {
    let state = createEmptyFsrsState(BASE_NOW);
    let now = BASE_NOW;
    const intervals: number[] = [];

    for (let i = 0; i < 4; i++) {
      state = reviewCard(state, 3, now, 0.9);
      intervals.push(state.scheduledDays);
      now = state.due;
    }

    expect(intervals[0]).toBeGreaterThanOrEqual(3);
    expect(intervals[1]).toBeGreaterThan(intervals[0]);
    expect(intervals[2]).toBeGreaterThan(intervals[1]);
    expect(intervals[3]).toBeGreaterThan(intervals[2]);

    const stabilityBeforeLapse = state.stability;
    const afterLapse = reviewCard(state, 1, now, 0.9);
    expect(afterLapse.state).toBe('relearning');
    expect(afterLapse.lapses).toBe(1);
    expect(afterLapse.stability).toBeLessThan(stabilityBeforeLapse);
    expect(afterLapse.stability).toBeGreaterThanOrEqual(0.1);
  });

  it('computes short-term same-day stability and recall/forget stability formulas accurately', () => {
    const sGood = nextShortTermStability(2.0, 3);
    const sAgain = nextShortTermStability(2.0, 1);
    expect(sGood).toBeGreaterThan(2.0);
    expect(sAgain).toBeLessThan(2.0);
    expect(sAgain).toBeGreaterThanOrEqual(0.1);

    const recallHard = nextRecallStability(5, 10, 0.9, 2);
    const recallGood = nextRecallStability(5, 10, 0.9, 3);
    const recallEasy = nextRecallStability(5, 10, 0.9, 4);
    expect(recallHard).toBeGreaterThan(10);
    expect(recallGood).toBeGreaterThan(recallHard);
    expect(recallEasy).toBeGreaterThan(recallGood);

    const forgetS = nextForgetStability(5, 20, 0.85);
    expect(forgetS).toBeLessThan(20);
    expect(forgetS).toBeGreaterThanOrEqual(0.1);
  });

  it('shortens intervals when desiredRetention increases and lengthens when it decreases', () => {
    const i80 = calculateNextIntervalDays(10, 0.8);
    const i90 = calculateNextIntervalDays(10, 0.9);
    const i95 = calculateNextIntervalDays(10, 0.95);

    expect(i90).toBe(10);
    expect(i80).toBeGreaterThan(i90);
    expect(i95).toBeLessThan(i90);
  });

  it('supports deterministic interval fuzzing without violating minimum interval bounds', () => {
    const state = reviewCard(createEmptyFsrsState(BASE_NOW), 4, BASE_NOW, 0.9);
    const lowFuzz = previewSchedule(state, state.due, 0.9, { enableFuzz: true, rng: () => 0 });
    const highFuzz = previewSchedule(state, state.due, 0.9, { enableFuzz: true, rng: () => 0.999 });
    expect(lowFuzz[3].intervalDays).toBeLessThanOrEqual(highFuzz[3].intervalDays);
    expect(lowFuzz[3].intervalDays).toBeGreaterThanOrEqual(1);
  });

  it('formats Vietnamese intervals clearly across minutes, hours, days, weeks, months, and years', () => {
    expect(formatIntervalVi(1)).toBe('< 1 phút');
    expect(formatIntervalVi(10)).toBe('10 phút');
    expect(formatIntervalVi(120)).toBe('2 giờ');
    expect(formatIntervalVi(24 * 60)).toBe('1 ngày');
    expect(formatIntervalVi(4 * 24 * 60)).toBe('4 ngày');
    expect(formatIntervalVi(14 * 24 * 60)).toBe('2 tuần');
    expect(formatIntervalVi(90 * 24 * 60)).toBe('3 tháng');
    expect(formatIntervalVi(548 * 24 * 60)).toBe('1,5 năm');
  });

  it('prioritizes due cards, calculates memory stats, 14-day forecast, leeches, and retention curve', () => {
    const learningCard = makeTestCard('learn', {
      fsrs: {
        due: BASE_NOW - 60_000,
        stability: 0.5,
        difficulty: 6,
        elapsedDays: 0,
        scheduledDays: 0,
        reps: 1,
        lapses: 0,
        state: 'learning',
        lastReview: BASE_NOW - 120_000,
      },
    });
    const urgentReview = makeTestCard('rev-urgent', {
      fsrs: {
        due: BASE_NOW - 2 * MS_PER_DAY,
        stability: 3,
        difficulty: 6,
        elapsedDays: 5,
        scheduledDays: 3,
        reps: 2,
        lapses: 4,
        state: 'review',
        lastReview: BASE_NOW - 5 * MS_PER_DAY,
      },
    });
    const masteredFuture = makeTestCard('mastered', {
      fsrs: {
        due: BASE_NOW + 3 * MS_PER_DAY,
        stability: 30,
        difficulty: 3.5,
        elapsedDays: 10,
        scheduledDays: 30,
        reps: 5,
        lapses: 0,
        state: 'review',
        lastReview: BASE_NOW - 10 * MS_PER_DAY,
      },
    });
    const newCard = makeTestCard('new-1');

    const cards = [newCard, masteredFuture, urgentReview, learningCard];
    const due = getDueCards(cards, BASE_NOW, { dailyNewLimit: 10, dailyReviewLimit: 10 });
    expect(due.map((c) => c.id)).toEqual(['learn', 'rev-urgent', 'new-1']);

    const stats = getMemoryStats(cards, BASE_NOW);
    expect(stats.total).toBe(4);
    expect(stats.dueNow).toBe(3);
    expect(stats.newCount).toBe(1);
    expect(stats.learningCount).toBe(1);
    expect(stats.reviewCount).toBe(2);
    expect(stats.masteredCount).toBe(1);
    expect(stats.leechCount).toBe(1);
    expect(stats.averageRetrievability).toBeGreaterThan(0);
    expect(stats.averageRetrievability).toBeLessThanOrEqual(1);

    expect(calculateRetrievability(newCard, BASE_NOW)).toBe(0);
    expect(calculateRetrievability(masteredFuture, BASE_NOW)).toBeGreaterThan(0.9);

    const forecast = getForecast(cards, 7, BASE_NOW);
    expect(forecast).toHaveLength(7);
    expect(forecast[0].dueCount).toBe(2); // learning + overdue review
    expect(forecast[3].dueCount).toBe(1); // masteredFuture due in 3 days

    expect(getLeechCards(cards).map((c) => c.id)).toEqual(['rev-urgent']);

    const curve = getRetentionCurve(10, 30, 10);
    expect(curve).toHaveLength(11);
    expect(curve[0].retrievability).toBe(1);
    expect(curve[10].retrievability).toBeLessThan(curve[0].retrievability);
  });

  it('sorts cards by FSRS cognitive priority across all 5 tiers and classifies mastery buckets', () => {
    const overdueLearning = makeTestCard('t1-overdue-learning', {
      fsrs: {
        due: BASE_NOW - 5 * MS_PER_MINUTE,
        stability: 0.4,
        difficulty: 6.5,
        elapsedDays: 0,
        scheduledDays: 0,
        reps: 2,
        lapses: 1,
        state: 'relearning',
        lastReview: BASE_NOW - 10 * MS_PER_MINUTE,
      },
    });
    const dueLowR = makeTestCard('t2-due-low-r', {
      fsrs: {
        due: BASE_NOW - 4 * MS_PER_DAY,
        stability: 3,
        difficulty: 5.5,
        elapsedDays: 7,
        scheduledDays: 3,
        reps: 2,
        lapses: 0,
        state: 'review',
        lastReview: BASE_NOW - 7 * MS_PER_DAY,
      },
    });
    const dueHighR = makeTestCard('t2-due-high-r', {
      fsrs: {
        due: BASE_NOW - 1 * MS_PER_DAY,
        stability: 10,
        difficulty: 4.5,
        elapsedDays: 11,
        scheduledDays: 10,
        reps: 3,
        lapses: 0,
        state: 'review',
        lastReview: BASE_NOW - 11 * MS_PER_DAY,
      },
    });
    const weakNotDue = makeTestCard('t3-weak', {
      fsrs: {
        due: BASE_NOW + 2 * MS_PER_DAY,
        stability: 2.5,
        difficulty: 7.2,
        elapsedDays: 1,
        scheduledDays: 2,
        reps: 4,
        lapses: 2,
        state: 'review',
        lastReview: BASE_NOW - 1 * MS_PER_DAY,
      },
    });
    const newOlder = makeTestCard('t4-new-old', { createdAt: BASE_NOW - 5000 });
    const newNewer = makeTestCard('t4-new-new', { createdAt: BASE_NOW - 1000 });
    const futureReview = makeTestCard('t5-future-review', {
      fsrs: {
        due: BASE_NOW + 5 * MS_PER_DAY,
        stability: 12,
        difficulty: 4.5,
        elapsedDays: 7,
        scheduledDays: 12,
        reps: 4,
        lapses: 0,
        state: 'review',
        lastReview: BASE_NOW - 7 * MS_PER_DAY,
      },
    });
    const masteredCard = makeTestCard('t5-mastered', {
      fsrs: {
        due: BASE_NOW + 40 * MS_PER_DAY,
        stability: 45,
        difficulty: 3.2,
        elapsedDays: 5,
        scheduledDays: 45,
        reps: 6,
        lapses: 0,
        state: 'review',
        lastReview: BASE_NOW - 5 * MS_PER_DAY,
      },
    });

    const scrambled = [
      masteredCard,
      newNewer,
      dueHighR,
      futureReview,
      weakNotDue,
      newOlder,
      overdueLearning,
      dueLowR,
    ];

    const prioritized = sortCardsByFsrsPriority(scrambled, BASE_NOW);
    expect(prioritized.map((c) => c.id)).toEqual([
      't1-overdue-learning',
      't2-due-low-r',
      't2-due-high-r',
      't3-weak',
      't4-new-old',
      't4-new-new',
      't5-future-review',
      't5-mastered',
    ]);

    expect(getCardMasteryBucket(newOlder, BASE_NOW)).toBe('new');
    expect(getCardMasteryBucket(overdueLearning, BASE_NOW)).toBe('learning');
    expect(getCardMasteryBucket(dueLowR, BASE_NOW)).toBe('due');
    expect(getCardMasteryBucket(futureReview, BASE_NOW)).toBe('review');
    expect(getCardMasteryBucket(masteredCard, BASE_NOW)).toBe('mastered');
  });

  it('describes concise Vietnamese FSRS sync feedback for relearn, hard intraday, and graduated review', () => {
    const empty = createEmptyFsrsState(BASE_NOW);

    const againNew = reviewCard(empty, 1, BASE_NOW, 0.9);
    const fbAgain = describeFsrsSyncFeedback('c1', 1, againNew, BASE_NOW);
    expect(fbAgain.tone).toBe('relearn');
    expect(fbAgain.summaryVi).toBe('FSRS: Đưa về ôn lại · 1 phút');

    const hardNew = reviewCard(empty, 2, BASE_NOW, 0.9);
    const fbHard = describeFsrsSyncFeedback('c1', 2, hardNew, BASE_NOW);
    expect(fbHard.tone).toBe('neutral');
    expect(fbHard.summaryVi).toBe('FSRS: Ôn lại sau 10 phút');

    const goodNew = reviewCard(empty, 3, BASE_NOW, 0.9);
    const fbGood = describeFsrsSyncFeedback('c1', 3, goodNew, BASE_NOW);
    expect(fbGood.tone).toBe('positive');
    expect(fbGood.summaryVi).toMatch(/^FSRS: Ôn sau \d+ ngày$/);

    // Review lapse (rating 1) -> 5 phút relearn
    const lapsed = reviewCard(goodNew, 1, goodNew.due, 0.9);
    const fbLapse = describeFsrsSyncFeedback('c1', 1, lapsed, goodNew.due);
    expect(fbLapse.tone).toBe('relearn');
    expect(fbLapse.summaryVi).toBe('FSRS: Đưa về ôn lại · 5 phút');
  });
});
