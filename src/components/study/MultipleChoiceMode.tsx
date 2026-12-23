import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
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
  generateChoiceQuestion,
  type ChoiceDirection,
  type ChoiceQuestion,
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

export interface MultipleChoiceModeProps {
  cards: VocabCard[];
  accent: Accent;
  settings: UserSettings;
  shuffled?: boolean;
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

interface ChoiceOutcome {
  card: VocabCard;
  isCorrect: boolean;
  chosenLabel: string;
  fsrsFeedback?: FsrsSyncFeedback | null;
}

function shuffleIds(ids: string[]): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function orderChoiceIds(source: VocabCard[], shuffled: boolean): string[] {
  const prioritized = sortCardsByFsrsPriority(source).map((c) => c.id);
  return shuffled ? shuffleIds(prioritized) : prioritized;
}

export const MultipleChoiceMode: React.FC<MultipleChoiceModeProps> = ({
  cards,
  accent,
  settings,
  shuffled = false,
  syncFsrs = true,
  onChangeAccent,
  onRecordReview,
  onSwitchMode,
  onProgressChange,
}) => {
  const [direction, setDirection] = useState<ChoiceDirection>('meaning-to-term');
  const [queueIds, setQueueIds] = useState<string[]>(() =>
    orderChoiceIds(cards, shuffled),
  );
  const [index, setIndex] = useState(0);
  const [roundSeed, setRoundSeed] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lastFeedback, setLastFeedback] = useState<FsrsSyncFeedback | null>(null);
  const [outcomes, setOutcomes] = useState<ChoiceOutcome[]>([]);
  const [finished, setFinished] = useState(false);

  const startedAtRef = useRef<number>(Date.now());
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
      setQueueIds(orderChoiceIds(source, shuffled));
      setIndex(0);
      setRoundSeed((s) => s + 1);
      setSelectedId(null);
      setLastFeedback(null);
      setOutcomes([]);
      setFinished(false);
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
  }, [deckIdsKey, direction, shuffled]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const currentCardId = queueIds[index];
  const currentCard = currentCardId ? cardsMap.get(currentCardId) : undefined;

  const question: ChoiceQuestion | null = useMemo(() => {
    if (!currentCard || finished) return null;
    return generateChoiceQuestion(currentCard, cards, direction);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCard?.id, direction, finished, index, roundSeed]);

  useEffect(() => {
    onProgressChange?.({
      completed: finished ? queueIds.length : outcomes.length,
      total: queueIds.length,
      label: finished
        ? `Hoàn thành ${queueIds.length}/${queueIds.length}`
        : `Câu ${Math.min(index + 1, queueIds.length)}/${queueIds.length}`,
    });
  }, [finished, index, onProgressChange, outcomes.length, queueIds.length]);

  // Auto-play audio in audio-to-meaning mode (or term-to-meaning if autoPlayAudio is on)
  useEffect(() => {
    if (!currentCard || finished || selectedId !== null) return;
    if (
      direction === 'audio-to-meaning' ||
      (direction === 'term-to-meaning' && settings.autoPlayAudio)
    ) {
      const timer = window.setTimeout(() => {
        void speakTerm(currentCard.term, accent, {
          audioUrl: accent === 'uk' ? currentCard.audioUkUrl : currentCard.audioUsUrl,
          rate: settings.speechRate,
        });
      }, 150);
      return () => window.clearTimeout(timer);
    }
  }, [
    accent,
    currentCard?.id,
    direction,
    finished,
    index,
    selectedId,
    settings.autoPlayAudio,
    settings.speechRate,
  ]);

  const handleSelect = useCallback(
    (optionId: string) => {
      if (!currentCard || !question || selectedId !== null) return;
      setSelectedId(optionId);
      const chosen = question.options.find((o) => o.id === optionId);
      const isCorrect = optionId === question.correctOptionId;
      const now = Date.now();
      const responseMs = Math.max(200, now - startedAtRef.current);

      let syncFeedback: FsrsSyncFeedback | null = null;
      if (syncFsrs) {
        // Conservative FSRS signal: recognition caps at Hard (2) for already-mature review cards
        const rating: Rating = isCorrect
          ? currentCard.fsrs.state === 'review'
            ? 2
            : 3
          : 1;
        const returned = onRecordReview(currentCard.id, rating, 'choice', responseMs);
        const nextState =
          returned ??
          previewSchedule(currentCard, now, settings.desiredRetention)[rating].nextState;
        syncFeedback = describeFsrsSyncFeedback(currentCard.id, rating, nextState, now);
      }
      setLastFeedback(syncFeedback);

      setOutcomes((prev) => [
        ...prev,
        {
          card: currentCard,
          isCorrect,
          chosenLabel: chosen?.label ?? '',
          fsrsFeedback: syncFeedback,
        },
      ]);

      if (settings.autoPlayAudio) {
        void speakTerm(currentCard.term, accent, {
          audioUrl: accent === 'uk' ? currentCard.audioUkUrl : currentCard.audioUsUrl,
          rate: settings.speechRate,
        });
      }
    },
    [
      accent,
      currentCard,
      onRecordReview,
      question,
      selectedId,
      settings.autoPlayAudio,
      settings.desiredRetention,
      settings.speechRate,
      syncFsrs,
    ],
  );

  const handleNext = useCallback(() => {
    if (selectedId === null) return;
    stopSpeaking();
    if (index + 1 >= queueIds.length) {
      setFinished(true);
    } else {
      setIndex((i) => i + 1);
      setSelectedId(null);
      setLastFeedback(null);
      startedAtRef.current = Date.now();
    }
  }, [index, queueIds.length, selectedId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (!question || finished) return;

      const isInteractiveFocus = Boolean(
        target?.closest(
          'button:not(:disabled), a, input, textarea, select, [role="button"]',
        ),
      );

      if (selectedId === null) {
        const keyMap: Record<string, number> = {
          a: 0,
          b: 1,
          c: 2,
          d: 3,
          '1': 0,
          '2': 1,
          '3': 2,
          '4': 3,
        };
        const idx = keyMap[e.key.toLowerCase()];
        if (idx !== undefined && question.options[idx]) {
          e.preventDefault();
          handleSelect(question.options[idx].id);
        }
      } else if ((e.key === 'Enter' || e.code === 'Space') && !isInteractiveFocus) {
        e.preventDefault();
        handleNext();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished, handleNext, handleSelect, question, selectedId]);

  if (cards.length < 2) {
    return (
      <div className="sf-empty-state">
        <h2 className="sf-empty-state__title">
          Cần tối thiểu 2 thẻ để tạo câu hỏi trắc nghiệm
        </h2>
        <p className="sf-empty-state__desc">
          {cards.length === 0
            ? 'Bộ thẻ này chưa có từ vựng nào. Hãy thêm từ mới rồi quay lại làm trắc nghiệm ABCD.'
            : 'Bộ thẻ này hiện chỉ có 1 thẻ nên chưa đủ phương án gây nhiễu. Bạn có thể học ngay bằng Flashcard hoặc Gõ đáp án.'}
        </p>
        {cards.length > 0 && onSwitchMode && (
          <div className="sf-actions-row">
            <button
              type="button"
              className="sf-btn sf-btn--primary"
              onClick={() => onSwitchMode('flashcards')}
            >
              Học bằng Flashcard
            </button>
            <button
              type="button"
              className="sf-btn sf-btn--secondary"
              onClick={() => onSwitchMode('write')}
            >
              Chuyển sang Gõ đáp án
            </button>
          </div>
        )}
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
            Hoàn thành vòng Trắc nghiệm ABCD
          </h2>
          <p className="sf-empty-state__desc">
            Bạn chọn đúng {correctCount}/{outcomes.length} câu hỏi.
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
            <span className="sf-summary-stat__label">Đúng</span>
          </div>
          <div className="sf-summary-stat">
            <span className="sf-summary-stat__val">{wrongItems.length}</span>
            <span className="sf-summary-stat__label">Sai</span>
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
              <span>Ôn lại {wrongItems.length} câu sai</span>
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
            <span>Làm vòng mới</span>
          </button>
        </div>

        {wrongItems.length > 0 && (
          <div className="sf-review-list">
            <h3 className="sf-exam-section__title">Các câu cần xem lại</h3>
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
                  Lựa chọn trước đó: {item.chosenLabel}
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

  if (!question || !currentCard) return null;

  const answered = selectedId !== null;
  const isCorrect = selectedId === question.correctOptionId;

  return (
    <>
      {!syncFsrs && (
        <div className="sf-status-line" style={{ justifyContent: 'center' }}>
          <span>Chế độ tự do (không lưu FSRS)</span>
        </div>
      )}

      <div className="sf-toolbar-row" style={{ justifyContent: 'center' }}>
        <div className="sf-segmented" role="group" aria-label="Chiều hỏi trắc nghiệm">
          <button
            type="button"
            className="sf-segmented__btn"
            aria-pressed={direction === 'meaning-to-term'}
            onClick={() => setDirection('meaning-to-term')}
          >
            Nghĩa → Từ
          </button>
          <button
            type="button"
            className="sf-segmented__btn"
            aria-pressed={direction === 'term-to-meaning'}
            onClick={() => setDirection('term-to-meaning')}
          >
            Từ → Nghĩa
          </button>
          <button
            type="button"
            className="sf-segmented__btn"
            aria-pressed={direction === 'audio-to-meaning'}
            onClick={() => setDirection('audio-to-meaning')}
          >
            Nghe → Nghĩa
          </button>
        </div>
      </div>

      <div className="sf-prompt-card">
        <div className="sf-prompt-header">
          <span className="sf-prompt-kicker">
            {direction === 'meaning-to-term'
              ? 'Chọn từ tiếng Anh phù hợp'
              : direction === 'audio-to-meaning'
                ? 'Nghe phát âm và chọn nghĩa đúng'
                : 'Chọn nghĩa tiếng Việt đúng'}
          </span>
          {settings.showPosBadge && (
            <PosBadge
              pos={currentCard.pos}
              posSource={currentCard.posSource}
            />
          )}
        </div>

        {direction === 'audio-to-meaning' ? (
          <div className="sf-dictation-hero">
            <button
              type="button"
              className="sf-dictation-play"
              aria-label={`Nghe phát âm giọng ${accent === 'uk' ? 'Anh–Anh' : 'Anh–Mỹ'}`}
              title="Nhấn để nghe lại (1.0×)"
              onClick={() =>
                void speakTerm(currentCard.term, accent, {
                  audioUrl:
                    accent === 'uk'
                      ? currentCard.audioUkUrl
                      : currentCard.audioUsUrl,
                  rate: settings.speechRate,
                })
              }
            >
              <Volume2 size={34} strokeWidth={1.85} aria-hidden="true" />
            </button>
            <div className="sf-dictation-controls">
              <div className="sf-segmented" role="group" aria-label="Chọn giọng đọc">
                <button
                  type="button"
                  className="sf-segmented__btn"
                  aria-pressed={accent === 'uk'}
                  aria-label="Giọng Anh–Anh (UK)"
                  onClick={() => {
                    onChangeAccent('uk');
                    void speakTerm(currentCard.term, 'uk', {
                      audioUrl: currentCard.audioUkUrl,
                      rate: settings.speechRate,
                    });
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
                    void speakTerm(currentCard.term, 'us', {
                      audioUrl: currentCard.audioUsUrl,
                      rate: settings.speechRate,
                    });
                  }}
                >
                  US
                </button>
              </div>
              <button
                type="button"
                className="sf-btn sf-btn--secondary sf-btn--sm"
                onClick={() =>
                  void speakTerm(currentCard.term, accent, { rate: 0.75 })
                }
              >
                0.75× Chậm
              </button>
            </div>
          </div>
        ) : (
          <div className="sf-prompt-main">
            <h1 className="sf-prompt-text">{question.prompt}</h1>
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
            {direction === 'meaning-to-term' && (
              <StudyCardImage
                src={currentCard.imageDataUrl}
                alt={`Minh họa cho nghĩa: ${currentCard.definition}`}
              />
            )}
          </div>
        )}

        <div className="sf-choice-grid" role="group" aria-label="Các phương án trả lời">
          {question.options.map((opt, idx) => {
            const isSelected = selectedId === opt.id;
            const showCorrect = answered && opt.isCorrect;
            const showWrong = answered && isSelected && !opt.isCorrect;
            const dim = answered && !showCorrect && !showWrong;

            return (
              <button
                key={opt.id}
                type="button"
                disabled={answered}
                className={[
                  'sf-choice-option',
                  showCorrect ? 'sf-choice-option--correct' : '',
                  showWrong ? 'sf-choice-option--wrong' : '',
                  dim ? 'sf-choice-option--dim' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => handleSelect(opt.id)}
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

        {answered && (
          <div
            className={[
              'sf-feedback',
              isCorrect ? 'sf-feedback--correct' : 'sf-feedback--wrong',
            ].join(' ')}
            role="status"
            aria-live="polite"
          >
            <div className="sf-feedback__head">
              <span className="sf-feedback__title">
                {isCorrect ? (
                  <>
                    <CheckCircle2 size={18} strokeWidth={2} aria-hidden="true" />
                    <span>Chính xác!</span>
                  </>
                ) : (
                  <>
                    <XCircle size={18} strokeWidth={2} aria-hidden="true" />
                    <span>
                      Đáp án: {currentCard.term} — {currentCard.definition}
                    </span>
                  </>
                )}
              </span>

              <button
                type="button"
                className="sf-btn sf-btn--primary sf-btn--sm"
                onClick={handleNext}
              >
                <span>
                  {index + 1 >= queueIds.length ? 'Xem kết quả' : 'Câu tiếp'}
                </span>
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>

            {lastFeedback && (
              <span
                className={`sf-fsrs-sync-note sf-fsrs-sync-note--${lastFeedback.tone}`}
              >
                <Brain size={13} strokeWidth={2} aria-hidden="true" />
                <span>{lastFeedback.summaryVi}</span>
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
      </div>
    </>
  );
};
