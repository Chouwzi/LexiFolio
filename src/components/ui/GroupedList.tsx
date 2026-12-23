import React from 'react';
import { ChevronRight } from 'lucide-react';

export interface GroupedSectionProps {
  title?: string;
  footer?: string;
  children: React.ReactNode;
  className?: string;
}

export function GroupedSection({ title, footer, children, className = '' }: GroupedSectionProps) {
  return (
    <section className={['grouped-section', className].filter(Boolean).join(' ')}>
      {title ? <h2 className="grouped-section__header">{title}</h2> : null}
      <div className="grouped-list">{children}</div>
      {footer ? <p className="grouped-section__footer">{footer}</p> : null}
    </section>
  );
}

export interface GroupedRowProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
  showChevron?: boolean;
  className?: string;
}

export function GroupedRow({
  title,
  subtitle,
  leading,
  trailing,
  onClick,
  showChevron = false,
  className = '',
}: GroupedRowProps) {
  const content = (
    <>
      {leading ? <div style={{ flexShrink: 0 }}>{leading}</div> : null}
      <div className="grouped-row__main">
        <div className="grouped-row__title">{title}</div>
        {subtitle ? <div className="grouped-row__subtitle">{subtitle}</div> : null}
      </div>
      {trailing || showChevron ? (
        <div className="grouped-row__trailing">
          {trailing}
          {showChevron ? (
            <ChevronRight size={18} strokeWidth={1.75} className="t-secondary" aria-hidden="true" />
          ) : null}
        </div>
      ) : null}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={['grouped-row', className].filter(Boolean).join(' ')}
        onClick={onClick}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={['grouped-row', className].filter(Boolean).join(' ')}>
      {content}
    </div>
  );
}
