import React, { useRef, useState } from 'react';
import {
  Download,
  Minus,
  Plus,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { Accent, UserSettings } from '../types/vocab';
import {
  Button,
  GroupedRow,
  GroupedSection,
  SegmentedControl,
  Sheet,
  Switch,
} from '../components/ui';

export interface SettingsViewProps {
  settings: UserSettings;
  totalDecks: number;
  totalCards: number;
  totalReviews: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => Promise<void>;
  onResetDemoData: () => Promise<void>;
}

const SPEED_OPTIONS = [
  { value: '0.75', label: '0.75×' },
  { value: '1', label: '1.0×' },
  { value: '1.15', label: '1.15×' },
];

const ACCENT_OPTIONS: { value: Accent; label: string }[] = [
  { value: 'uk', label: 'Anh–Anh (UK)' },
  { value: 'us', label: 'Anh–Mỹ (US)' },
];

function getRetentionGuidance(pct: number): string {
  if (pct <= 84) {
    return 'Nhịp ôn nhẹ, khoảng cách giãn rộng hơn — phù hợp khi bạn muốn giảm tải ôn tập mỗi ngày.';
  }
  if (pct <= 90) {
    return 'Cân bằng tối ưu giữa khả năng nhớ lâu dài và số thẻ cần ôn hàng ngày (khuyến nghị của FSRS-5).';
  }
  return 'Độ chắc chắn ghi nhớ cao cho giai đoạn nước rút IELTS/thi cử — số lượt ôn mỗi ngày sẽ tăng lên.';
}

export function SettingsView({
  settings,
  totalDecks,
  totalCards,
  totalReviews,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
  onResetDemoData,
}: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const retentionPct = Math.round(settings.desiredRetention * 100);
  const speedKey =
    settings.speechRate <= 0.85 ? '0.75' : settings.speechRate >= 1.1 ? '1.15' : '1';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      await onImportBackup(text);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleConfirmReset = async () => {
    setBusy(true);
    try {
      await onResetDemoData();
      setConfirmResetOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="t-title-1">Cài đặt</h1>
          <p className="page-header__meta">
            Tùy chỉnh phát âm Anh–Anh / Anh–Mỹ, tham số ghi nhớ FSRS-5 và sao lưu dữ liệu.
          </p>
        </div>
      </header>

      <GroupedSection
        title="Phát âm & Hiển thị"
        footer="Giao diện sáng/tối và độ tương phản tự động đồng bộ theo cài đặt hệ thống của thiết bị."
      >
        <GroupedRow
          title="Giọng phát âm mặc định"
          subtitle="Ưu tiên âm thanh và phiên âm IPA tương ứng khi mở thẻ mới"
          trailing={
            <SegmentedControl
              ariaLabel="Chọn giọng phát âm mặc định"
              options={ACCENT_OPTIONS}
              value={settings.defaultAccent}
              onChange={(defaultAccent) => onUpdateSettings({ defaultAccent })}
            />
          }
        />

        <GroupedRow
          title="Tốc độ đọc"
          subtitle="Áp dụng cho trình đọc giọng nói UK/US"
          trailing={
            <SegmentedControl
              ariaLabel="Chọn tốc độ đọc"
              options={SPEED_OPTIONS}
              value={speedKey}
              onChange={(val) => onUpdateSettings({ speechRate: Number(val) })}
            />
          }
        />

        <GroupedRow
          title="Tự động phát âm khi mở thẻ"
          subtitle="Phát ngay từ vựng để tăng kết nối thính giác"
          trailing={
            <Switch
              checked={settings.autoPlayAudio}
              onChange={(autoPlayAudio) => onUpdateSettings({ autoPlayAudio })}
              ariaLabel="Bật hoặc tắt tự động phát âm khi mở thẻ"
            />
          }
        />

        <GroupedRow
          title="Hiển thị IPA ở mặt trước thẻ"
          subtitle="Xem phiên âm chuẩn ngay cùng từ tiếng Anh"
          trailing={
            <Switch
              checked={settings.showIpaOnFront}
              onChange={(showIpaOnFront) => onUpdateSettings({ showIpaOnFront })}
              ariaLabel="Bật hoặc tắt hiển thị IPA ở mặt trước thẻ"
            />
          }
        />

        <GroupedRow
          title="Hiển thị nhãn từ loại (POS)"
          subtitle="Hiển thị Danh từ, Động từ, Cụm động từ, Thành ngữ được nhận diện"
          trailing={
            <Switch
              checked={settings.showPosBadge}
              onChange={(showPosBadge) => onUpdateSettings({ showPosBadge })}
              ariaLabel="Bật hoặc tắt hiển thị nhãn từ loại"
            />
          }
        />
      </GroupedSection>

      <GroupedSection
        title="Thuật toán lặp lại ngắt quãng FSRS-5"
        footer={getRetentionGuidance(retentionPct)}
      >
        <div className="grouped-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
          <div className="row-between">
            <div>
              <div className="grouped-row__title">Tỷ lệ ghi nhớ mục tiêu (Desired Retention)</div>
              <div className="grouped-row__subtitle">
                Xác suất bạn còn nhớ từ vào đúng ngày hệ thống nhắc ôn lại
              </div>
            </div>
            <span className="pill pill--accent t-num">{retentionPct}%</span>
          </div>

          <div className="slider-wrap">
            <span className="t-footnote t-secondary t-num">80%</span>
            <input
              type="range"
              className="apple-range"
              min={80}
              max={95}
              step={1}
              value={retentionPct}
              aria-label="Tỷ lệ ghi nhớ mục tiêu FSRS"
              aria-valuetext={`${retentionPct} phần trăm`}
              onChange={(e) =>
                onUpdateSettings({ desiredRetention: Number(e.target.value) / 100 })
              }
            />
            <span className="t-footnote t-secondary t-num">95%</span>
          </div>

          <div className="row-wrap">
            {[
              { pct: 85, label: '85% Nhẹ nhàng' },
              { pct: 90, label: '90% Cân bằng' },
              { pct: 94, label: '94% Ôn thi' },
            ].map((preset) => (
              <button
                key={preset.pct}
                type="button"
                className="mode-chip"
                aria-pressed={retentionPct === preset.pct}
                onClick={() => onUpdateSettings({ desiredRetention: preset.pct / 100 })}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </GroupedSection>

      <GroupedSection
        title="Giới hạn học mỗi ngày"
        footer="Giữ nhịp học ổn định giúp tránh quá tải thẻ tồn đọng sau nhiều ngày."
      >
        <GroupedRow
          title="Số thẻ mới tối đa / ngày"
          subtitle="Số từ hoàn toàn mới đưa vào phiên FSRS mỗi ngày"
          trailing={
            <div className="stepper" role="group" aria-label="Điều chỉnh giới hạn thẻ mới mỗi ngày">
              <button
                type="button"
                className="stepper__btn"
                aria-label="Giảm giới hạn thẻ mới"
                disabled={settings.dailyNewLimit <= 5}
                onClick={() =>
                  onUpdateSettings({
                    dailyNewLimit: Math.max(5, settings.dailyNewLimit - 5),
                  })
                }
              >
                <Minus size={16} strokeWidth={2} aria-hidden="true" />
              </button>
              <span className="stepper__val">{settings.dailyNewLimit}</span>
              <button
                type="button"
                className="stepper__btn"
                aria-label="Tăng giới hạn thẻ mới"
                disabled={settings.dailyNewLimit >= 100}
                onClick={() =>
                  onUpdateSettings({
                    dailyNewLimit: Math.min(100, settings.dailyNewLimit + 5),
                  })
                }
              >
                <Plus size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          }
        />

        <GroupedRow
          title="Số lượt ôn tập tối đa / ngày"
          subtitle="Giới hạn tổng lượt ôn thẻ đến hạn trong phiên hằng ngày"
          trailing={
            <div className="stepper" role="group" aria-label="Điều chỉnh giới hạn lượt ôn mỗi ngày">
              <button
                type="button"
                className="stepper__btn"
                aria-label="Giảm giới hạn lượt ôn"
                disabled={settings.dailyReviewLimit <= 20}
                onClick={() =>
                  onUpdateSettings({
                    dailyReviewLimit: Math.max(20, settings.dailyReviewLimit - 10),
                  })
                }
              >
                <Minus size={16} strokeWidth={2} aria-hidden="true" />
              </button>
              <span className="stepper__val">{settings.dailyReviewLimit}</span>
              <button
                type="button"
                className="stepper__btn"
                aria-label="Tăng giới hạn lượt ôn"
                disabled={settings.dailyReviewLimit >= 500}
                onClick={() =>
                  onUpdateSettings({
                    dailyReviewLimit: Math.min(500, settings.dailyReviewLimit + 10),
                  })
                }
              >
                <Plus size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          }
        />
      </GroupedSection>

      <GroupedSection
        title="Dữ liệu & Sao lưu cục bộ"
        footer={`Đang lưu trữ cục bộ: ${totalDecks} bộ thẻ · ${totalCards} thẻ từ vựng · ${totalReviews} lượt ôn tập.`}
      >
        <GroupedRow
          title="Xuất bản sao lưu JSON"
          subtitle="Tải về toàn bộ bộ thẻ, lịch sử FSRS và cài đặt để lưu trữ an toàn"
          trailing={
            <Button variant="tinted" size="sm" onClick={onExportBackup}>
              <Download size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>Xuất JSON</span>
            </Button>
          }
        />

        <GroupedRow
          title="Khôi phục từ tệp JSON"
          subtitle="Nạp lại dữ liệu từ tệp sao lưu LexiFolio đã xuất trước đó"
          trailing={
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="visually-hidden"
                onChange={handleFileChange}
              />
              <Button
                variant="neutral"
                size="sm"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Chọn tệp</span>
              </Button>
            </>
          }
        />

        <GroupedRow
          title="Khôi phục bộ thẻ TOEIC mặc định"
          subtitle="Xóa dữ liệu hiện tại và nạp lại giáo trình TOA — TOEIC đầy đủ theo các nhóm chủ đề"
          trailing={
            <Button
              variant="destructive-tinted"
              size="sm"
              disabled={busy}
              onClick={() => setConfirmResetOpen(true)}
            >
              <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>Đặt lại dữ liệu</span>
            </Button>
          }
        />
      </GroupedSection>

      <Sheet
        open={confirmResetOpen}
        title="Đặt lại về bộ thẻ TOEIC mặc định?"
        onClose={() => setConfirmResetOpen(false)}
        footer={
          <>
            <Button variant="neutral" onClick={() => setConfirmResetOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={handleConfirmReset}
            >
              Xác nhận đặt lại
            </Button>
          </>
        }
      >
        <p className="t-body">
          Thao tác này sẽ xóa tất cả bộ thẻ bạn đã tạo cùng toàn bộ tiến độ FSRS hiện có, sau đó nạp
          lại bộ thẻ gốc <strong>TOA — TOEIC</strong> cùng các nhóm chủ đề mặc định. Hành động này
          không thể hoàn tác.
        </p>
        <p className="t-footnote t-secondary" style={{ marginTop: 12 }}>
          Mẹo: Bạn có thể nhấn “Xuất JSON” trước để lưu lại bản dự phòng.
        </p>
      </Sheet>
    </div>
  );
}
