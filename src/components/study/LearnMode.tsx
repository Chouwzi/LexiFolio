import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Lightbulb,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  describeFsrsSyncFeedback,
  previewSchedule,
  sortCardsByFsrsPriority,
} from '../../engine/fsrs';
import { speakTerm, stopSpeaking } from '../../engine/ipaAudio';
import {
  advanceLearnQueue,
  createLearnQueue,
  generateChoiceQuestion,
  getProgressiveHint,
  gradeTypedAnswer,
  type ChoiceQuestion,
  type GradeResult,
  type LearnSessionState,
} from '../../engine/studyLogic';
import type {
  Accent,
  FsrsCardState,
  FsrsSyncFeedback,
  Rating,
  StudyModeId,
  UserSettings,
  VocabCard,
} from '../../types/vocab';
import { AudioIpaBar } from './AudioIpaBar';
import type { StudyProgressInfo } from './FlashcardMode';
import { PosBadge } from './PosBadge';
import { StudyCardImage } from './StudyCardImage';
import './study-modes.css';

export interface LearnModeProps {
  cards: VocabCard[];
  accent: Accent;
  settings: UserSettings;
  syncFsrs?: boolean;
  onChangeAccent: (accent: Accent) => void;
  onRecordReview: (
    cardId: string,
    rating: Rating,
    mode: StudyModeId,
    responseMs: number,
  ) => FsrsCardState | void;
  onSwitchMode?: (mode: StudyModeId) => void;
  onProgressChange?: (progress: StudyProgressInfo) => void;
}

const OPTION_KEYS = ['A', 'B', 'C', 'D'] as const;

function buildLearnSession(cards: VocabCard[]): LearnSessionState {
  const prioritized = sortCardsByFsrsPriority(cards);
  const base = createLearnQueue(prioritized);
  // Preserve exact FSRS-priority ordering from sortCardsByFsrsPriority
  const orderedIds = prioritized.map((c) => c.id);
  const withPriority: LearnSessionState = {
    ...base,
    queue: orderedIds,
    currentCardId: orderedIds[0] ?? null,
  };
  if (cards.length < 2) {
    const promoted: LearnSessionState['progress'] = {};
    for (const [id, entry] of Object.entries(withPriority.progress)) {
      promoted[id] = { ...entry, stage: 'write' };
    }
    return { ...withPriority, progress: promoted };
  }
  return withPriority;
}

export const LearnMode: React.FC<LearnModeProps> = ({
  cards,
  accent,
  settings,
  syncFsrs = true,
  onChangeAccent,
  onRecordReview,
  onSwitchMode,
  onProgressChange,
}) => {
  const [session, setSession] = useState<LearnSessionState>(() =>
    buildLearnSession(cards),
  );
  const [stepKey, setStepKey] = useState(0);

  // Stage 1 (choice) state
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [choiceAnswered, setChoiceAnswered] = useState(false);

  // Stage 2 (write) state
  const [typedInput, setTypedInput] = useState('');
  const [emptyPrompt, setEmptyPrompt] = useState(false);
  const [hintLevel, setHintLevel] = useState(0);
  const [writeGrade, setWriteGrade] = useState<GradeResult | null>(null);
  const [overriddenCorrect, setOverriddenCorrect] = useState(false);

  const [stepFsrsFeedback, setStepFsrsFeedback] = useState<FsrsSyncFeedback | null>(null);
  const [syncedGoodCount, setSyncedGoodCount] = useState(0);
  const [syncedRelearnCount, setSyncedRelearnCount] = useState(0);
  const missedSyncedIdsRef = useRef<Set<string>>(new Set());
  const stepStartedAtRef = useRef<number>(Date.now());
  const inputRef = useRef<HTMLInputElement | null>(null);

  const cardsMap = useMemo(() => {
    const map = new Map<string, VocabCard>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const deckIdsKey = useMemo(() => cards.map((c) => c.id).join('|'), [cards]);

  const resetSession = useCallback(() => {
    stopSpeaking();
    setSession(buildLearnSession(cards));
    setStepKey((k) => k + 1);
    setSelectedOptionId(null);
    setChoiceAnswered(false);
    setTypedInput('');
    setEmptyPrompt(false);
    setHintLevel(0);
    setWriteGrade(null);
    setOverriddenCorrect(false);
    setStepFsrsFeedback(null);
    setSyncedGoodCount(0);
    setSyncedRelearnCount(0);
    missedSyncedIdsRef.current = new Set();
    stepStartedAtRef.current = Date.now();
  }, [cards]);

  const hasMountedRef = useRef(false);
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    resetSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckIdsKey]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const currentCard = session.currentCardId
    ? cardsMap.get(session.currentCardId)
    : undefined;
  const currentProgress = session.currentCardId
    ? session.progress[session.currentCardId]
    : undefined;
  const stage = currentProgress?.stage ?? 'choice';

  // Familiar = cards already promoted to 'write' stage
  const familiarCount = useMemo(
    () =>
      Object.values(session.progress).filter((p) => p.stage === 'write').length,
    [session.progress],
  );

  // Emit progress to workspace HUD
  useEffect(() => {
    onProgressChange?.({
      completed: session.masteredCount,
      total: session.totalCards,
      label: `Thành thạo ${session.masteredCount}/${session.totalCards}`,
    });
  }, [onProgressChange, session.masteredCount, session.totalCards]);

  // Memoize choice question per step so options don't reshuffle during feedback
  const choiceQuestion: ChoiceQuestion | null = useMemo(() => {
    if (!currentCard || stage !== 'choice') return null;
    return generateChoiceQuestion(currentCard, cards, 'meaning-to-term');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCard?.id, stage, stepKey]);

  // Focus text input automatically in Stage 2
  useEffect(() => {
    if (stage === 'write' && !writeGrade && currentCard) {
      inputRef.current?.focus();
    }
  }, [stage, writeGrade, currentCard?.id, stepKey]);

  const playCurrentAudio = useCallback(
    (card: VocabCard) => {
      if (!settings.autoPlayAudio) return;
      void speakTerm(card.term, accent, {
        audioUrl: accent === 'uk' ? card.audioUkUrl : card.audioUsUrl,
        rate: settings.speechRate,
      });
    },
    [accent, settings.autoPlayAudio, settings.speechRate],
  );

  const recordFirstMistakeImmediately = useCallback(
    (card: VocabCard) => {
      if (!syncFsrs || missedSyncedIdsRef.current.has(card.id)) return;
      missedSyncedIdsRef.current.add(card.id);
      const now = Date.now();
      const responseMs = Math.max(250, now - stepStartedAtRef.current);
      const returned = onRecordReview(card.id, 1, 'learn', responseMs);
      const nextState =
        returned ??
        previewSchedule(card, now, settings.desiredRetention)[1].nextState;
      setStepFsrsFeedback(describeFsrsSyncFeedback(card.id, 1, nextState, now));
      setSyncedRelearnCount((c) => c + 1);
    },
    [onRecordReview, settings.desiredRetention, syncFsrs],
  );

  const handleChooseOption = useCallback(
    (optionId: string) => {
      if (!currentCard || !choiceQuestion || choiceAnswered) return;
      setSelectedOptionId(optionId);
      setChoiceAnswered(true);
      setStepFsrsFeedback(null);
      if (optionId !== choiceQuestion.correctOptionId) {
        recordFirstMistakeImmediately(currentCard);
      }
      playCurrentAudio(currentCard);
    },
    [
      choiceAnswered,
      choiceQuestion,
      currentCard,
      playCurrentAudio,
      recordFirstMistakeImmediately,
    ],
  );

  const handleSubmitWrite = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!currentCard || writeGrade) return;
      if (!typedInput.trim()) {
        setEmptyPrompt(true);
        inputRef.current?.focus();
        return;
      }
      setEmptyPrompt(false);
      const graded = gradeTypedAnswer(typedInput, currentCard.term);
      setWriteGrade(graded);
      setOverriddenCorrect(false);
      setStepFsrsFeedback(null);

      if (syncFsrs) {
        const now = Date.now();
        if (graded.isCorrect) {
          const rating: Rating =
            (currentProgress?.mistakes ?? 0) === 0 &&
            hintLevel === 0 &&
            graded.status === 'exact'
              ? 3
              : 2;
          const preview = previewSchedule(currentCard, now, settings.desiredRetention);
          setStepFsrsFeedback(
            describeFsrsSyncFeedback(currentCard.id, rating, preview[rating].nextState, now),
          );
        } else {
          recordFirstMistakeImmediately(currentCard);
        }
      }
      playCurrentAudio(currentCard);
    },
    [
      currentCard,
      currentProgress?.mistakes,
      hintLevel,
      playCurrentAudio,
      recordFirstMistakeImmediately,
      settings.desiredRetention,
      syncFsrs,
      typedInput,
      writeGrade,
    ],
  );

  const handleDontKnowWrite = useCallback(() => {
    if (!currentCard || writeGrade) return;
    setEmptyPrompt(false);
    setWriteGrade({
      status: 'wrong',
      isCorrect: false,
      matchedTarget: currentCard.term,
      distance: currentCard.term.length,
      expectedDisplay: currentCard.term,
      feedbackVi: 'Hãy ghi nhớ đáp án bên dưới — thẻ này sẽ xuất hiện lại sớm.',
    });
    setOverriddenCorrect(false);
    recordFirstMistakeImmediately(currentCard);
    playCurrentAudio(currentCard);
  }, [currentCard, playCurrentAudio, recordFirstMistakeImmediately, writeGrade]);

  const handleOverrideWriteCorrect = useCallback(() => {
    if (!currentCard) return;
    setOverriddenCorrect(true);
    if (syncFsrs) {
      const now = Date.now();
      const preview = previewSchedule(currentCard, now, settings.desiredRetention);
      setStepFsrsFeedback(
        describeFsrsSyncFeedback(currentCard.id, 2, preview[2].nextState, now),
      );
    }
  }, [currentCard, settings.desiredRetention, syncFsrs]);

  const handleContinue = useCallback(() => {
    if (!currentCard || !currentProgress) return;

    let isCorrect = false;
    if (stage === 'choice') {
      if (!choiceAnswered || !choiceQuestion) return;
      isCorrect = selectedOptionId === choiceQuestion.correctOptionId;
    } else {
      if (!writeGrade) return;
      isCorrect = writeGrade.isCorrect || overriddenCorrect;
    }

    const responseMs = Math.max(250, Date.now() - stepStartedAtRef.current);
    let nextState = advanceLearnQueue(session, currentCard.id, isCorrect);
    if (cards.length < 2 && nextState.progress[currentCard.id]?.stage === 'choice') {
      nextState = {
        ...nextState,
        progress: {
          ...nextState.progress,
          [currentCard.id]: {
            ...nextState.progress[currentCard.id],
            stage: 'write',
          },
        },
      };
    }
    const updatedProg = nextState.progress[currentCard.id];

    // Sync mastery graduation to FSRS when card finishes Stage 2
    if (syncFsrs && updatedProg && updatedProg.stage === 'mastered') {
      const rating: Rating =
        updatedProg.mistakes === 0 &&
        hintLevel === 0 &&
        !overriddenCorrect &&
        writeGrade?.status === 'exact'
          ? 3
          : 2;
      onRecordReview(currentCard.id, rating, 'learn', responseMs);
      setSyncedGoodCount((c) => c + 1);
    }

    stopSpeaking();
    setSession(nextState);
    setStepKey((k) => k + 1);
    setSelectedOptionId(null);
    setChoiceAnswered(false);
    setTypedInput('');
    setEmptyPrompt(false);
    setHintLevel(0);
    setWriteGrade(null);
    setOverriddenCorrect(false);
    setStepFsrsFeedback(null);
    stepStartedAtRef.current = Date.now();
  }, [
    cards.length,
    choiceAnswered,
    choiceQuestion,
    currentCard,
    currentProgress,
    hintLevel,
    onRecordReview,
    overriddenCorrect,
    selectedOptionId,
    session,
    stage,
    syncFsrs,
    writeGrade,
  ]);

  // Keyboard shortcuts for fast flow
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (!currentCard) return;

      const isInteractiveFocus = Boolean(
        target?.closest('button:not(:disabled), a, input, textarea, select, [role="button"]'),
      );

      if (stage === 'choice' && choiceQuestion && !inInput) {
        if (!choiceAnswered) {
          const idxMap: Record<string, number> = {
            '1': 0,
            '2': 1,
            '3': 2,
            '4': 3,
            a: 0,
            b: 1,
            c: 2,
            d: 3,
          };
          const idx = idxMap[e.key.toLowerCase()];
          if (idx !== undefined && choiceQuestion.options[idx]) {
            e.preventDefault();
            handleChooseOption(choiceQuestion.options[idx].id);
          }
        } else if ((e.key === 'Enter' || e.code === 'Space') && !isInteractiveFocus) {
          e.preventDefault();
          handleContinue();
        }
      } else if (stage === 'write' && writeGrade) {
        if (e.key === 'Enter' && !isInteractiveFocus) {
          e.preventDefault();
          handleContinue();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    choiceAnswered,
    choiceQuestion,
    currentCard,
    handleChooseOption,
    handleContinue,
    stage,
    writeGrade,
  ]);

  if (cards.length === 0) {
    return (
      <div className="sf-empty-state">
        <h2 className="sf-empty-state__title">Chưa có thẻ để luyện tập</h2>
        <p className="sf-empty-state__desc">
          Thêm từ vựng vào bộ thẻ trước khi bắt đầu chế độ Luyện tập thích ứng.
        </p>
      </div>
    );
  }

  if (session.isComplete || !currentCard) {
    const totalAttempts = Object.values(session.progress).reduce(
      (sum, p) => sum + p.attempts,
      0,
    );
    const totalMistakes = Object.values(session.progress).reduce(
      (sum, p) => sum + p.mistakes,
      0,
    );
    const accuracy =
      totalAttempts > 0
        ? Math.round(((totalAttempts - totalMistakes) / totalAttempts) * 100)
        : 100;

    return (
      <div className="sf-summary-card" role="status" aria-live="polite">
        <CheckCircle2 size={46} strokeWidth={1.75} color="var(--green-text)" aria-hidden="true" />
        <div>
          <h2 className="t-title-2" style={{ margin: '0 0 6px' }}>
            Hoàn thành 100% chế độ Luyện tập thích ứng
          </h2>
          <p className="sf-empty-state__desc">
            Toàn bộ {session.totalCards} từ đã vượt qua cả 2 chặng Nhận diện và Gõ chủ động.
          </p>
        </div>

        {syncFsrs ? (
          <div className="sf-fsrs-summary-line sf-fsrs-summary-line--positive">
            <Brain size={15} strokeWidth={2} aria-hidden="true" />
            <span>
              Đã đồng bộ FSRS cho {syncedGoodCount} thẻ thành thạo
              {syncedRelearnCount > 0
                ? ` · ${syncedRelearnCount} thẻ từng nhầm đã được ghi nhận ưu tiên`
                : ' · Lịch ôn dài hạn đã cập nhật'}
            </span>
          </div>
        ) : (
          <div className="sf-fsrs-summary-line">
            <span>Chế độ tự do (không lưu lịch FSRS)</span>
          </div>
        )}

        <div className="sf-summary-grid">
          <div className="sf-summary-stat">
            <span className="sf-summary-stat__val">{session.masteredCount}</span>
            <span className="sf-summary-stat__label">Thẻ thành thạo</span>
          </div>
          <div className="sf-summary-stat">
            <span className="sf-summary-stat__val">{accuracy}%</span>
            <span className="sf-summary-stat__label">Độ chính xác</span>
          </div>
          <div className="sf-summary-stat">
            <span className="sf-summary-stat__val">
              {syncFsrs ? syncedGoodCount : 0}
            </span>
            <span className="sf-summary-stat__label">Đã đồng bộ FSRS</span>
          </div>
        </div>

        <div className="sf-actions-row">
          <button
            type="button"
            className="sf-btn sf-btn--primary"
            onClick={resetSession}
          >
            <RotateCcw size={17} strokeWidth={2} aria-hidden="true" />
            <span>Luyện tập lại vòng mới</span>
          </button>
          {onSwitchMode && (
            <button
              type="button"
              className="sf-btn sf-btn--secondary"
              onClick={() => onSwitchMode('test')}
            >
              <span>Làm bài Kiểm tra tổng hợp</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const masteredPct =
    session.totalCards > 0
      ? (session.masteredCount / session.totalCards) * 100
      : 0;
  const familiarPct =
    session.totalCards > 0 ? (familiarCount / session.totalCards) * 100 : 0;

  const isChoiceCorrect =
    choiceAnswered &&
    choiceQuestion !== null &&
    selectedOptionId === choiceQuestion.correctOptionId;

  const effectiveWriteCorrect =
    writeGrade !== null && (writeGrade.isCorrect || overriddenCorrect);

  const hintText =
    stage === 'write' && hintLevel > 0
      ? getProgressiveHint(currentCard.term, hintLevel)
      : '';

  return (
    <>
      {/* Adaptive 2-Stage Progress Ladder */}
      <div className="sf-learn-progress">
        <div className="sf-learn-progress__row">
          <span>
            Thành thạo: <strong>{session.masteredCount}</strong>/{session.totalCards} · Đã nhận
            diện: <strong>{familiarCount}</strong> · Còn lại:{' '}
            <strong>
              {Math.max(0, session.totalCards - session.masteredCount - familiarCount)}
            </strong>
          </span>
          <span>
            {!syncFsrs ? 'Chế độ tự do (không lưu FSRS)' : `Lượt #${session.round}`}
          </span>
        </div>
        <div
          className="sf-progress-bar"
          role="progressbar"
          aria-label="Tiến độ thành thạo bộ thẻ"
          aria-valuenow={session.masteredCount}
          aria-valuemin={0}
          aria-valuemax={session.totalCards}
        >
          <div
            className="sf-progress-bar__mastered"
            style={{ width: `${masteredPct}%` }}
          />
          <div
            className="sf-progress-bar__familiar"
            style={{ width: `${familiarPct}%` }}
          />
        </div>
      </div>

      {/* Prompt Card */}
      <div className="sf-prompt-card">
        <div className="sf-prompt-header">
          <span
            className={[
              'sf-stage-badge',
              stage === 'choice'
                ? 'sf-stage-badge--recognize'
                : 'sf-stage-badge--recall',
            ].join(' ')}
          >
            <Sparkles size={13} strokeWidth={2} aria-hidden="true" />
            <span>
              {stage === 'choice'
                ? 'Chặng 1/2 · Nhận diện (Trắc nghiệm)'
                : cards.length < 2
                  ? 'Hồi tưởng chủ động (Gõ từ)'
                  : 'Chặng 2/2 · Hồi tưởng chủ động (Gõ từ)'}
            </span>
          </span>

          {settings.showPosBadge && (
            <PosBadge
              pos={currentCard.pos}
              posSource={currentCard.posSource}
            />
          )}
        </div>

        <div className="sf-prompt-main">
          <span className="sf-prompt-kicker">Nghĩa tiếng Việt</span>
          <h1 className="sf-prompt-text">{currentCard.definition}</h1>
          <StudyCardImage
            src={currentCard.imageDataUrl}
            alt={`Minh họa cho nghĩa: ${currentCard.definition}`}
          />
        </div>

        {/* STAGE 1: 4-Option Recognition */}
        {stage === 'choice' && choiceQuestion && (
          <>
            <div className="sf-choice-grid" role="group" aria-label="Chọn từ tiếng Anh phù hợp">
              {choiceQuestion.options.map((opt, idx) => {
                const isSelected = selectedOptionId === opt.id;
                const showCorrect = choiceAnswered && opt.isCorrect;
                const showWrong = choiceAnswered && isSelected && !opt.isCorrect;
                const dim = choiceAnswered && !showCorrect && !showWrong;

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={choiceAnswered}
                    className={[
                      'sf-choice-option',
                      showCorrect ? 'sf-choice-option--correct' : '',
                      showWrong ? 'sf-choice-option--wrong' : '',
                      dim ? 'sf-choice-option--dim' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => handleChooseOption(opt.id)}
                  >
                    <span className="sf-choice-option__key" aria-hidden="true">
                      {OPTION_KEYS[idx] ?? idx + 1}
                    </span>
                    <span className="sf-choice-option__content">
                      <span className="sf-choice-option__text">{opt.label}</span>
                      {showCorrect && (
                        <span className="sf-choice-option__status">
                          <CheckCircle2 size={14} strokeWidth={2} aria-hidden="true" />
                          <span>Đáp án đúng</span>
                        </span>
                      )}
                      {showWrong && (
                        <span className="sf-choice-option__status">
                          <XCircle size={14} strokeWidth={2} aria-hidden="true" />
                          <span>Bạn đã chọn</span>
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {choiceAnswered && (
              <div
                className={[
                  'sf-feedback',
                  isChoiceCorrect ? 'sf-feedback--correct' : 'sf-feedback--wrong',
                ].join(' ')}
                role="status"
                aria-live="polite"
              >
                <div className="sf-feedback__head">
                  <span className="sf-feedback__title">
                    {isChoiceCorrect ? (
                      <>
                        <CheckCircle2 size={18} strokeWidth={2} aria-hidden="true" />
                        <span>Chính xác — lên chặng Gõ chủ động</span>
                      </>
                    ) : (
                      <>
                        <XCircle size={18} strokeWidth={2} aria-hidden="true" />
                        <span>Chưa đúng — sẽ lặp lại sớm</span>
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    className="sf-btn sf-btn--primary sf-btn--sm"
                    onClick={handleContinue}
                  >
                    <span>Tiếp tục</span>
                    <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>

                {stepFsrsFeedback && (
                  <span
                    className={`sf-fsrs-sync-note sf-fsrs-sync-note--${stepFsrsFeedback.tone}`}
                  >
                    <Brain size={13} strokeWidth={2} aria-hidden="true" />
                    <span>{stepFsrsFeedback.summaryVi}</span>
                  </span>
                )}

                <AudioIpaBar
                  term={currentCard.term}
                  ipaUk={currentCard.ipaUk}
                  ipaUs={currentCard.ipaUs}
                  audioUkUrl={currentCard.audioUkUrl}
                  audioUsUrl={currentCard.audioUsUrl}
                  accent={accent}
                  onChangeAccent={onChangeAccent}
                  speechRate={settings.speechRate}
                  compact
                  showSlowButton
                />

                {currentCard.example && (
                  <p className="sf-flashcard__example-text">
                    <strong>Ví dụ:</strong> {currentCard.example}
                  </p>
                )}
              </div>
            )}
          </>
        )}

        {/* STAGE 2: Active Recall Typing */}
        {stage === 'write' && (
          <>
            {!writeGrade ? (
              <form className="sf-answer-form" onSubmit={handleSubmitWrite}>
                <label htmlFor="sf-learn-input" className="visually-hidden">
                  Nhập từ tiếng Anh tương ứng với nghĩa: {currentCard.definition}
                </label>
                <div className="sf-answer-input-row">
                  <input
                    id="sf-learn-input"
                    ref={inputRef}
                    type="text"
                    className="sf-input"
                    value={typedInput}
                    onChange={(e) => {
                      setTypedInput(e.target.value);
                      if (emptyPrompt) setEmptyPrompt(false);
                    }}
                    placeholder="Gõ từ hoặc cụm từ tiếng Anh..."
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                  <button type="submit" className="sf-btn sf-btn--primary">
                    Kiểm tra
                  </button>
                </div>

                {emptyPrompt && (
                  <div className="sf-inline-warning" role="status" aria-live="polite">
                    <AlertCircle size={15} strokeWidth={2} aria-hidden="true" />
                    <span>Nhập đáp án hoặc nhấn “Chưa nhớ · Hiện đáp án”.</span>
                  </div>
                )}

                {hintText && (
                  <div className="sf-hint-box" aria-live="polite">
                    <Lightbulb size={16} strokeWidth={2} aria-hidden="true" />
                    <span>{hintText}</span>
                  </div>
                )}

                <div className="sf-toolbar-row">
                  <button
                    type="button"
                    className="sf-btn sf-btn--secondary sf-btn--sm"
                    disabled={hintLevel >= 3}
                    onClick={() => setHintLevel((lvl) => Math.min(3, lvl + 1))}
                  >
                    <Lightbulb size={15} strokeWidth={2} aria-hidden="true" />
                    <span>
                      {hintLevel === 0
                        ? 'Gợi ý chữ cái'
                        : `Thêm gợi ý (${hintLevel}/3)`}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="sf-btn sf-btn--ghost sf-btn--sm"
                    onClick={handleDontKnowWrite}
                  >
                    Chưa nhớ · Hiện đáp án
                  </button>
                </div>
              </form>
            ) : (
              <div
                className={[
                  'sf-feedback',
                  effectiveWriteCorrect
                    ? writeGrade.status === 'almost' && !overriddenCorrect
                      ? 'sf-feedback--almost'
                      : 'sf-feedback--correct'
                    : 'sf-feedback--wrong',
                ].join(' ')}
                role="status"
                aria-live="polite"
              >
                <div className="sf-feedback__head">
                  <span className="sf-feedback__title">
                    {effectiveWriteCorrect ? (
                      writeGrade.status === 'almost' && !overriddenCorrect ? (
                        <>
                          <AlertCircle size={18} strokeWidth={2} aria-hidden="true" />
                          <span>Gần chính xác — Đã thành thạo</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={18} strokeWidth={2} aria-hidden="true" />
                          <span>Chính xác — Đã thành thạo</span>
                        </>
                      )
                    ) : (
                      <>
                        <XCircle size={18} strokeWidth={2} aria-hidden="true" />
                        <span>Chưa đúng — sẽ lặp lại sớm</span>
                      </>
                    )}
                  </span>

                  <div className="sf-toolbar-group">
                    {!effectiveWriteCorrect && (
                      <button
                        type="button"
                        className="sf-btn sf-btn--secondary sf-btn--sm"
                        onClick={handleOverrideWriteCorrect}
                      >
                        Vẫn tính là đúng
                      </button>
                    )}
                    <button
                      type="button"
                      className="sf-btn sf-btn--primary sf-btn--sm"
                      onClick={handleContinue}
                    >
                      <span>Tiếp tục</span>
                      <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {stepFsrsFeedback && (
                  <span
                    className={`sf-fsrs-sync-note sf-fsrs-sync-note--${stepFsrsFeedback.tone}`}
                  >
                    <Brain size={13} strokeWidth={2} aria-hidden="true" />
                    <span>{stepFsrsFeedback.summaryVi}</span>
                  </span>
                )}

                <div className="sf-feedback__comparison">
                  <div className="sf-feedback__col">
                    <span className="sf-feedback__col-label">Bạn đã gõ</span>
                    <span className="sf-feedback__col-val">
                      {typedInput.trim() || '(Chưa nhập)'}
                    </span>
                  </div>
                  <div className="sf-feedback__col">
                    <span className="sf-feedback__col-label">Đáp án chuẩn</span>
                    <span className="sf-feedback__col-val">{currentCard.term}</span>
                  </div>
                </div>

                {stepFsrsFeedback && (
                  <span
                    className={`sf-fsrs-sync-note sf-fsrs-sync-note--${stepFsrsFeedback.tone}`}
                  >
                    <Brain size={13} strokeWidth={2} aria-hidden="true" />
                    <span>{stepFsrsFeedback.summaryVi}</span>
                  </span>
                )}

                <AudioIpaBar
                  term={currentCard.term}
                  ipaUk={currentCard.ipaUk}
                  ipaUs={currentCard.ipaUs}
                  audioUkUrl={currentCard.audioUkUrl}
                  audioUsUrl={currentCard.audioUsUrl}
                  accent={accent}
                  onChangeAccent={onChangeAccent}
                  speechRate={settings.speechRate}
                  compact
                  showSlowButton
                />

                {currentCard.example && (
                  <p className="sf-flashcard__example-text">
                    <strong>Ví dụ:</strong> {currentCard.example}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
};
