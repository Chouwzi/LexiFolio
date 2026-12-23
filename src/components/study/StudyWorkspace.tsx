import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ClipboardCheck,
  Headphones,
  Layers,
  LayoutGrid,
  PenLine,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { stopSpeaking } from '../../engine/ipaAudio';
import {
  STUDY_MODE_META,
  type Accent,
  type Deck,
  type FsrsCardState,
  type Rating,
  type StudyModeId,
  type UserSettings,
  type VocabCard,
} from '../../types/vocab';
import { DictationMode } from './DictationMode';
import { FlashcardMode, type StudyProgressInfo } from './FlashcardMode';
import { LearnMode } from './LearnMode';
import { MatchMode } from './MatchMode';
import { MultipleChoiceMode } from './MultipleChoiceMode';
import { TestMode } from './TestMode';
import { WriteMode } from './WriteMode';
import './study-modes.css';

export interface StudyWorkspaceProps {
  deck: Deck;
  deckSubtitle?: string;
  cards: VocabCard[];
  initialMode: StudyModeId;
  initialPracticeAhead?: boolean;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onRecordReview: (
    cardId: string,
    rating: Rating,
    mode: StudyModeId,
    responseMs: number,
  ) => FsrsCardState | void;
  onToggleStar: (cardId: string) => void;
  onExit: () => void;
}

const MODE_ORDER: StudyModeId[] = [
  'fsrs',
  'flashcards',
  'learn',
  'write',
  'choice',
  'test',
  'match',
  'dictation',
];

const MODE_ICON: Record<StudyModeId, React.ReactNode> = {
  fsrs: <Brain size={15} strokeWidth={2} aria-hidden="true" />,
  flashcards: <Layers size={15} strokeWidth={2} aria-hidden="true" />,
  learn: <Sparkles size={15} strokeWidth={2} aria-hidden="true" />,
  write: <PenLine size={15} strokeWidth={2} aria-hidden="true" />,
  choice: <CheckSquare size={15} strokeWidth={2} aria-hidden="true" />,
  test: <ClipboardCheck size={15} strokeWidth={2} aria-hidden="true" />,
  match: <LayoutGrid size={15} strokeWidth={2} aria-hidden="true" />,
  dictation: <Headphones size={15} strokeWidth={2} aria-hidden="true" />,
};

interface ShortcutEntry {
  keys: string;
  desc: string;
}

interface OptionToggleEntry {
  id: string;
  label: string;
  sub?: string;
  checked: boolean;
  onToggle: () => void;
}

function getShortcutsForMode(mode: StudyModeId): ShortcutEntry[] {
  switch (mode) {
    case 'fsrs':
      return [
        { keys: 'Space', desc: 'Lật mặt thẻ / Hiện đáp án' },
        { keys: '1 – 4', desc: 'Đánh giá FSRS (Quên / Khó / Tốt / Dễ)' },
        { keys: 'A', desc: 'Nghe phát âm theo giọng đang chọn' },
        { keys: 'S', desc: 'Gắn hoặc bỏ gắn sao thẻ hiện tại' },
      ];
    case 'flashcards':
      return [
        { keys: 'Space', desc: 'Lật mặt trước / mặt sau' },
        { keys: '← / →', desc: 'Chuyển thẻ trước / thẻ tiếp theo' },
        { keys: 'A', desc: 'Nghe phát âm UK hoặc US' },
        { keys: 'S', desc: 'Gắn hoặc bỏ gắn sao thẻ' },
      ];
    case 'learn':
      return [
        { keys: 'A – D / 1 – 4', desc: 'Chọn đáp án ở chặng Nhận diện' },
        { keys: 'Enter', desc: 'Kiểm tra đáp án gõ / Sang câu tiếp' },
      ];
    case 'choice':
      return [
        { keys: 'A – D / 1 – 4', desc: 'Chọn nhanh 1 trong 4 đáp án' },
        { keys: 'Enter / Space', desc: 'Chuyển sang câu tiếp theo' },
      ];
    case 'write':
    case 'dictation':
      return [{ keys: 'Enter', desc: 'Kiểm tra đáp án / Chuyển câu tiếp' }];
    case 'test':
      return [{ keys: 'Tab', desc: 'Di chuyển nhanh giữa các câu hỏi' }];
    case 'match':
      return [{ keys: 'Click / Chạm', desc: 'Chọn 1 thuật ngữ và 1 nghĩa tương ứng' }];
  }
}

export const StudyWorkspace: React.FC<StudyWorkspaceProps> = ({
  deck,
  deckSubtitle,
  cards,
  initialMode,
  initialPracticeAhead = false,
  settings,
  onUpdateSettings,
  onRecordReview,
  onToggleStar,
  onExit,
}) => {
  const [activeMode, setActiveMode] = useState<StudyModeId>(initialMode);
  const [progress, setProgress] = useState<StudyProgressInfo>({
    completed: 0,
    total: Math.max(1, cards.length),
  });
  const [openMenu, setOpenMenu] = useState<'modes' | 'options' | null>(null);

  // Unified FSRS linkage toggle shared across all practice & test modes (default ON)
  const [syncFsrs, setSyncFsrs] = useState(true);

  // Secondary mode preferences folded cleanly into the HUD "Tùy chọn" popover
  const [flashcardShuffled, setFlashcardShuffled] = useState(false);
  const [flashcardFrontSide, setFlashcardFrontSide] = useState<'term' | 'definition'>('term');
  const [flashcardStarredOnly, setFlashcardStarredOnly] = useState(false);

  const [writeDirection, setWriteDirection] = useState<'meaning-to-term' | 'term-to-meaning'>(
    'meaning-to-term',
  );
  const [writeShuffled, setWriteShuffled] = useState(false);

  const [choiceShuffled, setChoiceShuffled] = useState(false);

  const [dictationShuffled, setDictationShuffled] = useState(false);
  const [dictationMeaningCue, setDictationMeaningCue] = useState(false);

  const hudRef = useRef<HTMLElement | null>(null);
  const flushPendingRef = useRef<(() => void) | null>(null);

  const registerFlush = useCallback((fn: (() => void) | null) => {
    flushPendingRef.current = fn;
  }, []);

  useEffect(() => {
    setActiveMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  // Close open HUD popover on Escape or outside click
  useEffect(() => {
    if (!openMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (hudRef.current && !hudRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [openMenu]);

  const handleModeSwitch = useCallback((mode: StudyModeId) => {
    flushPendingRef.current?.();
    stopSpeaking();
    setActiveMode(mode);
    setOpenMenu(null);
  }, []);

  const handleAccentChange = useCallback(
    (nextAccent: Accent) => {
      if (nextAccent !== settings.defaultAccent) {
        onUpdateSettings({ defaultAccent: nextAccent });
      }
    },
    [onUpdateSettings, settings.defaultAccent],
  );

  const handleExit = useCallback(() => {
    flushPendingRef.current?.();
    stopSpeaking();
    onExit();
  }, [onExit]);

  const starredCount = useMemo(
    () => cards.filter((c) => c.starred).length,
    [cards],
  );

  // Build context-specific options for the unified "Tùy chọn" popover (stays open while toggling)
  const modeToggles: OptionToggleEntry[] = useMemo(() => {
    const fsrsSyncToggle: OptionToggleEntry = {
      id: 'unified-fsrs-sync',
      label: 'Đồng bộ lịch ôn FSRS',
      sub: 'Tự động cập nhật lịch lặp lại từ kết quả luyện tập & kiểm tra',
      checked: syncFsrs,
      onToggle: () => setSyncFsrs((v) => !v),
    };

    if (activeMode === 'fsrs' || activeMode === 'flashcards') {
      const list: OptionToggleEntry[] = [];
      if (activeMode === 'flashcards') {
        list.push(fsrsSyncToggle);
      }
      list.push(
        {
          id: 'fc-shuffle',
          label: 'Xáo trộn thứ tự thẻ',
          checked: flashcardShuffled,
          onToggle: () => setFlashcardShuffled((v) => !v),
        },
        {
          id: 'fc-front',
          label: 'Hiện nghĩa trước',
          sub: 'Lật từ nghĩa tiếng Việt sang từ tiếng Anh',
          checked: flashcardFrontSide === 'definition',
          onToggle: () =>
            setFlashcardFrontSide((v) => (v === 'term' ? 'definition' : 'term')),
        },
        {
          id: 'fc-starred',
          label: `Chỉ thẻ gắn sao (${starredCount})`,
          checked: flashcardStarredOnly,
          onToggle: () => setFlashcardStarredOnly((v) => !v),
        },
        {
          id: 'fc-autoplay',
          label: 'Tự động phát âm',
          checked: settings.autoPlayAudio,
          onToggle: () =>
            onUpdateSettings({ autoPlayAudio: !settings.autoPlayAudio }),
        },
      );
      return list;
    }

    if (activeMode === 'write') {
      return [
        fsrsSyncToggle,
        {
          id: 'wr-dir',
          label: 'Từ tiếng Anh → Gõ nghĩa',
          sub: 'Mặc định: nhìn nghĩa tiếng Việt, gõ từ tiếng Anh',
          checked: writeDirection === 'term-to-meaning',
          onToggle: () =>
            setWriteDirection((d) =>
              d === 'meaning-to-term' ? 'term-to-meaning' : 'meaning-to-term',
            ),
        },
        {
          id: 'wr-shuffle',
          label: 'Xáo trộn ngẫu nhiên',
          sub: 'Tắt để ưu tiên các thẻ cần ôn theo FSRS',
          checked: writeShuffled,
          onToggle: () => setWriteShuffled((v) => !v),
        },
        {
          id: 'wr-autoplay',
          label: 'Tự động phát âm',
          checked: settings.autoPlayAudio,
          onToggle: () =>
            onUpdateSettings({ autoPlayAudio: !settings.autoPlayAudio }),
        },
      ];
    }

    if (activeMode === 'choice') {
      return [
        fsrsSyncToggle,
        {
          id: 'ch-shuffle',
          label: 'Xáo trộn ngẫu nhiên',
          sub: 'Tắt để ưu tiên các thẻ cần ôn theo FSRS',
          checked: choiceShuffled,
          onToggle: () => setChoiceShuffled((v) => !v),
        },
        {
          id: 'ch-autoplay',
          label: 'Tự động phát âm',
          checked: settings.autoPlayAudio,
          onToggle: () =>
            onUpdateSettings({ autoPlayAudio: !settings.autoPlayAudio }),
        },
      ];
    }

    if (activeMode === 'dictation') {
      return [
        fsrsSyncToggle,
        {
          id: 'di-cue',
          label: 'Hiện gợi ý nghĩa tiếng Việt',
          checked: dictationMeaningCue,
          onToggle: () => setDictationMeaningCue((v) => !v),
        },
        {
          id: 'di-shuffle',
          label: 'Xáo trộn ngẫu nhiên',
          sub: 'Tắt để ưu tiên các thẻ cần ôn theo FSRS',
          checked: dictationShuffled,
          onToggle: () => setDictationShuffled((v) => !v),
        },
      ];
    }

    if (activeMode === 'learn') {
      return [
        fsrsSyncToggle,
        {
          id: 'ln-autoplay',
          label: 'Tự động phát âm',
          checked: settings.autoPlayAudio,
          onToggle: () =>
            onUpdateSettings({ autoPlayAudio: !settings.autoPlayAudio }),
        },
      ];
    }

    if (activeMode === 'match') {
      return [fsrsSyncToggle];
    }

    return [
      fsrsSyncToggle,
      {
        id: 'pos-badge',
        label: 'Hiển thị nhãn từ loại',
        checked: settings.showPosBadge,
        onToggle: () =>
          onUpdateSettings({ showPosBadge: !settings.showPosBadge }),
      },
    ];
  }, [
    activeMode,
    choiceShuffled,
    dictationMeaningCue,
    dictationShuffled,
    flashcardFrontSide,
    flashcardShuffled,
    flashcardStarredOnly,
    onUpdateSettings,
    settings.autoPlayAudio,
    settings.showPosBadge,
    starredCount,
    syncFsrs,
    writeDirection,
    writeShuffled,
  ]);

  const hasActiveFilterBadge =
    (!syncFsrs && activeMode !== 'fsrs') ||
    ((activeMode === 'fsrs' || activeMode === 'flashcards') &&
      (flashcardStarredOnly || flashcardShuffled || flashcardFrontSide === 'definition')) ||
    (activeMode === 'dictation' && dictationMeaningCue);

  const progressPct =
    progress.total > 0
      ? Math.min(100, Math.max(0, (progress.completed / progress.total) * 100))
      : 0;

  const accent = settings.defaultAccent;
  const shortcuts = getShortcutsForMode(activeMode);
  const isWideStage = activeMode === 'match' || activeMode === 'test';
  const activeModeMeta = STUDY_MODE_META[activeMode];

  const hudSubText = [deckSubtitle, progress.label].filter(Boolean).join(' · ');

  return (
    <div className="sf-workspace">
      {/* Floating Functional Layer — Single-Row Liquid Glass HUD */}
      <header className="sf-hud" ref={hudRef}>
        <div className="sf-hud__inner">
          {/* Leading: Back + Deck Context */}
          <div className="sf-hud__left">
            <button
              type="button"
              className="sf-btn sf-btn--plain-accent sf-btn--sm"
              onClick={handleExit}
              aria-label="Quay lại chi tiết bộ thẻ"
            >
              <ChevronLeft size={19} strokeWidth={2.2} aria-hidden="true" />
              <span className="sf-hud-back__text">Quay lại</span>
            </button>

            <div className="sf-hud__deck-meta">
              <span className="sf-hud__deck-title" title={deck.title}>
                {deck.title}
              </span>
              {hudSubText && (
                <span className="sf-hud__deck-sub" title={hudSubText}>
                  {hudSubText}
                </span>
              )}
            </div>
          </div>

          {/* Center: Apple HIG Mode Pop-Up Switcher */}
          <div className="sf-hud__center">
            <button
              type="button"
              className="sf-mode-popup-btn"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'modes'}
              aria-label={`Đang học chế độ ${activeModeMeta.labelVi}. Nhấn để đổi chế độ học`}
              onClick={() =>
                setOpenMenu((prev) => (prev === 'modes' ? null : 'modes'))
              }
            >
              {MODE_ICON[activeMode]}
              <span className="sf-mode-popup-btn__label">
                {activeModeMeta.labelVi}
              </span>
              <ChevronDown size={15} strokeWidth={2.2} aria-hidden="true" />
            </button>

            {openMenu === 'modes' && (
              <div
                className="sf-mode-menu"
                role="menu"
                aria-label="Chọn 1 trong 8 chế độ học"
              >
                {MODE_ORDER.map((modeId) => {
                  const meta = STUDY_MODE_META[modeId];
                  const isActive = activeMode === modeId;
                  return (
                    <button
                      key={modeId}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isActive}
                      className="sf-mode-menu__item"
                      onClick={() => handleModeSwitch(modeId)}
                    >
                      <span className="sf-mode-menu__icon">{MODE_ICON[modeId]}</span>
                      <span className="sf-mode-menu__text">
                        <span className="sf-mode-menu__title">{meta.labelVi}</span>
                        <span className="sf-mode-menu__desc">{meta.descriptionVi}</span>
                      </span>
                      {isActive && (
                        <Check
                          size={16}
                          strokeWidth={2.4}
                          className="sf-mode-menu__check"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Trailing: Single Unified "Tùy chọn" Popover (Mode Options + Shortcuts) */}
          <div className="sf-hud__right">
            <button
              type="button"
              className="sf-options-btn"
              aria-haspopup="dialog"
              aria-expanded={openMenu === 'options'}
              aria-label="Tùy chọn chế độ học và phím tắt"
              title="Tùy chọn & Phím tắt"
              onClick={() =>
                setOpenMenu((prev) => (prev === 'options' ? null : 'options'))
              }
            >
              <SlidersHorizontal size={17} strokeWidth={2} aria-hidden="true" />
              <span className="sf-options-btn__label">Tùy chọn</span>
              {hasActiveFilterBadge && (
                <span className="sf-options-btn__badge" aria-hidden="true" />
              )}
            </button>

            {openMenu === 'options' && (
              <div
                className="sf-popover"
                role="dialog"
                aria-label={`Tùy chọn cho ${activeModeMeta.labelVi}`}
              >
                <div className="sf-popover__header">
                  <h2 className="sf-popover__title">
                    Tùy chọn · {activeModeMeta.shortLabelVi}
                  </h2>
                  <button
                    type="button"
                    className="sf-icon-btn"
                    aria-label="Đóng bảng tùy chọn"
                    onClick={() => setOpenMenu(null)}
                  >
                    <X size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>

                {modeToggles.length > 0 && (
                  <div className="sf-popover__toggles">
                    {modeToggles.map((item) => (
                      <div key={item.id} className="sf-popover__toggle-row">
                        <div className="sf-popover__toggle-info">
                          <span className="sf-popover__toggle-label">
                            {item.label}
                          </span>
                          {item.sub && (
                            <span className="sf-popover__toggle-sub">
                              {item.sub}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          role="switch"
                          className="sf-switch"
                          aria-checked={item.checked}
                          aria-label={item.label}
                          onClick={item.onToggle}
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div className="sf-popover__divider" />

                <span className="sf-popover__section-label">Phím tắt</span>
                <ul className="sf-shortcut-list">
                  {shortcuts.map((sc) => (
                    <li key={sc.keys} className="sf-shortcut-row">
                      <span>{sc.desc}</span>
                      <kbd className="sf-kbd">{sc.keys}</kbd>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Determinate Session Progress Bar */}
        <div
          className="sf-hud__progress-track"
          role="progressbar"
          aria-label="Tiến độ phiên học"
          aria-valuenow={Math.round(progressPct)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="sf-hud__progress-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Main Content Stage (Opaque Content Layer) */}
      <main
        className={['sf-stage', isWideStage ? 'sf-stage--wide' : '']
          .filter(Boolean)
          .join(' ')}
      >
        {(activeMode === 'fsrs' || activeMode === 'flashcards') && (
          <FlashcardMode
            key={activeMode}
            cards={cards}
            isFsrsMode={activeMode === 'fsrs'}
            initialPracticeAhead={initialPracticeAhead && activeMode === 'fsrs'}
            syncFsrs={syncFsrs}
            shuffled={flashcardShuffled}
            frontSide={flashcardFrontSide}
            starredOnly={flashcardStarredOnly}
            onClearStarredOnly={() => setFlashcardStarredOnly(false)}
            accent={accent}
            settings={settings}
            onChangeAccent={handleAccentChange}
            onUpdateSettings={onUpdateSettings}
            onRecordReview={onRecordReview}
            onToggleStar={onToggleStar}
            onSwitchMode={handleModeSwitch}
            onProgressChange={setProgress}
          />
        )}

        {activeMode === 'learn' && (
          <LearnMode
            cards={cards}
            accent={accent}
            settings={settings}
            syncFsrs={syncFsrs}
            onChangeAccent={handleAccentChange}
            onRecordReview={onRecordReview}
            onSwitchMode={handleModeSwitch}
            onProgressChange={setProgress}
          />
        )}

        {activeMode === 'write' && (
          <WriteMode
            cards={cards}
            accent={accent}
            settings={settings}
            direction={writeDirection}
            shuffled={writeShuffled}
            syncFsrs={syncFsrs}
            onChangeAccent={handleAccentChange}
            onRecordReview={onRecordReview}
            onToggleStar={onToggleStar}
            onProgressChange={setProgress}
            registerFlush={registerFlush}
          />
        )}

        {activeMode === 'choice' && (
          <MultipleChoiceMode
            cards={cards}
            accent={accent}
            settings={settings}
            shuffled={choiceShuffled}
            syncFsrs={syncFsrs}
            onChangeAccent={handleAccentChange}
            onRecordReview={onRecordReview}
            onSwitchMode={handleModeSwitch}
            onProgressChange={setProgress}
          />
        )}

        {activeMode === 'test' && (
          <TestMode
            cards={cards}
            accent={accent}
            settings={settings}
            syncFsrs={syncFsrs}
            onChangeAccent={handleAccentChange}
            onRecordReview={onRecordReview}
            onProgressChange={setProgress}
          />
        )}

        {activeMode === 'match' && (
          <MatchMode
            deckId={deck.id}
            cards={cards}
            syncFsrs={syncFsrs}
            onRecordReview={onRecordReview}
            onSwitchMode={handleModeSwitch}
            onProgressChange={setProgress}
          />
        )}

        {activeMode === 'dictation' && (
          <DictationMode
            cards={cards}
            accent={accent}
            settings={settings}
            shuffled={dictationShuffled}
            showMeaningCue={dictationMeaningCue}
            syncFsrs={syncFsrs}
            onChangeAccent={handleAccentChange}
            onRecordReview={onRecordReview}
            onProgressChange={setProgress}
            registerFlush={registerFlush}
          />
        )}
      </main>
    </div>
  );
};
