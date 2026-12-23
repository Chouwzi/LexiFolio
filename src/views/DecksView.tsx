import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Download,
  Edit3,
  FilePlus2,
  FolderPlus,
  Library,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Deck, StudyModeId, VocabCard } from '../types/vocab';
import {
  canAssignParent,
  getChildDecks,
  getDeckCardsRecursive,
  getDescendantDeckIds,
  getRootDecks,
} from '../engine/deckTree';
import { ActionMenu, Button, EmptyState, Sheet } from '../components/ui';

export interface DecksViewProps {
  decks: Deck[];
  cards: VocabCard[];
  now: number;
  onOpenDeck: (deckId: string) => void;
  onStartStudy: (deckId: string, mode: StudyModeId) => void;
  onCreateDeck: (input: {
    title: string;
    description: string;
    tags: string[];
    parentId?: string | null;
  }) => Promise<void>;
  onUpdateDeck: (
    deckId: string,
    patch: {
      title: string;
      description: string;
      tags: string[];
      parentId?: string | null;
    },
  ) => Promise<void>;
  onDeleteDeck: (deckId: string) => Promise<void>;
  onExportDeckTsv: (deckId: string) => void;
  onGoToImport: (deckId?: string) => void;
}

function summarizeCards(deckCards: VocabCard[], now: number) {
  const total = deckCards.length;
  const dueCount = deckCards.filter(
    (c) => c.fsrs.state === 'new' || c.fsrs.due <= now,
  ).length;
  const masteredCount = deckCards.filter(
    (c) => c.fsrs.state === 'review' && c.fsrs.stability >= 21,
  ).length;
  const learningCount = deckCards.filter(
    (c) =>
      c.fsrs.state === 'learning' ||
      c.fsrs.state === 'relearning' ||
      (c.fsrs.state === 'review' && c.fsrs.stability < 21),
  ).length;
  const masteredPct = total > 0 ? Math.round((masteredCount / total) * 100) : 0;
  const learningPct = total > 0 ? Math.round((learningCount / total) * 100) : 0;
  return { total, dueCount, masteredCount, learningCount, masteredPct, learningPct };
}

export function DecksView({
  decks,
  cards,
  now,
  onOpenDeck,
  onStartStudy,
  onCreateDeck,
  onUpdateDeck,
  onDeleteDeck,
  onExportDeckTsv,
  onGoToImport,
}: DecksViewProps) {
  const [query, setQuery] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingDeck, setEditingDeck] = useState<Deck | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [parentId, setParentId] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<Deck | null>(null);
  const [saving, setSaving] = useState(false);

  const rootDecks = useMemo(() => getRootDecks(decks), [decks]);

  const filteredRootGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchesDeck = (d: Deck) =>
      d.title.toLowerCase().includes(q) ||
      d.description.toLowerCase().includes(q) ||
      d.tags.some((t) => t.toLowerCase().includes(q));

    return rootDecks
      .map((root) => {
        const allChildren = getChildDecks(decks, root.id);
        if (!q) {
          return { root, children: allChildren, totalChildrenCount: allChildren.length };
        }
        const rootHit = matchesDeck(root);
        const matchedChildren = allChildren.filter(matchesDeck);
        if (!rootHit && matchedChildren.length === 0) return null;
        return {
          root,
          children: rootHit ? allChildren : matchedChildren,
          totalChildrenCount: allChildren.length,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [decks, rootDecks, query]);

  const eligibleParents = useMemo(() => {
    const targetId = editingDeck?.id ?? null;
    return rootDecks.filter((candidate) => canAssignParent(decks, targetId, candidate.id));
  }, [decks, rootDecks, editingDeck]);

  const editingHasChildren = useMemo(
    () => (editingDeck ? getChildDecks(decks, editingDeck.id).length > 0 : false),
    [decks, editingDeck],
  );

  const openCreateSheet = (presetParentId: string | null = null) => {
    setEditingDeck(null);
    setTitle('');
    setDescription('');
    setTagsRaw('');
    setParentId(presetParentId ?? '');
    setEditorOpen(true);
  };

  const openEditSheet = (deck: Deck) => {
    setEditingDeck(deck);
    setTitle(deck.title);
    setDescription(deck.description);
    setTagsRaw(deck.tags.join(', '));
    setParentId(deck.parentId ?? '');
    setEditorOpen(true);
  };

  const handleSaveDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const tags = tagsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const resolvedParentId = parentId.trim() || null;

    setSaving(true);
    try {
      if (editingDeck) {
        await onUpdateDeck(editingDeck.id, {
          title: cleanTitle,
          description: description.trim(),
          tags,
          parentId: resolvedParentId,
        });
      } else {
        await onCreateDeck({
          title: cleanTitle,
          description: description.trim(),
          tags,
          parentId: resolvedParentId,
        });
      }
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const deleteSummary = useMemo(() => {
    if (!deleteTarget) return { childCount: 0, cardCount: 0 };
    const descendants = getDescendantDeckIds(decks, deleteTarget.id);
    const recursiveCards = getDeckCardsRecursive(decks, cards, deleteTarget.id);
    return {
      childCount: Math.max(0, descendants.length - 1),
      cardCount: recursiveCards.length,
    };
  }, [decks, cards, deleteTarget]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await onDeleteDeck(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const subDeckTotalCount = Math.max(0, decks.length - rootDecks.length);

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="t-title-1">Thư viện bộ thẻ</h1>
          <p className="page-header__meta t-num">
            {rootDecks.length} bộ thẻ lớn
            {subDeckTotalCount > 0 ? ` · ${subDeckTotalCount} bộ con` : ''} · {cards.length} từ và cụm từ
          </p>
        </div>
        <div className="page-header__actions">
          <Button variant="prominent" onClick={() => openCreateSheet(null)}>
            <FolderPlus size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Tạo bộ thẻ</span>
          </Button>
        </div>
      </header>

      {decks.length > 0 ? (
        <div className="filter-bar">
          <div className="search-field filter-bar__search">
            <Search size={17} strokeWidth={1.75} className="search-field__icon" aria-hidden="true" />
            <input
              type="search"
              className="field search-field__input"
              placeholder="Tìm bộ thẻ lớn, nhóm chủ đề, mô tả hoặc thẻ gắn..."
              aria-label="Tìm kiếm bộ thẻ"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query ? (
              <button
                type="button"
                className="search-field__clear"
                aria-label="Xóa từ khóa tìm kiếm"
                onClick={() => setQuery('')}
              >
                <X size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {filteredRootGroups.length === 0 ? (
        <EmptyState
          icon={<Library size={26} strokeWidth={1.75} />}
          title={decks.length === 0 ? 'Chưa có bộ thẻ nào' : 'Không tìm thấy bộ thẻ phù hợp'}
          description={
            decks.length === 0
              ? 'Tạo bộ thẻ mới hoặc dán trực tiếp danh sách từ vựng kiểu Quizlet để bắt đầu học ngay.'
              : 'Thử từ khóa khác hoặc xóa bộ lọc tìm kiếm hiện tại.'
          }
          action={
            decks.length === 0 ? (
              <Button variant="prominent" onClick={() => onGoToImport()}>
                <FilePlus2 size={18} strokeWidth={1.75} aria-hidden="true" />
                <span>Nhập bộ thẻ đầu tiên</span>
              </Button>
            ) : (
              <Button variant="tinted" onClick={() => setQuery('')}>
                Xóa từ khóa tìm kiếm
              </Button>
            )
          }
        />
      ) : (
        <div
          className={[
            'deck-grid',
            filteredRootGroups.length === 1 ? 'deck-grid--single' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {filteredRootGroups.map(({ root, children, totalChildrenCount }) => {
            const recursiveCards = getDeckCardsRecursive(decks, cards, root.id);
            const { total, dueCount, masteredCount, learningCount, masteredPct, learningPct } =
              summarizeCards(recursiveCards, now);

            return (
              <article key={root.id} className="deck-card">
                <div className="deck-card__head">
                  <button
                    type="button"
                    className="deck-card__title-btn"
                    style={{ flex: 1, minWidth: 0 }}
                    onClick={() => onOpenDeck(root.id)}
                  >
                    <h2 className="deck-card__title">{root.title}</h2>
                    {root.description ? (
                      <p className="deck-card__desc">{root.description}</p>
                    ) : null}
                  </button>

                  <ActionMenu
                    ariaLabel={`Tùy chọn bộ thẻ ${root.title}`}
                    items={[
                      {
                        id: 'add-sub',
                        label: 'Thêm bộ thẻ con',
                        icon: <Plus size={16} strokeWidth={1.9} />,
                        onSelect: () => openCreateSheet(root.id),
                      },
                      {
                        id: 'edit',
                        label: 'Chỉnh sửa bộ thẻ',
                        icon: <Edit3 size={16} strokeWidth={1.75} />,
                        onSelect: () => openEditSheet(root),
                      },
                      {
                        id: 'export',
                        label: 'Xuất tệp TSV (Quizlet)',
                        icon: <Download size={16} strokeWidth={1.75} />,
                        onSelect: () => onExportDeckTsv(root.id),
                      },
                      {
                        id: 'delete',
                        label: 'Xóa bộ thẻ',
                        icon: <Trash2 size={16} strokeWidth={1.75} />,
                        onSelect: () => setDeleteTarget(root),
                        destructive: true,
                        dividerBefore: true,
                      },
                    ]}
                  />
                </div>

                <div className="deck-card__meta-line">
                  <span>{total} thẻ</span>
                  {totalChildrenCount > 0 ? <span> · {totalChildrenCount} nhóm chủ đề</span> : null}
                  {total === 0 ? (
                    <span> · Chưa có thẻ</span>
                  ) : dueCount > 0 ? (
                    <span className="meta-accent"> · {dueCount} cần ôn</span>
                  ) : (
                    <span className="meta-green"> · Đã xong hôm nay</span>
                  )}
                  {root.tags.length > 0 ? (
                    <span> · {root.tags.slice(0, 2).join(', ')}</span>
                  ) : null}
                </div>

                <div className="deck-card__progress-row">
                  <div className="deck-card__progress-meta">
                    <span>Thành thạo: {masteredCount}/{total} ({masteredPct}%)</span>
                    <span>Đang học: {learningCount}</span>
                  </div>
                  <div
                    className="progress-track"
                    role="progressbar"
                    aria-label={`Tiến độ bộ thẻ ${root.title}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={masteredPct}
                  >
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

                {/* Nested Sub-decks Section */}
                <div className="subdeck-strip" aria-label={`Các nhóm chủ đề của ${root.title}`}>
                  <div className="subdeck-strip__header">
                    <span>
                      {children.length > 0
                        ? `Nhóm chủ đề (${children.length})`
                        : 'Tổ chức theo chủ đề'}
                    </span>
                    <Button
                      variant="plain"
                      size="sm"
                      onClick={() => openCreateSheet(root.id)}
                    >
                      <Plus size={15} strokeWidth={2} aria-hidden="true" />
                      <span>Thêm bộ thẻ con</span>
                    </Button>
                  </div>

                  {children.length > 0 ? (
                    <div className="subdeck-grid">
                      {children.map((child) => {
                        const childCards = cards.filter((c) => c.deckId === child.id);
                        const cs = summarizeCards(childCards, now);

                        return (
                          <div key={child.id} className="subdeck-row">
                            <button
                              type="button"
                              className="subdeck-row__main"
                              onClick={() => onOpenDeck(child.id)}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div className="subdeck-row__title">{child.title}</div>
                                <div className="subdeck-row__meta">
                                  {cs.total} thẻ
                                  {cs.total === 0 ? (
                                    ' · Chưa có thẻ'
                                  ) : cs.dueCount > 0 ? (
                                    <span className="meta-accent"> · {cs.dueCount} cần ôn</span>
                                  ) : (
                                    <span className="meta-green"> · Đã xong</span>
                                  )}
                                </div>
                              </div>

                              <div className="subdeck-row__progress" aria-hidden="true">
                                <div className="progress-track" style={{ height: 5 }}>
                                  <div
                                    className="progress-fill--mastered"
                                    style={{ width: `${cs.masteredPct}%` }}
                                  />
                                  <div
                                    className="progress-fill--learning"
                                    style={{ width: `${cs.learningPct}%` }}
                                  />
                                </div>
                              </div>
                            </button>

                            <div className="subdeck-row__actions">
                              <button
                                type="button"
                                className="mode-chip mode-chip--primary"
                                disabled={cs.total === 0}
                                aria-label={`Ôn FSRS nhóm ${child.title}`}
                                onClick={() => onStartStudy(child.id, 'fsrs')}
                              >
                                <Sparkles size={13} strokeWidth={1.9} aria-hidden="true" />
                                <span>Ôn</span>
                              </button>

                              <ActionMenu
                                ariaLabel={`Tùy chọn bộ thẻ con ${child.title}`}
                                items={[
                                  {
                                    id: 'open',
                                    label: 'Mở chi tiết nhóm',
                                    icon: <ChevronRight size={16} strokeWidth={1.75} />,
                                    onSelect: () => onOpenDeck(child.id),
                                  },
                                  {
                                    id: 'edit',
                                    label: 'Chỉnh sửa bộ con',
                                    icon: <Edit3 size={16} strokeWidth={1.75} />,
                                    onSelect: () => openEditSheet(child),
                                  },
                                  {
                                    id: 'export',
                                    label: 'Xuất tệp TSV',
                                    icon: <Download size={16} strokeWidth={1.75} />,
                                    onSelect: () => onExportDeckTsv(child.id),
                                  },
                                  {
                                    id: 'delete',
                                    label: 'Xóa bộ con',
                                    icon: <Trash2 size={16} strokeWidth={1.75} />,
                                    onSelect: () => setDeleteTarget(child),
                                    destructive: true,
                                    dividerBefore: true,
                                  },
                                ]}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>

                <div className="deck-card__modes">
                  <button
                    type="button"
                    className="mode-chip mode-chip--primary"
                    disabled={total === 0}
                    onClick={() => onStartStudy(root.id, 'fsrs')}
                  >
                    <Sparkles size={14} strokeWidth={1.85} aria-hidden="true" />
                    <span>Ôn FSRS</span>
                  </button>
                  <button
                    type="button"
                    className="mode-chip"
                    disabled={total === 0}
                    onClick={() => onStartStudy(root.id, 'learn')}
                  >
                    Luyện tập
                  </button>
                  <button
                    type="button"
                    className="mode-chip"
                    disabled={total === 0}
                    onClick={() => onStartStudy(root.id, 'test')}
                  >
                    Kiểm tra
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Deck Sheet */}
      <Sheet
        open={editorOpen}
        title={
          editingDeck
            ? 'Chỉnh sửa bộ thẻ'
            : parentId
              ? 'Thêm bộ thẻ con'
              : 'Tạo bộ thẻ mới'
        }
        onClose={() => setEditorOpen(false)}
        footer={
          <>
            <Button variant="neutral" onClick={() => setEditorOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="prominent"
              type="submit"
              form="deck-editor-form"
              disabled={!title.trim() || saving}
            >
              {editingDeck ? 'Lưu thay đổi' : parentId ? 'Tạo bộ thẻ con' : 'Tạo bộ thẻ'}
            </Button>
          </>
        }
      >
        <form id="deck-editor-form" className="stack-4" onSubmit={handleSaveDeck}>
          <div>
            <label htmlFor="deck-title-input" className="field-label">
              {parentId ? 'Tên nhóm chủ đề / bộ thẻ con' : 'Tên bộ thẻ'}
            </label>
            <input
              id="deck-title-input"
              type="text"
              className="field"
              placeholder={
                parentId
                  ? 'Ví dụ: Hợp đồng & Thương mại hoặc Nhân sự'
                  : 'Ví dụ: TOA — TOEIC'
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div>
            <label htmlFor="deck-parent-select" className="field-label">
              Thuộc bộ thẻ lớn
            </label>
            {editingHasChildren ? (
              <p className="t-footnote t-secondary">
                Bộ thẻ này đang chứa các bộ con nên giữ vai trò bộ thẻ lớn (tối đa 2 cấp để luôn
                gọn gàng).
              </p>
            ) : (
              <select
                id="deck-parent-select"
                className="field-select"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
              >
                <option value="">Bộ thẻ lớn độc lập</option>
                {eligibleParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label htmlFor="deck-desc-input" className="field-label">
              Mô tả ngắn (không bắt buộc)
            </label>
            <textarea
              id="deck-desc-input"
              className="field"
              style={{ minHeight: 86, resize: 'vertical' }}
              placeholder="Mục tiêu học hoặc nguồn từ vựng của bộ thẻ này..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="deck-tags-input" className="field-label">
              Thẻ phân loại (ngăn cách bằng dấu phẩy)
            </label>
            <input
              id="deck-tags-input"
              type="text"
              className="field"
              placeholder="TOA, TOEIC, Tài chính"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
            />
          </div>
        </form>
      </Sheet>

      {/* Confirm Delete Deck Sheet */}
      <Sheet
        open={Boolean(deleteTarget)}
        title="Xóa bộ thẻ này?"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button variant="neutral" onClick={() => setDeleteTarget(null)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={saving}
              onClick={handleConfirmDelete}
            >
              Xóa bộ thẻ
            </Button>
          </>
        }
      >
        <p className="t-body">
          Bộ thẻ <strong>{deleteTarget?.title}</strong>
          {deleteSummary.childCount > 0 ? (
            <>
              {' '}
              cùng <strong className="t-num">{deleteSummary.childCount} bộ thẻ con</strong> và{' '}
            </>
          ) : (
            ' cùng '
          )}
          <strong className="t-num">{deleteSummary.cardCount} thẻ từ vựng</strong> bên trong sẽ bị
          xóa vĩnh viễn khỏi thiết bị này.
        </p>
      </Sheet>
    </div>
  );
}
