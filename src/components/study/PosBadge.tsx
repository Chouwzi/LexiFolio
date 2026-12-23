import React from 'react';
import { ChevronDown, Layers, Sparkles } from 'lucide-react';
import { POS_META, type PosCategory, type PosSource } from '../../types/vocab';
import './study-modes.css';

export interface PosBadgeProps {
  pos: PosCategory;
  posSource?: PosSource;
  size?: 'sm' | 'md';
  compact?: boolean;
  onClick?: () => void;
  title?: string;
  className?: string;
}

export const PosBadge: React.FC<PosBadgeProps> = ({
  pos,
  posSource,
  size = 'md',
  compact = false,
  onClick,
  title,
  className = '',
}) => {
  const meta = POS_META[pos] ?? POS_META.other;
  const displayLabel = compact ? meta.shortLabelVi : meta.labelVi;
  const sourceNote =
    posSource === 'auto'
      ? 'Tự động nhận diện từ loại'
      : posSource === 'manual'
        ? 'Từ loại do bạn chọn'
        : undefined;

  const computedTitle =
    title ??
    [
      `${meta.labelVi} (${meta.labelEn} · ${meta.abbr})`,
      sourceNote,
      onClick ? 'Nhấn để đổi từ loại' : undefined,
    ]
      .filter(Boolean)
      .join(' — ');

  const classes = [
    'sf-pos-badge',
    `sf-pos-badge--${size}`,
    `sf-pos-tone--${meta.tone}`,
    onClick ? 'sf-pos-badge--interactive' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      {meta.isPhrase ? (
        <Layers className="sf-pos-badge__icon" size={size === 'sm' ? 11 : 12} strokeWidth={2} aria-hidden="true" />
      ) : (
        <span className="sf-pos-badge__dot" aria-hidden="true" />
      )}
      <span className="sf-pos-badge__label">{displayLabel}</span>
      {posSource === 'auto' && size === 'md' && (
        <Sparkles
          className="sf-pos-badge__auto"
          size={11}
          strokeWidth={2}
          aria-hidden="true"
        />
      )}
      {onClick && (
        <ChevronDown
          className="sf-pos-badge__chevron"
          size={12}
          strokeWidth={2}
          aria-hidden="true"
        />
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={classes}
        onClick={onClick}
        title={computedTitle}
        aria-label={`Từ loại: ${meta.labelVi}${posSource === 'auto' ? ' (tự động nhận diện)' : ''}. Nhấn để chỉnh sửa`}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      className={classes}
      title={computedTitle}
      aria-label={`Từ loại: ${meta.labelVi}${posSource === 'auto' ? ' (tự động nhận diện)' : ''}`}
    >
      {content}
    </span>
  );
};
