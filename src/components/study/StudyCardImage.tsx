import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import './study-modes.css';

export interface StudyCardImageProps {
  src?: string;
  alt: string;
  className?: string;
}

/**
 * Resilient card illustration renderer that gracefully degrades to an Apple HIG
 * opaque placeholder pill instead of a raw broken browser image icon.
 */
export const StudyCardImage: React.FC<StudyCardImageProps> = ({
  src,
  alt,
  className = '',
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [src]);

  if (!src) return null;

  if (failedSrc === src) {
    return (
      <div
        className={['sf-img-fallback', className].filter(Boolean).join(' ')}
        role="img"
        aria-label={`Không tải được ảnh: ${alt}`}
      >
        <ImageOff size={18} strokeWidth={1.9} aria-hidden="true" />
        <span>Không tải được ảnh minh họa</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={['sf-flashcard__image', className].filter(Boolean).join(' ')}
      onError={() => setFailedSrc(src)}
    />
  );
};
