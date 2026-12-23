import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Lightbulb,
  RotateCcw,
  Volume2,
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
import { SpellingDiff } from './WriteMode';
import './study-modes.css';

export interface DictationModeProps {
  cards: VocabCard[];
  accent: Accent;
  settings: UserSettings;
  shuffled?: boolean;
  showMeaningCue?: boolean;
  syncFsrs?: boolean;
  onChangeAccent: (accent: Accent) => void;
  onRecordReview: (
    cardId: string,
    rating: Rating,
    mode: StudyModeId,
    responseMs: number,
  ) => FsrsCardState | void;
  onProgressChange?: (progress: StudyProgressInfo) => void;
  registerFlush?: (fn: (() => void) | null) => void;
}

interface DictationOutcome {
  card: VocabCard;
  typed: string;
  isCorrect: boolean;
}

function shuffleIds(list: string[]): string[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function orderDictationIds(source: VocabCard[], shuffled: boolean): string[] {
  const prioritized = sortCardsByFsrsPriority(source).map((c) => c.id);
  return shuffled ? shuffleIds(prioritized) : prioritized;
}

export const DictationMode: React.FC<DictationModeProps> = ({
  cards,
  accent,
  settings,
  shuffled = false,
  showMeaningCue = false,
  syncFsrs = true,
  onChangeAccent,
  onRecordReview,
  onProgressChange,
  registerFlush,
}) => {
  const [queueIds, setQueueIds] = useState<string[]>(() =>
    orderDictationIds(cards, shuffled),
  );
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState('');
  const [emptyPrompt, setEmptyPrompt] = useState(false);
  const [hintLevel, setHintLevel] = useState(0);
  const [usedSlow, setUsedSlow] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [grade, setGrade] = useState<GradeResult | null>(null);
  const [overridden, setOverridden] = useState(false);
  const [answeredMs, setAnsweredMs] = useState<number>(1000);
  const [outcomes, setOutcomes] = useState<DictationOutcome[]>([]);
  const [finished, setFinished] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const startedAtRef = useRef<number>(Date.now());
  const mountedRef = useRef(true);
  const committedStepRef = useRef(false);
  const hasMountedRef = useRef(false);

  const cardsMap = useMemo(() => {
    const map = new Map<string, VocabCard>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const deckIdsKey = useMemo(() => cards.map((c) => c.id).join('|'), [cards]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopSpeaking();
    };
  }, []);

  const startRound = useCallback(
    (source: VocabCard[]) => {
      stopSpeaking();
      setQueueIds(orderDictationIds(source, shuffled));
      setIndex(0);
      setInput('');
      setEmptyPrompt(false);
      setHintLevel(0);
      setUsedSlow(false);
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
  }, [deckIdsKey, shuffled]);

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

  const playAudio = useCallback(
    async (card: VocabCard, targetAccent: Accent, slow: boolean) => {
      if (slow) setUsedSlow(true);
      setIsSpeaking(true);
      await speakTerm(card.term, targetAccent, {
        audioUrl: slow
          ? undefined
          : targetAccent === 'uk'
            ? card.audioUkUrl
            : card.audioUsUrl,
        rate: slow ? 0.75 : settings.speechRate,
        onStart: () => {
          if (mountedRef.current) setIsSpeaking(true);
        },
        onEnd: () => {
          if (mountedRef.current) setIsSpeaking(false);
        },
      });
      if (mountedRef.current) setIsSpeaking(false);
    },
    [settings.speechRate],
  );

  // Auto-play audio automatically whenever a new dictation card starts
  useEffect(() => {
    if (!currentCard || finished || grade !== null) return;
    inputRef.current?.focus();
    const timer = window.setTimeout(() => {
      void playAudio(currentCard, accent, false);
    }, 180);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCard?.id, finished, index]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!currentCard || grade) return;
    if (!input.trim()) {
      setEmptyPrompt(true);
      inputRef.current?.focus();
      return;
    }
    setEmptyPrompt(false);
    committedStepRef.current = false;
    setAnsweredMs(Math.max(300, Date.now() - startedAtRef.current));
    const graded = gradeTypedAnswer(input, currentCard.term);
    setGrade(graded);
    setOverridden(false);
  };

  const handleReveal = () => {
    if (!currentCard || grade) return;
    setEmptyPrompt(false);
    committedStepRef.current = false;
    setAnsweredMs(Math.max(300, Date.now() - startedAtRef.current));
    setGrade({
      status: 'wrong',
      isCorrect: false,
      matchedTarget: currentCard.term,
      distance: currentCard.term.length,
      expectedDisplay: currentCard.term,
      feedbackVi: 'Nghe lại phát âm và xem phiên âm IPA bên dưới để ghi nhớ.',
    });
    setOverridden(false);
  };

  const effectiveRating: Rating | null = useMemo(() => {
    if (!grade) return null;
    const finalCorrect = grade.isCorrect || overridden;
    if (!finalCorrect) return 1;
    if (usedSlow || hintLevel > 0 || grade.status === 'almost' || overridden) return 2;
    return 3;
  }, [grade, hintLevel, overridden, usedSlow]);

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
      onRecordReview(currentCard.id, effectiveRating, 'dictation', answeredMs);
    }
  }, [answeredMs, currentCard, effectiveRating, grade, onRecordReview, syncFsrs]);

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
      setUsedSlow(false);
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
        <h2 className="sf-empty-state__title">Chưa có thẻ để luyện Nghe & Chép</h2>
        <p className="sf-empty-state__desc">
          Thêm từ vựng vào bộ thẻ để luyện nghe phát âm chuẩn UK/US và chép chính tả.
        </p>
      </div>
    );
  }

  if (finished) {
    const correctCount = outcomes.filter((o) => o.isCorrect).length;
    const wrongItems = outcomes.filter((o) => !o.isCorrect);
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
            Hoàn thành phiên Nghe & Chép
          </h2>
          <p className="sf-empty-state__desc">
            Bạn chép chính xác {correctCount}/{outcomes.length} thuật ngữ.
          </p>
        </div>

        {syncFsrs ? (
          <div className="sf-fsrs-summary-line sf-fsrs-summary-line--positive">
            <Brain size={15} strokeWidth={2} aria-hidden="true" />
            <span>
              Đã đồng bộ FSRS cho {outcomes.length} từ · {correctCount} đạt · {wrongItems.length} đưa về ôn lại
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
            <span className="sf-summary-stat__label">Chép đúng</span>
          </div>
          <div className="sf-summary-stat">
            <span className="sf-summary-stat__val">{wrongItems.length}</span>
            <span className="sf-summary-stat__label">Cần luyện nghe lại</span>
          </div>
        </div>

        <div className="sf-actions-row">
          {wrongItems.length > 0 && (
            <button
              type="button"
              className="sf-btn sf-btn--primary"
              onClick={() => startRound(wrongItems.map((w) => w.card))}
            >
              <RotateCcw size={17} strokeWidth={2} aria-hidden="true" />
              <span>Luyện lại {wrongItems.length} từ sai</span>
            </button>
          )}
          <button
            type="button"
            className={
              wrongItems.length === 0
                ? 'sf-btn sf-btn--primary'
                : 'sf-btn sf-btn--secondary'
            }
            onClick={() => startRound(cards)}
          >
            <span>Nghe lại toàn bộ bộ thẻ</span>
          </button>
        </div>

        {wrongItems.length > 0 && (
          <div className="sf-review-list">
            <h3 className="sf-exam-section__title">Các từ cần nghe kỹ hơn</h3>
            {wrongItems.map((item) => (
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
                  Bạn đã chép: {item.typed.trim() || '(Bỏ trống)'}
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
                  showSlowButton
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
    hintLevel > 0 ? getProgressiveHint(currentCard.term, hintLevel) : '';
  const effectiveCorrect = grade !== null && (grade.isCorrect || overridden);

  return (
    <>
      <div className="sf-status-line">
        <span>
          Câu <strong className="sf-status-line__strong">{index + 1}</strong> / {queueIds.length}
          {!syncFsrs ? ' · Chế độ tự do (không lưu FSRS)' : ''}
        </span>
        <span>Nghe &amp; chép chính tả ({accent === 'uk' ? 'Anh–Anh' : 'Anh–Mỹ'})</span>
      </div>

      <div className="sf-prompt-card">
        <div className="sf-prompt-header">
          <span className="sf-prompt-kicker">
            Nghe phát âm {accent === 'uk' ? 'Anh–Anh (UK)' : 'Anh–Mỹ (US)'} và chép lại chính xác
          </span>
          {settings.showPosBadge && (
            <PosBadge
              pos={currentCard.pos}
              posSource={currentCard.posSource}
            />
          )}
        </div>

        <div className="sf-dictation-hero">
          <button
            type="button"
            className="sf-dictation-play"
            aria-label={`Phát âm thanh tốc độ 1.0× giọng ${accent === 'uk' ? 'Anh–Anh' : 'Anh–Mỹ'}`}
            title="Nhấn để nghe lại (1.0×)"
            onClick={() => void playAudio(currentCard, accent, false)}
          >
            {isSpeaking ? (
              <span className="sf-wave" style={{ height: 26, gap: 4 }} aria-hidden="true">
                <span className="sf-wave__bar" style={{ width: 4 }} />
                <span className="sf-wave__bar" style={{ width: 4 }} />
                <span className="sf-wave__bar" style={{ width: 4 }} />
              </span>
            ) : (
              <Volume2 size={36} strokeWidth={1.85} aria-hidden="true" />
            )}
          </button>

          <div className="sf-dictation-controls">
            <div className="sf-segmented" role="group" aria-label="Chuyển giọng đọc">
              <button
                type="button"
                className="sf-segmented__btn"
                aria-pressed={accent === 'uk'}
                aria-label="Giọng Anh–Anh (UK)"
                onClick={() => {
                  onChangeAccent('uk');
                  void playAudio(currentCard, 'uk', false);
                }}
              >
                UK
              </button>
              <button
                type="button"
                className="sf-segmented__btn"
                aria-pressed={accent === 'us'}
                aria-label="Giọng Anh–Mỹ (US)"
                onClick={() => {
                  onChangeAccent('us');
                  void playAudio(currentCard, 'us', false);
                }}
              >
                US
              </button>
            </div>

            <button
              type="button"
              className="sf-btn sf-btn--secondary sf-btn--sm"
              onClick={() => void playAudio(currentCard, accent, true)}
            >
              0.75× Chậm
            </button>
          </div>

          {showMeaningCue && !grade && (
            <span className="sf-stat-pill sf-stat-pill--neutral">
              Gợi ý nghĩa: {currentCard.definition}
            </span>
          )}
        </div>

        {!grade ? (
          <form className="sf-answer-form" onSubmit={handleSubmit}>
            <label htmlFor="sf-dictation-input" className="visually-hidden">
              Chép lại từ hoặc cụm từ tiếng Anh bạn nghe được
            </label>
            <div className="sf-answer-input-row">
              <input
                id="sf-dictation-input"
                ref={inputRef}
                type="text"
                className="sf-input"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (emptyPrompt) setEmptyPrompt(false);
                }}
                placeholder="Gõ chính xác từ hoặc cụm từ tiếng Anh vừa nghe..."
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
                <span>Nhập từ bạn nghe được hoặc nhấn “Không nghe ra · Hiện đáp án”.</span>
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
                Không nghe ra · Hiện đáp án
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
                          ? 'Đã ghi nhận là đúng'
                          : 'Chính xác tuyệt đối!'}
                      </span>
                    </>
                  )
                ) : (
                  <>
                    <XCircle size={18} strokeWidth={2} aria-hidden="true" />
                    <span>Chưa khớp chính tả — hãy nghe và xem lại phiên âm</span>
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
                <span className="sf-feedback__col-label">Bạn đã chép</span>
                <SpellingDiff typed={input} expected={currentCard.term} />
              </div>
              <div className="sf-feedback__col">
                <span className="sf-feedback__col-label">Từ chuẩn & Nghĩa</span>
                <span className="sf-feedback__col-val">{currentCard.term}</span>
                <div className="t-subhead" style={{ marginTop: 4 }}>
                  {currentCard.definition}
                </div>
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

            <StudyCardImage
              src={currentCard.imageDataUrl}
              alt={`Minh họa cho từ ${currentCard.term}`}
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
