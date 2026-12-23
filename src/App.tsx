import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_USER_SETTINGS,
  type Deck,
  type FsrsCardState,
  type Rating,
  type ReviewLog,
  type StudyModeId,
  type UserSettings,
  type VocabCard,
} from './types/vocab';
import {
  createEmptyFsrsState,
  getDueCards,
  getForecast,
  getLeechCards,
  getMemoryStats,
  getRetentionCurve,
  LEECH_LAPSE_THRESHOLD,
  MASTERED_STABILITY_DAYS,
  MS_PER_DAY,
  reviewCard,
} from './engine/fsrs';
import {
  getChildDecks,
  getDeckAncestors,
  getDeckCardsRecursive,
  getDeckDepth,
  getDescendantDeckIds,
} from './engine/deckTree';
import {
  compressImageFile,
  exportDeckToText,
  importDeckFromJson,
} from './engine/importer';
import {
  addReviewLog,
  deleteCard,
  deleteDeck,
  exportFullBackup,
  importFullBackup,
  loadAppState,
  resetToStarterData,
  saveCard,
  saveCards,
  saveDeck,
  saveSettings,
} from './storage/db';
import { AppShell, type BreadcrumbItem, type NavTabId } from './components/layout/AppShell';
import { ToastList, type ToastItem } from './components/ui';
import { StudyWorkspace } from './components/study';
import { TodayView } from './views/TodayView';
import { DecksView } from './views/DecksView';
import { DeckDetailView, type CardDraftPayload } from './views/DeckDetailView';
import { ImportView } from './views/ImportView';
import { StatsView } from './views/StatsView';
import { SettingsView } from './views/SettingsView';

interface ActiveStudySession {
  deck: Deck;
  deckSubtitle?: string;
  cardIds: string[];
  initialMode: StudyModeId;
  isDailySession: boolean;
  initialPracticeAhead?: boolean;
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function getDayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function computeStreakDays(logs: ReviewLog[], now: number): number {
  if (logs.length === 0) return 0;
  const days = new Set<string>();
  for (const log of logs) {
    days.add(getDayKey(log.reviewedAt));
  }
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  let cursor = startOfToday.getTime();
  if (!days.has(getDayKey(cursor))) {
    cursor -= MS_PER_DAY;
    if (!days.has(getDayKey(cursor))) return 0;
  }
  let streak = 0;
  while (days.has(getDayKey(cursor))) {
    streak++;
    cursor -= MS_PER_DAY;
  }
  return streak;
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [loaded, setLoaded] = useState(false);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [cards, setCards] = useState<VocabCard[]>([]);
  const [reviewLogs, setReviewLogs] = useState<ReviewLog[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);

  const [activeTab, setActiveTab] = useState<NavTabId>('today');
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [importPreselectDeckId, setImportPreselectDeckId] = useState<string | null>(null);
  const [studySession, setStudySession] = useState<ActiveStudySession | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [now, setNow] = useState<number>(() => Date.now());
  const cardsRef = useRef<VocabCard[]>(cards);
  cardsRef.current = cards;

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'info') => {
      const id = makeId('toast');
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load initial persisted state (or starter decks on first run)
  useEffect(() => {
    let active = true;
    loadAppState()
      .then((state) => {
        if (!active) return;
        setDecks(state.decks);
        setCards(state.cards);
        setReviewLogs(state.reviewLogs);
        setSettings(state.settings);
        setNow(Date.now());
        setLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Periodic minute clock refresh so due counts stay accurate
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Reset viewport scroll to top cleanly when switching tabs, decks, or entering/exiting study
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab, activeDeckId, studySession]);

  const memoryStats = useMemo(() => getMemoryStats(cards, now), [cards, now]);

  const dueActiveCount = useMemo(
    () => cards.filter((c) => c.fsrs.state !== 'new' && c.fsrs.due <= now).length,
    [cards, now],
  );

  const reviewedTodayCount = useMemo(() => {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const startMs = start.getTime();
    return reviewLogs.filter((l) => l.reviewedAt >= startMs).length;
  }, [reviewLogs, now]);

  const streakDays = useMemo(() => computeStreakDays(reviewLogs, now), [reviewLogs, now]);

  const forecast = useMemo(() => {
    return getForecast(cards, 14, now).map((day) => ({
      dayOffset: day.dayOffset,
      label: day.dayOffset === 0 ? 'Hôm nay' : day.labelVi,
      count: day.dueCount,
    }));
  }, [cards, now]);

  const leechCards = useMemo(() => getLeechCards(cards, LEECH_LAPSE_THRESHOLD), [cards]);

  const deckSummaries = useMemo(() => {
    return decks.map((deck) => {
      const recursiveList = getDeckCardsRecursive(decks, cards, deck.id);
      const dueCount = recursiveList.filter(
        (c) => c.fsrs.state === 'new' || c.fsrs.due <= now,
      ).length;
      return { deck, dueCount, totalCount: recursiveList.length };
    });
  }, [decks, cards, now]);

  const activeDeck = useMemo(
    () => (activeDeckId ? decks.find((d) => d.id === activeDeckId) ?? null : null),
    [decks, activeDeckId],
  );

  const activeDeckCards = useMemo(
    () => (activeDeckId ? getDeckCardsRecursive(decks, cards, activeDeckId) : []),
    [decks, cards, activeDeckId],
  );

  const activeDeckParent = useMemo(() => {
    if (!activeDeck?.parentId) return null;
    return decks.find((d) => d.id === activeDeck.parentId) ?? null;
  }, [decks, activeDeck]);

  const activeDeckIsRoot = useMemo(
    () => (activeDeck ? getDeckDepth(decks, activeDeck.id) === 0 : false),
    [decks, activeDeck],
  );

  const activeDeckChildren = useMemo(() => {
    if (!activeDeck) return [];
    return getChildDecks(decks, activeDeck.id).map((child) => {
      const list = cards.filter((c) => c.deckId === child.id);
      const due = list.filter((c) => c.fsrs.state === 'new' || c.fsrs.due <= now).length;
      const mastered = list.filter(
        (c) => c.fsrs.state === 'review' && c.fsrs.stability >= MASTERED_STABILITY_DAYS,
      ).length;
      const learning = list.filter(
        (c) =>
          c.fsrs.state === 'learning' ||
          c.fsrs.state === 'relearning' ||
          (c.fsrs.state === 'review' && c.fsrs.stability < MASTERED_STABILITY_DAYS),
      ).length;
      return {
        deck: child,
        total: list.length,
        due,
        mastered,
        learning,
      };
    });
  }, [decks, cards, activeDeck, now]);

  // Settings updater
  const handleUpdateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);

  // Deck CRUD
  const handleCreateDeck = useCallback(
    async (input: {
      title: string;
      description: string;
      tags: string[];
      parentId?: string | null;
    }) => {
      const ts = Date.now();
      const deck: Deck = {
        id: makeId('deck'),
        parentId: input.parentId ?? null,
        title: input.title,
        description: input.description,
        tags: input.tags,
        createdAt: ts,
        updatedAt: ts,
      };
      setDecks((prev) => [deck, ...prev]);
      await saveDeck(deck);
      setActiveDeckId(deck.id);
      setActiveTab('decks');
      notify(
        deck.parentId
          ? `Đã tạo bộ thẻ con “${deck.title}”.`
          : `Đã tạo bộ thẻ “${deck.title}”.`,
        'success',
      );
    },
    [notify],
  );

  const handleUpdateDeck = useCallback(
    async (
      deckId: string,
      patch: {
        title: string;
        description: string;
        tags: string[];
        parentId?: string | null;
      },
    ) => {
      const existing = decks.find((d) => d.id === deckId);
      if (!existing) return;
      const updated: Deck = {
        ...existing,
        ...patch,
        parentId: patch.parentId !== undefined ? patch.parentId : existing.parentId ?? null,
        updatedAt: Date.now(),
      };
      setDecks((prev) => prev.map((d) => (d.id === deckId ? updated : d)));
      await saveDeck(updated);
      notify('Đã lưu thay đổi bộ thẻ.', 'success');
    },
    [decks, notify],
  );

  const handleDeleteDeck = useCallback(
    async (deckId: string) => {
      const target = decks.find((d) => d.id === deckId);
      const removedIds = new Set(getDescendantDeckIds(decks, deckId));
      const fallbackParentId =
        target?.parentId && !removedIds.has(target.parentId) ? target.parentId : null;

      setDecks((prev) => prev.filter((d) => !removedIds.has(d.id)));
      setCards((prev) => prev.filter((c) => !removedIds.has(c.deckId)));
      setReviewLogs((prev) => prev.filter((l) => !removedIds.has(l.deckId)));
      if (activeDeckId && removedIds.has(activeDeckId)) {
        setActiveDeckId(fallbackParentId);
      }
      await deleteDeck(deckId);
      const subCount = Math.max(0, removedIds.size - 1);
      notify(
        subCount > 0
          ? `Đã xóa bộ thẻ “${target?.title ?? ''}” cùng ${subCount} bộ thẻ con.`
          : `Đã xóa bộ thẻ “${target?.title ?? ''}”.`,
        'info',
      );
    },
    [decks, activeDeckId, notify],
  );

  const handleExportDeckTsv = useCallback(
    (deckId: string) => {
      const deck = decks.find((d) => d.id === deckId);
      const deckCards = getDeckCardsRecursive(decks, cards, deckId);
      if (!deck) return;
      const tsv = exportDeckToText(deckCards, 'tsv', deck);
      const safeName = deck.title
        .toLowerCase()
        .replace(/[^a-z0-9\u00c0-\u1ef9]+/gi, '-')
        .replace(/^-+|-+$/g, '');
      downloadTextFile(`${safeName || 'lexifolio-deck'}.tsv`, tsv, 'text/tab-separated-values;charset=utf-8');
      notify(`Đã xuất ${deckCards.length} thẻ ra tệp TSV (dán trực tiếp vào Quizlet/Excel).`, 'success');
    },
    [decks, cards, notify],
  );

  // Card CRUD
  const handleAddCard = useCallback(
    async (deckId: string, draft: CardDraftPayload) => {
      const ts = Date.now();
      const card: VocabCard = {
        id: makeId('card'),
        deckId,
        term: draft.term,
        definition: draft.definition,
        ipaUk: draft.ipaUk,
        ipaUs: draft.ipaUs,
        audioUkUrl: draft.audioUkUrl,
        audioUsUrl: draft.audioUsUrl,
        ipaSource: draft.ipaSource,
        pos: draft.pos,
        posConfidence: draft.posConfidence,
        posSource: draft.posSource,
        example: draft.example,
        note: draft.note,
        imageDataUrl: draft.imageDataUrl,
        starred: false,
        fsrs: createEmptyFsrsState(ts),
        createdAt: ts,
        updatedAt: ts,
      };
      setCards((prev) => [card, ...prev]);
      await saveCard(card);
      notify(`Đã thêm thẻ “${card.term}”.`, 'success');
    },
    [notify],
  );

  const handleUpdateCard = useCallback(
    async (cardId: string, patch: Partial<VocabCard>) => {
      const existing = cardsRef.current.find((c) => c.id === cardId);
      if (!existing) return;
      const updatedCard: VocabCard = { ...existing, ...patch, updatedAt: Date.now() };
      setCards((prev) => prev.map((c) => (c.id === cardId ? updatedCard : c)));
      await saveCard(updatedCard);
      notify('Đã cập nhật thẻ từ vựng.', 'success');
    },
    [notify],
  );

  const handleBatchUpdateCards = useCallback(async (updatedCards: VocabCard[]) => {
    const map = new Map(updatedCards.map((c) => [c.id, c]));
    setCards((prev) => prev.map((c) => map.get(c.id) ?? c));
    await saveCards(updatedCards);
  }, []);

  const handleDeleteCard = useCallback(
    async (cardId: string) => {
      setCards((prev) => prev.filter((c) => c.id !== cardId));
      setReviewLogs((prev) => prev.filter((l) => l.cardId !== cardId));
      await deleteCard(cardId);
      notify('Đã xóa thẻ từ vựng.', 'info');
    },
    [notify],
  );

  const handleToggleStar = useCallback((cardId: string) => {
    const existing = cardsRef.current.find((c) => c.id === cardId);
    if (!existing) return;
    const nextCard: VocabCard = {
      ...existing,
      starred: !existing.starred,
      updatedAt: Date.now(),
    };
    setCards((prev) => prev.map((c) => (c.id === cardId ? nextCard : c)));
    void saveCard(nextCard);
  }, []);

  // Import completion
  const handleCompleteImport = useCallback(
    async (payload: {
      targetDeckId?: string;
      newDeck?: {
        title: string;
        description: string;
        tags: string[];
        parentId?: string | null;
      };
      cards: VocabCard[];
    }) => {
      const ts = Date.now();
      let destDeckId = payload.targetDeckId;
      let destTitle = decks.find((d) => d.id === destDeckId)?.title ?? '';

      if (!destDeckId && payload.newDeck) {
        const created: Deck = {
          id: makeId('deck'),
          parentId: payload.newDeck.parentId ?? null,
          title: payload.newDeck.title,
          description: payload.newDeck.description,
          tags: payload.newDeck.tags,
          createdAt: ts,
          updatedAt: ts,
        };
        destDeckId = created.id;
        destTitle = created.title;
        setDecks((prev) => [created, ...prev]);
        await saveDeck(created);
      }

      if (!destDeckId) return;

      const finalCards = payload.cards.map((c) => ({
        ...c,
        deckId: destDeckId!,
      }));

      setCards((prev) => [...finalCards, ...prev]);
      await saveCards(finalCards);
      setImportPreselectDeckId(null);
      setActiveDeckId(destDeckId);
      setActiveTab('decks');
      setNow(Date.now());
      notify(`Đã nhập ${finalCards.length} thẻ vào “${destTitle}”.`, 'success');
    },
    [decks, notify],
  );

  // Study Session Launchers
  const handleStartDeckStudy = useCallback(
    (deckId: string, mode: StudyModeId, filterStarredOnly = false) => {
      const deck = decks.find((d) => d.id === deckId);
      if (!deck) return;
      const deckCards = getDeckCardsRecursive(decks, cards, deckId);
      if (deckCards.length === 0) {
        notify('Bộ thẻ này chưa có thẻ nào để học.', 'info');
        return;
      }
      let selected = deckCards;
      if (filterStarredOnly) {
        const starred = deckCards.filter((c) => c.starred);
        if (starred.length > 0) {
          selected = starred;
        } else {
          notify('Chưa có thẻ gắn sao trong bộ này — đang mở toàn bộ thẻ.', 'info');
        }
      }
      const ancestors = getDeckAncestors(decks, deckId);
      const childCount = getChildDecks(decks, deckId).length;
      const deckSubtitle =
        ancestors.length > 1
          ? ancestors.map((d) => d.title).join(' › ')
          : childCount > 0
            ? `${deck.title} · ${childCount} bộ con`
            : undefined;

      setStudySession({
        deck,
        deckSubtitle,
        cardIds: selected.map((c) => c.id),
        initialMode: mode,
        isDailySession: false,
      });
    },
    [decks, cards, notify],
  );

  const handleStartDailyFsrs = useCallback(() => {
    if (cards.length === 0) return;
    const currentNow = Date.now();
    const dueQueue = getDueCards(cards, currentNow, {
      dailyNewLimit: settings.dailyNewLimit,
      dailyReviewLimit: settings.dailyReviewLimit,
    });
    const practiceAhead = dueQueue.length === 0;
    const sessionCards = practiceAhead ? cards : dueQueue;
    const virtualDeck: Deck = {
      id: '__daily_fsrs__',
      title: practiceAhead ? 'Ôn tập thêm hôm nay' : 'Phiên ôn FSRS-5 hôm nay',
      description: practiceAhead
        ? 'Luyện thêm chủ động sau khi đã hoàn thành lịch FSRS hôm nay'
        : 'Tổng hợp thẻ đến hạn ôn tập từ tất cả các bộ thẻ của bạn',
      tags: ['FSRS-5'],
      createdAt: currentNow,
      updatedAt: currentNow,
    };
    setStudySession({
      deck: virtualDeck,
      cardIds: sessionCards.map((c) => c.id),
      initialMode: 'fsrs',
      isDailySession: true,
      initialPracticeAhead: practiceAhead,
    });
  }, [cards, settings.dailyNewLimit, settings.dailyReviewLimit]);

  // Record review & update FSRS-5 state synchronously (returns fresh FsrsCardState for study UI)
  const handleRecordReview = useCallback(
    (
      cardId: string,
      rating: Rating,
      mode: StudyModeId,
      responseMs: number,
    ): FsrsCardState | undefined => {
      const existing = cardsRef.current.find((c) => c.id === cardId);
      if (!existing) return undefined;

      const ts = Date.now();
      const nextFsrs = reviewCard(existing, rating, ts, settings.desiredRetention, {
        enableFuzz: true,
      });
      const updatedCard: VocabCard = {
        ...existing,
        fsrs: nextFsrs,
        updatedAt: ts,
      };
      const logEntry: ReviewLog = {
        id: makeId('log'),
        cardId: existing.id,
        deckId: existing.deckId,
        rating,
        mode,
        responseMs: Math.max(0, Math.round(responseMs)),
        reviewedAt: ts,
        scheduledDays: nextFsrs.scheduledDays,
        stability: nextFsrs.stability,
        difficulty: nextFsrs.difficulty,
      };

      // Synchronously advance cardsRef so rapid consecutive reviews use fresh FSRS state
      cardsRef.current = cardsRef.current.map((c) => (c.id === cardId ? updatedCard : c));
      setCards((prev) => prev.map((card) => (card.id === cardId ? updatedCard : card)));
      setReviewLogs((prev) => [...prev, logEntry]);
      void saveCard(updatedCard);
      void addReviewLog(logEntry);
      setNow(ts);
      return nextFsrs;
    },
    [settings.desiredRetention],
  );

  // Backup / Reset handlers
  const handleExportBackup = useCallback(async () => {
    const backup = await exportFullBackup();
    const dateStamp = getDayKey(Date.now());
    downloadTextFile(
      `lexifolio-backup-${dateStamp}.json`,
      JSON.stringify(backup, null, 2),
      'application/json;charset=utf-8',
    );
    notify('Đã xuất bản sao lưu JSON thành công.', 'success');
  }, [notify]);

  const handleImportBackup = useCallback(
    async (jsonText: string) => {
      try {
        const parsed = importDeckFromJson(jsonText);
        if (parsed.fullBackup) {
          const restored = await importFullBackup(parsed.fullBackup);
          setDecks(restored.decks);
          setCards(restored.cards);
          setReviewLogs(restored.reviewLogs);
          setSettings(restored.settings);
          setActiveDeckId(null);
          setNow(Date.now());
          notify(
            `Đã khôi phục ${restored.decks.length} bộ thẻ và ${restored.cards.length} thẻ từ vựng.`,
            'success',
          );
          return;
        }
        notify('Tệp JSON không phải bản sao lưu toàn bộ của LexiFolio. Hãy dùng mục Nhập nhanh để nhập riêng lẻ.', 'error');
      } catch {
        notify('Tệp JSON không hợp lệ hoặc bị hỏng.', 'error');
      }
    },
    [notify],
  );

  const handleResetDemoData = useCallback(async () => {
    const restored = await resetToStarterData();
    setDecks(restored.decks);
    setCards(restored.cards);
    setReviewLogs(restored.reviewLogs);
    setSettings(restored.settings);
    setActiveDeckId(null);
    setStudySession(null);
    setActiveTab('today');
    setNow(Date.now());
    notify('Đã khôi phục bộ thẻ TOEIC mặc định theo các nhóm chủ đề.', 'success');
  }, [notify]);

  // Navigation helpers
  const handleSelectTab = useCallback((tab: NavTabId) => {
    setActiveTab(tab);
    setActiveDeckId(null);
    if (tab !== 'import') {
      setImportPreselectDeckId(null);
    }
  }, []);

  const handleOpenDeck = useCallback((deckId: string) => {
    setActiveDeckId(deckId);
    setActiveTab('decks');
  }, []);

  const handleGoToImport = useCallback((deckId?: string) => {
    setImportPreselectDeckId(deckId ?? null);
    setActiveDeckId(null);
    setActiveTab('import');
  }, []);

  // Resolve live cards for active study session so star / FSRS updates stay reactive
  const activeStudyCards = useMemo(() => {
    if (!studySession) return [];
    const byId = new Map(cards.map((c) => [c.id, c]));
    return studySession.cardIds
      .map((id) => byId.get(id))
      .filter((c): c is VocabCard => Boolean(c));
  }, [studySession, cards]);

  // Render full-screen focused Study Workspace when studying
  if (studySession && activeStudyCards.length > 0) {
    return (
      <>
        <StudyWorkspace
          deck={studySession.deck}
          deckSubtitle={studySession.deckSubtitle}
          cards={activeStudyCards}
          initialMode={studySession.initialMode}
          initialPracticeAhead={studySession.initialPracticeAhead}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onRecordReview={handleRecordReview}
          onToggleStar={handleToggleStar}
          onExit={() => {
            setStudySession(null);
            setNow(Date.now());
          }}
        />
        <ToastList toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const pageTitle = activeDeck
    ? activeDeck.title
    : activeTab === 'today'
      ? 'Học hôm nay'
      : activeTab === 'decks'
        ? 'Bộ thẻ'
        : activeTab === 'import'
          ? 'Nhập nhanh'
          : activeTab === 'stats'
            ? 'Tiến độ FSRS'
            : 'Cài đặt';

  const toolbarBreadcrumbs: BreadcrumbItem[] | undefined = activeDeck
    ? [
        {
          id: 'root-decks',
          label: 'Bộ thẻ',
          onClick: () => {
            setActiveDeckId(null);
            setActiveTab('decks');
          },
        },
        ...getDeckAncestors(decks, activeDeck.id).map((ancestor, idx, arr) => ({
          id: ancestor.id,
          label: ancestor.title,
          onClick:
            idx < arr.length - 1 ? () => handleOpenDeck(ancestor.id) : undefined,
        })),
      ]
    : undefined;

  const totalActionableDue =
    dueActiveCount + Math.min(memoryStats.newCount, settings.dailyNewLimit);

  return (
    <>
      <AppShell
        activeTab={activeTab}
        activeDeckId={activeDeckId}
        pageTitle={pageTitle}
        breadcrumbs={toolbarBreadcrumbs}
        showBackButton={Boolean(activeDeck)}
        onBack={() =>
          setActiveDeckId(activeDeckParent ? activeDeckParent.id : null)
        }
        totalDueCount={totalActionableDue}
        deckSummaries={deckSummaries}
        onSelectTab={handleSelectTab}
        onSelectDeck={handleOpenDeck}
      >
        {!loaded ? (
          <div className="surface-card" role="status" aria-live="polite">
            <p className="t-callout t-secondary">Đang tải kho từ vựng LexiFolio…</p>
          </div>
        ) : activeDeck ? (
          <DeckDetailView
            deck={activeDeck}
            parentDeck={activeDeckParent}
            isRootDeck={activeDeckIsRoot}
            childDecks={activeDeckChildren}
            cards={activeDeckCards}
            settings={settings}
            now={now}
            onUpdateSettings={handleUpdateSettings}
            onStartStudy={(mode, starredOnly) =>
              handleStartDeckStudy(activeDeck.id, mode, starredOnly)
            }
            onOpenDeck={handleOpenDeck}
            onStartSubDeckStudy={(subDeckId, mode) =>
              handleStartDeckStudy(subDeckId, mode)
            }
            onCreateSubDeck={(subInput) =>
              handleCreateDeck({ ...subInput, parentId: activeDeck.id })
            }
            onAddCard={(draft) => handleAddCard(activeDeck.id, draft)}
            onUpdateCard={handleUpdateCard}
            onBatchUpdateCards={handleBatchUpdateCards}
            onDeleteCard={handleDeleteCard}
            onToggleStar={handleToggleStar}
            onGoToImport={() => handleGoToImport(activeDeck.id)}
            onCompressImage={compressImageFile}
            onNotify={notify}
          />
        ) : activeTab === 'today' ? (
          <TodayView
            decks={decks}
            cards={cards}
            settings={settings}
            now={now}
            avgRetrievability={memoryStats.averageRetrievability}
            dueCardsCount={dueActiveCount}
            newCardsCount={memoryStats.newCount}
            masteredCardsCount={memoryStats.masteredCount}
            reviewedTodayCount={reviewedTodayCount}
            streakDays={streakDays}
            onStartDailyFsrs={handleStartDailyFsrs}
            onOpenDeck={handleOpenDeck}
            onStartDeckStudy={handleStartDeckStudy}
            onGoToImport={() => handleGoToImport()}
            onGoToStats={() => handleSelectTab('stats')}
          />
        ) : activeTab === 'decks' ? (
          <DecksView
            decks={decks}
            cards={cards}
            now={now}
            onOpenDeck={handleOpenDeck}
            onStartStudy={handleStartDeckStudy}
            onCreateDeck={handleCreateDeck}
            onUpdateDeck={handleUpdateDeck}
            onDeleteDeck={handleDeleteDeck}
            onExportDeckTsv={handleExportDeckTsv}
            onGoToImport={handleGoToImport}
          />
        ) : activeTab === 'import' ? (
          <ImportView
            decks={decks}
            cards={cards}
            preselectedDeckId={importPreselectDeckId}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onCompressImage={compressImageFile}
            onCompleteImport={handleCompleteImport}
            onNotify={notify}
          />
        ) : activeTab === 'stats' ? (
          <StatsView
            decks={decks}
            cards={cards}
            reviewLogs={reviewLogs}
            settings={settings}
            avgRetrievability={memoryStats.averageRetrievability}
            avgStability={memoryStats.averageStability}
            streakDays={streakDays}
            reviewedTodayCount={reviewedTodayCount}
            newCount={memoryStats.newCount}
            learningCount={memoryStats.learningCount + memoryStats.relearningCount}
            reviewCount={memoryStats.reviewCount}
            masteredCount={memoryStats.masteredCount}
            leechCards={leechCards}
            forecast={forecast}
            computeRetentionCurve={(s, maxDays) => getRetentionCurve(s, maxDays, 30)}
            onStartDeckStudy={handleStartDeckStudy}
          />
        ) : (
          <SettingsView
            settings={settings}
            totalDecks={decks.length}
            totalCards={cards.length}
            totalReviews={reviewLogs.length}
            onUpdateSettings={handleUpdateSettings}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetDemoData={handleResetDemoData}
          />
        )}
      </AppShell>

      <ToastList toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
