import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  ChevronRight,
  FilePlus2,
  Flame,
  Layers,
  Play,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { Deck, StudyModeId, UserSettings, VocabCard } from '../types/vocab';
import {
  getChildDecks,
  getDeckCardsRecursive,
  getRootDecks,
} from '../engine/deckTree';
import { Button, EmptyState } from '../components/ui';

export interface TodayViewProps {
  decks: Deck[];
  cards: VocabCard[];
  settings: UserSettings;
  now: number;
  avgRetrievability: number;
  dueCardsCount: number;
  newCardsCount: number;
  masteredCardsCount: number;
  reviewedTodayCount: number;
  streakDays: number;
  onStartDailyFsrs: () => void;
  onOpenDeck: (deckId: string) => void;
  onStartDeckStudy: (deckId: string, mode: StudyModeId) => void;
  onGoToImport: () => void;
  onGoToStats: () => void;
}

function summarizeCards(list: VocabCard[], now: number) {
  const total = list.length;
  const due = list.filter((c) => c.fsrs.state !== 'new' && c.fsrs.due <= now).length;
  const fresh = list.filter((c) => c.fsrs.state === 'new').length;
  const mastered = list.filter(
    (c) => c.fsrs.state === 'review' && c.fsrs.stability >= 21,
  ).length;
  const learning = list.filter(
    (c) =>
      c.fsrs.state === 'learning' ||
      c.fsrs.state === 'relearning' ||
      (c.fsrs.state === 'review' && c.fsrs.stability < 21),
  ).length;
  return { total, due, fresh, dueOrNew: due + fresh, mastered, learning };
}

export function TodayView({
  decks,
  cards,
  settings,
  now,
  avgRetrievability,
  dueCardsCount,
  newCardsCount,
  masteredCardsCount,
  reviewedTodayCount,
  streakDays,
  onStartDailyFsrs,
  onOpenDeck,
  onStartDeckStudy,
  onGoToImport,
  onGoToStats,
}: TodayViewProps) {
  const [expandedRoots, setExpandedRoots] = useState<Record<string, boolean>>({});
  const rootEntries = useMemo(() => {
    const roots = getRootDecks(decks);
    return roots
      .map((deck) => {
        const recursiveCards = getDeckCardsRecursive(decks, cards, deck.id);
        const summary = summarizeCards(recursiveCards, now);
        const childDecks = getChildDecks(decks, deck.id).map((child) => ({
          deck: child,
          ...summarizeCards(
            cards.filter((c) => c.deckId === child.id),
            now,
          ),
        }));
        return {
          deck,
          ...summary,
          childDecks,
        };
      })
      .sort((a, b) => b.dueOrNew - a.dueOrNew);
  }, [decks, cards, now]);

  const retentionTargetPct = Math.round(settings.desiredRetention * 100);
  const avgRetentionPct = Math.round(avgRetrievability * 100);
  const actionableCount = dueCardsCount + Math.min(newCardsCount, settings.dailyNewLimit);

  return (
    <div>
      <section className="today-hero" aria-label="Tổng quan lịch ôn hôm nay">
        <div>
          <div className="today-hero__eyebrow">
            <Sparkles size={15} strokeWidth={2} aria-hidden="true" />
            <span>Nhịp ôn FSRS-5 hôm nay</span>
          </div>

          <h1 className="t-title-1">
            {actionableCount > 0 ? (
              <>
                <span className="t-num">{actionableCount}</span> thẻ sẵn sàng để ôn ngay
              </>
            ) : (
              'Bạn đã hoàn tất lịch ôn hôm nay'
            )}
          </h1>

          <p className="t-callout t-secondary" style={{ marginTop: 10 }}>
            {actionableCount > 0
              ? `Gồm ${dueCardsCount} thẻ đến hạn ôn lại và ${Math.min(
                  newCardsCount,
                  settings.dailyNewLimit,
                )} thẻ mới. Mọi chế độ luyện tập và kiểm tra đều tự động đồng bộ lịch ôn FSRS-5 cho mục tiêu ${retentionTargetPct}%.`
              : `Độ bền trí nhớ trung bình đạt ${avgRetentionPct}%. Bạn có thể ôn tự do, luyện nghe chép hoặc nhập thêm nhóm từ vựng mới.`}
          </p>

          <div className="today-hero__cta-row">
            {cards.length > 0 ? (
              <Button variant="prominent" onClick={onStartDailyFsrs}>
                <Play size={17} strokeWidth={2} aria-hidden="true" />
                <span>
                  {actionableCount > 0 ? 'Bắt đầu ôn thông minh' : 'Ôn tập thêm ngay'}
                </span>
              </Button>
            ) : null}
            <Button variant="tinted" onClick={onGoToImport}>
              <FilePlus2 size={17} strokeWidth={1.75} aria-hidden="true" />
              <span>Nhập nhanh từ Quizlet</span>
            </Button>
          </div>
        </div>

        <div className="metric-grid" aria-label="Chỉ số trí nhớ nhanh">
          <div className="metric-tile">
            <div className="metric-tile__label">
              <Activity size={14} strokeWidth={2} aria-hidden="true" />
              <span>Độ bền trí nhớ</span>
            </div>
            <div className="metric-tile__value">{avgRetentionPct}%</div>
            <div className="metric-tile__sub">Mục tiêu {retentionTargetPct}%</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile__label">
              <TrendingUp size={14} strokeWidth={2} aria-hidden="true" />
              <span>Đã ôn hôm nay</span>
            </div>
            <div className="metric-tile__value">{reviewedTodayCount}</div>
            <div className="metric-tile__sub">Giới hạn {settings.dailyReviewLimit} lượt</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile__label">
              <Flame size={14} strokeWidth={2} aria-hidden="true" />
              <span>Chuỗi ngày học</span>
            </div>
            <div className="metric-tile__value">{streakDays}</div>
            <div className="metric-tile__sub">ngày liên tiếp</div>
          </div>

          <div className="metric-tile">
            <div className="metric-tile__label">
              <Award size={14} strokeWidth={2} aria-hidden="true" />
              <span>Đã thành thạo</span>
            </div>
            <div className="metric-tile__value">{masteredCardsCount}</div>
            <div className="metric-tile__sub">trên {cards.length} thẻ</div>
          </div>
        </div>
      </section>

      <div className="section-heading">
        <div>
          <h2 className="t-title-2">Bộ thẻ của bạn</h2>
          <p className="t-footnote t-secondary">
            Học gộp cả bộ thẻ lớn hoặc chọn trực tiếp từng nhóm chủ đề bên trong.
          </p>
        </div>
        <Button variant="plain" size="sm" onClick={onGoToStats}>
          Xem biểu đồ FSRS
        </Button>
      </div>

      {rootEntries.length === 0 ? (
        <EmptyState
          icon={<Layers size={26} strokeWidth={1.75} />}
          title="Chưa có bộ thẻ học nào"
          description="Dán danh sách từ vựng từ Quizlet, Excel hoặc Google Docs để tự động nhận diện từ loại và phiên âm IPA chuẩn UK/US."
          action={
            <Button variant="prominent" onClick={onGoToImport}>
              <FilePlus2 size={18} strokeWidth={1.75} aria-hidden="true" />
              <span>Nhập bộ thẻ đầu tiên</span>
            </Button>
          }
        />
      ) : (
        <div
          className={[
            'deck-grid',
            rootEntries.length === 1 ? 'deck-grid--single' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {rootEntries.map(
            ({ deck, total, due, fresh, dueOrNew, mastered, learning, childDecks }) => {
              const masteredPct = total > 0 ? Math.round((mastered / total) * 100) : 0;
              const learningPct = total > 0 ? Math.round((learning / total) * 100) : 0;

              return (
                <article key={deck.id} className="deck-card">
                  <button
                    type="button"
                    className="deck-card__head-link"
                    onClick={() => onOpenDeck(deck.id)}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h3 className="deck-card__title">{deck.title}</h3>
                      {deck.description ? (
                        <p className="deck-card__desc">{deck.description}</p>
                      ) : null}
                    </div>
                    <ChevronRight
                      size={18}
                      strokeWidth={1.75}
                      className="t-secondary"
                      style={{ flexShrink: 0, marginTop: 3 }}
                      aria-hidden="true"
                    />
                  </button>

                  <div className="deck-card__meta-line">
                    <span>{total} thẻ</span>
                    {childDecks.length > 0 ? <span> · {childDecks.length} nhóm chủ đề</span> : null}
                    {total === 0 ? (
                      <span> · Chưa có thẻ</span>
                    ) : dueOrNew === 0 ? (
                      <span className="meta-green"> · Đã xong hôm nay</span>
                    ) : (
                      <>
                        {due > 0 ? <span className="meta-orange"> · {due} đến hạn</span> : null}
                        {fresh > 0 ? <span className="meta-accent"> · {fresh} mới</span> : null}
                      </>
                    )}
                  </div>

                  <div className="deck-card__progress-row">
                    <div className="deck-card__progress-meta">
                      <span>Thành thạo: {masteredPct}%</span>
                      <span>Đang học: {learning}</span>
                    </div>
                    <div
                      className="progress-track"
                      role="progressbar"
                      aria-label={`Mức độ thành thạo ${deck.title}`}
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

                  {childDecks.length > 0 ? (
                    <div className="subdeck-strip" aria-label={`Các nhóm chủ đề trong ${deck.title}`}>
                      <div className="subdeck-strip__header">
                        <span>Nhóm chủ đề ({childDecks.length})</span>
                        {childDecks.length > 4 ? (
                          <Button
                            variant="plain"
                            size="sm"
                            onClick={() =>
                              setExpandedRoots((prev) => ({
                                ...prev,
                                [deck.id]: !prev[deck.id],
                              }))
                            }
                          >
                            {expandedRoots[deck.id]
                              ? 'Thu gọn'
                              : `Xem tất cả ${childDecks.length} nhóm`}
                          </Button>
                        ) : null}
                      </div>
                      <div className="subdeck-grid">
                        {(expandedRoots[deck.id]
                          ? childDecks
                          : childDecks.slice(0, 4)
                        ).map((child) => (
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
                                  ) : child.dueOrNew > 0 ? (
                                    <span className="meta-accent"> · {child.dueOrNew} cần ôn</span>
                                  ) : (
                                    <span className="meta-green"> · Đã xong</span>
                                  )}
                                </div>
                              </div>
                              <ChevronRight
                                size={16}
                                strokeWidth={1.75}
                                className="t-secondary"
                                style={{ flexShrink: 0 }}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="deck-card__modes">
                    <button
                      type="button"
                      className="mode-chip mode-chip--primary"
                      disabled={total === 0}
                      onClick={() => onStartDeckStudy(deck.id, 'fsrs')}
                    >
                      <Sparkles size={14} strokeWidth={1.85} aria-hidden="true" />
                      <span>Ôn FSRS</span>
                    </button>
                    <button
                      type="button"
                      className="mode-chip"
                      disabled={total === 0}
                      onClick={() => onStartDeckStudy(deck.id, 'learn')}
                    >
                      Luyện tập
                    </button>
                    <button
                      type="button"
                      className="mode-chip"
                      disabled={total === 0}
                      onClick={() => onStartDeckStudy(deck.id, 'test')}
                    >
                      Kiểm tra
                    </button>
                  </div>
                </article>
              );
            },
          )}
        </div>
      )}
    </div>
  );
}
