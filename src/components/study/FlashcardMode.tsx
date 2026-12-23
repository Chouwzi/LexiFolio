import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  RotateCcw,
  Star,
  X,
} from 'lucide-react';
import {
  describeFsrsSyncFeedback,
  getDueCards,
  previewSchedule,
  sortCardsByFsrsPriority,
} from '../../engine/fsrs';
import { speakTerm, stopSpeaking } from '../../engine/ipaAudio';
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
import { FsrsRatingBar } from './FsrsRatingBar';
import { PosBadge } from './PosBadge';
import { StudyCardImage } from './StudyCardImage';
import './study-modes.css';

export interface StudyProgressInfo {
  completed: number;
  total: number;
  label?: string;
}

export interface FlashcardModeProps {
  cards: VocabCard[];
  isFsrsMode: boolean;
  initialPracticeAhead?: boolean;
  syncFsrs?: boolean;
  accent: Accent;
  settings: UserSettings;
  shuffled?: boolean;
  frontSide?: 'term' | 'definition';
  starredOnly?: boolean;
  onClearStarredOnly?: () => void;
  onChangeAccent: (accent: Accent) => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onRecordReview: (
    cardId: string,
    rating: Rating,
    mode: StudyModeId,
    responseMs: number,
  ) => FsrsCardState | void;
  onToggleStar: (cardId: string) => void;
  onSwitchMode?: (mode: StudyModeId) => void;
  onProgressChange?: (progress: StudyProgressInfo) => void;
}

function shuffleIds(ids: string[]): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function computeQueueIds(
  cards: VocabCard[],
  isFsrsMode: boolean,
  practiceAhead: boolean,
  dailyNewLimit: number,
  dailyReviewLimit: number,
  starredOnly: boolean,
  shuffled: boolean,
): string[] {
  const filtered = starredOnly ? cards.filter((c) => c.starred) : cards;
  const selected =
    isFsrsMode && !practiceAhead
      ? getDueCards(filtered, Date.now(), {
          dailyNewLimit,
          dailyReviewLimit,
        })
      : sortCardsByFsrsPriority(filtered);
  const ids = selected.map((c) => c.id);
  return shuffled ? shuffleIds(ids) : ids;
}

const STATE_LABEL_VI: Record<VocabCard['fsrs']['state'], string> = {
  new: 'Thẻ mới',
  learning: 'Đang học',
  review: 'Ôn tập',
  relearning: 'Học lại',
};

export const FlashcardMode: React.FC<FlashcardModeProps> = ({
  cards,
  isFsrsMode,
  initialPracticeAhead = false,
  syncFsrs = true,
  accent,
  settings,
  shuffled = false,
  frontSide = 'term',
  starredOnly = false,
  onClearStarredOnly,
  onChangeAccent,
  onRecordReview,
  onToggleStar,
  onSwitchMode,
  onProgressChange,
}) => {
  const [practiceAhead, setPracticeAhead] = useState(initialPracticeAhead);
  const [quickFeedback, setQuickFeedback] = useState<FsrsSyncFeedback | null>(null);
  const quickTimerRef = useRef<number | null>(null);

  const [queueIds, setQueueIds] = useState<string[]>(() =>
    computeQueueIds(
      cards,
      isFsrsMode,
      initialPracticeAhead,
      settings.dailyNewLimit,
      settings.dailyReviewLimit,
      starredOnly,
      shuffled,
    ),
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [sessionInitialTotal, setSessionInitialTotal] = useState<number>(
    () => queueIds.length,
  );
  const [ratingCounts, setRatingCounts] = useState<Record<Rating, number>>({
    1: 0,
    2: 0,
    3: 0,
    4: 0,
  });

  const cardShownAtRef = useRef<number>(Date.now());
  const hasMountedRef = useRef(false);
  const cardsMap = useMemo(() => {
    const map = new Map<string, VocabCard>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const starredCount = useMemo(
    () => cards.filter((c) => c.starred).length,
    [cards],
  );

  // Reset flip cleanly if frontSide changes via HUD options popover
  useEffect(() => {
    setFlipped(false);
  }, [frontSide]);

  const buildQueue = useCallback(() => {
    const ordered = computeQueueIds(
      cards,
      isFsrsMode,
      practiceAhead,
      settings.dailyNewLimit,
      settings.dailyReviewLimit,
      starredOnly,
      shuffled,
    );
    setQueueIds(ordered);
    setCurrentIndex(0);
    setFlipped(false);
    setReviewedCount(0);
    setSessionInitialTotal(ordered.length);
    setRatingCounts({ 1: 0, 2: 0, 3: 0, 4: 0 });
    cardShownAtRef.current = Date.now();
  }, [
    cards,
    isFsrsMode,
    practiceAhead,
    settings.dailyNewLimit,
    settings.dailyReviewLimit,
    shuffled,
    starredOnly,
  ]);

  const deckCardIdsKey = useMemo(
    () => cards.map((c) => c.id).join('|'),
    [cards],
  );

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    buildQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckCardIdsKey, isFsrsMode, shuffled, starredOnly, practiceAhead]);

  const currentCard: VocabCard | undefined = useMemo(() => {
    const id = queueIds[currentIndex];
    return id ? cardsMap.get(id) : undefined;
  }, [queueIds, currentIndex, cardsMap]);

  // Queue state counters for calm inline status line
  const queueBreakdown = useMemo(() => {
    let newCnt = 0;
    let learningCnt = 0;
    let reviewCnt = 0;
    for (let i = currentIndex; i < queueIds.length; i++) {
      const c = cardsMap.get(queueIds[i]);
      if (!c) continue;
      if (c.fsrs.state === 'new') newCnt++;
      else if (c.fsrs.state === 'learning' || c.fsrs.state === 'relearning') learningCnt++;
      else reviewCnt++;
    }
    return { newCnt, learningCnt, reviewCnt };
  }, [queueIds, currentIndex, cardsMap]);

  useEffect(() => {
    if (!onProgressChange) return;
    if (isFsrsMode) {
      const total = Math.max(sessionInitialTotal, reviewedCount);
      onProgressChange({
        completed: Math.min(reviewedCount, total),
        total,
        label: total > 0 ? `Đã ôn ${reviewedCount}/${total}` : 'Hoàn thành',
      });
    } else {
      const total = queueIds.length;
      const pos = total > 0 ? Math.min(currentIndex + 1, total) : 0;
      onProgressChange({
        completed: pos,
        total,
        label: total > 0 ? `Thẻ ${pos}/${total}` : '0 thẻ',
      });
    }
  }, [
    currentIndex,
    isFsrsMode,
    onProgressChange,
    queueIds.length,
    reviewedCount,
    sessionInitialTotal,
  ]);

  // Auto-play audio when card enters or flips to term side
  useEffect(() => {
    if (!settings.autoPlayAudio || !currentCard) return;
    const termVisible =
      (frontSide === 'term' && !flipped) || (frontSide === 'definition' && flipped);
    if (!termVisible) return;

    const timer = window.setTimeout(() => {
      void speakTerm(currentCard.term, accent, {
        audioUrl: accent === 'uk' ? currentCard.audioUkUrl : currentCard.audioUsUrl,
        rate: settings.speechRate,
      });
    }, 140);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    accent,
    currentCard?.id,
    flipped,
    frontSide,
    settings.autoPlayAudio,
    settings.speechRate,
  ]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (quickTimerRef.current) window.clearTimeout(quickTimerRef.current);
    };
  }, []);

  const handleFlip = useCallback(() => {
    setFlipped((prev) => !prev);
  }, []);

  const handleNextBrowse = useCallback(() => {
    if (queueIds.length === 0) return;
    stopSpeaking();
    setFlipped(false);
    setCurrentIndex((idx) => (idx + 1 < queueIds.length ? idx + 1 : 0));
    cardShownAtRef.current = Date.now();
  }, [queueIds.length]);

  const handlePrevBrowse = useCallback(() => {
    if (queueIds.length === 0) return;
    stopSpeaking();
    setFlipped(false);
    setCurrentIndex((idx) => (idx - 1 >= 0 ? idx - 1 : queueIds.length - 1));
    cardShownAtRef.current = Date.now();
  }, [queueIds.length]);

  const handleQuickBrowseCheck = useCallback(
    (rating: Rating) => {
      if (!currentCard || !syncFsrs) return;
      stopSpeaking();
      const now = Date.now();
      const responseMs = Math.max(200, now - cardShownAtRef.current);
      const returned = onRecordReview(currentCard.id, rating, 'flashcards', responseMs);
      const nextState =
        returned ??
        previewSchedule(currentCard, now, settings.desiredRetention)[rating].nextState;
      setQuickFeedback(describeFsrsSyncFeedback(currentCard.id, rating, nextState, now));
      if (quickTimerRef.current) window.clearTimeout(quickTimerRef.current);
      quickTimerRef.current = window.setTimeout(() => {
        setQuickFeedback(null);
        quickTimerRef.current = null;
      }, 2600);

      setFlipped(false);
      setCurrentIndex((idx) => (idx + 1 < queueIds.length ? idx + 1 : 0));
      cardShownAtRef.current = Date.now();
    },
    [
      currentCard,
      onRecordReview,
      queueIds.length,
      settings.desiredRetention,
      syncFsrs,
    ],
  );

  const handleFsrsRate = useCallback(
    (rating: Rating) => {
      if (!currentCard) return;
      stopSpeaking();
      const now = Date.now();
      const responseMs = Math.max(200, now - cardShownAtRef.current);

      const preview = previewSchedule(currentCard, now, settings.desiredRetention);
      const isIntradayRequeue = preview[rating].intervalDays === 0;

      onRecordReview(currentCard.id, rating, 'fsrs', responseMs);
      setRatingCounts((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));

      setQueueIds((prevQueue) => {
        const remaining = prevQueue.slice(currentIndex + 1);
        if (isIntradayRequeue) {
          const insertAt = Math.min(remaining.length, rating === 1 ? 2 : 4);
          const next = [...remaining];
          next.splice(insertAt, 0, currentCard.id);
          return next;
        }
        return remaining;
      });

      if (!isIntradayRequeue) {
        setReviewedCount((c) => c + 1);
      }

      setCurrentIndex(0);
      setFlipped(false);
      cardShownAtRef.current = Date.now();
    },
    [currentCard, currentIndex, onRecordReview, settings.desiredRetention],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (!currentCard) return;

      if (e.code === 'Space') {
        if (target?.closest('button, a')) return;
        e.preventDefault();
        handleFlip();
        return;
      }

      if (e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        void speakTerm(currentCard.term, accent, {
          audioUrl: accent === 'uk' ? currentCard.audioUkUrl : currentCard.audioUsUrl,
          rate: settings.speechRate,
        });
        return;
      }

      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        onToggleStar(currentCard.id);
        return;
      }

      if (isFsrsMode && flipped) {
        if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
          e.preventDefault();
          handleFsrsRate(Number(e.key) as Rating);
          return;
        }
      }

      if (!isFsrsMode) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleNextBrowse();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handlePrevBrowse();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    accent,
    currentCard,
    flipped,
    handleFlip,
    handleFsrsRate,
    handleNextBrowse,
    handlePrevBrowse,
    isFsrsMode,
    onToggleStar,
    settings.speechRate,
  ]);

  if (cards.length === 0) {
    return (
      <div className="sf-empty-state">
        <h2 className="sf-empty-state__title">Bộ thẻ này chưa có từ vựng nào</h2>
        <p className="sf-empty-state__desc">
          Hãy thêm hoặc dán từ vựng trong mục Nhập nhanh để bắt đầu lật thẻ và lập lịch ôn FSRS.
        </p>
      </div>
    );
  }

  if (!currentCard) {
    if (starredOnly && starredCount === 0) {
      return (
        <div className="sf-empty-state">
          <h2 className="sf-empty-state__title">Chưa có thẻ nào được gắn sao</h2>
          <p className="sf-empty-state__desc">
            Gắn sao cho những từ khó nhớ để lọc và tập trung ôn riêng.
          </p>
          {onClearStarredOnly && (
            <button
              type="button"
              className="sf-btn sf-btn--primary"
              onClick={onClearStarredOnly}
            >
              Xem tất cả thẻ
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="sf-summary-card" role="status" aria-live="polite">
        <CheckCircle2 size={44} strokeWidth={1.75} color="var(--green-text)" aria-hidden="true" />
        <div>
          <h2 className="t-title-2" style={{ margin: '0 0 6px' }}>
            {reviewedCount > 0
              ? 'Hoàn thành phiên ôn FSRS hôm nay'
              : 'Tuyệt vời — không còn thẻ đến hạn lúc này'}
          </h2>
          <p className="sf-empty-state__desc">
            {reviewedCount > 0
              ? `Bạn đã hoàn tất ${reviewedCount} thẻ theo đường cong ghi nhớ FSRS-5. Lịch ôn kế tiếp đã được tối ưu tự động.`
              : 'Mọi thẻ trong bộ này đều đang ở vùng trí nhớ ổn định. Bạn vẫn có thể ôn sớm hoặc chuyển sang Flashcard tự do.'}
          </p>
        </div>

        {reviewedCount > 0 && (
          <div className="sf-summary-grid">
            <div className="sf-summary-stat">
              <span className="sf-summary-stat__val">{ratingCounts[1]}</span>
              <span className="sf-summary-stat__label">Quên</span>
            </div>
            <div className="sf-summary-stat">
              <span className="sf-summary-stat__val">{ratingCounts[2]}</span>
              <span className="sf-summary-stat__label">Khó</span>
            </div>
            <div className="sf-summary-stat">
              <span className="sf-summary-stat__val">{ratingCounts[3]}</span>
              <span className="sf-summary-stat__label">Tốt</span>
            </div>
            <div className="sf-summary-stat">
              <span className="sf-summary-stat__val">{ratingCounts[4]}</span>
              <span className="sf-summary-stat__label">Dễ</span>
            </div>
          </div>
        )}

        <div className="sf-actions-row">
          <button
            type="button"
            className="sf-btn sf-btn--primary"
            onClick={() => {
              setPracticeAhead(true);
              if (practiceAhead) buildQueue();
            }}
          >
            <RotateCcw size={17} strokeWidth={2} aria-hidden="true" />
            <span>Ôn sớm toàn bộ bộ thẻ</span>
          </button>
          {onSwitchMode && (
            <button
              type="button"
              className="sf-btn sf-btn--secondary"
              onClick={() => onSwitchMode('flashcards')}
            >
              <span>Chuyển sang Flashcard tự do</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Calm Single-Line Status Row (zero stacked button rows) */}
      <div className="sf-status-line" aria-label="Trạng thái hàng đợi thẻ">
        <div className="sf-status-line__group">
          {isFsrsMode ? (
            <span>
              <strong className="sf-status-line__strong">{queueBreakdown.newCnt}</strong> mới ·{' '}
              <strong className="sf-status-line__strong">{queueBreakdown.learningCnt}</strong> đang
              học ·{' '}
              <strong className="sf-status-line__strong">{queueBreakdown.reviewCnt}</strong> ôn tập
            </span>
          ) : (
            <span>
              Thẻ <strong className="sf-status-line__strong">{currentIndex + 1}</strong> /{' '}
              {queueIds.length}
            </span>
          )}
          {practiceAhead && isFsrsMode && (
            <span className="sf-status-line__strong">· Ôn sớm</span>
          )}
        </div>

        <div className="sf-status-line__group">
          {!isFsrsMode && quickFeedback && (
            <span
              className={`sf-fsrs-sync-note sf-fsrs-sync-note--${quickFeedback.tone}`}
              role="status"
              aria-live="polite"
            >
              {quickFeedback.summaryVi}
            </span>
          )}
          {!isFsrsMode && !syncFsrs && (
            <span>Chế độ tự do (không lưu FSRS)</span>
          )}
          {starredOnly && (
            <button
              type="button"
              className="sf-filter-pill"
              onClick={onClearStarredOnly}
              aria-label="Bỏ lọc chỉ thẻ gắn sao"
            >
              <Star size={12} strokeWidth={2} fill="currentColor" aria-hidden="true" />
              <span>Chỉ gắn sao</span>
              <X size={12} strokeWidth={2.2} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Main Elevated Flip Card (Opaque Content Layer) */}
      <div className="sf-flashcard-scene">
        <div
          className={[
            'sf-flashcard',
            flipped ? 'sf-flashcard--flipped' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {/* FRONT FACE */}
          <div
            className="sf-flashcard__face sf-flashcard__face--front"
            role="button"
            tabIndex={flipped ? -1 : 0}
            aria-label={
              frontSide === 'term'
                ? `Mặt trước: ${currentCard.term}. Nhấn để xem nghĩa`
                : `Mặt trước: ${currentCard.definition}. Nhấn để xem thuật ngữ`
            }
            onClick={handleFlip}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleFlip();
              }
            }}
          >
            <div className="sf-flashcard__top">
              <div className="sf-toolbar-group">
                <span className="sf-flashcard__side-tag">
                  {frontSide === 'term' ? 'Thuật ngữ' : 'Nghĩa tiếng Việt'}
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
                title="Gắn sao (phím S)"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleStar(currentCard.id);
                }}
              >
                <Star
                  size={19}
                  strokeWidth={2}
                  fill={currentCard.starred ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="sf-flashcard__body">
              {frontSide === 'term' ? (
                <>
                  <h1 className="sf-flashcard__term">{currentCard.term}</h1>
                  {settings.showIpaOnFront && (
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
                      showShortcutHint
                    />
                  )}
                </>
              ) : (
                <>
                  <p className="sf-flashcard__definition">
                    {currentCard.definition}
                  </p>
                  <StudyCardImage
                    src={currentCard.imageDataUrl}
                    alt={`Minh họa cho nghĩa: ${currentCard.definition}`}
                  />
                </>
              )}
            </div>

            <div className="sf-flashcard__footer">
              <span>Chạm thẻ hoặc nhấn Space để lật</span>
              <span>{STATE_LABEL_VI[currentCard.fsrs.state]}</span>
            </div>
          </div>

          {/* BACK FACE */}
          <div
            className="sf-flashcard__face sf-flashcard__face--back"
            role="button"
            tabIndex={flipped ? 0 : -1}
            aria-label={`Mặt sau: ${currentCard.term} — ${currentCard.definition}. Nhấn để lật lại`}
            onClick={handleFlip}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleFlip();
              }
            }}
          >
            <div className="sf-flashcard__top">
              <div className="sf-toolbar-group">
                <span className="sf-flashcard__side-tag">
                  {frontSide === 'term' ? 'Nghĩa & Ngữ cảnh' : 'Thuật ngữ & Phát âm'}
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
                title="Gắn sao (phím S)"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleStar(currentCard.id);
                }}
              >
                <Star
                  size={19}
                  strokeWidth={2}
                  fill={currentCard.starred ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="sf-flashcard__body">
              {frontSide === 'term' ? (
                <>
                  <p className="sf-flashcard__back-term">{currentCard.term}</p>
                  <p className="sf-flashcard__definition">
                    {currentCard.definition}
                  </p>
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
                    showShortcutHint
                  />
                </>
              ) : (
                <>
                  <h2 className="sf-flashcard__term">{currentCard.term}</h2>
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
                    showShortcutHint
                  />
                </>
              )}

              {frontSide === 'term' && (
                <StudyCardImage
                  src={currentCard.imageDataUrl}
                  alt={`Minh họa cho từ ${currentCard.term}`}
                />
              )}

              {currentCard.example && (
                <div
                  className="sf-flashcard__example"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="sf-flashcard__example-label">Ví dụ</span>
                  <p className="sf-flashcard__example-text">
                    {currentCard.example}
                  </p>
                </div>
              )}

              {currentCard.note && (
                <p className="sf-flashcard__note">Ghi chú: {currentCard.note}</p>
              )}
            </div>

            <div className="sf-flashcard__footer">
              <span>Chạm để xem mặt trước</span>
              <span>{STATE_LABEL_VI[currentCard.fsrs.state]}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Interactive Controls */}
      {isFsrsMode ? (
        flipped ? (
          <FsrsRatingBar
            card={currentCard}
            desiredRetention={settings.desiredRetention}
            onRate={handleFsrsRate}
          />
        ) : (
          <div className="sf-actions-row">
            <button
              type="button"
              className="sf-btn sf-btn--primary"
              onClick={handleFlip}
            >
              <span>Hiện đáp án</span>
              <kbd className="sf-kbd" aria-hidden="true">
                Space
              </kbd>
            </button>
          </div>
        )
      ) : (
        <>
          {flipped && syncFsrs && (
            <div
              className="sf-quick-check"
              role="group"
              aria-label="Tự đánh giá nhanh để đồng bộ FSRS"
            >
              <button
                type="button"
                className="sf-quick-check__btn sf-quick-check__btn--again"
                onClick={() => handleQuickBrowseCheck(1)}
              >
                <X size={16} strokeWidth={2.2} aria-hidden="true" />
                <span>Chưa nhớ</span>
              </button>
              <button
                type="button"
                className="sf-quick-check__btn sf-quick-check__btn--good"
                onClick={() => handleQuickBrowseCheck(3)}
              >
                <Check size={16} strokeWidth={2.2} aria-hidden="true" />
                <span>Đã nhớ</span>
              </button>
            </div>
          )}

          <div className="sf-nav-controls">
            <button
              type="button"
              className="sf-btn sf-btn--secondary"
              onClick={handlePrevBrowse}
              aria-label="Thẻ trước (phím mũi tên trái)"
            >
              <ArrowLeft size={17} strokeWidth={2} aria-hidden="true" />
              <span className="sf-nav-label--full">Thẻ trước</span>
              <span className="sf-nav-label--short">Trước</span>
            </button>

            <button
              type="button"
              className="sf-btn sf-btn--primary"
              onClick={handleFlip}
            >
              <span className="sf-nav-label--full">
                {flipped ? 'Xem mặt trước' : 'Lật xem đáp án'}
              </span>
              <span className="sf-nav-label--short">Lật thẻ</span>
            </button>

            <button
              type="button"
              className="sf-btn sf-btn--secondary"
              onClick={handleNextBrowse}
              aria-label="Thẻ tiếp theo (phím mũi tên phải)"
            >
              <span className="sf-nav-label--full">Thẻ tiếp</span>
              <span className="sf-nav-label--short">Tiếp</span>
              <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </>
  );
};
