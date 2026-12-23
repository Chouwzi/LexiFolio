import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { speakTerm, stopSpeaking } from '../../engine/ipaAudio';
import type { Accent } from '../../types/vocab';
import './study-modes.css';

export interface AudioIpaBarProps {
  term: string;
  ipaUk?: string;
  ipaUs?: string;
  audioUkUrl?: string;
  audioUsUrl?: string;
  accent: Accent;
  onChangeAccent?: (accent: Accent) => void;
  speechRate?: number;
  compact?: boolean;
  showSlowButton?: boolean;
  showShortcutHint?: boolean;
  hideAccentToggle?: boolean;
  stopPropagation?: boolean;
  className?: string;
}

export const AudioIpaBar: React.FC<AudioIpaBarProps> = ({
  term,
  ipaUk,
  ipaUs,
  audioUkUrl,
  audioUsUrl,
  accent,
  onChangeAccent,
  speechRate = 1.0,
  compact = false,
  showSlowButton = false,
  showShortcutHint = false,
  hideAccentToggle = false,
  stopPropagation = true,
  className = '',
}) => {
  const [localAccent, setLocalAccent] = useState<Accent>(accent);
  const [speakingKind, setSpeakingKind] = useState<'normal' | 'slow' | null>(null);
  const [unavailableMsg, setUnavailableMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    setLocalAccent(accent);
  }, [accent]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const activeAccent: Accent = onChangeAccent ? accent : localAccent;
  const activeIpa =
    activeAccent === 'uk' ? ipaUk || ipaUs || '' : ipaUs || ipaUk || '';

  const handlePlay = useCallback(
    async (targetAccent: Accent, slow: boolean) => {
      const rate = slow ? 0.75 : speechRate;
      const audioUrl = targetAccent === 'uk' ? audioUkUrl : audioUsUrl;
      setUnavailableMsg(null);
      setSpeakingKind(slow ? 'slow' : 'normal');

      const result = await speakTerm(term, targetAccent, {
        audioUrl: slow ? undefined : audioUrl,
        rate,
        onStart: () => {
          if (mountedRef.current) {
            setSpeakingKind(slow ? 'slow' : 'normal');
          }
        },
        onEnd: () => {
          if (mountedRef.current) {
            setSpeakingKind(null);
          }
        },
      });

      if (!mountedRef.current) return;
      setSpeakingKind(null);
      if (result.used === 'unavailable') {
        setUnavailableMsg('Trình duyệt không hỗ trợ đọc âm thanh');
      }
    },
    [audioUkUrl, audioUsUrl, speechRate, term],
  );

  const handleSwitchAccent = (next: Accent, e: React.MouseEvent) => {
    if (stopPropagation) e.stopPropagation();
    if (onChangeAccent) {
      onChangeAccent(next);
    } else {
      setLocalAccent(next);
    }
    void handlePlay(next, false);
  };

  const handlePlayClick = (slow: boolean, e: React.MouseEvent) => {
    if (stopPropagation) e.stopPropagation();
    if (speakingKind === (slow ? 'slow' : 'normal')) {
      stopSpeaking();
      setSpeakingKind(null);
      return;
    }
    void handlePlay(activeAccent, slow);
  };

  const accentNameVi = activeAccent === 'uk' ? 'Anh–Anh' : 'Anh–Mỹ';

  return (
    <div
      className={['sf-audio-bar', compact ? 'sf-audio-bar--compact' : '', className]
        .filter(Boolean)
        .join(' ')}
      onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
      role="group"
      aria-label={`Phát âm và phiên âm IPA cho ${term}`}
    >
      {!hideAccentToggle && (
        <div className="sf-segmented" role="group" aria-label="Chọn giọng phát âm">
          <button
            type="button"
            className="sf-segmented__btn"
            aria-pressed={activeAccent === 'uk'}
            aria-label="Giọng Anh–Anh (UK)"
            title="Nghe giọng Anh–Anh (en-GB)"
            onClick={(e) => handleSwitchAccent('uk', e)}
          >
            UK
          </button>
          <button
            type="button"
            className="sf-segmented__btn"
            aria-pressed={activeAccent === 'us'}
            aria-label="Giọng Anh–Mỹ (US)"
            title="Nghe giọng Anh–Mỹ (en-US)"
            onClick={(e) => handleSwitchAccent('us', e)}
          >
            US
          </button>
        </div>
      )}

      <div className="sf-audio-bar__ipa-group">
        {activeIpa ? (
          <span
            className="sf-audio-bar__ipa"
            title={`Phiên âm IPA ${accentNameVi}: ${activeIpa}`}
          >
            {activeIpa}
          </span>
        ) : (
          <span className="sf-audio-bar__ipa sf-audio-bar__ipa--empty">
            Chưa có IPA
          </span>
        )}
      </div>

      <div className="sf-audio-bar__controls">
        <button
          type="button"
          className={[
            'sf-audio-play',
            speakingKind === 'normal' ? 'sf-audio-play--speaking' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          onClick={(e) => handlePlayClick(false, e)}
          aria-label={`Nghe phát âm ${accentNameVi} cho từ ${term}`}
          title={`Nghe ${accentNameVi} (phím A)`}
        >
          {speakingKind === 'normal' ? (
            <span className="sf-wave" aria-hidden="true">
              <span className="sf-wave__bar" />
              <span className="sf-wave__bar" />
              <span className="sf-wave__bar" />
            </span>
          ) : (
            <Volume2 size={compact ? 15 : 17} strokeWidth={2} aria-hidden="true" />
          )}
          {!compact && <span>Nghe</span>}
          {!compact && showShortcutHint && (
            <kbd className="sf-kbd" aria-hidden="true">
              A
            </kbd>
          )}
        </button>

        {showSlowButton && (
          <button
            type="button"
            className={[
              'sf-audio-play',
              'sf-audio-play--slow',
              speakingKind === 'slow' ? 'sf-audio-play--speaking' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onClick={(e) => handlePlayClick(true, e)}
            aria-label={`Nghe chậm 0.75 lần giọng ${accentNameVi} cho từ ${term}`}
            title="Nghe chậm 0.75×"
          >
            {speakingKind === 'slow' ? (
              <span className="sf-wave" aria-hidden="true">
                <span className="sf-wave__bar" />
                <span className="sf-wave__bar" />
                <span className="sf-wave__bar" />
              </span>
            ) : (
              <span>0.75×</span>
            )}
          </button>
        )}
      </div>

      {unavailableMsg && (
        <span className="sf-audio-bar__error" role="status">
          {unavailableMsg}
        </span>
      )}
    </div>
  );
};
