import React, { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  calculateRetrievability,
  LEECH_LAPSE_THRESHOLD,
  previewSchedule,
} from '../../engine/fsrs';
import { RATING_META, type Rating, type VocabCard } from '../../types/vocab';
import './study-modes.css';

export interface FsrsRatingBarProps {
  card: VocabCard;
  desiredRetention: number;
  onRate: (rating: Rating) => void;
  disabled?: boolean;
  now?: number;
}

const RATINGS: Rating[] = [1, 2, 3, 4];

export const FsrsRatingBar: React.FC<FsrsRatingBarProps> = ({
  card,
  desiredRetention,
  onRate,
  disabled = false,
  now,
}) => {
  const anchorNow = useMemo(() => now ?? Date.now(), [now, card.id, card.fsrs.reps]);

  const preview = useMemo(
    () => previewSchedule(card, anchorNow, desiredRetention),
    [card, anchorNow, desiredRetention],
  );

  const retrievability = useMemo(
    () => calculateRetrievability(card, anchorNow),
    [card, anchorNow],
  );

  const isNew = card.fsrs.state === 'new' || card.fsrs.reps === 0;
  const isLeech = card.fsrs.lapses >= LEECH_LAPSE_THRESHOLD;
  const retrievabilityPct = Math.round(retrievability * 100);

  return (
    <div className="sf-fsrs-bar" role="region" aria-label="Đánh giá mức độ ghi nhớ FSRS">
      <div className="sf-fsrs-bar__meta">
        <div className="sf-status-line__group">
          <span>
            {isNew
              ? 'Thẻ mới · Chọn mức độ nhớ'
              : `Độ nhớ ${retrievabilityPct}% · Độ bền ${card.fsrs.stability.toFixed(1)} ngày`}
          </span>
          {isLeech && (
            <span
              className="sf-stat-pill sf-stat-pill--learning"
              title="Thẻ này đã bị quên nhiều lần — hãy thêm ví dụ hoặc hình ảnh minh họa"
            >
              <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
              <span>Hay quên ({card.fsrs.lapses} lần)</span>
            </span>
          )}
        </div>
        <span className="sf-fsrs-bar__kbd-hint">Phím tắt 1–4</span>
      </div>

      <div className="sf-fsrs-grid">
        {RATINGS.map((rating) => {
          const meta = RATING_META[rating];
          const option = preview[rating];
          return (
            <button
              key={rating}
              type="button"
              disabled={disabled}
              className={`sf-fsrs-btn sf-fsrs-btn--${rating}`}
              onClick={() => onRate(rating)}
              title={meta.descriptionVi}
              aria-label={`${meta.labelVi} — ôn lại sau ${option.intervalLabelVi}, phím ${meta.shortcut}`}
            >
              <span className="sf-fsrs-btn__top">
                <kbd className="sf-kbd" aria-hidden="true">
                  {meta.shortcut}
                </kbd>
                <span className="sf-fsrs-btn__label">{meta.labelVi}</span>
              </span>
              <span className="sf-fsrs-btn__interval">{option.intervalLabelVi}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
