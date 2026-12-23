import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  FilePlus2,
  ImagePlus,
  Link2,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  POS_CATEGORIES,
  POS_META,
  type Accent,
  type Deck,
  type PosCategory,
  type UserSettings,
  type VocabCard,
} from '../types/vocab';
import {
  buildCardsFromImportItems,
  importDeckFromJson,
  parseQuizletText,
  type ParsedImportItem,
  type TermDelimiterPreset,
} from '../engine/importer';
import { getInstantEnrichment, lookupWordEnrichment } from '../engine/ipaAudio';
import { getChildDecks, getRootDecks } from '../engine/deckTree';
import { AudioIpaBar, PosBadge } from '../components/study';
import { Button, EmptyState, SafeImage, SegmentedControl } from '../components/ui';

export interface ImportViewProps {
  decks: Deck[];
  cards: VocabCard[];
  preselectedDeckId?: string | null;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onCompressImage: (file: File | Blob) => Promise<string>;
  onCompleteImport: (payload: {
    targetDeckId?: string;
    newDeck?: {
      title: string;
      description: string;
      tags: string[];
      parentId?: string | null;
    };
    cards: VocabCard[];
  }) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

interface PreviewRowItem extends ParsedImportItem {
  audioUkUrl?: string;
  audioUsUrl?: string;
}

const SAMPLE_QUIZLET_PASTE = [
  'ubiquitous\tphổ biến khắp nơi, có mặt ở mọi chỗ',
  'put off\ttrì hoãn, dời lại sau',
  'climate change\tbiến đổi khí hậu',
  'in terms of\txét về mặt, liên quan đến',
  'take for granted\txem là điều hiển nhiên',
  'mitigate\tgiảm nhẹ, làm dịu bớt hậu quả',
].join('\n');

const DELIMITER_OPTIONS: { value: TermDelimiterPreset; label: string }[] = [
  { value: 'auto', label: 'Tự động' },
  { value: '\t', label: 'Tab' },
  { value: ' - ', label: 'Gạch ngang ( - )' },
  { value: ',', label: 'Dấu phẩy' },
  { value: 'custom', label: 'Tùy chỉnh' },
];

const ACCENT_OPTIONS: { value: Accent; label: string }[] = [
  { value: 'uk', label: 'UK · Anh–Anh' },
  { value: 'us', label: 'US · Anh–Mỹ' },
];

function formatDelimiterName(delim: string): string {
  if (delim === '\t') return 'Tab (Quizlet / Excel)';
  if (delim === ' - ' || delim === '-') return 'Dấu gạch ngang ( - )';
  if (delim === ' — ' || delim === ' – ') return 'Dấu gạch dài ( — )';
  if (delim === ',') return 'Dấu phẩy (CSV)';
  if (delim === ';') return 'Dấu chấm phẩy (;)';
  if (delim === ' : ' || delim === ':') return 'Dấu hai chấm (:)';
  if (delim === ' | ') return 'Dấu gạch đứng (|)';
  if (delim === '\n') return 'Xuống dòng xen kẽ';
  return `"${delim}"`;
}

export function ImportView({
  decks,
  cards,
  preselectedDeckId,
  settings,
  onUpdateSettings,
  onCompressImage,
  onCompleteImport,
  onNotify,
}: ImportViewProps) {
  const [targetMode, setTargetMode] = useState<'new' | 'existing'>(
    preselectedDeckId && decks.some((d) => d.id === preselectedDeckId) ? 'existing' : 'new',
  );
  const [selectedDeckId, setSelectedDeckId] = useState<string>(
    preselectedDeckId && decks.some((d) => d.id === preselectedDeckId)
      ? preselectedDeckId
      : decks[0]?.id ?? '',
  );
  const [newDeckTitle, setNewDeckTitle] = useState('');
  const [newDeckDesc, setNewDeckDesc] = useState('');
  const [newDeckParentId, setNewDeckParentId] = useState<string>(
    preselectedDeckId && getRootDecks(decks).some((r) => r.id === preselectedDeckId)
      ? preselectedDeckId
      : '',
  );

  const rootDecks = useMemo(() => getRootDecks(decks), [decks]);
  const directCountByDeckId = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cards) {
      map.set(c.deckId, (map.get(c.deckId) ?? 0) + 1);
    }
    return map;
  }, [cards]);

  const hierarchicalExistingOptions = useMemo(() => {
    const out: { id: string; label: string }[] = [];
    for (const root of rootDecks) {
      const rootCount = directCountByDeckId.get(root.id) ?? 0;
      const children = getChildDecks(decks, root.id);
      out.push({
        id: root.id,
        label:
          children.length > 0 && rootCount === 0
            ? root.title
            : `${root.title} (${rootCount} thẻ)`,
      });
      for (const child of children) {
        const childCount = directCountByDeckId.get(child.id) ?? 0;
        out.push({
          id: child.id,
          label: `↳ ${child.title} (${childCount} thẻ)`,
        });
      }
    }
    return out;
  }, [decks, rootDecks, directCountByDeckId]);

  const [rawText, setRawText] = useState('');
  const [termDelimiter, setTermDelimiter] = useState<TermDelimiterPreset>('auto');
  const [customDelimiter, setCustomDelimiter] = useState(' | ');
  const [swapSides, setSwapSides] = useState(false);

  const [rows, setRows] = useState<PreviewRowItem[]>([]);
  const [detectedDelimiter, setDetectedDelimiter] = useState<string>('\t');
  const [skippedLines, setSkippedLines] = useState(0);

  // Batch IPA dictionary enrichment state
  const [enriching, setEnriching] = useState(false);
  const [enrichProgress, setEnrichProgress] = useState({ done: 0, total: 0 });
  const abortRef = useRef<AbortController | null>(null);

  // Image URL editor per row
  const [urlEditorRowId, setUrlEditorRowId] = useState<string | null>(null);
  const [urlInputValue, setUrlInputValue] = useState('');
  const [dragRowId, setDragRowId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const importFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (preselectedDeckId && decks.some((d) => d.id === preselectedDeckId)) {
      const isRootWithChildren =
        getRootDecks(decks).some((r) => r.id === preselectedDeckId) &&
        getChildDecks(decks, preselectedDeckId).length > 0;
      if (isRootWithChildren) {
        setTargetMode('new');
        setNewDeckParentId(preselectedDeckId);
      } else {
        setTargetMode('existing');
        setSelectedDeckId(preselectedDeckId);
      }
    }
  }, [preselectedDeckId, decks]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Re-parse whenever raw text or delimiter controls change, preserving per-row manual edits & images
  useEffect(() => {
    const parsed = parseQuizletText(rawText, {
      termDelimiter,
      customTermDelimiter: customDelimiter,
      swapSides,
    });
    setDetectedDelimiter(parsed.detectedTermDelimiter);
    setSkippedLines(parsed.skippedLines);

    setRows((prev) => {
      const prevByKey = new Map<string, PreviewRowItem>();
      for (const item of prev) {
        prevByKey.set(item.term.toLowerCase(), item);
      }
      return parsed.items.map((item) => {
        const existing = prevByKey.get(item.term.toLowerCase());
        if (!existing) return item;
        return {
          ...item,
          pos: existing.posSource === 'manual' ? existing.pos : item.pos,
          posSource: existing.posSource === 'manual' ? 'manual' : item.posSource,
          posConfidence: existing.posSource === 'manual' ? 'high' : item.posConfidence,
          ipaUk: existing.ipaSource === 'dictionary' || existing.ipaSource === 'manual'
            ? existing.ipaUk
            : item.ipaUk,
          ipaUs: existing.ipaSource === 'dictionary' || existing.ipaSource === 'manual'
            ? existing.ipaUs
            : item.ipaUs,
          audioUkUrl: existing.audioUkUrl,
          audioUsUrl: existing.audioUsUrl,
          ipaSource:
            existing.ipaSource === 'dictionary' || existing.ipaSource === 'manual'
              ? existing.ipaSource
              : item.ipaSource,
          imageDataUrl: existing.imageDataUrl,
        };
      });
    });
  }, [rawText, termDelimiter, customDelimiter, swapSides]);

  const validRows = useMemo(
    () => rows.filter((r) => r.term.trim().length > 0 && r.definition.trim().length > 0),
    [rows],
  );

  const updateRow = (tempId: string, patch: Partial<PreviewRowItem>) => {
    setRows((prev) => prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r)));
  };

  const removeRow = (tempId: string) => {
    setRows((prev) => prev.filter((r) => r.tempId !== tempId));
  };

  const handleRowImageFile = async (tempId: string, file: File | Blob) => {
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
      updateRow(tempId, { imageDataUrl: dataUrl });
      onNotify('Đã đính kèm ảnh minh họa cho thẻ.', 'success');
    } catch {
      onNotify('Không thể nén tệp ảnh này. Vui lòng thử ảnh khác.', 'error');
    }
  };

  const handleRowTermBlur = (row: PreviewRowItem) => {
    const clean = row.term.trim();
    if (!clean) return;
    const instant = getInstantEnrichment(clean, row.definition);
    const norm = clean.toLowerCase();
    const isDup = rows.some(
      (other) => other.tempId !== row.tempId && other.term.trim().toLowerCase() === norm,
    );
    const patch: Partial<PreviewRowItem> = {
      warning: isDup ? 'Từ bị trùng lặp trong danh sách dán' : undefined,
    };
    if (row.posSource !== 'manual') {
      patch.pos = instant.pos;
      patch.posConfidence = instant.posConfidence;
    }
    if (row.ipaSource !== 'manual' && row.ipaSource !== 'dictionary') {
      patch.ipaUk = instant.ipaUk;
      patch.ipaUs = instant.ipaUs;
      patch.ipaSource = instant.ipaSource;
    }
    updateRow(row.tempId, patch);
  };

  const handleRowPaste = async (tempId: string, e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          await handleRowImageFile(tempId, blob);
          return;
        }
      }
    }
  };

  const handleApplyRowImageUrl = (tempId: string) => {
    const clean = urlInputValue.trim();
    if (!clean) return;
    if (!/^https?:\/\/|^data:image\//i.test(clean)) {
      onNotify('URL ảnh cần bắt đầu bằng https://', 'error');
      return;
    }
    updateRow(tempId, { imageDataUrl: clean });
    setUrlEditorRowId(null);
    setUrlInputValue('');
  };

  const handleImportFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.json')) {
        const imported = importDeckFromJson(text);
        if (imported.deck?.title && !newDeckTitle.trim()) {
          setNewDeckTitle(imported.deck.title);
        }
        if (imported.deck?.description && !newDeckDesc.trim()) {
          setNewDeckDesc(imported.deck.description);
        }
        setRows(imported.cards);
        setRawText(imported.cards.map((c) => `${c.term}\t${c.definition}`).join('\n'));
        onNotify(`Đã đọc ${imported.cards.length} thẻ từ tệp JSON.`, 'success');
      } else {
        setRawText(text);
        onNotify(`Đã tải nội dung từ tệp ${file.name}.`, 'info');
      }
    } catch {
      onNotify('Không thể đọc tệp đã chọn. Hãy kiểm tra định dạng TSV/CSV/JSON.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleBatchEnrichIpa = async () => {
    if (rows.length === 0 || enriching) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const snapshot = [...rows];
    setEnriching(true);
    setEnrichProgress({ done: 0, total: snapshot.length });

    let nextIdx = 0;
    let done = 0;
    const concurrency = 4;

    const worker = async () => {
      while (nextIdx < snapshot.length) {
        if (controller.signal.aborted) return;
        const idx = nextIdx++;
        const item = snapshot[idx];
        const enriched = await lookupWordEnrichment(
          item.term,
          item.definition,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setRows((prev) =>
          prev.map((row) =>
            row.tempId === item.tempId
              ? {
                  ...row,
                  ipaUk: row.ipaSource === 'manual' ? row.ipaUk : enriched.ipaUk || row.ipaUk,
                  ipaUs: row.ipaSource === 'manual' ? row.ipaUs : enriched.ipaUs || row.ipaUs,
                  audioUkUrl: enriched.audioUkUrl ?? row.audioUkUrl,
                  audioUsUrl: enriched.audioUsUrl ?? row.audioUsUrl,
                  ipaSource: row.ipaSource === 'manual' ? 'manual' : enriched.ipaSource,
                  pos: row.posSource === 'manual' ? row.pos : enriched.pos,
                  posConfidence: row.posSource === 'manual' ? 'high' : enriched.posConfidence,
                  example: row.example || enriched.example,
                }
              : row,
          ),
        );
        done++;
        setEnrichProgress({ done, total: snapshot.length });
      }
    };

    try {
      await Promise.all(
        Array.from({ length: Math.min(concurrency, snapshot.length) }, () => worker()),
      );
      if (!controller.signal.aborted) {
        onNotify(`Đã hoàn tất tra phiên âm IPA chuẩn UK/US cho ${snapshot.length} thẻ.`, 'success');
      }
    } finally {
      setEnriching(false);
    }
  };

  const handleConfirmImport = async () => {
    if (validRows.length === 0) return;
    if (targetMode === 'new' && !newDeckTitle.trim()) {
      onNotify('Vui lòng đặt tên cho bộ thẻ mới trước khi nhập.', 'error');
      return;
    }
    if (targetMode === 'existing' && !selectedDeckId) {
      onNotify('Vui lòng chọn một bộ thẻ đích.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const targetDeckId = targetMode === 'existing' ? selectedDeckId : 'pending';
      const built = buildCardsFromImportItems(validRows, targetDeckId).map((card, i) => ({
        ...card,
        audioUkUrl: validRows[i]?.audioUkUrl,
        audioUsUrl: validRows[i]?.audioUsUrl,
      }));

      await onCompleteImport({
        targetDeckId: targetMode === 'existing' ? selectedDeckId : undefined,
        newDeck:
          targetMode === 'new'
            ? {
                title: newDeckTitle.trim(),
                description: newDeckDesc.trim(),
                tags: ['Nhập nhanh'],
                parentId: newDeckParentId.trim() || null,
              }
            : undefined,
        cards: built,
      });

      setRawText('');
      setRows([]);
      setNewDeckTitle('');
      setNewDeckDesc('');
      setNewDeckParentId('');
    } finally {
      setSubmitting(false);
    }
  };

  const canSubmit =
    validRows.length > 0 &&
    !submitting &&
    (targetMode === 'existing' ? Boolean(selectedDeckId) : newDeckTitle.trim().length > 0);

  return (
    <div className={['import-layout', rows.length > 0 ? 'import-layout--has-sticky' : ''].filter(Boolean).join(' ')}>
      <header className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="t-title-1">Nhập bộ thẻ nhanh</h1>
          <p className="page-header__meta">
            Dán trực tiếp danh sách từ vựng từ Quizlet, Excel hoặc tài liệu — không cần ghi Noun,
            Verb hay Cụm từ. Hệ thống tự nhận diện từ loại và phiên âm chuẩn UK/US ngay lập tức.
          </p>
        </div>
        <div className="page-header__actions">
          <input
            ref={importFileRef}
            type="file"
            accept=".tsv,.csv,.txt,.json,text/plain,application/json"
            className="visually-hidden"
            onChange={handleImportFileUpload}
          />
          <Button variant="neutral" size="sm" onClick={() => importFileRef.current?.click()}>
            <Upload size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Mở tệp TSV/CSV/JSON</span>
          </Button>
          <Button
            variant="tinted"
            size="sm"
            onClick={() => {
              setRawText(SAMPLE_QUIZLET_PASTE);
              if (targetMode === 'new' && !newDeckTitle.trim()) {
                setNewDeckTitle('Từ vựng nhập nhanh (Mẫu)');
              }
            }}
          >
            <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Dán mẫu thử</span>
          </Button>
        </div>
      </header>

      {/* Step 1: Target Deck */}
      <section className="surface-card stack-4" aria-label="Chọn bộ thẻ đích">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <h2 className="t-title-3">1. Chọn nơi lưu bộ thẻ</h2>
          <SegmentedControl
            ariaLabel="Chọn tạo bộ thẻ mới hay thêm vào bộ thẻ hiện có"
            value={targetMode}
            onChange={setTargetMode}
            options={[
              { value: 'new', label: 'Tạo bộ thẻ mới' },
              {
                value: 'existing',
                label: `Thêm vào bộ sẵn có (${decks.length})`,
              },
            ]}
          />
        </div>

        {targetMode === 'new' ? (
          <div className="stack-3">
            <div className="import-config-grid">
              <div>
                <label htmlFor="import-deck-title" className="field-label">
                  Tên bộ thẻ mới
                </label>
                <input
                  id="import-deck-title"
                  type="text"
                  className="field"
                  placeholder="Ví dụ: Tài chính & Ngân hàng hoặc TOEIC Business"
                  value={newDeckTitle}
                  onChange={(e) => setNewDeckTitle(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="import-deck-parent" className="field-label">
                  Đặt làm bộ thẻ con của
                </label>
                <select
                  id="import-deck-parent"
                  className="field-select"
                  value={newDeckParentId}
                  onChange={(e) => setNewDeckParentId(e.target.value)}
                >
                  <option value="">Không — bộ thẻ lớn độc lập</option>
                  {rootDecks.map((root) => (
                    <option key={root.id} value={root.id}>
                      {root.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="import-deck-desc" className="field-label">
                Mô tả ngắn (không bắt buộc)
              </label>
              <input
                id="import-deck-desc"
                type="text"
                className="field"
                placeholder="Nguồn từ vựng hoặc chủ đề học..."
                value={newDeckDesc}
                onChange={(e) => setNewDeckDesc(e.target.value)}
              />
            </div>
          </div>
        ) : decks.length === 0 ? (
          <p className="t-footnote t-secondary">
            Bạn chưa có bộ thẻ sẵn có nào. Hãy chuyển sang “Tạo bộ thẻ mới” ở trên.
          </p>
        ) : (
          <div>
            <label htmlFor="import-existing-deck" className="field-label">
              Chọn bộ thẻ hiện có
            </label>
            <select
              id="import-existing-deck"
              className="field-select"
              value={selectedDeckId}
              onChange={(e) => setSelectedDeckId(e.target.value)}
            >
              {hierarchicalExistingOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </section>

      {/* Step 2: Paste Raw Vocabulary */}
      <section className="surface-card stack-3" aria-label="Dán dữ liệu từ vựng">
        <div className="import-delimiter-row">
          <div>
            <h2 className="t-title-3">2. Dán danh sách từ vựng</h2>
            <p className="t-footnote t-secondary">
              Mỗi dòng một thẻ theo dạng <code>từ [Tab] nghĩa</code> hoặc <code>từ - nghĩa</code>.
            </p>
          </div>

          <div className="row-wrap">
            <SegmentedControl
              ariaLabel="Chọn ký tự ngăn cách giữa từ và nghĩa"
              value={termDelimiter}
              onChange={setTermDelimiter}
              options={DELIMITER_OPTIONS}
            />
            <Button
              variant="neutral"
              size="sm"
              aria-pressed={swapSides}
              onClick={() => setSwapSides((v) => !v)}
            >
              <ArrowLeftRight size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>{swapSides ? 'Đang đảo: Nghĩa → Từ' : 'Đảo Từ ↔ Nghĩa'}</span>
            </Button>
          </div>
        </div>

        {termDelimiter === 'custom' ? (
          <div style={{ maxWidth: 260 }}>
            <label htmlFor="custom-delim-input" className="field-label">
              Ký tự phân tách tùy chỉnh
            </label>
            <input
              id="custom-delim-input"
              type="text"
              className="field t-mono"
              value={customDelimiter}
              onChange={(e) => setCustomDelimiter(e.target.value)}
              placeholder="Ví dụ:  |  hoặc  :: "
            />
          </div>
        ) : null}

        <label htmlFor="import-raw-textarea" className="visually-hidden">
          Dán danh sách từ vựng tiếng Anh và nghĩa tiếng Việt
        </label>
        <textarea
          id="import-raw-textarea"
          className="field-textarea"
          placeholder={
            'Dán trực tiếp từ Quizlet, Excel, Notion hoặc Google Docs:\n\n' +
            'ubiquitous\tphổ biến khắp nơi\n' +
            'put off\ttrì hoãn\n' +
            'climate change\tbiến đổi khí hậu\n' +
            'take for granted\txem là điều hiển nhiên'
          }
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />

        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div className="row-wrap">
            {rawText.trim() ? (
              <>
                <span className="pill pill--accent t-num">
                  <CheckCircle2 size={13} strokeWidth={2} aria-hidden="true" />
                  Đã tách {validRows.length} thẻ
                </span>
                <span className="pill pill--neutral">
                  Ký tự tách: {formatDelimiterName(detectedDelimiter)}
                </span>
                {skippedLines > 0 ? (
                  <span className="pill pill--orange t-num">
                    Bỏ qua {skippedLines} dòng chưa đủ 2 vế
                  </span>
                ) : null}
              </>
            ) : (
              <span className="t-footnote t-secondary">
                Tự động nhận diện Danh từ, Động từ, Tính từ, Cụm động từ, Cụm danh từ, Cụm giới từ &amp; Thành ngữ.
              </span>
            )}
          </div>

          {rawText.trim() ? (
            <Button variant="plain" size="sm" onClick={() => setRawText('')}>
              Xóa nội dung đã dán
            </Button>
          ) : null}
        </div>
      </section>

      {/* Step 3: Live Preview with Auto POS, UK/US IPA & Per-Card Image Attach */}
      <section aria-label="Xem trước thẻ nhập">
        <div className="import-preview-header">
          <div>
            <h2 className="t-title-2">
              3. Xem trước trực tiếp <span className="t-secondary t-num">({validRows.length})</span>
            </h2>
            <p className="t-footnote t-secondary">
              Nghe thử UK/US, đổi từ loại nếu muốn hoặc dán/kéo thả ảnh minh họa trực tiếp vào từng thẻ.
            </p>
          </div>

          <SegmentedControl
            ariaLabel="Chuyển giọng nghe thử UK hoặc US"
            options={ACCENT_OPTIONS}
            value={settings.defaultAccent}
            onChange={(defaultAccent) => onUpdateSettings({ defaultAccent })}
          />
        </div>

        {enriching ? (
          <div className="import-progress-wrap stack-2" role="status" aria-live="polite">
            <div className="row-between">
              <span className="t-subhead">
                Đang tra phiên âm chuẩn UK/US và âm thanh bản xứ ({enrichProgress.done}/
                {enrichProgress.total})…
              </span>
              <Button
                variant="plain"
                size="sm"
                onClick={() => abortRef.current?.abort()}
              >
                Dừng
              </Button>
            </div>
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

        {rows.length === 0 ? (
          <EmptyState
            icon={<FilePlus2 size={25} strokeWidth={1.75} />}
            title="Chưa có thẻ nào trong khung xem trước"
            description="Dán danh sách từ vựng ở khung trên (hoặc nhấn “Dán mẫu thử”) để thấy từ loại, phiên âm IPA Anh–Anh / Anh–Mỹ và nút phát âm xuất hiện ngay."
          />
        ) : (
          <div className="import-preview-list">
            {rows.map((row, index) => {
              const sourceLabel =
                row.ipaSource === 'dictionary'
                  ? 'IPA từ điển UK/US'
                  : row.ipaSource === 'offline'
                    ? 'IPA kho chuẩn'
                    : row.ipaSource === 'manual'
                      ? 'IPA tự chỉnh'
                      : 'IPA ước lượng';

              return (
                <article
                  key={row.tempId}
                  className="import-row"
                  onPaste={(e) => handleRowPaste(row.tempId, e)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragRowId(row.tempId);
                  }}
                  onDragLeave={() => setDragRowId(null)}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setDragRowId(null);
                    const file = e.dataTransfer.files?.[0];
                    if (file) {
                      await handleRowImageFile(row.tempId, file);
                    }
                  }}
                  style={
                    dragRowId === row.tempId
                      ? { outline: '2px dashed var(--accent)', outlineOffset: 2 }
                      : undefined
                  }
                >
                  <div className="row-between" style={{ flexWrap: 'wrap' }}>
                    <div className="row-wrap">
                      <span className="t-caption t-secondary t-num">#{index + 1}</span>
                      <PosBadge pos={row.pos} posSource={row.posSource} size="sm" />
                      <span className="t-caption t-secondary">{sourceLabel}</span>
                      {row.warning ? (
                        <span className="pill pill--orange" role="status">
                          <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
                          <span>{row.warning}</span>
                        </span>
                      ) : null}
                    </div>
                    <Button
                      variant="plain"
                      iconOnly
                      size="sm"
                      aria-label={`Xóa thẻ xem trước ${row.term}`}
                      onClick={() => removeRow(row.tempId)}
                    >
                      <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                  </div>

                  <div className="import-row__grid">
                    <div>
                      <label htmlFor={`imp-term-${row.tempId}`} className="field-label">
                        Từ / Cụm từ
                      </label>
                      <input
                        id={`imp-term-${row.tempId}`}
                        type="text"
                        className="field"
                        value={row.term}
                        onChange={(e) => updateRow(row.tempId, { term: e.target.value })}
                        onBlur={() => handleRowTermBlur(row)}
                      />
                    </div>

                    <div>
                      <label htmlFor={`imp-def-${row.tempId}`} className="field-label">
                        Nghĩa tiếng Việt
                      </label>
                      <input
                        id={`imp-def-${row.tempId}`}
                        type="text"
                        className="field"
                        value={row.definition}
                        onChange={(e) => updateRow(row.tempId, { definition: e.target.value })}
                      />
                    </div>

                    <div>
                      <label htmlFor={`imp-pos-${row.tempId}`} className="field-label">
                        Từ loại (chỉnh nếu cần)
                      </label>
                      <select
                        id={`imp-pos-${row.tempId}`}
                        className="field-select"
                        value={row.pos}
                        onChange={(e) =>
                          updateRow(row.tempId, {
                            pos: e.target.value as PosCategory,
                            posSource: 'manual',
                            posConfidence: 'high',
                          })
                        }
                      >
                        {POS_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {POS_META[cat].labelVi}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="import-row__footer">
                    <AudioIpaBar
                      term={row.term}
                      ipaUk={row.ipaUk}
                      ipaUs={row.ipaUs}
                      audioUkUrl={row.audioUkUrl}
                      audioUsUrl={row.audioUsUrl}
                      accent={settings.defaultAccent}
                      onChangeAccent={(defaultAccent: Accent) => onUpdateSettings({ defaultAccent })}
                      speechRate={settings.speechRate}
                      compact
                      hideAccentToggle
                    />

                    <div className="row-wrap">
                      {row.imageDataUrl ? (
                        <>
                          <SafeImage
                            src={row.imageDataUrl}
                            alt={`Ảnh minh họa cho ${row.term}`}
                            className="image-dropzone__thumb"
                            style={{ width: 42, height: 42 }}
                            compact
                          />
                          <Button
                            variant="plain"
                            size="sm"
                            aria-label={`Gỡ ảnh của ${row.term}`}
                            onClick={() => updateRow(row.tempId, { imageDataUrl: undefined })}
                          >
                            <X size={15} strokeWidth={1.75} aria-hidden="true" />
                            <span>Gỡ ảnh</span>
                          </Button>
                        </>
                      ) : null}

                      <label className="btn btn--neutral btn--sm" style={{ cursor: 'pointer' }}>
                        <ImagePlus size={15} strokeWidth={1.75} aria-hidden="true" />
                        <span>{row.imageDataUrl ? 'Đổi ảnh' : 'Thêm ảnh'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="visually-hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (f) await handleRowImageFile(row.tempId, f);
                            e.target.value = '';
                          }}
                        />
                      </label>

                      <Button
                        variant="plain"
                        size="sm"
                        aria-label={`Gắn URL ảnh cho ${row.term}`}
                        onClick={() => {
                          if (urlEditorRowId === row.tempId) {
                            setUrlEditorRowId(null);
                          } else {
                            setUrlEditorRowId(row.tempId);
                            setUrlInputValue(
                              row.imageDataUrl?.startsWith('http') ? row.imageDataUrl : '',
                            );
                          }
                        }}
                      >
                        <Link2 size={15} strokeWidth={1.75} aria-hidden="true" />
                        <span>URL ảnh</span>
                      </Button>
                    </div>
                  </div>

                  {urlEditorRowId === row.tempId ? (
                    <div className="row-wrap">
                      <input
                        type="url"
                        className="field"
                        style={{ flex: '1 1 240px', minHeight: 40 }}
                        placeholder="Dán đường dẫn ảnh https://..."
                        aria-label={`URL ảnh cho ${row.term}`}
                        value={urlInputValue}
                        onChange={(e) => setUrlInputValue(e.target.value)}
                      />
                      <Button
                        variant="tinted"
                        size="sm"
                        onClick={() => handleApplyRowImageUrl(row.tempId)}
                      >
                        Áp dụng
                      </Button>
                      <Button
                        variant="plain"
                        size="sm"
                        onClick={() => setUrlEditorRowId(null)}
                      >
                        Đóng
                      </Button>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Sticky Bottom Liquid Glass Action Bar (0px scroll to import!) */}
      {rows.length > 0 ? (
        <div
          className="import-sticky-bar chrome-glass"
          role="region"
          aria-label="Hành động hoàn tất nhập bộ thẻ"
        >
          <div className="import-sticky-bar__meta">
            <span className="t-subhead t-num" style={{ fontWeight: 600 }}>
              {validRows.length} thẻ hợp lệ sẵn sàng nhập
            </span>
            {targetMode === 'new' && !newDeckTitle.trim() ? (
              <span className="t-caption meta-orange">
                Đặt tên bộ thẻ mới ở bước 1 để kích hoạt nút nhập
              </span>
            ) : (
              <span className="t-caption t-secondary">
                {targetMode === 'new'
                  ? `Lưu vào bộ mới: ${newDeckTitle.trim()}`
                  : `Thêm vào: ${decks.find((d) => d.id === selectedDeckId)?.title ?? 'Bộ thẻ'}`}
              </span>
            )}
          </div>

          <div className="import-sticky-bar__actions">
            <Button
              variant="tinted"
              size="sm"
              disabled={rows.length === 0 || enriching}
              onClick={handleBatchEnrichIpa}
            >
              <Wand2 size={16} strokeWidth={1.8} aria-hidden="true" />
              <span>
                {enriching
                  ? `Đang tra (${enrichProgress.done}/${enrichProgress.total})…`
                  : 'Tra IPA chuẩn'}
              </span>
            </Button>
            <Button
              variant="prominent"
              disabled={!canSubmit}
              onClick={handleConfirmImport}
            >
              <FilePlus2 size={17} strokeWidth={1.85} aria-hidden="true" />
              <span>
                {submitting
                  ? 'Đang lưu…'
                  : `Nhập ${validRows.length} thẻ vào bộ thẻ`}
              </span>
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
