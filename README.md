# LexiFolio

**LexiFolio** is an Apple-HIG-inspired English vocabulary learning studio built with **React 19**, **TypeScript**, and **Vite**, powered by the **FSRS-5** spaced repetition algorithm, dual-accent **UK / US IPA & audio**, zero-friction **automatic POS & phrase detection**, **Quizlet-grade bulk import**, and **8 active-recall study modes**.

---

## Key Features

### 1. FSRS-5 Spaced Repetition Engine (`src/engine/fsrs.ts`)
- Faithful **19-weight FSRS-5 DSR** (Difficulty, Stability, Retrievability) scheduler using the power-law forgetting curve $R(t, S) = \left(1 + \frac{19}{81}\cdot\frac{t}{S}\right)^{-0.5}$ with $R(S, S) = 0.9$.
- Full support for exponential initial difficulty $D_0(G)$, damped mean-reverting difficulty updates, recall & post-lapse stability formulas, intraday short-term stability, desired retention control (`80%–95%`), Anki/`ts-fsrs` interval fuzzing, leech detection, retention curve plotting, and 14-day workload forecasting.
- **Unified FSRS Linkage**: Every study mode uses FSRS cognitive-priority sorting (`sortCardsByFsrsPriority`) and synchronizes practice & exam results back into each card's FSRS schedule (with an instant HUD toggle when you want free ungraded practice).

### 2. Eight Active-Recall Study Modes (`src/components/study/`)
- **Ôn thông minh FSRS (FSRS Smart Study)** — 4-rating recall (`1 Quên` / `2 Khó` / `3 Tốt` / `4 Dễ`) with live next-interval previews and keyboard shortcuts (`Space`, `1–4`, `A`, `S`).
- **Flashcard** — Smooth card flip with optional 2-button quick self-check (`Chưa nhớ` / `Đã nhớ`) synced to FSRS.
- **Luyện tập thích ứng (Adaptive Learn)** — Quizlet-Learn-style 2-stage progression (Stage 1: 4-option recognition → Stage 2: active typing recall, with immediate first-mistake lapse recording).
- **Gõ đáp án (Write)** — Fuzzy Levenshtein grading, multi-gloss acceptance, progressive letter hints, character spelling diff, and user-agency override (`Vẫn tính là đúng`).
- **Trắc nghiệm ABCD (Multiple Choice)** — Smart same-POS distractor engine across `Meaning → Term`, `Term → Meaning`, and `Audio → Meaning`.
- **Kiểm tra tổng hợp (Comprehensive Mixed Test)** — Customizable exam combining Multiple Choice, Written, True/False, and Matching with optional countdown timer, unanswered guard, per-type score breakdown, FSRS sync summary, and one-click retry on missed cards.
- **Ghép thẻ tốc độ (Speed Match)** — Timed grid with personal-best tracking and per-pair FSRS synchronization.
- **Nghe & Chép (Listening Dictation)** — Audio-first spelling recall with `1.0×` and `0.75×` slow playback in UK or US accents.

### 3. Standard UK & US IPA + Instant Dual-Accent Audio (`src/engine/ipaAudio.ts`)
- **4-tier resolution cascade**: `0ms` offline curated lexicon (`900+` entries covering all 629 TOEIC cards + high-frequency academic/business vocabulary) → Free Dictionary API → Wiktionary API fallback → phrase assembly & deterministic UK/US grapheme-to-phoneme estimator.
- **Native MP3 + Ranked Web Speech API**: Plays accent-matched native audio when available at `1.0×`, seamlessly falling back to the highest-quality `en-GB` (British RP) or `en-US` (General American) system voice.

### 4. Zero-Effort Automatic POS & Phrase Detection (`src/engine/posDetector.ts`)
- Automatically classifies **14 categories** (`Danh từ`, `Động từ`, `Tính từ`, `Trạng từ`, `Cụm động từ`, `Cụm danh từ`, `Collocation`, `Cụm giới từ`, `Thành ngữ`, `Giới từ`, `Liên từ`, `Thán từ`, `Đại từ`, `Khác`) directly from raw pasted terms — no need to type `(n)`, `(v)`, or `(phr.v)` manually (though inline markers are cleanly extracted if provided).

### 5. Quizlet-Grade Bulk Import & Dual Coding (`src/engine/importer.ts`)
- Paste straight from Quizlet, Excel, Google Sheets, CSV, or plain text with automatic delimiter detection (`Tab`, ` - `, ` : `, ` | `, `,`, `;`, or blank-line blocks), duplicate term warnings, live `0ms` POS & UK/US IPA preview, concurrency-capped online enrichment, and `<canvas>`-compressed image attachment (file picker, drag-and-drop, clipboard paste, or URL).
- Export & restore via Quizlet-compatible TSV, CSV, or full versioned JSON backup.

### 6. Hierarchical Decks & Preloaded 629-Card ETS TOEIC Curriculum
- 2-level macOS-style outline hierarchy (**Parent Deck → Thematic Sub-Decks**) supporting both single-group focus and combined recursive review across all sub-decks.
- Preloaded with **`TOA — TOEIC`** organized into **10 thematic ETS groups (629 verified cards)** with 100% UK & US IPA, TOEIC workplace examples, and Part 5/6 grammar-trap notes:
  1. *Giới từ & Cụm giới từ TOEIC* (61)
  2. *Liên từ & Trạng từ liên kết TOEIC* (37)
  3. *Tài chính, Đầu tư & Kế toán* (49)
  4. *Nhân sự, Tuyển dụng & Đào tạo* (53)
  5. *Chiến lược, Kinh doanh & Hợp đồng* (57)
  6. *Bán hàng, Marketing & Khách hàng* (48)
  7. *Vận hành, Sản xuất & Bất động sản* (58)
  8. *Văn phòng, Sự kiện, Ẩm thực & Du lịch* (90)
  9. *Động từ & Cụm động từ Công sở* (121)
  10. *Tính từ & Trạng từ Trọng tâm TOEIC* (55)

### 7. Apple HIG Design & Accessibility
- Strict two-layer visual architecture (opaque semantic surfaces for content, subtle Liquid Glass strictly on floating navigation chrome with `prefers-reduced-transparency` fallbacks).
- Native system Light & Dark appearance (`prefers-color-scheme`), WCAG AA `>= 4.5:1` contrast across light and dark tokens, adaptive desktop sidebar (`>= 900px`) and mobile bottom tab bar (`< 900px`), `>= 44×44px` compact touch targets, keyboard navigation, and `prefers-reduced-motion` support.
- Local-first persistence via **IndexedDB** with transparent `localStorage` fallback.

---

## Research & Architecture Documentation

- [Spaced Repetition & FSRS-5 Deep Dive](docs/research/spaced-repetition-fsrs.md)
- [Cognitive Learning Methods, UK/US IPA & Auto-POS UX](docs/research/learning-methods-and-ux.md)
- [Engineering Architecture & Integration Spec](docs/research/architecture-spec.md)
- [TOEIC Master Curriculum Research Summary](docs/research/toeic-research-summary.md)

---

## Quick Start

```bash
# Install dependencies
npm install

# Start local development server (http://localhost:5173)
npm run dev

# Run Vitest unit test suite
npm test

# Typecheck & build for production
npm run build
```

## Tech Stack

- **Frontend:** React 19, TypeScript 5.8, Vite 6, Lucide React
- **Storage:** IndexedDB (with `localStorage` fallback & JSON backup/restore)
- **Testing:** Vitest 3 + jsdom
