import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Brain, CheckCircle2, RotateCcw, Timer } from 'lucide-react';
import { sortCardsByFsrsPriority } from '../../engine/fsrs';
import { createMatchRound, type MatchTile } from '../../engine/studyLogic';
import type {
  FsrsCardState,
  Rating,
  StudyModeId,
  VocabCard,
} from '../../types/vocab';
import type { StudyProgressInfo } from './FlashcardMode';
import './study-modes.css';

export interface MatchModeProps {
  deckId: string;
  cards: VocabCard[];
  syncFsrs?: boolean;
  onRecordReview?: (
    cardId: string,
    rating: Rating,
    mode: StudyModeId,
    responseMs: number,
  ) => FsrsCardState | void;
  onSwitchMode?: (mode: StudyModeId) => void;
  onProgressChange?: (progress: StudyProgressInfo) => void;
}

function getBestKey(deckId: string, pairCount: number): string {
  return `lexifolio:match-best:${deckId}:${pairCount}`;
}

function readBestMs(deckId: string, pairCount: number): number | null {
  try {
    const raw = window.localStorage.getItem(getBestKey(deckId, pairCount));
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function saveBestMs(deckId: string, pairCount: number, ms: number): void {
  try {
    window.localStorage.setItem(getBestKey(deckId, pairCount), String(Math.round(ms)));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

function buildPriorityMatchTiles(cards: VocabCard[], pairCount: number): MatchTile[] {
  const prioritized = sortCardsByFsrsPriority(cards).slice(
    0,
    Math.min(pairCount, cards.length),
  );
  return createMatchRound(prioritized, prioritized.length);
}

export const MatchMode: React.FC<MatchModeProps> = ({
  deckId,
  cards,
  syncFsrs = true,
  onRecordReview,
  onSwitchMode,
  onProgressChange,
}) => {
  const availablePairCounts = useMemo(() => {
    const counts = [4, 6, 8].filter((n) => n <= cards.length);
    if (counts.length === 0 && cards.length > 0) return [cards.length];
    return counts;
  }, [cards.length]);

  const initialPairs = cards.length >= 6 ? 6 : Math.max(1, cards.length);

  const [pairCount, setPairCount] = useState<number>(initialPairs);
  const [tiles, setTiles] = useState<MatchTile[]>(() =>
    buildPriorityMatchTiles(cards, initialPairs),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [matchedPairIds, setMatchedPairIds] = useState<Set<string>>(new Set());
  const [mismatchIds, setMismatchIds] = useState<string[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [finished, setFinished] = useState(false);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [bestMs, setBestMs] = useState<number | null>(() =>
    readBestMs(deckId, initialPairs),
  );
  const [fsrsSyncedStats, setFsrsSyncedStats] = useState({
    total: 0,
    passed: 0,
    relearn: 0,
  });

  const startTimestampRef = useRef<number | null>(null);
  const mismatchTimerRef = useRef<number | null>(null);
  const mistakesByCardRef = useRef<Record<string, number>>({});
  const syncedPairIdsRef = useRef<Set<string>>(new Set());
  const hasMountedRef = useRef(false);

  const cardsMap = useMemo(() => {
    const map = new Map<string, VocabCard>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const totalPairs = Math.floor(tiles.length / 2);

  const startNewGame = useCallback(
    (nextPairCount: number) => {
      if (mismatchTimerRef.current) {
        window.clearTimeout(mismatchTimerRef.current);
        mismatchTimerRef.current = null;
      }
      const clamped = Math.min(nextPairCount, cards.length);
      setPairCount(clamped);
      setTiles(buildPriorityMatchTiles(cards, clamped));
      setSelectedId(null);
      setMatchedPairIds(new Set());
      setMismatchIds([]);
      setMistakes(0);
      setRunning(false);
      setElapsedMs(0);
      setFinished(false);
      setIsNewRecord(false);
      setFsrsSyncedStats({ total: 0, passed: 0, relearn: 0 });
      mistakesByCardRef.current = {};
      syncedPairIdsRef.current = new Set();
      startTimestampRef.current = null;
      setBestMs(readBestMs(deckId, clamped));
    },
    [cards, deckId],
  );

  const deckIdsKey = useMemo(() => cards.map((c) => c.id).join('|'), [cards]);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    const defaultPairs = cards.length >= 6 ? 6 : Math.max(1, cards.length);
    startNewGame(defaultPairs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckId, deckIdsKey]);

  // Smooth stopwatch tick while active
  useEffect(() => {
    if (!running || finished) return;
    const id = window.setInterval(() => {
      if (startTimestampRef.current !== null) {
        setElapsedMs(Date.now() - startTimestampRef.current);
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [finished, running]);

  useEffect(() => {
    return () => {
      if (mismatchTimerRef.current) window.clearTimeout(mismatchTimerRef.current);
    };
  }, []);

  useEffect(() => {
    onProgressChange?.({
      completed: matchedPairIds.size,
      total: totalPairs,
      label: `Đã ghép ${matchedPairIds.size}/${totalPairs} cặp`,
    });
  }, [matchedPairIds.size, onProgressChange, totalPairs]);

  const handleTileClick = (tile: MatchTile) => {
    if (finished || matchedPairIds.has(tile.pairId) || mismatchIds.length > 0) {
      return;
    }

    // Start stopwatch on first interaction
    if (!running) {
      startTimestampRef.current = Date.now();
      setRunning(true);
    }

    if (!selectedId) {
      setSelectedId(tile.id);
      return;
    }

    if (selectedId === tile.id) {
      setSelectedId(null);
      return;
    }

    const firstTile = tiles.find((t) => t.id === selectedId);
    if (!firstTile) {
      setSelectedId(tile.id);
      return;
    }

    // If user clicks another tile on the same side, switch selection smoothly
    if (firstTile.side === tile.side) {
      setSelectedId(tile.id);
      return;
    }

    if (firstTile.pairId === tile.pairId) {
      const nextMatched = new Set(matchedPairIds);
      nextMatched.add(tile.pairId);
      setMatchedPairIds(nextMatched);
      setSelectedId(null);

      // Sync matched card once per round into FSRS when enabled
      if (syncFsrs && onRecordReview && !syncedPairIdsRef.current.has(tile.cardId)) {
        syncedPairIdsRef.current.add(tile.cardId);
        const card = cardsMap.get(tile.cardId);
        const cardMistakes = mistakesByCardRef.current[tile.cardId] ?? 0;
        const rating: Rating =
          cardMistakes >= 1
            ? 1
            : card && card.fsrs.state === 'review'
              ? 2
              : 3;
        const elapsedNow =
          startTimestampRef.current !== null
            ? Math.max(300, Date.now() - startTimestampRef.current)
            : 1500;
        const avgPerPairMs = Math.round(elapsedNow / Math.max(1, nextMatched.size));
        onRecordReview(tile.cardId, rating, 'match', avgPerPairMs);
        setFsrsSyncedStats((prev) => ({
          total: prev.total + 1,
          passed: prev.passed + (rating >= 2 ? 1 : 0),
          relearn: prev.relearn + (rating === 1 ? 1 : 0),
        }));
      }

      if (nextMatched.size >= totalPairs) {
        const finalMs =
          startTimestampRef.current !== null
            ? Math.max(100, Date.now() - startTimestampRef.current)
            : elapsedMs;
        setElapsedMs(finalMs);
        setRunning(false);
        setFinished(true);

        const prevBest = readBestMs(deckId, pairCount);
        if (prevBest === null || finalMs < prevBest) {
          saveBestMs(deckId, pairCount, finalMs);
          setBestMs(finalMs);
          setIsNewRecord(true);
        }
      }
    } else {
      setMistakes((m) => m + 1);
      mistakesByCardRef.current[firstTile.cardId] =
        (mistakesByCardRef.current[firstTile.cardId] ?? 0) + 1;
      mistakesByCardRef.current[tile.cardId] =
        (mistakesByCardRef.current[tile.cardId] ?? 0) + 1;
      setMismatchIds([firstTile.id, tile.id]);
      setSelectedId(null);
      mismatchTimerRef.current = window.setTimeout(() => {
        setMismatchIds([]);
        mismatchTimerRef.current = null;
      }, 380);
    }
  };

  if (cards.length < 2) {
    return (
      <div className="sf-empty-state">
        <h2 className="sf-empty-state__title">Cần tối thiểu 2 thẻ để Ghép thẻ tốc độ</h2>
        <p className="sf-empty-state__desc">
          {cards.length === 0
            ? 'Hãy thêm từ vựng vào bộ thẻ để thử thách phản xạ ghép cặp từ và nghĩa.'
            : 'Bộ thẻ này hiện chỉ có 1 thẻ. Bạn có thể học ngay với Flashcard hoặc Gõ đáp án.'}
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

  return (
    <>
      <div className="sf-match-hud">
        <div className="sf-status-line__group">
          <div className="sf-match-timer" aria-live="off" aria-label={`Thời gian: ${formatSeconds(elapsedMs)}`}>
            <Timer size={20} strokeWidth={2} color="var(--accent-text)" aria-hidden="true" />
            <span>{formatSeconds(elapsedMs)}</span>
          </div>

          <span className="sf-status-line" style={{ minHeight: 'auto' }}>
            <span>
              <strong className="sf-status-line__strong">{matchedPairIds.size}</strong>/
              {totalPairs} cặp
              {bestMs !== null ? ` · Kỷ lục ${formatSeconds(bestMs)}` : ''}
              {!syncFsrs ? ' · Chế độ tự do (không lưu FSRS)' : ''}
            </span>
          </span>
        </div>

        <div className="sf-toolbar-group">
          {availablePairCounts.length > 1 && (
            <div className="sf-segmented" role="group" aria-label="Số cặp thẻ mỗi vòng">
              {availablePairCounts.map((count) => (
                <button
                  key={count}
                  type="button"
                  className="sf-segmented__btn"
                  aria-pressed={pairCount === count}
                  onClick={() => startNewGame(count)}
                >
                  {count} cặp
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            className="sf-btn sf-btn--secondary sf-btn--sm"
            onClick={() => startNewGame(pairCount)}
          >
            <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />
            <span>Chơi lại</span>
          </button>
        </div>
      </div>

      {finished ? (
        <div className="sf-summary-card" role="status" aria-live="polite">
          <CheckCircle2 size={46} strokeWidth={1.75} color="var(--green-text)" aria-hidden="true" />
          <div>
            <span className="sf-summary-score">{formatSeconds(elapsedMs)}</span>
            <h2 className="t-title-2" style={{ margin: '6px 0' }}>
              {isNewRecord
                ? 'Kỷ lục cá nhân mới!'
                : 'Hoàn thành vòng Ghép thẻ tốc độ'}
            </h2>
            <p className="sf-empty-state__desc">
              Bạn đã ghép sạch {totalPairs} cặp từ và nghĩa
              {mistakes === 0
                ? ' không sai nhịp nào.'
                : ` với ${mistakes} lần ghép nhầm.`}
            </p>
          </div>

          {fsrsSyncedStats.total > 0 ? (
            <div className="sf-fsrs-summary-line sf-fsrs-summary-line--positive">
              <Brain size={15} strokeWidth={2} aria-hidden="true" />
              <span>
                Đã đồng bộ FSRS cho {fsrsSyncedStats.total} từ · {fsrsSyncedStats.passed} đạt ·{' '}
                {fsrsSyncedStats.relearn} đưa về ôn lại
              </span>
            </div>
          ) : (
            <div className="sf-fsrs-summary-line">
              <span>Chế độ tự do (không lưu lịch FSRS)</span>
            </div>
          )}

          <div className="sf-summary-grid">
            <div className="sf-summary-stat">
              <span className="sf-summary-stat__val">{formatSeconds(elapsedMs)}</span>
              <span className="sf-summary-stat__label">Thời gian lượt này</span>
            </div>
            <div className="sf-summary-stat">
              <span className="sf-summary-stat__val">
                {bestMs !== null ? formatSeconds(bestMs) : '—'}
              </span>
              <span className="sf-summary-stat__label">Kỷ lục ({pairCount} cặp)</span>
            </div>
            <div className="sf-summary-stat">
              <span className="sf-summary-stat__val">{mistakes}</span>
              <span className="sf-summary-stat__label">Lần ghép nhầm</span>
            </div>
          </div>

          <div className="sf-actions-row">
            <button
              type="button"
              className="sf-btn sf-btn--primary"
              onClick={() => startNewGame(pairCount)}
            >
              <RotateCcw size={17} strokeWidth={2} aria-hidden="true" />
              <span>Chơi vòng mới ngay</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {!running && (
            <p className="t-footnote t-secondary" style={{ margin: 0, textAlign: 'center' }}>
              Chạm vào 1 thẻ thuật ngữ và 1 thẻ nghĩa tương ứng để ghép cặp. Ưu tiên các từ cần ôn theo FSRS.
            </p>
          )}
          <div className="sf-match-grid" role="group" aria-label="Bảng ghép thẻ từ vựng">
            {tiles.map((tile) => {
              const isMatched = matchedPairIds.has(tile.pairId);
              const isSelected = selectedId === tile.id;
              const isMismatch = mismatchIds.includes(tile.id);

              return (
                <button
                  key={tile.id}
                  type="button"
                  disabled={isMatched}
                  aria-pressed={isSelected}
                  aria-hidden={isMatched}
                  tabIndex={isMatched ? -1 : 0}
                  className={[
                    'sf-match-tile',
                    isSelected ? 'sf-match-tile--selected' : '',
                    isMismatch ? 'sf-match-tile--mismatch' : '',
                    isMatched ? 'sf-match-tile--matched' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => handleTileClick(tile)}
                >
                  <span className="sf-match-tile__kind">
                    {tile.side === 'term' ? 'Thuật ngữ' : 'Nghĩa'}
                  </span>
                  <span className="sf-match-tile__text">{tile.text}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </>
  );
};
