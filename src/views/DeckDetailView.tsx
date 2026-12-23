import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckSquare,
  ChevronRight,
  ClipboardCheck,
  Edit3,
  FilePlus2,
  FolderPlus,
  Grid2x2,
  Headphones,
  ImagePlus,
  Keyboard,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  POS_CATEGORIES,
  POS_META,
  STUDY_MODE_META,
  type Accent,
  type Deck,
  type IpaSource,
  type PosCategory,
  type PosConfidence,
  type PosSource,
  type StudyModeId,
  type UserSettings,
  type VocabCard,
} from '../types/vocab';
import { calculateRetrievability, formatIntervalVi, MASTERED_STABILITY_DAYS } from '../engine/fsrs';
import {
  enrichCardsBatch,
  getInstantEnrichment,
  lookupWordEnrichment,
} from '../engine/ipaAudio';
import { AudioIpaBar, PosBadge } from '../components/study';
import {
  ActionMenu,
  Button,
  EmptyState,
  SafeImage,
  SegmentedControl,
  Sheet,
} from '../components/ui';

export interface CardDraftPayload {
  term: string;
  definition: string;
  ipaUk: string;
  ipaUs: string;
  audioUkUrl?: string;
  audioUsUrl?: string;
  ipaSource: IpaSource;
  pos: PosCategory;
  posConfidence: PosConfidence;
  posSource: PosSource;
  example?: string;
  note?: string;
  imageDataUrl?: string;
}

export interface SubDeckItemSummary {
  deck: Deck;
  total: number;
  due: number;
  mastered: number;
  learning: number;
}

export interface DeckDetailViewProps {
  deck: Deck;
  parentDeck: Deck | null;
  isRootDeck: boolean;
  childDecks: SubDeckItemSummary[];
  cards: VocabCard[];
  settings: UserSettings;
  now: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onStartStudy: (mode: StudyModeId, filterStarredOnly?: boolean) => void;
  onOpenDeck: (deckId: string) => void;
  onStartSubDeckStudy: (deckId: string, mode: StudyModeId) => void;
  onCreateSubDeck: (input: {
    title: string;
    description: string;
    tags: string[];
  }) => Promise<void>;
  onAddCard: (draft: CardDraftPayload) => Promise<void>;
  onUpdateCard: (cardId: string, patch: Partial<VocabCard>) => Promise<void>;
  onBatchUpdateCards: (updatedCards: VocabCard[]) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
  onToggleStar: (cardId: string) => void;
  onGoToImport: () => void;
  onCompressImage: (file: File | Blob) => Promise<string>;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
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

const MODE_ICONS: Record<
  StudyModeId,
  React.ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }>
> = {
  fsrs: Sparkles,
  flashcards: Layers,
  learn: Zap,
  write: Keyboard,
  choice: CheckSquare,
  test: ClipboardCheck,
  match: Grid2x2,
  dictation: Headphones,
};

const ACCENT_OPTIONS: { value: Accent; label: string }[] = [
  { value: 'uk', label: 'UK · Anh–Anh' },
  { value: 'us', label: 'US · Anh–Mỹ' },
];

const PAGE_SIZE = 50;

export function DeckDetailView({
  deck,
  parentDeck,
  isRootDeck,
  childDecks,
  cards,
  settings,
  now,
  onUpdateSettings,
  onStartStudy,
  onOpenDeck,
  onStartSubDeckStudy,
  onCreateSubDeck,
  onAddCard,
  onUpdateCard,
  onBatchUpdateCards,
  onDeleteCard,
  onToggleStar,
  onGoToImport,
  onCompressImage,
  onNotify,
}: DeckDetailViewProps) {
  const [query, setQuery] = useState('');
  const [posFilter, setPosFilter] = useState<PosCategory | 'all'>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [starredOnly, setStarredOnly] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState<number>(PAGE_SIZE);

  // Reset filters & pagination cleanly when switching between decks/sub-decks
  useEffect(() => {
    setQuery('');
    setPosFilter('all');
    setGroupFilter('all');
    setStarredOnly(false);
    setVisibleLimit(PAGE_SIZE);
  }, [deck.id]);

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [query, posFilter, groupFilter, starredOnly]);

  // Create Sub-deck Sheet state
  const [subDeckOpen, setSubDeckOpen] = useState(false);
  const [subDeckTitle, setSubDeckTitle] = useState('');
  const [subDeckDesc, setSubDeckDesc] = useState('');
  const [creatingSubDeck, setCreatingSubDeck] = useState(false);

  const childDeckTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of childDecks) {
      map.set(item.deck.id, item.deck.title);
    }
    return map;
  }, [childDecks]);

  // Batch IPA enricher state
  const [enriching, setEnriching] = useState(false);
  const [enrichProgress, setEnrichProgress] = useState({ done: 0, total: 0 });

  // Card editor sheet state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<VocabCard | null>(null);
  const [term, setTerm] = useState('');
  const [definition, setDefinition] = useState('');
  const [pos, setPos] = useState<PosCategory>('noun');
  const [posSource, setPosSource] = useState<PosSource>('auto');
  const [posConfidence, setPosConfidence] = useState<PosConfidence>('medium');
  const [ipaUk, setIpaUk] = useState('');
  const [ipaUs, setIpaUs] = useState('');
  const [audioUkUrl, setAudioUkUrl] = useState<string | undefined>(undefined);
  const [audioUsUrl, setAudioUsUrl] = useState<string | undefined>(undefined);
  const [ipaSource, setIpaSource] = useState<IpaSource>('estimated');
  const [example, setExample] = useState('');
  const [note, setNote] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VocabCard | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const stats = useMemo(() => {
    const due = cards.filter((c) => c.fsrs.state === 'new' || c.fsrs.due <= now).length;
    const mastered = cards.filter(
      (c) => c.fsrs.state === 'review' && c.fsrs.stability >= MASTERED_STABILITY_DAYS,
    ).length;
    const starred = cards.filter((c) => c.starred).length;
    return { due, mastered, starred };
  }, [cards, now]);

  const posCounts = useMemo(() => {
    const map = new Map<PosCategory, number>();
    for (const c of cards) {
      map.set(c.pos, (map.get(c.pos) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter((card) => {
      if (starredOnly && !card.starred) return false;
      if (groupFilter !== 'all' && card.deckId !== groupFilter) return false;
      if (posFilter !== 'all' && card.pos !== posFilter) return false;
      if (!q) return true;
      return (
        card.term.toLowerCase().includes(q) ||
        card.definition.toLowerCase().includes(q) ||
        card.ipaUk.toLowerCase().includes(q) ||
        card.ipaUs.toLowerCase().includes(q) ||
        (card.example?.toLowerCase().includes(q) ?? false) ||
        (card.note?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [cards, query, posFilter, groupFilter, starredOnly]);

  const displayedCards = useMemo(
    () => filteredCards.slice(0, visibleLimit),
    [filteredCards, visibleLimit],
  );
  const remainingCardsCount = Math.max(0, filteredCards.length - displayedCards.length);

  const openNewCardSheet = () => {
    setEditingCard(null);
    setTerm('');
    setDefinition('');
    setPos('noun');
    setPosSource('auto');
    setPosConfidence('medium');
    setIpaUk('');
    setIpaUs('');
    setAudioUkUrl(undefined);
    setAudioUsUrl(undefined);
    setIpaSource('estimated');
    setExample('');
    setNote('');
    setImageDataUrl(undefined);
    setImageUrlInput('');
    setEditorOpen(true);
  };

  const openEditCardSheet = (card: VocabCard) => {
    setEditingCard(card);
    setTerm(card.term);
    setDefinition(card.definition);
    setPos(card.pos);
    setPosSource(card.posSource);
    setPosConfidence(card.posConfidence);
    setIpaUk(card.ipaUk);
    setIpaUs(card.ipaUs);
    setAudioUkUrl(card.audioUkUrl);
    setAudioUsUrl(card.audioUsUrl);
    setIpaSource(card.ipaSource);
    setExample(card.example ?? '');
    setNote(card.note ?? '');
    setImageDataUrl(card.imageDataUrl);
    setImageUrlInput(card.imageDataUrl?.startsWith('http') ? card.imageDataUrl : '');
    setEditorOpen(true);
  };

  const handleTermBlurOrInstant = (rawTerm: string, rawDef: string) => {
    if (!rawTerm.trim()) return;
    const instant = getInstantEnrichment(rawTerm, rawDef);
    if (!ipaUk.trim() || ipaSource !== 'manual') {
      setIpaUk(instant.ipaUk);
      setIpaUs(instant.ipaUs);
      setIpaSource(instant.ipaSource);
    }
    if (posSource !== 'manual') {
      setPos(instant.pos);
      setPosConfidence(instant.posConfidence);
    }
    if (!example.trim() && instant.example) {
      setExample(instant.example);
    }
  };

  const handleLookupOnline = async () => {
    if (!term.trim()) return;
    setLookingUp(true);
    try {
      const enriched = await lookupWordEnrichment(term, definition);
      setTerm(enriched.term);
      setIpaUk(enriched.ipaUk);
      setIpaUs(enriched.ipaUs);
      setAudioUkUrl(enriched.audioUkUrl);
      setAudioUsUrl(enriched.audioUsUrl);
      setIpaSource(enriched.ipaSource);
      if (posSource !== 'manual') {
        setPos(enriched.pos);
        setPosConfidence(enriched.posConfidence);
      }
      if (!example.trim() && enriched.example) {
        setExample(enriched.example);
      }
      onNotify(
        enriched.ipaSource === 'dictionary'
          ? 'Đã cập nhật phiên âm IPA chuẩn từ điển UK/US.'
          : 'Đã cập nhật phiên âm IPA UK/US từ kho ngoại tuyến.',
        'success',
      );
    } finally {
      setLookingUp(false);
    }
  };

  const handleAttachFile = async (file: File | Blob) => {
    if (file.type && !file.type.startsWith('image/')) {
      onNotify('Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WebP, SVG).', 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      onNotify('Ảnh vượt quá giới hạn 10 MB. Vui lòng chọn ảnh nhẹ hơn.', 'error');
      return;
    }
    try {
      const dataUrl = await onCompressImage(file);
      setImageDataUrl(dataUrl);
      setImageUrlInput('');
    } catch {
      onNotify('Không thể xử lý tệp ảnh này. Vui lòng thử ảnh PNG hoặc JPEG.', 'error');
    }
  };

  const handleSheetPaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          await handleAttachFile(blob);
          onNotify('Đã dán ảnh minh họa từ bộ nhớ tạm.', 'success');
          return;
        }
      }
    }
  };

  const handleApplyImageUrl = () => {
    const clean = imageUrlInput.trim();
    if (!clean) return;
    if (!/^https?:\/\/|^data:image\//i.test(clean)) {
      onNotify('Vui lòng nhập đường dẫn ảnh bắt đầu bằng https://', 'error');
      return;
    }
    setImageDataUrl(clean);
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTerm = term.trim();
    const cleanDef = definition.trim();
    if (!cleanTerm || !cleanDef) return;

    const fallback = getInstantEnrichment(cleanTerm, cleanDef);
    const payload: CardDraftPayload = {
      term: fallback.term || cleanTerm,
      definition: cleanDef,
      ipaUk: ipaUk.trim() || fallback.ipaUk,
      ipaUs: ipaUs.trim() || fallback.ipaUs,
      audioUkUrl,
      audioUsUrl,
      ipaSource: ipaUk.trim() || ipaUs.trim() ? ipaSource : fallback.ipaSource,
      pos,
      posConfidence: posSource === 'manual' ? 'high' : posConfidence,
      posSource,
      example: example.trim() || undefined,
      note: note.trim() || undefined,
      imageDataUrl,
    };

    setSaving(true);
    try {
      if (editingCard) {
        await onUpdateCard(editingCard.id, {
          ...payload,
          updatedAt: Date.now(),
        });
      } else {
        await onAddCard(payload);
      }
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleBatchEnrichDeck = async () => {
    if (cards.length === 0 || enriching) return;
    setEnriching(true);
    setEnrichProgress({ done: 0, total: cards.length });
    try {
      const updated = await enrichCardsBatch(cards, {
        concurrency: 4,
        onProgress: (done, total) => setEnrichProgress({ done, total }),
      });
      await onBatchUpdateCards(updated);
      onNotify(`Đã cập nhật phiên âm IPA UK/US và từ loại cho ${updated.length} thẻ.`, 'success');
    } finally {
      setEnriching(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await onDeleteCard(deleteTarget.id);
    setDeleteTarget(null);
  };

  const handleSubmitSubDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = subDeckTitle.trim();
    if (!clean) return;
    setCreatingSubDeck(true);
    try {
      await onCreateSubDeck({
        title: clean,
        description: subDeckDesc.trim(),
        tags: [...deck.tags.slice(0, 2)],
      });
      setSubDeckTitle('');
      setSubDeckDesc('');
      setSubDeckOpen(false);
    } finally {
      setCreatingSubDeck(false);
    }
  };

  return (
    <div>
      {/* Deck Banner & Compact 8-Mode Launcher */}
      <section className="deck-banner" aria-label="Thông tin và chế độ học của bộ thẻ">
        <div className="deck-banner__top">
          <div style={{ minWidth: 0, flex: '1 1 280px' }}>
            {parentDeck ? (
              <button
                type="button"
                className="deck-parent-kicker"
                onClick={() => onOpenDeck(parentDeck.id)}
              >
                <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
                <span>{parentDeck.title}</span>
              </button>
            ) : null}
            <h1 className="t-title-1">{deck.title}</h1>
            {deck.description ? (
              <p className="t-subhead t-secondary" style={{ marginTop: 4 }}>
                {deck.description}
              </p>
            ) : null}
            <div className="deck-card__meta-line" style={{ marginTop: 8 }}>
              <span>{cards.length} thẻ</span>
              {childDecks.length > 0 ? <span> · {childDecks.length} nhóm chủ đề</span> : null}
              {cards.length === 0 ? (
                <span> · Chưa có thẻ</span>
              ) : (
                <>
                  {stats.due > 0 ? (
                    <span className="meta-accent"> · {stats.due} cần ôn</span>
                  ) : (
                    <span className="meta-green"> · Đã xong hôm nay</span>
                  )}
                  <span> · {stats.mastered} thành thạo</span>
                  {stats.starred > 0 ? (
                    <span className="meta-orange"> · {stats.starred} gắn sao</span>
                  ) : null}
                </>
              )}
            </div>
          </div>

          <div className="deck-banner__controls">
            <SegmentedControl
              ariaLabel="Chọn giọng phát âm UK hoặc US"
              options={ACCENT_OPTIONS}
              value={settings.defaultAccent}
              onChange={(defaultAccent) => onUpdateSettings({ defaultAccent })}
            />
            <Button variant="tinted" size="sm" onClick={openNewCardSheet}>
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              <span>Thêm thẻ</span>
            </Button>
            <ActionMenu
              ariaLabel="Thao tác thêm cho bộ thẻ"
              triggerVariant="neutral"
              items={[
                ...(isRootDeck
                  ? [
                      {
                        id: 'add-subdeck',
                        label: 'Thêm bộ thẻ con',
                        icon: <FolderPlus size={16} strokeWidth={1.75} />,
                        onSelect: () => {
                          setSubDeckTitle('');
                          setSubDeckDesc('');
                          setSubDeckOpen(true);
                        },
                      },
                    ]
                  : []),
                {
                  id: 'bulk-import',
                  label: 'Nhập hàng loạt từ Quizlet / Excel',
                  icon: <FilePlus2 size={16} strokeWidth={1.75} />,
                  onSelect: onGoToImport,
                },
                {
                  id: 'enrich-ipa',
                  label: enriching
                    ? `Đang tra IPA (${enrichProgress.done}/${enrichProgress.total})…`
                    : 'Tra lại IPA chuẩn UK/US',
                  icon: <RefreshCw size={16} strokeWidth={1.75} />,
                  onSelect: handleBatchEnrichDeck,
                  disabled: enriching || cards.length === 0,
                },
              ]}
            />
          </div>
        </div>

        {enriching ? (
          <div className="import-progress-wrap stack-2" style={{ marginTop: 12, marginBottom: 0 }} role="status" aria-live="polite">
            <span className="t-footnote t-secondary t-num">
              Đang cập nhật IPA chuẩn UK/US ({enrichProgress.done}/{enrichProgress.total})…
            </span>
            <div
              className="progress-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={Math.max(1, enrichProgress.total)}
              aria-valuenow={enrichProgress.done}
            >
              <div
                className="progress-fill--learning"
                style={{
                  width: `${Math.round(
                    (enrichProgress.done / Math.max(1, enrichProgress.total)) * 100,
                  )}%`,
                }}
              />
            </div>
          </div>
        ) : null}

        {/* Compact 8 Study Modes Launcher */}
        <div className="mode-launcher-compact" role="group" aria-label="8 chế độ học tập">
          {MODE_ORDER.map((modeId) => {
            const meta = STUDY_MODE_META[modeId];
            const Icon = MODE_ICONS[modeId];
            const isFeatured = modeId === 'fsrs';
            return (
              <button
                key={modeId}
                type="button"
                className={['mode-tile', isFeatured ? 'mode-tile--featured' : '']
                  .filter(Boolean)
                  .join(' ')}
                disabled={cards.length === 0}
                title={`${meta.labelVi} — ${meta.descriptionVi}`}
                onClick={() => onStartStudy(modeId, starredOnly)}
              >
                <span className="mode-tile__head">
                  <Icon size={16} strokeWidth={1.9} aria-hidden />
                  <span className="mode-tile__label">
                    {isFeatured ? 'Ôn FSRS' : meta.shortLabelVi}
                  </span>
                </span>
                {isFeatured && cards.length > 0 ? (
                  <span className="mode-tile__meta">
                    {stats.due > 0 ? `${stats.due} cần ôn` : 'Ôn thêm'}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      {/* Thematic Sub-decks section for Parent / Root Decks */}
      {isRootDeck ? (
        <section className="subdecks-section" aria-label="Các nhóm từ vựng">
          <div className="subdecks-section__header">
            <div>
              <h2 className="t-title-3">
                Các nhóm từ vựng{' '}
                {childDecks.length > 0 ? (
                  <span className="t-secondary t-num">({childDecks.length})</span>
                ) : null}
              </h2>
              <p className="t-footnote t-secondary">
                {childDecks.length > 0
                  ? 'Học riêng từng nhóm chủ đề hoặc dùng 8 chế độ phía trên để ôn tổng hợp toàn bộ.'
                  : 'Tạo bộ thẻ con để chia giáo trình thành các nhóm chủ đề dễ ôn luyện.'}
              </p>
            </div>
            <Button
              variant="tinted"
              size="sm"
              onClick={() => {
                setSubDeckTitle('');
                setSubDeckDesc('');
                setSubDeckOpen(true);
              }}
            >
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              <span>Thêm bộ thẻ con</span>
            </Button>
          </div>

          {childDecks.length > 0 ? (
            <div className="subdecks-section__list">
              {childDecks.map((child) => {
                const masteredPct =
                  child.total > 0 ? Math.round((child.mastered / child.total) * 100) : 0;
                const learningPct =
                  child.total > 0 ? Math.round((child.learning / child.total) * 100) : 0;

                return (
                  <div key={child.deck.id} className="subdeck-row">
                    <button
                      type="button"
                      className="subdeck-row__main"
                      onClick={() => onOpenDeck(child.deck.id)}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div className="subdeck-row__title">{child.deck.title}</div>
                        <div className="subdeck-row__meta">
                          {child.total} thẻ
                          {child.total === 0 ? (
                            ' · Chưa có thẻ'
                          ) : child.due > 0 ? (
                            <span className="meta-accent"> · {child.due} cần ôn</span>
                          ) : (
                            <span className="meta-green"> · Đã xong</span>
                          )}
                          {child.mastered > 0 ? ` · ${child.mastered} thành thạo` : ''}
                        </div>
                      </div>

                      <div className="subdeck-row__progress" aria-hidden="true">
                        <div className="progress-track" style={{ height: 5 }}>
                          <div
                            className="progress-fill--mastered"
                            style={{ width: `${masteredPct}%` }}
                          />
                          <div
                            className="progress-fill--learning"
                            style={{ width: `${learningPct}%` }}
                          />
                        </div>
                      </div>
                    </button>

                    <div className="subdeck-row__actions">
                      <button
                        type="button"
                        className="mode-chip mode-chip--primary"
                        disabled={child.total === 0}
                        aria-label={`Ôn FSRS ${child.deck.title}`}
                        onClick={() => onStartSubDeckStudy(child.deck.id, 'fsrs')}
                      >
                        <Sparkles size={13} strokeWidth={1.9} aria-hidden="true" />
                        <span>Ôn</span>
                      </button>
                      <Button
                        variant="plain"
                        iconOnly
                        size="sm"
                        aria-label={`Mở ${child.deck.title}`}
                        onClick={() => onOpenDeck(child.deck.id)}
                      >
                        <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Single Unified Search, Group, POS & Starred Filter Bar */}
      <div className="filter-bar">
        <div className="search-field filter-bar__search">
          <Search size={17} strokeWidth={1.75} className="search-field__icon" aria-hidden="true" />
          <input
            type="search"
            className="field search-field__input"
            placeholder="Tìm từ, nghĩa, IPA hoặc ví dụ..."
            aria-label="Tìm kiếm thẻ trong bộ thẻ"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query ? (
            <button
              type="button"
              className="search-field__clear"
              aria-label="Xóa tìm kiếm"
              onClick={() => setQuery('')}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {childDecks.length > 0 ? (
          <select
            className="field-select filter-bar__pos"
            aria-label="Lọc theo nhóm chủ đề"
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
          >
            <option value="all">Tất cả nhóm ({cards.length})</option>
            {childDecks.map((child) => (
              <option key={child.deck.id} value={child.deck.id}>
                {child.deck.title} ({child.total})
              </option>
            ))}
          </select>
        ) : null}

        {posCounts.length > 1 ? (
          <select
            className="field-select filter-bar__pos"
            aria-label="Lọc theo từ loại"
            value={posFilter}
            onChange={(e) => setPosFilter(e.target.value as PosCategory | 'all')}
          >
            <option value="all">Tất cả từ loại ({cards.length})</option>
            {posCounts.map(([category, count]) => (
              <option key={category} value={category}>
                {POS_META[category]?.labelVi ?? category} ({count})
              </option>
            ))}
          </select>
        ) : null}

        <button
          type="button"
          className="filter-pill"
          aria-pressed={starredOnly}
          onClick={() => setStarredOnly((v) => !v)}
        >
          <Star size={14} strokeWidth={1.9} fill={starredOnly ? 'currentColor' : 'none'} aria-hidden="true" />
          <span>Gắn sao ({stats.starred})</span>
        </button>
      </div>

      {/* Card List */}
      {filteredCards.length === 0 ? (
        <EmptyState
          icon={<Layers size={25} strokeWidth={1.75} />}
          title={cards.length === 0 ? 'Bộ thẻ chưa có từ vựng nào' : 'Không có thẻ khớp bộ lọc'}
          description={
            cards.length === 0
              ? 'Thêm từng thẻ hoặc dán danh sách từ vựng kiểu Quizlet để tự động nhận diện từ loại và phiên âm UK/US.'
              : 'Thử xóa bộ lọc nhóm chủ đề, từ loại, bỏ lọc gắn sao hoặc đổi từ khóa tìm kiếm.'
          }
          action={
            cards.length === 0 ? (
              <div className="row-wrap">
                <Button variant="prominent" onClick={onGoToImport}>
                  <FilePlus2 size={17} strokeWidth={1.75} aria-hidden="true" />
                  <span>Nhập hàng loạt</span>
                </Button>
                <Button variant="tinted" onClick={openNewCardSheet}>
                  <Plus size={17} strokeWidth={1.75} aria-hidden="true" />
                  <span>Thêm thẻ thủ công</span>
                </Button>
              </div>
            ) : (
              <Button
                variant="tinted"
                onClick={() => {
                  setQuery('');
                  setGroupFilter('all');
                  setPosFilter('all');
                  setStarredOnly(false);
                }}
              >
                Hiển thị tất cả thẻ
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="term-list">
            {displayedCards.map((card) => {
            const r = calculateRetrievability(card, now);
            const isDue = card.fsrs.state !== 'new' && card.fsrs.due <= now;
            const statusText =
              card.fsrs.state === 'new'
                ? 'Thẻ mới'
                : isDue
                  ? `Cần ôn ngay · Nhớ ${Math.round(r * 100)}%`
                  : `Nhớ ${Math.round(r * 100)}% · Ôn sau ${formatIntervalVi(
                      Math.max(1, (card.fsrs.due - now) / 60_000),
                    )}`;
            const statusTone =
              card.fsrs.state === 'new'
                ? 'neutral'
                : isDue
                  ? 'orange'
                  : card.fsrs.stability >= MASTERED_STABILITY_DAYS
                    ? 'green'
                    : 'accent';

            return (
              <article key={card.id} className="term-card">
                <div className="term-card__left">
                  <div className="term-card__word-row">
                    <span className="term-card__word">{card.term}</span>
                    {settings.showPosBadge ? (
                      <PosBadge pos={card.pos} posSource={card.posSource} size="sm" />
                    ) : null}
                  </div>
                  <AudioIpaBar
                    term={card.term}
                    ipaUk={card.ipaUk}
                    ipaUs={card.ipaUs}
                    audioUkUrl={card.audioUkUrl}
                    audioUsUrl={card.audioUsUrl}
                    accent={settings.defaultAccent}
                    onChangeAccent={(defaultAccent: Accent) => onUpdateSettings({ defaultAccent })}
                    speechRate={settings.speechRate}
                    compact
                    hideAccentToggle
                  />
                </div>

                <div className="term-card__right">
                  {card.imageDataUrl ? (
                    <SafeImage
                      src={card.imageDataUrl}
                      alt={`Minh họa cho ${card.term}`}
                      className="term-card__thumb"
                    />
                  ) : null}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="term-card__meaning">{card.definition}</div>
                    {card.example ? (
                      <div className="term-card__example">“{card.example}”</div>
                    ) : null}
                    {card.note ? (
                      <div className="t-footnote t-secondary" style={{ marginTop: 4 }}>
                        Ghi chú: {card.note}
                      </div>
                    ) : null}
                    <div
                      className={[
                        'term-status-inline',
                        statusTone !== 'neutral' ? `term-status-inline--${statusTone}` : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      <span
                        className={[
                          'status-dot',
                          statusTone !== 'neutral' ? `status-dot--${statusTone}` : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        aria-hidden="true"
                      />
                      <span>{statusText}</span>
                      {card.deckId !== deck.id && childDeckTitleById.has(card.deckId) ? (
                        <span className="term-unit-tag">
                          · {childDeckTitleById.get(card.deckId)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="term-card__actions">
                  <Button
                    variant="plain"
                    iconOnly
                    size="sm"
                    aria-label={card.starred ? `Bỏ gắn sao ${card.term}` : `Gắn sao ${card.term}`}
                    aria-pressed={card.starred}
                    onClick={() => onToggleStar(card.id)}
                  >
                    <Star
                      size={17}
                      strokeWidth={1.75}
                      fill={card.starred ? 'currentColor' : 'none'}
                      style={{ color: card.starred ? 'var(--orange-text)' : 'var(--label-2)' }}
                      aria-hidden="true"
                    />
                  </Button>
                  <Button
                    variant="plain"
                    iconOnly
                    size="sm"
                    aria-label={`Chỉnh sửa thẻ ${card.term}`}
                    onClick={() => openEditCardSheet(card)}
                  >
                    <Edit3 size={16} strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                  <Button
                    variant="plain"
                    iconOnly
                    size="sm"
                    aria-label={`Xóa thẻ ${card.term}`}
                    onClick={() => setDeleteTarget(card)}
                  >
                    <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                </div>
              </article>
            );
            })}
          </div>
          {remainingCardsCount > 0 ? (
            <div className="term-list-more">
              <Button
                variant="tinted"
                onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
              >
                Xem thêm {Math.min(PAGE_SIZE, remainingCardsCount)} thẻ (còn{' '}
                {remainingCardsCount} thẻ)
              </Button>
            </div>
          ) : null}
        </>
      )}

      {/* Inline Add / Edit Card Sheet */}
      <Sheet
        open={editorOpen}
        wide
        title={editingCard ? `Chỉnh sửa thẻ: ${editingCard.term}` : 'Thêm thẻ từ vựng mới'}
        onClose={() => setEditorOpen(false)}
        footer={
          <>
            <Button variant="neutral" onClick={() => setEditorOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="prominent"
              type="submit"
              form="card-editor-form"
              disabled={!term.trim() || !definition.trim() || saving}
            >
              {editingCard ? 'Lưu thay đổi' : 'Thêm vào bộ thẻ'}
            </Button>
          </>
        }
      >
        <form
          id="card-editor-form"
          className="stack-4"
          onSubmit={handleSaveCard}
          onPaste={handleSheetPaste}
        >
          <div className="import-config-grid">
            <div>
              <label htmlFor="card-term-input" className="field-label">
                Từ hoặc cụm từ tiếng Anh
              </label>
              <input
                id="card-term-input"
                type="text"
                className="field"
                placeholder="Ví dụ: resilient, put off, climate change..."
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                onBlur={() => handleTermBlurOrInstant(term, definition)}
                required
                autoFocus
              />
            </div>

            <div>
              <label htmlFor="card-def-input" className="field-label">
                Nghĩa tiếng Việt
              </label>
              <input
                id="card-def-input"
                type="text"
                className="field"
                placeholder="Ví dụ: kiên cường, dễ phục hồi"
                value={definition}
                onChange={(e) => setDefinition(e.target.value)}
                onBlur={() => handleTermBlurOrInstant(term, definition)}
                required
              />
            </div>
          </div>

          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 220px' }}>
              <label htmlFor="card-pos-select" className="field-label">
                Từ loại / Loại cụm từ (tự động nhận diện — có thể chỉnh)
              </label>
              <select
                id="card-pos-select"
                className="field-select"
                value={pos}
                onChange={(e) => {
                  setPos(e.target.value as PosCategory);
                  setPosSource('manual');
                }}
              >
                {POS_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {POS_META[cat].labelVi} ({POS_META[cat].labelEn})
                  </option>
                ))}
              </select>
            </div>

            <div style={{ paddingTop: 22 }}>
              <Button
                variant="tinted"
                size="sm"
                disabled={!term.trim() || lookingUp}
                onClick={handleLookupOnline}
              >
                <Wand2 size={15} strokeWidth={1.85} aria-hidden="true" />
                <span>{lookingUp ? 'Đang tra…' : 'Tra IPA UK/US & Từ loại'}</span>
              </Button>
            </div>
          </div>

          <div className="import-config-grid">
            <div>
              <label htmlFor="card-ipa-uk" className="field-label">
                Phiên âm IPA Anh–Anh (UK)
              </label>
              <input
                id="card-ipa-uk"
                type="text"
                className="field t-mono"
                placeholder="/rɪˈzɪl.jənt/"
                value={ipaUk}
                onChange={(e) => {
                  setIpaUk(e.target.value);
                  setIpaSource('manual');
                }}
              />
            </div>
            <div>
              <label htmlFor="card-ipa-us" className="field-label">
                Phiên âm IPA Anh–Mỹ (US)
              </label>
              <input
                id="card-ipa-us"
                type="text"
                className="field t-mono"
                placeholder="/rɪˈzɪl.jənt/"
                value={ipaUs}
                onChange={(e) => {
                  setIpaUs(e.target.value);
                  setIpaSource('manual');
                }}
              />
            </div>
          </div>

          {term.trim() ? (
            <AudioIpaBar
              term={term.trim()}
              ipaUk={ipaUk}
              ipaUs={ipaUs}
              audioUkUrl={audioUkUrl}
              audioUsUrl={audioUsUrl}
              accent={settings.defaultAccent}
              onChangeAccent={(defaultAccent: Accent) => onUpdateSettings({ defaultAccent })}
              speechRate={settings.speechRate}
            />
          ) : null}

          <div>
            <label htmlFor="card-example-input" className="field-label">
              Câu ví dụ (khuyên dùng để nhớ theo ngữ cảnh)
            </label>
            <input
              id="card-example-input"
              type="text"
              className="field"
              placeholder="Ví dụ: Local ecosystems proved remarkably resilient after the storm."
              value={example}
              onChange={(e) => setExample(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="card-note-input" className="field-label">
              Ghi chú gợi nhớ / Mẹo ghi nhớ
            </label>
            <input
              id="card-note-input"
              type="text"
              className="field"
              placeholder="Liên tưởng hình ảnh, từ đồng nghĩa hoặc bẫy dễ nhầm..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {/* Image Attachment Zone (File / Clipboard Paste / Drag-Drop / URL) */}
          <div>
            <span className="field-label">
              Ảnh minh họa (Dual Coding — chọn tệp, kéo thả, dán Ctrl+V hoặc dán URL)
            </span>
            <div
              className={['image-dropzone', dragOver ? 'image-dropzone--active' : '']
                .filter(Boolean)
                .join(' ')}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={async (e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) {
                  await handleAttachFile(file);
                }
              }}
            >
              {imageDataUrl ? (
                <SafeImage
                  src={imageDataUrl}
                  alt="Xem trước ảnh minh họa"
                  className="image-dropzone__thumb"
                />
              ) : (
                <div
                  className="empty-state__icon"
                  style={{ width: 48, height: 48, flexShrink: 0 }}
                  aria-hidden="true"
                >
                  <ImagePlus size={20} strokeWidth={1.75} />
                </div>
              )}

              <div className="stack-2" style={{ flex: 1, minWidth: 0 }}>
                <div className="row-wrap">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="visually-hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) await handleAttachFile(f);
                      e.target.value = '';
                    }}
                  />
                  <Button
                    variant="tinted"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>Chọn ảnh</span>
                  </Button>
                  {imageDataUrl ? (
                    <Button
                      variant="destructive-tinted"
                      size="sm"
                      onClick={() => {
                        setImageDataUrl(undefined);
                        setImageUrlInput('');
                      }}
                    >
                      Gỡ ảnh
                    </Button>
                  ) : null}
                  <span className="t-caption t-secondary">hoặc dán Ctrl+V / kéo ảnh vào đây</span>
                </div>

                <div className="row-wrap">
                  <input
                    type="url"
                    className="field"
                    style={{ minHeight: 38, flex: '1 1 200px' }}
                    placeholder="Hoặc dán URL ảnh https://..."
                    aria-label="Đường dẫn URL hình ảnh"
                    value={imageUrlInput}
                    onChange={(e) => setImageUrlInput(e.target.value)}
                  />
                  <Button
                    variant="neutral"
                    size="sm"
                    disabled={!imageUrlInput.trim()}
                    onClick={handleApplyImageUrl}
                  >
                    Áp dụng URL
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </form>
      </Sheet>

      {/* Create Sub-deck Sheet */}
      <Sheet
        open={subDeckOpen}
        title={`Thêm bộ thẻ con trong “${deck.title}”`}
        onClose={() => setSubDeckOpen(false)}
        footer={
          <>
            <Button variant="neutral" onClick={() => setSubDeckOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="prominent"
              type="submit"
              form="subdeck-create-form"
              disabled={!subDeckTitle.trim() || creatingSubDeck}
            >
              Tạo bộ thẻ con
            </Button>
          </>
        }
      >
        <form id="subdeck-create-form" className="stack-4" onSubmit={handleSubmitSubDeck}>
          <div>
            <label htmlFor="subdeck-title-input" className="field-label">
              Tên nhóm chủ đề / bộ thẻ con
            </label>
            <input
              id="subdeck-title-input"
              type="text"
              className="field"
              placeholder="Ví dụ: Hợp đồng & Thương mại hoặc Nhân sự"
              value={subDeckTitle}
              onChange={(e) => setSubDeckTitle(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="subdeck-desc-input" className="field-label">
              Mô tả ngắn (không bắt buộc)
            </label>
            <input
              id="subdeck-desc-input"
              type="text"
              className="field"
              placeholder="Chủ đề hoặc ghi chú cho nhóm từ vựng này..."
              value={subDeckDesc}
              onChange={(e) => setSubDeckDesc(e.target.value)}
            />
          </div>
        </form>
      </Sheet>

      {/* Confirm Delete Card Sheet */}
      <Sheet
        open={Boolean(deleteTarget)}
        title="Xóa thẻ từ vựng này?"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button variant="neutral" onClick={() => setDeleteTarget(null)}>
              Hủy
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete}>
              Xóa thẻ
            </Button>
          </>
        }
      >
        <p className="t-body">
          Thẻ <strong>{deleteTarget?.term}</strong> ({deleteTarget?.definition}) cùng lịch sử ôn tập
          FSRS của nó sẽ bị xóa khỏi bộ thẻ.
        </p>
      </Sheet>
    </div>
  );
}
