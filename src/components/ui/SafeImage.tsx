import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';

export interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  compact?: boolean;
}

export function SafeImage({
  src,
  alt,
  className = '',
  style,
  compact = false,
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={`Không tải được ảnh: ${alt}`}
        title={`Không tải được ảnh: ${alt}`}
        className={['safe-img-fallback', compact ? 'safe-img-fallback--compact' : '', className]
          .filter(Boolean)
          .join(' ')}
        style={style}
      >
        <ImageOff size={compact ? 16 : 18} strokeWidth={1.75} aria-hidden="true" />
        {!compact ? <span className="safe-img-fallback__label">Lỗi ảnh</span> : null}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={style}
      onError={() => setFailed(true)}
    />
  );
}
