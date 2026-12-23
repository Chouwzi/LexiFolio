import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Lightbulb,
  RotateCcw,
  Star,
  XCircle,
} from 'lucide-react';
import {
  describeFsrsSyncFeedback,
  previewSchedule,
  sortCardsByFsrsPriority,
} from '../../engine/fsrs';
import { speakTerm, stopSpeaking } from '../../engine/ipaAudio';
import {
  getProgressiveHint,
  gradeTypedAnswer,
  type GradeResult,
} from '../../engine/studyLogic';
import type {
  Accent,
  FsrsCardState,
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

export interface WriteModeProps {
  cards: VocabCard[];
  accent: Accent;
  settings: UserSettings;
  direction?: 'meaning-to-term' | 'term-to-meaning';
  shuffled?: boolean;
  syncFsrs?: boolean;
  onChangeAccent: (accent: Accent) => void;
  onRecordReview: (
    cardId: string,
    rating: Rating,
    mode: StudyModeId,
    responseMs: number,
  ) => FsrsCardState | void;
  onToggleStar: (cardId: string) => void;
  onProgressChange?: (progress: StudyProgressInfo) => void;
  registerFlush?: (fn: (() => void) | null) => void;
}

/**
 * Character-level visual spelling comparison between user input and expected target.
 * Shared with DictationMode so spelling mistakes are crystal clear without relying on color alone.
 */
export const SpellingDiff: React.FC<{ typed: string; expected: string }> = ({
  typed,
  expected,
}) => {
  const cleanTyped = typed.trim();
  if (!cleanTyped) {
    return <span className="t-secondary">(Bỏ trống)</span>;
  }

  const typedChars = Array.from(cleanTyped);
  const expectedLower = Array.from(expected.trim().toLowerCase());

  return (
    <span className="sf-diff-line" aria-label={`Bạn đã nhập: ${cleanTyped}`}>
      {typedChars.map((ch, i) => {
        const isMatch =
          i < expectedLower.length && ch.toLowerCase() === expectedLower[i];
        return (
          <span
            key={i}
            className={isMatch ? 'sf-diff-char--ok' : 'sf-diff-char--miss'}
          >
            {ch === ' ' ? '\u00A0' : ch}
          </span>
        );
      })}
    </span>
  );
};

interface WriteOutcome {
  card: VocabCard;
  typed: string;
  isCorrect: boolean;
  wasAlmost: boolean;
}

function shuffleIds(list: string[]): string[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function orderWriteIds(source: VocabCard[], shuffled: boolean): string[] {
  const prioritized = sortCardsByFsrsPriority(source).map((c) => c.id);
  return shuffled ? shuffleIds(prioritized) : prioritized;
}

export const WriteMode: React.FC<WriteModeProps> = ({
  cards,
  accent,
  settings,
  direction = 'meaning-to-term',
  shuffled = false,
  syncFsrs = true,
  onChangeAccent,
  onRecordReview,
  onToggleStar,
  onProgressChange,
  registerFlush,
}) => {
  const [queueIds, setQueueIds] = useState<string[]>(() =>
    orderWriteIds(cards, shuffled),
  );
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState('');
  const [emptyPrompt, setEmptyPrompt] = useState(false);
  const [hintLevel, setHintLevel] = useState(0);
  const [grade, setGrade] = useState<GradeResult | null>(null);
  const [overridden, setOverridden] = useState(false);
  const [answeredMs, setAnsweredMs] = useState<number>(1000);
  const [outcomes, setOutcomes] = useState<WriteOutcome[]>([]);
  const [finished, setFinished] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const startedAtRef = useRef<number>(Date.now());
  const committedStepRef = useRef(false);
  const hasMountedRef = useRef(false);

  const cardsMap = useMemo(() => {
    const map = new Map<string, VocabCard>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const deckIdsKey = useMemo(() => cards.map((c) => c.id).join('|'), [cards]);

  const startRound = useCallback(
    (source: VocabCard[]) => {
      stopSpeaking();
      setQueueIds(orderWriteIds(source, shuffled));
      setIndex(0);
      setInput('');
      setEmptyPrompt(false);
      setHintLevel(0);
      setGrade(null);
      setOverridden(false);
      setOutcomes([]);
      setFinished(false);
      committedStepRef.current = false;
      startedAtRef.current = Date.now();
    },
    [shuffled],
  );

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    startRound(cards);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckIdsKey, shuffled, direction]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  // Keep currentCard fresh with latest star/fsrs state from props
  const currentCard = useMemo(() => {
    const id = queueIds[index];
    return id ? cardsMap.get(id) : undefined;
  }, [cardsMap, index, queueIds]);

  useEffect(() => {
    onProgressChange?.({
      completed: finished ? queueIds.length : outcomes.length,
      total: queueIds.length,
      label: finished
        ? `Hoàn thành ${queueIds.length}/${queueIds.length}`
        : `Câu ${Math.min(index + 1, queueIds.length)}/${queueIds.length}`,
    });
  }, [finished, index, onProgressChange, outcomes.length, queueIds.length]);

  useEffect(() => {
    if (!grade && !finished && currentCard) {
      inputRef.current?.focus();
    }
  }, [currentCard?.id, finished, grade, index]);

  const expectedAnswer = currentCard
    ? direction === 'meaning-to-term'
      ? currentCard.term
      : currentCard.definition
    : '';

  const playCardAudio = useCallback(
    (card: VocabCard) => {
      if (!settings.autoPlayAudio) return;
      void speakTerm(card.term, accent, {
        audioUrl: accent === 'uk' ? card.audioUkUrl : card.audioUsUrl,
        rate: settings.speechRate,
      });
    },
    [accent, settings.autoPlayAudio, settings.speechRate],
  );

  const handleSubmit = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!currentCard || grade) return;
      if (!input.trim()) {
        setEmptyPrompt(true);
        inputRef.current?.focus();
        return;
      }
      setEmptyPrompt(false);
      committedStepRef.current = false;
      setAnsweredMs(Math.max(250, Date.now() - startedAtRef.current));
      const graded = gradeTypedAnswer(input, expectedAnswer);
      setGrade(graded);
      setOverridden(false);
      playCardAudio(currentCard);
    },
    [currentCard, expectedAnswer, grade, input, playCardAudio],
  );

  const handleReveal = useCallback(() => {
    if (!currentCard || grade) return;
    setEmptyPrompt(false);
    committedStepRef.current = false;
    setAnsweredMs(Math.max(250, Date.now() - startedAtRef.current));
    setGrade({
      status: 'wrong',
      isCorrect: false,
      matchedTarget: expectedAnswer,
      distance: expectedAnswer.length,
      expectedDisplay: expectedAnswer,
      feedbackVi: 'Xem lại đáp án chuẩn và phát âm bên dưới.',
    });
    setOverridden(false);
    playCardAudio(currentCard);
  }, [currentCard, expectedAnswer, grade, playCardAudio]);

  const effectiveRating: Rating | null = useMemo(() => {
    if (!grade) return null;
    const finalCorrect = grade.isCorrect || overridden;
    if (!finalCorrect) return 1;
    if (overridden || hintLevel > 0 || grade.status === 'almost') return 2;
    if (answeredMs < 3500) return 4;
    return 3;
  }, [answeredMs, grade, hintLevel, overridden]);

  const previewFsrsFeedback = useMemo(() => {
    if (!syncFsrs || !currentCard || !effectiveRating) return null;
    const now = Date.now();
    const preview = previewSchedule(currentCard, now, settings.desiredRetention);
    return describeFsrsSyncFeedback(
      currentCard.id,
      effectiveRating,
      preview[effectiveRating].nextState,
      now,
    );
  }, [currentCard, effectiveRating, settings.desiredRetention, syncFsrs]);

  const commitCurrentGrade = useCallback(() => {
    if (!currentCard || !grade || !effectiveRating || committedStepRef.current) return;
    committedStepRef.current = true;
    if (syncFsrs) {
      onRecordReview(currentCard.id, effectiveRating, 'write', answeredMs);
    }
  }, [answeredMs, currentCard, effectiveRating, grade, onRecordReview, syncFsrs]);

  // Flush pending graded card if user exits StudyWorkspace or switches mode before clicking Next
  useEffect(() => {
    if (!registerFlush) return;
    registerFlush(() => {
      commitCurrentGrade();
    });
    return () => registerFlush(null);
  }, [commitCurrentGrade, registerFlush]);

  const handleNext = useCallback(() => {
    if (!currentCard || !grade) return;
    const finalCorrect = grade.isCorrect || overridden;
    commitCurrentGrade();

    setOutcomes((prev) => [
      ...prev,
      {
        card: currentCard,
        typed: input,
        isCorrect: finalCorrect,
        wasAlmost: grade.status === 'almost' && !overridden,
      },
    ]);

    stopSpeaking();
    if (index + 1 >= queueIds.length) {
      setFinished(true);
    } else {
      setIndex((i) => i + 1);
      setInput('');
      setEmptyPrompt(false);
      setHintLevel(0);
      setGrade(null);
      setOverridden(false);
      committedStepRef.current = false;
      startedAtRef.current = Date.now();
    }
  }, [
    commitCurrentGrade,
    currentCard,
    grade,
    index,
    input,
    overridden,
    queueIds.length,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'button:not(:disabled), a, input, textarea, select, [role="button"]',
        )
      ) {
        return;
      }
      if (grade && !finished && e.key === 'Enter') {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished, grade, handleNext]);

  if (cards.length === 0) {
    return (
      <div className="sf-empty-state">
        <h2 className="sf-empty-state__title">Chưa có từ vựng để luyện gõ</h2>
        <p className="sf-empty-state__desc">
          Thêm từ vựng vào bộ thẻ để rèn hồi tưởng chủ động qua chế độ Gõ đáp án.
        </p>
      </div>
    );
  }

  if (finished) {
    const correctCount = outcomes.filter((o) => o.isCorrect).length;
    const wrongOutcomes = outcomes.filter((o) => !o.isCorrect);
    const pct =
      outcomes.length > 0 ? Math.round((correctCount / outcomes.length) * 100) : 0;

    return (
      <div className="sf-summary-card" role="status" aria-live="polite">
        <CheckCircle2
          size={44}
          strokeWidth={1.75}
          color={pct >= 70 ? 'var(--green-text)' : 'var(--orange-text)'}
          aria-hidden="true"
        />
        <div>
          <span className="sf-summary-score">{pct}%</span>
          <h2 className="t-title-3" style={{ margin: '6px 0' }}>
            Hoàn thành phiên Gõ đáp án
          </h2>
          <p className="sf-empty-state__desc">
            Bạn trả lời đúng {correctCount}/{outcomes.length} câu.
          </p>
        </div>

        {syncFsrs ? (
          <div className="sf-fsrs-summary-line sf-fsrs-summary-line--positive">
            <Brain size={15} strokeWidth={2} aria-hidden="true" />
            <span>
              Đã đồng bộ FSRS cho {outcomes.length} từ · {correctCount} đạt · {wrongOutcomes.length} đưa về ôn lại
            </span>
          </div>
        ) : (
          <div className="sf-fsrs-summary-line">
            <span>Chế độ tự do (không lưu lịch FSRS)</span>
          </div>
        )}

        <div className="sf-summary-grid">
          <div className="sf-summary-stat">
            <span className="sf-summary-stat__val">{correctCount}</span>
            <span className="sf-summary-stat__label">Đúng</span>
          </div>
          <div className="sf-summary-stat">
            <span className="sf-summary-stat__val">{wrongOutcomes.length}</span>
            <span className="sf-summary-stat__label">Cần ôn lại</span>
          </div>
        </div>

        <div className="sf-actions-row">
          {wrongOutcomes.length > 0 && (
            <button
              type="button"
              className="sf-btn sf-btn--primary"
              onClick={() => startRound(wrongOutcomes.map((o) => o.card))}
            >
              <RotateCcw size={17} strokeWidth={2} aria-hidden="true" />
              <span>Ôn lại {wrongOutcomes.length} từ sai</span>
            </button>
          )}
          <button
            type="button"
            className={
              wrongOutcomes.length === 0
                ? 'sf-btn sf-btn--primary'
                : 'sf-btn sf-btn--secondary'
            }
            onClick={() => startRound(cards)}
          >
            <span>Luyện lại toàn bộ</span>
          </button>
        </div>

        {wrongOutcomes.length > 0 && (
          <div className="sf-review-list">
            <h3 className="sf-exam-section__title">Các từ cần củng cố</h3>
            {wrongOutcomes.map((item) => (
              <div
                key={item.card.id}
                className="sf-review-item sf-review-item--wrong"
              >
                <div className="sf-toolbar-row">
                  <strong>{item.card.term}</strong>
                  <PosBadge pos={item.card.pos} size="sm" />
                </div>
                <span className="t-subhead">{item.card.definition}</span>
                <span className="t-footnote t-secondary">
                  Bạn đã nhập: {item.typed.trim() || '(Bỏ trống)'}
                </span>
                <AudioIpaBar
                  term={item.card.term}
                  ipaUk={item.card.ipaUk}
                  ipaUs={item.card.ipaUs}
                  audioUkUrl={item.card.audioUkUrl}
                  audioUsUrl={item.card.audioUsUrl}
                  accent={accent}
                  onChangeAccent={onChangeAccent}
                  speechRate={settings.speechRate}
                  compact
                />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!currentCard) return null;

  const hintText =
    hintLevel > 0 ? getProgressiveHint(expectedAnswer, hintLevel) : '';
  const effectiveCorrect = grade !== null && (grade.isCorrect || overridden);

  return (
    <>
      <div className="sf-status-line">
        <span>
          Câu <strong className="sf-status-line__strong">{index + 1}</strong> / {queueIds.length}
          {!syncFsrs ? ' · Chế độ tự do (không lưu FSRS)' : ''}
        </span>
        <span>
          {direction === 'meaning-to-term' ? 'Nghĩa → Gõ từ Anh' : 'Từ Anh → Gõ nghĩa'}
        </span>
      </div>

      <div className="sf-prompt-card">
        <div className="sf-prompt-header">
          <div className="sf-toolbar-group">
            <span className="sf-prompt-kicker">
              {direction === 'meaning-to-term'
                ? 'Gõ từ tiếng Anh đúng với nghĩa sau'
                : 'Gõ nghĩa tiếng Việt của từ sau'}
            </span>
            {settings.showPosBadge && (
              <PosBadge
                pos={currentCard.pos}
                posSource={currentCard.posSource}
              />
            )}
          </div>

          <button
            type="button"
            className={[
              'sf-icon-btn',
              currentCard.starred ? 'sf-icon-btn--starred' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-pressed={currentCard.starred}
            aria-label={
              currentCard.starred ? 'Bỏ gắn sao thẻ này' : 'Gắn sao thẻ này'
            }
            onClick={() => onToggleStar(currentCard.id)}
          >
            <Star
              size={18}
              strokeWidth={2}
              fill={currentCard.starred ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="sf-prompt-main">
          <h1 className="sf-prompt-text">
            {direction === 'meaning-to-term'
              ? currentCard.definition
              : currentCard.term}
          </h1>

          {direction === 'term-to-meaning' && (
            <AudioIpaBar
              term={currentCard.term}
              ipaUk={currentCard.ipaUk}
              ipaUs={currentCard.ipaUs}
              audioUkUrl={currentCard.audioUkUrl}
              audioUsUrl={currentCard.audioUsUrl}
              accent={accent}
              onChangeAccent={onChangeAccent}
              speechRate={settings.speechRate}
              showSlowButton
            />
          )}

          <StudyCardImage
            src={currentCard.imageDataUrl}
            alt={`Minh họa cho thẻ ${currentCard.term}`}
          />
        </div>

        {!grade ? (
          <form className="sf-answer-form" onSubmit={handleSubmit}>
            <label htmlFor="sf-write-input" className="visually-hidden">
              Nhập câu trả lời của bạn
            </label>
            <div className="sf-answer-input-row">
              <input
                id="sf-write-input"
                ref={inputRef}
                type="text"
                className="sf-input"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (emptyPrompt) setEmptyPrompt(false);
                }}
                placeholder={
                  direction === 'meaning-to-term'
                    ? 'Nhập từ hoặc cụm từ tiếng Anh...'
                    : 'Nhập nghĩa tiếng Việt...'
                }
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
                <span>Nhập đáp án hoặc nhấn “Chưa nhớ · Xem đáp án”.</span>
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
                onClick={handleReveal}
              >
                Chưa nhớ · Xem đáp án
              </button>
            </div>
          </form>
        ) : (
          <div
            className={[
              'sf-feedback',
              effectiveCorrect
                ? grade.status === 'almost' && !overridden
                  ? 'sf-feedback--almost'
                  : 'sf-feedback--correct'
                : 'sf-feedback--wrong',
            ].join(' ')}
            role="status"
            aria-live="polite"
          >
            <div className="sf-feedback__head">
              <span className="sf-feedback__title">
                {effectiveCorrect ? (
                  grade.status === 'almost' && !overridden ? (
                    <>
                      <AlertCircle size={18} strokeWidth={2} aria-hidden="true" />
                      <span>Gần chính xác — chú ý lỗi chính tả nhỏ</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={18} strokeWidth={2} aria-hidden="true" />
                      <span>
                        {overridden
                          ? 'Đã chấp nhận đáp án của bạn'
                          : 'Chính xác!'}
                      </span>
                    </>
                  )
                ) : (
                  <>
                    <XCircle size={18} strokeWidth={2} aria-hidden="true" />
                    <span>Chưa đúng — hãy đối chiếu lại</span>
                  </>
                )}
              </span>

              {previewFsrsFeedback && (
                <span
                  className={`sf-fsrs-sync-note sf-fsrs-sync-note--${previewFsrsFeedback.tone}`}
                >
                  <Brain size={13} strokeWidth={2} aria-hidden="true" />
                  <span>{previewFsrsFeedback.summaryVi}</span>
                </span>
              )}
            </div>

            <div className="sf-feedback__comparison">
              <div className="sf-feedback__col">
                <span className="sf-feedback__col-label">Bạn đã nhập</span>
                <SpellingDiff typed={input} expected={expectedAnswer} />
              </div>
              <div className="sf-feedback__col">
                <span className="sf-feedback__col-label">Đáp án chuẩn</span>
                <span className="sf-feedback__col-val">{expectedAnswer}</span>
              </div>
            </div>

            <AudioIpaBar
              term={currentCard.term}
              ipaUk={currentCard.ipaUk}
              ipaUs={currentCard.ipaUs}
              audioUkUrl={currentCard.audioUkUrl}
              audioUsUrl={currentCard.audioUsUrl}
              accent={accent}
              onChangeAccent={onChangeAccent}
              speechRate={settings.speechRate}
              showSlowButton
            />

            {currentCard.example && (
              <p className="sf-flashcard__example-text">
                <strong>Ví dụ:</strong> {currentCard.example}
              </p>
            )}

            <div className="sf-feedback__actions">
              {!effectiveCorrect ? (
                <button
                  type="button"
                  className="sf-btn sf-btn--secondary sf-btn--sm"
                  onClick={() => setOverridden(true)}
                >
                  Vẫn tính là đúng
                </button>
              ) : (
                <span className="t-footnote t-secondary">
                  Nhấn Enter để sang câu tiếp
                </span>
              )}

              <button
                type="button"
                className="sf-btn sf-btn--primary"
                onClick={handleNext}
              >
                <span>
                  {index + 1 >= queueIds.length ? 'Xem kết quả' : 'Câu tiếp theo'}
                </span>
                <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
};
