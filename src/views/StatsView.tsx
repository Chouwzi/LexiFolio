import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  Flame,
  Sparkles,
} from 'lucide-react';
import {
  STUDY_MODE_META,
  type Deck,
  type ReviewLog,
  type StudyModeId,
  type UserSettings,
  type VocabCard,
} from '../types/vocab';
import { LEECH_LAPSE_THRESHOLD } from '../engine/fsrs';
import { Button, EmptyState, SegmentedControl } from '../components/ui';

export interface RetentionPoint {
  day: number;
  retrievability: number;
}

export interface ForecastBucket {
  dayOffset: number;
  label: string;
  count: number;
}

export interface StatsViewProps {
  decks: Deck[];
  cards: VocabCard[];
  reviewLogs: ReviewLog[];
  settings: UserSettings;
  avgRetrievability: number;
  avgStability: number;
  streakDays: number;
  reviewedTodayCount: number;
  newCount: number;
  learningCount: number;
  reviewCount: number;
  masteredCount: number;
  leechCards: VocabCard[];
  forecast: ForecastBucket[];
  computeRetentionCurve: (stability: number, maxDays: number) => RetentionPoint[];
  onStartDeckStudy: (deckId: string, mode: StudyModeId) => void;
}

type CurvePreset = 'avg' | 's3' | 's10' | 's30';

export function StatsView({
  decks,
  cards,
  reviewLogs,
  settings,
  avgRetrievability,
  avgStability,
  streakDays,
  reviewedTodayCount,
  newCount,
  learningCount,
  reviewCount,
  masteredCount,
  leechCards,
  forecast,
  computeRetentionCurve,
  onStartDeckStudy,
}: StatsViewProps) {
  const [curvePreset, setCurvePreset] = useState<CurvePreset>('avg');

  const deckNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of decks) m.set(d.id, d.title);
    return m;
  }, [decks]);

  const activeStability = useMemo(() => {
    if (curvePreset === 's3') return 3;
    if (curvePreset === 's10') return 10;
    if (curvePreset === 's30') return 30;
    return Math.max(1, Number(avgStability.toFixed(1)) || 5);
  }, [curvePreset, avgStability]);

  const maxCurveDays = activeStability >= 20 ? 60 : 30;
  const curvePoints = useMemo(
    () => computeRetentionCurve(activeStability, maxCurveDays),
    [computeRetentionCurve, activeStability, maxCurveDays],
  );

  const retentionTargetPct = Math.round(settings.desiredRetention * 100);
  const avgRetentionPct = Math.round(avgRetrievability * 100);

  // Compute SVG geometry for charts (padT=24 reserves clean headroom above peak bar labels)
  const chartW = 460;
  const chartH = 216;
  const padL = 38;
  const padR = 16;
  const padT = 24;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const curvePath = useMemo(() => {
    if (curvePoints.length === 0) return '';
    return curvePoints
      .map((pt, idx) => {
        const x = padL + (pt.day / maxCurveDays) * plotW;
        const y = padT + (1 - Math.max(0, Math.min(1, pt.retrievability))) * plotH;
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [curvePoints, maxCurveDays, plotW, plotH]);

  const curveAreaPath = useMemo(() => {
    if (!curvePath) return '';
    const lastX = padL + plotW;
    const baseY = padT + plotH;
    return `${curvePath} L${lastX.toFixed(1)},${baseY.toFixed(1)} L${padL.toFixed(1)},${baseY.toFixed(1)} Z`;
  }, [curvePath, plotW, plotH]);

  const targetLineY = padT + (1 - settings.desiredRetention) * plotH;

  // Approximate optimal review day from power-law inverse
  const optimalIntervalDay = useMemo(() => {
    const factor = 19 / 81;
    const raw = (activeStability / factor) * (Math.pow(settings.desiredRetention, -2) - 1);
    return Math.max(1, Math.round(raw));
  }, [activeStability, settings.desiredRetention]);

  // Forecast bar geometry
  const maxForecast = useMemo(
    () => Math.max(4, ...forecast.map((b) => b.count)),
    [forecast],
  );

  // Maturity shares
  const total = cards.length;
  const nonMasteredReview = Math.max(0, reviewCount - masteredCount);
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

  // Mode breakdown
  const modeCounts = useMemo(() => {
    const counts = new Map<StudyModeId, number>();
    for (const log of reviewLogs) {
      counts.set(log.mode, (counts.get(log.mode) ?? 0) + 1);
    }
    const allModes = Object.values(STUDY_MODE_META).map((meta) => ({
      meta,
      count: counts.get(meta.id) ?? 0,
    }));
    const maxCount = Math.max(1, ...allModes.map((m) => m.count));
    return { items: allModes, maxCount };
  }, [reviewLogs]);

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="t-title-1">Tiến độ &amp; Khoa học ghi nhớ</h1>
          <p className="page-header__meta">
            Phân tích mô hình trí nhớ DSR (Độ khó · Độ ổn định · Xác suất nhớ) theo chuẩn FSRS-5.
          </p>
        </div>
      </header>

      <div className="metric-grid metric-grid--4" aria-label="Tóm tắt tiến độ học tập">
        <div className="metric-tile metric-tile--card">
          <div className="metric-tile__label">
            <Activity size={14} strokeWidth={2} aria-hidden="true" />
            <span>Xác suất nhớ TB</span>
          </div>
          <div className="metric-tile__value">{avgRetentionPct}%</div>
          <div className="metric-tile__sub">Mục tiêu {retentionTargetPct}%</div>
        </div>

        <div className="metric-tile metric-tile--card">
          <div className="metric-tile__label">
            <Flame size={14} strokeWidth={2} aria-hidden="true" />
            <span>Chuỗi học tập</span>
          </div>
          <div className="metric-tile__value">{streakDays} ngày</div>
          <div className="metric-tile__sub">Hôm nay: {reviewedTodayCount} lượt</div>
        </div>

        <div className="metric-tile metric-tile--card">
          <div className="metric-tile__label">
            <Award size={14} strokeWidth={2} aria-hidden="true" />
            <span>Thẻ thành thạo</span>
          </div>
          <div className="metric-tile__value">{masteredCount}</div>
          <div className="metric-tile__sub">
            {pct(masteredCount)}% tổng số {total} thẻ
          </div>
        </div>

        <div className="metric-tile metric-tile--card">
          <div className="metric-tile__label">
            <AlertTriangle size={14} strokeWidth={2} aria-hidden="true" />
            <span>Thẻ khó (Leech)</span>
          </div>
          <div className="metric-tile__value">{leechCards.length}</div>
          <div className="metric-tile__sub">Quên từ {LEECH_LAPSE_THRESHOLD} lần trở lên</div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="charts-grid">
        {/* FSRS-5 Retention Curve */}
        <section className="chart-card" aria-label="Đường cong quên lãng FSRS-5">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div>
              <h2 className="t-title-3">Đường cong trí nhớ FSRS-5</h2>
              <p className="t-footnote t-secondary">
                Với độ ổn định S = <strong className="t-num">{activeStability} ngày</strong>, thời điểm ôn tối ưu để giữ mức {retentionTargetPct}% là sau{' '}
                <strong className="t-num">{optimalIntervalDay} ngày</strong>.
              </p>
            </div>
            <SegmentedControl
              ariaLabel="Chọn độ ổn định để xem đường cong trí nhớ"
              value={curvePreset}
              onChange={setCurvePreset}
              options={[
                { value: 'avg', label: 'Trung bình' },
                { value: 's3', label: 'S=3n' },
                { value: 's10', label: 'S=10n' },
                { value: 's30', label: 'S=30n' },
              ]}
            />
          </div>

          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="chart-svg"
            role="img"
            aria-label={`Biểu đồ xác suất ghi nhớ trong ${maxCurveDays} ngày với độ ổn định ${activeStability} ngày`}
          >
            {[100, 90, 75, 50, 25].map((pctTick) => {
              const y = padT + (1 - pctTick / 100) * plotH;
              return (
                <g key={pctTick}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={padL + plotW}
                    y2={y}
                    className="chart-grid-line"
                  />
                  <text x={padL - 8} y={y + 4} textAnchor="end" className="chart-axis-text">
                    {pctTick}%
                  </text>
                </g>
              );
            })}

            {/* Desired retention target reference line */}
            <line
              x1={padL}
              y1={targetLineY}
              x2={padL + plotW}
              y2={targetLineY}
              stroke="var(--green-text)"
              strokeWidth={1.5}
              strokeDasharray="5 4"
            />
            <text
              x={padL + plotW}
              y={targetLineY - 5}
              textAnchor="end"
              fill="var(--green-text)"
              fontSize="11"
              fontWeight="600"
            >
              Mục tiêu {retentionTargetPct}%
            </text>

            {/* Area & Curve */}
            <path d={curveAreaPath} fill="var(--accent-tint)" />
            <path
              d={curvePath}
              fill="none"
              stroke="var(--accent-fill)"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* X-axis day ticks */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const d = Math.round(ratio * maxCurveDays);
              const x = padL + ratio * plotW;
              return (
                <text
                  key={ratio}
                  x={x}
                  y={chartH - 6}
                  textAnchor="middle"
                  className="chart-axis-text"
                >
                  {d === 0 ? 'Ngày 0' : `+${d}n`}
                </text>
              );
            })}
          </svg>
        </section>

        {/* 14-day Forecast */}
        <section className="chart-card" aria-label="Dự báo số thẻ cần ôn 14 ngày tới">
          <div>
            <h2 className="t-title-3">Dự báo lịch ôn 14 ngày tới</h2>
            <p className="t-footnote t-secondary">
              Tổng số thẻ đến hạn dự kiến theo lịch FSRS-5 hiện tại.
            </p>
          </div>

          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="chart-svg"
            role="img"
            aria-label="Biểu đồ cột dự báo số lượng thẻ đến hạn trong 14 ngày tới"
          >
            {[0, 0.5, 1].map((r) => {
              const y = padT + (1 - r) * plotH;
              const val = Math.round(r * maxForecast);
              return (
                <g key={r}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={padL + plotW}
                    y2={y}
                    className="chart-grid-line"
                  />
                  <text x={padL - 8} y={y + 4} textAnchor="end" className="chart-axis-text">
                    {val}
                  </text>
                </g>
              );
            })}

            {forecast.map((bucket, idx) => {
              const step = plotW / Math.max(1, forecast.length);
              const barW = Math.max(10, step - 8);
              const barH = (bucket.count / maxForecast) * plotH;
              const x = padL + idx * step + (step - barW) / 2;
              const y = padT + plotH - barH;
              const isToday = bucket.dayOffset === 0;
              return (
                <g key={bucket.dayOffset}>
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={Math.max(2, barH)}
                    rx={4}
                    fill={isToday ? 'var(--accent-fill)' : 'var(--accent)'}
                    opacity={isToday ? 1 : 0.72}
                  />
                  {bucket.count > 0 ? (
                    <text
                      x={x + barW / 2}
                      y={y - 5}
                      textAnchor="middle"
                      className="chart-axis-text"
                      fontWeight="600"
                    >
                      {bucket.count}
                    </text>
                  ) : null}
                  {idx === 0 ||
                  idx === forecast.length - 1 ||
                  (idx % 3 === 0 && idx < forecast.length - 2) ? (
                    <text
                      x={x + barW / 2}
                      y={chartH - 6}
                      textAnchor="middle"
                      className="chart-axis-text"
                    >
                      {bucket.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        </section>
      </div>

      {/* Maturity & Mode Breakdown */}
      <div className="charts-grid">
        <section className="chart-card" aria-label="Phân bổ mức độ ghi nhớ thẻ">
          <h2 className="t-title-3">Độ chín của kho từ vựng</h2>
          <p className="t-footnote t-secondary">
            Theo dõi quá trình chuyển dịch từ thẻ mới sang trí nhớ dài hạn (ổn định &ge; 21 ngày).
          </p>

          <div
            className="maturity-bar"
            role="img"
            aria-label={`Thành thạo ${masteredCount}, Đang ôn ${nonMasteredReview}, Đang học ${learningCount}, Mới ${newCount}`}
          >
            {masteredCount > 0 ? (
              <div
                style={{
                  width: `${(masteredCount / Math.max(1, total)) * 100}%`,
                  background: 'var(--green)',
                }}
              />
            ) : null}
            {nonMasteredReview > 0 ? (
              <div
                style={{
                  width: `${(nonMasteredReview / Math.max(1, total)) * 100}%`,
                  background: 'var(--accent)',
                }}
              />
            ) : null}
            {learningCount > 0 ? (
              <div
                style={{
                  width: `${(learningCount / Math.max(1, total)) * 100}%`,
                  background: 'var(--orange)',
                }}
              />
            ) : null}
            {newCount > 0 ? (
              <div
                style={{
                  width: `${(newCount / Math.max(1, total)) * 100}%`,
                  background: 'var(--fill)',
                }}
              />
            ) : null}
          </div>

          <div className="maturity-legend">
            <div className="maturity-legend__item">
              <span className="row-wrap" style={{ gap: 8 }}>
                <span className="maturity-dot" style={{ background: 'var(--green)' }} />
                <span>Thành thạo (&ge;21n)</span>
              </span>
              <strong className="t-num">
                {masteredCount} ({pct(masteredCount)}%)
              </strong>
            </div>

            <div className="maturity-legend__item">
              <span className="row-wrap" style={{ gap: 8 }}>
                <span className="maturity-dot" style={{ background: 'var(--accent)' }} />
                <span>Đang ôn tập</span>
              </span>
              <strong className="t-num">
                {nonMasteredReview} ({pct(nonMasteredReview)}%)
              </strong>
            </div>

            <div className="maturity-legend__item">
              <span className="row-wrap" style={{ gap: 8 }}>
                <span className="maturity-dot" style={{ background: 'var(--orange)' }} />
                <span>Đang học / Học lại</span>
              </span>
              <strong className="t-num">
                {learningCount} ({pct(learningCount)}%)
              </strong>
            </div>

            <div className="maturity-legend__item">
              <span className="row-wrap" style={{ gap: 8 }}>
                <span className="maturity-dot" style={{ background: 'var(--gray)' }} />
                <span>Thẻ mới</span>
              </span>
              <strong className="t-num">
                {newCount} ({pct(newCount)}%)
              </strong>
            </div>
          </div>
        </section>

        <section className="chart-card" aria-label="Phân bổ theo chế độ học">
          <div className="row-between">
            <div>
              <h2 className="t-title-3">Hoạt động theo chế độ học</h2>
              <p className="t-footnote t-secondary">
                Tổng {reviewLogs.length} lượt ghi nhận từ mọi chế độ ôn luyện.
              </p>
            </div>
            <BarChart3 size={18} strokeWidth={1.75} className="t-secondary" aria-hidden="true" />
          </div>

          <div className="stack-2">
            {modeCounts.items.map(({ meta, count }) => {
              const widthPct = Math.round((count / modeCounts.maxCount) * 100);
              return (
                <div key={meta.id} className="stack-2" style={{ gap: 4 }}>
                  <div className="row-between">
                    <span className="t-footnote">{meta.labelVi}</span>
                    <span className="t-footnote t-secondary t-num">{count} lượt</span>
                  </div>
                  <div className="progress-track" style={{ height: 6 }}>
                    <div
                      style={{
                        width: `${count > 0 ? Math.max(4, widthPct) : 0}%`,
                        background: 'var(--accent-fill)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Leech Monitor */}
      <div className="section-heading">
        <div>
          <h2 className="t-title-2">Theo dõi thẻ hay quên (Leech)</h2>
          <p className="t-footnote t-secondary">
            Các từ bị quên nhiều lần nên được bổ sung hình ảnh gợi nhớ hoặc câu ví dụ cá nhân.
          </p>
        </div>
      </div>

      {leechCards.length === 0 ? (
        <EmptyState
          icon={<Sparkles size={24} strokeWidth={1.75} />}
          title="Chưa có thẻ hay quên nào"
          description={`Khi một thẻ bị đánh dấu Quên từ ${LEECH_LAPSE_THRESHOLD} lần trở lên, LexiFolio sẽ tự động gom vào đây để bạn ưu tiên củng cố.`}
        />
      ) : (
        <div className="grouped-list">
          {leechCards.slice(0, 12).map((card) => (
            <div key={card.id} className="grouped-row">
              <div className="grouped-row__main">
                <div className="row-wrap" style={{ gap: 8 }}>
                  <span className="grouped-row__title">{card.term}</span>
                  <span className="pill pill--red t-num">
                    <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
                    Quên {card.fsrs.lapses} lần
                  </span>
                  <span className="pill pill--neutral t-num">
                    Độ khó D={card.fsrs.difficulty.toFixed(1)}
                  </span>
                </div>
                <div className="grouped-row__subtitle">
                  {card.definition} · {deckNameMap.get(card.deckId) ?? 'Bộ thẻ'}
                </div>
              </div>
              <div className="grouped-row__trailing">
                <Button
                  variant="tinted"
                  size="sm"
                  onClick={() => onStartDeckStudy(card.deckId, 'learn')}
                >
                  <BookOpen size={15} strokeWidth={1.75} aria-hidden="true" />
                  <span>Luyện ngay</span>
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
