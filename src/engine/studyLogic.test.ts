import { describe, expect, it } from 'vitest';
import { createStarterData } from '../data/starterDecks';
import {
  advanceLearnQueue,
  createLearnQueue,
  createMatchRound,
  generateChoiceQuestion,
  generateComprehensiveTest,
  getProgressiveHint,
  gradeComprehensiveTest,
  gradeTypedAnswer,
  levenshteinDistance,
  normalizeAnswer,
  type TestAnswerMap,
} from './studyLogic';

describe('Interactive Study Modes Engine', () => {
  const { cards } = createStarterData(1_700_000_000_000);
  const deck1Cards = cards.filter((c) => c.deckId === 'deck-toeic-core-verbs');

  it('grades typed answers with normalization, multi-gloss matching, and typo tolerance', () => {
    expect(normalizeAnswer('  Resilient (adj)!! ')).toBe('resilient');
    expect(levenshteinDistance('resilient', 'resilent')).toBe(1);

    // Exact match
    expect(gradeTypedAnswer('Resilient', 'resilient')).toMatchObject({
      status: 'exact',
      isCorrect: true,
      distance: 0,
    });

    // Multi-gloss Vietnamese meaning accepts any individual gloss
    expect(
      gradeTypedAnswer('kiên cường', 'kiên cường, có khả năng phục hồi nhanh'),
    ).toMatchObject({ status: 'exact', isCorrect: true });

    // Minor typo on >=5 char word flagged as 'almost' and accepted
    expect(gradeTypedAnswer('resilent', 'resilient')).toMatchObject({
      status: 'almost',
      isCorrect: true,
      distance: 1,
    });

    // Clearly wrong answer rejected
    expect(gradeTypedAnswer('ubiquitous', 'resilient')).toMatchObject({
      status: 'wrong',
      isCorrect: false,
    });
  });

  it('generates progressive letter hints across levels 1 to 4', () => {
    const h1 = getProgressiveHint('resilient', 1);
    const h2 = getProgressiveHint('resilient', 2);
    const h3 = getProgressiveHint('resilient', 3);
    const h4 = getProgressiveHint('resilient', 4);

    expect(h1.startsWith('r')).toBe(true);
    expect(h1).toContain('_');
    expect(h2.replace(/[^_]/g, '').length).toBeLessThan(h1.replace(/[^_]/g, '').length);
    expect(h3.replace(/[^_]/g, '').length).toBeLessThan(h2.replace(/[^_]/g, '').length);
    expect(h4).toBe('resilient');
  });

  it('generates 4-option ABCD questions prioritizing same-POS distractors', () => {
    const financeCards = cards.filter((c) => c.deckId === 'deck-toeic-finance');
    const diversify = financeCards.find((c) => c.term === 'diversify')!;
    let seed = 0.25;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    const q = generateChoiceQuestion(diversify, financeCards, 'meaning-to-term', rng);
    expect(q.options).toHaveLength(4);
    expect(q.options.filter((o) => o.isCorrect)).toHaveLength(1);
    expect(q.options.find((o) => o.id === q.correctOptionId)?.label).toBe('diversify');

    // All 4 options have unique labels
    const uniqueLabels = new Set(q.options.map((o) => o.label));
    expect(uniqueLabels.size).toBe(4);

    // Other verbs in deck-toeic-finance should be strongly favored as distractors
    const distractorPos = q.options
      .filter((o) => !o.isCorrect)
      .map((o) => financeCards.find((c) => c.id === o.cardId)?.pos);
    expect(distractorPos.filter((p) => p === 'verb').length).toBeGreaterThanOrEqual(2);
  });

  it('generates and grades mixed Comprehensive Tests with all 4 question types', () => {
    let s = 12345;
    const rng = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    const test = generateComprehensiveTest(
      deck1Cards,
      {
        questionCount: 10,
        types: ['choice', 'written', 'true-false', 'match'],
        direction: 'mixed',
      },
      rng,
    );

    const typesPresent = new Set(test.questions.map((q) => q.type));
    expect(typesPresent.has('choice')).toBe(true);
    expect(typesPresent.has('written')).toBe(true);
    expect(typesPresent.has('true-false')).toBe(true);
    expect(typesPresent.has('match')).toBe(true);

    // Construct perfect answers
    const perfectAnswers: TestAnswerMap = {};
    for (const q of test.questions) {
      if (q.type === 'choice') perfectAnswers[q.id] = q.correctOptionId;
      else if (q.type === 'written') perfectAnswers[q.id] = q.expectedAnswer;
      else if (q.type === 'true-false') perfectAnswers[q.id] = q.isStatementTrue;
      else if (q.type === 'match') {
        const map: Record<string, string> = {};
        for (const p of q.pairs) map[p.cardId] = p.cardId;
        perfectAnswers[q.id] = map;
      }
    }

    const perfectResult = gradeComprehensiveTest(test, perfectAnswers);
    expect(perfectResult.percentage).toBe(100);
    expect(perfectResult.earnedPoints).toBe(perfectResult.totalPoints);
    expect(perfectResult.missedCardIds).toEqual([]);
    expect(perfectResult.breakdownByType).toHaveLength(4);

    // Empty answers score 0% and list missed cards
    const zeroResult = gradeComprehensiveTest(test, {});
    expect(zeroResult.percentage).toBe(0);
    expect(zeroResult.missedCardIds.length).toBeGreaterThan(0);
  });

  it('uses optional distractorPool for small missed-card retries and safely downgrades 1-card tests to written', () => {
    const missedSubset = deck1Cards.slice(0, 2);
    const retryTest = generateComprehensiveTest(
      missedSubset,
      {
        questionCount: 2,
        types: ['choice', 'true-false'],
        direction: 'meaning-to-term',
      },
      () => 0.1,
      deck1Cards,
    );

    expect(retryTest.questions).toHaveLength(2);
    const choiceQ = retryTest.questions.find((q) => q.type === 'choice');
    expect(choiceQ?.type).toBe('choice');
    if (choiceQ?.type === 'choice') {
      expect(choiceQ.options).toHaveLength(4);
    }
    const tfQ = retryTest.questions.find((q) => q.type === 'true-false');
    expect(tfQ?.type).toBe('true-false');
    if (tfQ?.type === 'true-false') {
      // rng()=0.1 (< 0.5) should pull a false distractor from the full distractorPool
      expect(tfQ.isStatementTrue).toBe(false);
    }

    // 1-card deck without external distractorPool downgrades choice/true-false to written
    const singleCard = deck1Cards.slice(0, 1);
    const singleTest = generateComprehensiveTest(
      singleCard,
      {
        questionCount: 1,
        types: ['choice', 'true-false'],
        direction: 'meaning-to-term',
      },
      () => 0.2,
    );
    expect(singleTest.questions).toHaveLength(1);
    expect(singleTest.questions[0].type).toBe('written');

    // 1-card Learn queue starts directly in 'write' and never demotes to 1-option 'choice'
    let singleLearn = createLearnQueue(singleCard);
    expect(singleLearn.progress[singleCard[0].id].stage).toBe('write');
    singleLearn = advanceLearnQueue(singleLearn, singleCard[0].id, false);
    singleLearn = advanceLearnQueue(singleLearn, singleCard[0].id, false);
    expect(singleLearn.progress[singleCard[0].id].stage).toBe('write');
  });

  it('runs 2-stage adaptive Learn queue from choice -> write -> mastered with miss reinforcement', () => {
    const sample = deck1Cards.slice(0, 3);
    let session = createLearnQueue(sample);
    expect(session.totalCards).toBe(3);
    expect(session.masteredCount).toBe(0);
    expect(session.isComplete).toBe(false);

    const firstId = session.currentCardId!;
    expect(session.progress[firstId].stage).toBe('choice');

    // Miss once on choice: stays in choice and stays queued
    session = advanceLearnQueue(session, firstId, false);
    expect(session.progress[firstId].stage).toBe('choice');
    expect(session.progress[firstId].mistakes).toBe(1);
    expect(session.queue).toContain(firstId);

    // Answer all remaining cards correctly until mastered
    let guard = 0;
    while (!session.isComplete && guard < 30) {
      session = advanceLearnQueue(session, session.currentCardId!, true);
      guard++;
    }

    expect(session.isComplete).toBe(true);
    expect(session.masteredCount).toBe(3);
  });

  it('creates balanced Speed Match tile pairs', () => {
    const tiles = createMatchRound(deck1Cards, 6);
    expect(tiles).toHaveLength(12);
    expect(tiles.filter((t) => t.side === 'term')).toHaveLength(6);
    expect(tiles.filter((t) => t.side === 'definition')).toHaveLength(6);
    const pairCounts = new Map<string, number>();
    for (const t of tiles) {
      pairCounts.set(t.pairId, (pairCounts.get(t.pairId) ?? 0) + 1);
    }
    expect(Array.from(pairCounts.values()).every((n) => n === 2)).toBe(true);
  });
});
