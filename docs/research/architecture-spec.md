# LexiFolio — Engineering Architecture & Integration Specification

> **Mục tiêu tài liệu (Document Scope):** Tài liệu tham chiếu kỹ thuật cô đọng, thực chiến dành cho kỹ sư triển khai và kiểm thử **LexiFolio**. Tổng hợp các hợp đồng dữ liệu (`src/types/vocab.ts`), bảng tham số **FSRS-5**, bộ phân loại **14 từ loại & cụm từ (POS Taxonomy)**, đường ống xử lý **IPA song giọng UK/US + âm thanh**, quy tắc tích hợp **8 chế độ học → FSRS**, và cơ chế lưu trữ bền vững.

---

## 1. Kiến trúc tổng thể & Bản đồ mô-đun (System Topology)

```mermaid
flowchart LR
    subgraph DATA["Dữ liệu & Lưu trữ"]
        LEX["src/data/offlineLexicon.ts\nTừ điển IPA UK/US + POS 0ms"]
        SEED["src/data/starterDecks.ts\n3 bộ thẻ mẫu + SVG Dual Coding"]
        DB["src/storage/db.ts\nIndexedDB + localStorage fallback"]
    end

    subgraph ENGINE["Động cơ thuần TypeScript (Zero UI Coupling)"]
        FSRS["src/engine/fsrs.ts\nFSRS-5 DSR + Fuzz + Analytics"]
        POS["src/engine/posDetector.ts\nAuto POS & Phrase 6 tầng"]
        IPA["src/engine/ipaAudio.ts\n4-Tier UK/US IPA & Audio"]
        IMP["src/engine/importer.ts\nQuizlet Bulk Import & Canvas Compress"]
        STUDY["src/engine/studyLogic.ts\nFuzzy Grader, Distractors, Test, Learn, Match"]
    end

    subgraph UI["Giao diện Apple HIG (React 19)"]
        SHELL["src/views/* & AppShell.tsx\nToday · Decks · Detail · Import · Stats · Settings"]
        MODES["src/components/study/*\n8 chế độ học + AudioIpaBar + PosBadge"]
    end

    LEX --> POS
    LEX --> IPA
    POS --> IPA
    POS --> IMP
    IPA --> IMP
    FSRS --> SHELL
    FSRS --> MODES
    STUDY --> MODES
    IMP --> SHELL
    SEED --> DB
    DB <--> SHELL
    SHELL <--> MODES
```

| Miền chức năng | Mô-đun chính | Trách nhiệm cốt lõi |
| :--- | :--- | :--- |
| **Domain Contract** | `src/types/vocab.ts` | Định nghĩa bất biến `VocabCard`, `Deck`, `FsrsCardState`, `ReviewLog`, `UserSettings`, `POS_META`, `RATING_META`, `STUDY_MODE_META`, `LexiFolioBackup`. |
| **Spaced Repetition** | `src/engine/fsrs.ts` | Triển khai trung thực FSRS-5 (19 trọng số), xem trước 4 nút (`previewSchedule`), cập nhật trạng thái (`reviewCard`), truy vấn thẻ đến hạn (`getDueCards`), thống kê & dự báo (`getMemoryStats`, `getForecast`, `getRetentionCurve`). |
| **Auto POS & Phrase** | `src/engine/posDetector.ts` | Trích xuất ký hiệu nội tuyến nếu có, tự động phân loại 14 từ loại/cụm từ cho văn bản thô không cần `(n)`/`(v)`/`(phr.v)`. |
| **Dual-Accent IPA & Audio** | `src/engine/ipaAudio.ts` | Tra cứu song giọng UK/US 4 tầng, chuẩn hóa dấu `/.../`, chuyển đổi UK↔US khi API thiếu 1 giọng, ước lượng G2P offline, phát MP3 bản xứ + Web Speech API xếp hạng giọng đọc. |
| **Quizlet-Grade Importer** | `src/engine/importer.ts` | Tự nhận diện dấu phân cách (`\t`, ` - `, ` : `, ` | `, `,`, `;`), xem trước tức thì kèm POS + IPA offline, xuất/nhập TSV/CSV/JSON, nén ảnh `<canvas>` (`<= 640px`, `quality = 0.82`). |
| **Active Study Logic** | `src/engine/studyLogic.ts` | Chấm gõ mờ thông minh (Levenshtein + nhiều nghĩa + gợi ý chữ cái), sinh nhiễu ABCD cùng từ loại, sinh & chấm đề Kiểm tra tổng hợp, hàng đợi Learn 2 chặng, vòng chơi Speed Match. |
| **Persistence** | `src/storage/db.ts` | Lưu trữ ưu tiên IndexedDB, tự động fallback sang `localStorage` trong môi trường private/jsdom, hỗ trợ sao lưu/khôi phục JSON có phiên bản. |

---

## 2. Tham chiếu kỹ thuật bộ lập lịch FSRS-5 (`src/engine/fsrs.ts`)

### 2.1. Hằng số & 19 trọng số mặc định

| Hằng số | Giá trị chính xác | Ghi chú kỹ thuật |
| :--- | :--- | :--- |
| `FSRS_DECAY` ($C$) | `-0.5` | Số mũ đường cong quên hàm lũy thừa |
| `FSRS_FACTOR` ($F$) | `19 / 81` (`0.2345679012345679`) | Đảm bảo chính xác $R(S, S) = 0.90$ |
| `FSRS5_DEFAULT_WEIGHTS` | `[0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621]` | 19 tham số chuẩn `open-spaced-repetition` |
| `MIN_RETENTION` / `MAX_RETENTION` | `0.70` / `0.97` | Giới hạn toán học an toàn; UI Settings khuyến nghị `0.80 – 0.95` |
| `DEFAULT_RETENTION` | `0.90` | Điểm tối ưu cân bằng độ nhớ và khối lượng ôn hằng ngày |
| `MAX_INTERVAL_DAYS` | `36500` (100 năm) | Chặn tràn số ngày hẹn |
| `MASTERED_STABILITY_DAYS` | `21` ngày | Ngưỡng phân loại thẻ "Thành thạo" (*Mastered*) trên `StatsView` |
| `LEECH_LAPSE_THRESHOLD` | `4` lần quên (`lapses >= 4`) | Đánh dấu thẻ cần chú ý / can thiệp bằng Dual Coding & Learn Mode |
| `DEFAULT_USER_SETTINGS` | `dailyNewLimit: 20`, `dailyReviewLimit: 100`, `defaultAccent: 'us'`, `speechRate: 1.0` | Chống quá tải phiên ôn hằng ngày |

### 2.2. Tóm tắt công thức rút gọn cho triển khai

```ts
// 1. Retrievability
R(t, S) = (1 + (19 / 81) * (t / S)) ** (-0.5)

// 2. Optimal Interval (days)
I(r, S) = clamp(Math.round((S / (19 / 81)) * (r ** (-2) - 1)), 1, maxIntervalDays)

// 3. Initial State (New -> First Rating G in {1, 2, 3, 4})
S0(G) = w[G - 1]
D0(G) = clamp(w[4] - Math.exp(w[5] * (G - 1)) + 1, 1, 10)

// 4. Difficulty Update (Linear Damping + Mean Reversion toward D0(4))
deltaD = -w[6] * (G - 3)
dDamped = D + deltaD * ((10 - D) / 9)
D' = clamp(w[7] * D0(4) + (1 - w[7]) * dDamped, 1, 10)

// 5. Recall Stability (Review card, G in {2, 3, 4}, elapsedDays >= 1)
S'_r = S * (1 + Math.exp(w[8]) * (11 - D) * (S ** -w[9])
              * (Math.exp(w[10] * (1 - R)) - 1)
              * (G === 2 ? w[15] : 1) * (G === 4 ? w[16] : 1))

// 6. Lapse Stability (Review card, G === 1, elapsedDays >= 1)
S'_f = max(0.01, min(S, w[11] * (D ** -w[12]) * ((S + 1) ** w[13] - 1) * Math.exp(w[14] * (1 - R))))

// 7. Short-Term / Same-Day Stability (learning, relearning, or elapsedDays < 1)
S'_sd = max(0.01, S * Math.exp(w[17] * (G - 3 + w[18])))
```

### 2.3. Hợp đồng `FsrsCardState` và hiển thị khoảng cách tiếng Việt

| Trường `FsrsCardState` | Kiểu | Ý nghĩa |
| :--- | :--- | :--- |
| `due` | `number` (epoch ms) | Mốc thời gian đến hạn ôn kế tiếp |
| `stability` | `number` (ngày) | Độ bền ký ức $S$ (`0` khi thẻ `new`) |
| `difficulty` | `number` (`1..10`) | Độ khó nội tại $D$ (`0` khi thẻ `new`) |
| `elapsedDays` | `number` | Số ngày thực tế trôi qua từ lần ôn trước |
| `scheduledDays` | `number` | Số ngày đã lập lịch cho chu kỳ hiện tại (`0` nếu là bước phút trong ngày) |
| `reps` | `number` | Tổng số lượt ôn đã hoàn thành |
| `lapses` | `number` | Tổng số lần quên (`Again`) từ trạng thái `review` |
| `state` | `'new' \| 'learning' \| 'review' \| 'relearning'` | Trạng thái vòng đời của thẻ |
| `lastReview` | `number \| null` | Epoch ms lần ôn gần nhất (`null` với thẻ mới) |

Quy tắc định dạng nhãn thời gian (`formatIntervalVi(minutes)`):
- `< 1.5 phút` → `< 1 phút`
- `< 60 phút` → `${m} phút`
- `< 23.5 giờ` → `${h} giờ`
- `1 ngày` → `1 ngày`; `2–13 ngày` → `${d} ngày`
- `14–29 ngày` → `${w} tuần`
- `30–364 ngày` → `${mo} tháng`
- `>= 365 ngày` → `${y} năm` (dấu phẩy thập phân tiếng Việt khi `< 10` năm, VD `1,5 năm`)

---

## 3. Bộ phân loại 14 Từ loại & Cụm từ chuẩn hóa (`POS_META`)

Khớp trực tiếp với `src/types/vocab.ts` và hệ thống mã màu ngữ nghĩa đạt chuẩn tương phản WCAG AA `>= 4.5:1` trong `src/styles/tokens.css`:

| `PosCategory` | `labelVi` (Đầy đủ) | `shortLabelVi` (Gọn) | `labelEn` | `abbr` | `isPhrase` | `tone` (UI Token Group) |
| :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| `noun` | Danh từ | Danh từ | Noun | `n.` | `false` | `noun` (Blue/Accent) |
| `verb` | Động từ | Động từ | Verb | `v.` | `false` | `verb` (Green) |
| `adjective` | Tính từ | Tính từ | Adjective | `adj.` | `false` | `adj` (Orange) |
| `adverb` | Trạng từ | Trạng từ | Adverb | `adv.` | `false` | `adv` (Purple) |
| `phrasal-verb` | Cụm động từ | Cụm ĐT | Phrasal Verb | `phr.v.` | `true` | `verb` (Green) |
| `noun-phrase` | Cụm danh từ | Cụm DT | Noun Phrase | `n.phr.` | `true` | `noun` (Blue/Accent) |
| `verb-phrase` | Cụm động từ / Collocation | Collocation | Verb Phrase | `v.phr.` | `true` | `phrase` (Teal) |
| `prepositional-phrase` | Cụm giới từ | Cụm GT | Prepositional Phrase | `prep.phr.` | `true` | `func` (Indigo) |
| `idiom` | Thành ngữ | Thành ngữ | Idiom | `idm.` | `true` | `idiom` (Red/Rose) |
| `preposition` | Giới từ | Giới từ | Preposition | `prep.` | `false` | `func` (Indigo) |
| `conjunction` | Liên từ | Liên từ | Conjunction | `conj.` | `false` | `func` (Indigo) |
| `interjection` | Thán từ | Thán từ | Interjection | `interj.` | `false` | `other` (Gray) |
| `pronoun` | Đại từ | Đại từ | Pronoun | `pron.` | `false` | `func` (Indigo) |
| `other` | Từ / Cụm từ | Khác | Expression | `expr.` | `false` | `other` (Gray) |

### Thứ tự ưu tiên suy luận POS (`src/engine/posDetector.ts`)

1. **Inline Marker Extraction:** Tách `(n)`, `(v.)`, `[phr.v]`, `(cụm động từ)`, `(idiom)`, `(adj)` ở đầu hoặc cuối chuỗi → làm sạch `term`, trả `explicitMarker = true`, `confidence = 'high'`.
2. **Exact Lexicon / Dictionary API Match:** Tra `offlineLexicon` (0ms) hoặc kết hợp `meanings[].partOfSpeech` từ `dictionaryapi.dev`; khi đa nghĩa, dùng ngữ nghĩa tiếng Việt (`definition`) để chọn từ loại khớp nhất.
3. **Multi-Word Phrase Rules (`tokens.length >= 2`):**
   - `idiom` (từ điển thành ngữ + mẫu ẩn dụ/so sánh)
   - `phrasal-verb` (động từ cơ sở + 1 hoặc 2 tiểu từ: `off, out, up, down, in, on, away, over, back, through, into, with, to, of, for, about`, cho phép chen tân ngữ `sb`/`sth`)
   - `prepositional-phrase` (mở đầu bằng giới từ đơn/kép: `in terms of`, `on behalf of`, `at the expense of`, `with regard to`, `in addition to`, `due to`, ...)
   - `verb-phrase` (động từ collocation `make/take/do/have/meet/raise/bridge/pay/conduct/...` + danh ngữ)
   - `noun-phrase` (cụm tính–danh, danh–danh, `N + of + N`)
4. **Single-Word Rules (`tokens.length === 1`):**
   - Từ đóng (`preposition`, `conjunction`, `pronoun`, `interjection`)
   - Hậu tố hình thái (`-tion/-ment/-ness/-ity` → `noun`; `-ous/-ive/-able/-ic/-ful/-less` → `adjective`; `-ize/-ify/-ate` → `verb`; `-ly` trừ danh sách tính từ ngoại lệ → `adverb`)
   - Đối chiếu tín hiệu nghĩa tiếng Việt → `confidence: 'medium' | 'low'`.
5. **Bất biến quyền kiểm soát người dùng:** Khi người dùng chỉnh tay POS (`posSource = 'manual'`), tiến trình tự động làm giàu batch (`enrichCardsBatch`) **TUYỆT ĐỐI KHÔNG ghi đè** POS thủ công đó.

---

## 4. Đường ống xử lý IPA song giọng UK/US & Âm thanh (`src/engine/ipaAudio.ts`)

### 4.1. Luồng phân giải 4 tầng

| Tầng | Nguồn | Độ trễ | `ipaSource` | Khi nào chạy |
| :---: | :--- | :---: | :---: | :--- |
| **1** | `src/data/offlineLexicon.ts` | `0 ms` (đồng bộ) | `'offline'` | Ngay lập tức khi người dùng gõ/dán vào `ImportView` hoặc tạo thẻ mới |
| **2** | `https://api.dictionaryapi.dev/api/v2/entries/en/<word>` | `~150–400 ms` (async, timeout `4500ms`) | `'dictionary'` | Khi bấm "Tự động tra IPA chuẩn UK/US" hoặc mở thẻ cần lấy MP3 bản xứ; giới hạn `concurrency = 4` + cache bộ nhớ (`enrichmentCache`) |
| **3** | Wiktionary MediaWiki API (`https://en.wiktionary.org/w/api.php?action=parse&page=<word>&prop=wikitext&format=json&origin=*`) | `~250–600 ms` (tùy chọn dự phòng) | `'dictionary'` | Dự phòng khi Tầng 2 trả `404` với cụm động từ / thành ngữ / từ hiếm |
| **4** | Phrase Word-by-Word Composer + `estimateSingleWordIpa()` + `deriveUkFromUsIpa()` / `deriveUsFromUkIpa()` | `0 ms` (đồng bộ) | `'estimated'` | Đảm bảo **100% thẻ luôn có cả `ipaUk` và `ipaUs`** đọc được ngay cả khi mất mạng hoàn toàn |

### 4.2. Quy tắc chuẩn hóa & suy diễn song giọng
- Mọi chuỗi IPA hiển thị được bọc chuẩn trong dấu gạch chéo `/.../` (loại bỏ ngoặc vuông thừa `[...]`).
- Khi từ điển online chỉ trả 1 giọng:
  - **UK → US (`deriveUsFromUkIpa`):** `əʊ → oʊ`, `ɒ → ɑː`, `ɜː → ɝː`, `ɪə → ɪr`, `eə → er`, `ʊə → ʊr`, `ə$ → ɚ`.
  - **US → UK (`deriveUkFromUsIpa`):** `oʊ → əʊ`, `ɝː → ɜː`, `ɚ → ə`, `t̬ → t`, `ɑːr → ɑː`, `ɔːr → ɔː`, `ɪr → ɪə`, `er$ → eə`.
- Khi người dùng tự sửa IPA (`ipaSource = 'manual'`), hệ thống giữ nguyên và không ghi đè khi chạy enrich hàng loạt.

### 4.3. Luồng phát âm (`speakTerm(term, accent, options)`)
1. Xác định `audioUrl` ứng với `accent` (`audioUkUrl` cho `'uk'`, `audioUsUrl` cho `'us'`).
2. Nếu có `audioUrl` và tốc độ phát `rate === 1.0` (hoặc hỗ trợ `playbackRate` trên `<audio>`), phát `HTMLAudioElement` bản xứ → trả `{ used: 'audio', accent }`.
3. Nếu lỗi mạng/autoplay/không có MP3/cụm nhiều từ → gọi `window.speechSynthesis`:
   - Hủy lượt đọc đang chạy (`speechSynthesis.cancel()`).
   - Chọn giọng điểm cao nhất cho `en-GB` (UK) hoặc `en-US` (US) theo bảng ưu tiên: *Google UK/US* → *Microsoft Natural Online (Libby/Sonia/Ryan | Aria/Jenny/Guy)* → *Apple System Enhanced (Daniel/Serena/Martha/Arthur | Samantha/Ava/Alex)* → bất kỳ giọng khớp mã vùng `lang`.
   - Thiết lập `utterance.lang = accent === 'uk' ? 'en-GB' : 'en-US'` và `utterance.rate = clamp(rate, 0.5, 1.5)`.
4. Nếu môi trường không hỗ trợ `speechSynthesis` (VD: môi trường test headless jsdom) → trả `{ used: 'unavailable', accent }` an toàn, không ném ngoại lệ.

---

## 5. Quy tắc tích hợp 8 Chế độ học → FSRS-5 (Study-Mode Integration Matrix)

Mọi chế độ học gọi chung callback `onRecordReview(cardId, rating, mode, responseMs)` để ghi nhận lịch sử `ReviewLog` và đồng bộ có kiểm soát vào `FsrsCardState`, bảo vệ mô hình khỏi nhiễu và lạm phát điểm (*same-day stability inflation*):

| `StudyModeId` | Tên chế độ | Cập nhật FSRS mặc định? | Quy tắc ánh xạ kết quả → `Rating` (`1..4`) | Kiểm soát chống lạm phát |
| :--- | :--- | :---: | :--- | :--- |
| `fsrs` | **Ôn thông minh FSRS** | **Có (Chính thức)** | Người học chọn trực tiếp 1 trong 4 nút (`1 Quên`, `2 Khó`, `3 Tốt`, `4 Dễ`) dựa trên khoảng cách xem trước | Đầy đủ máy trạng thái FSRS-5 + interval fuzzing |
| `learn` | **Luyện tập thích ứng** | **Có (Khi hoàn tất thẻ)** | Chặng 1 (ABCD) + Chặng 2 (Gõ): đúng sạch không sai → `3 (Good)`; có 1 lần sai rồi nhớ lại → `2 (Hard)`; sai nhiều lần mới qua → `1 (Again)` | Chỉ ghi 1 tín hiệu FSRS sau khi thẻ hoàn thành cả 2 chặng trong phiên |
| `write` | **Gõ đáp án** | **Có (Tùy chọn bật sẵn)** | Đúng tuyệt đối không dùng gợi ý → `3 (Good)` (hoặc `4 (Easy)` nếu `< 3.5s`); đúng ở mức `'almost'` / dùng gợi ý chữ cái → `2 (Hard)`; sai → `1 (Again)` | Không tăng vượt 1 bậc `S'_sd` nếu thẻ đã được ôn trong cùng ngày |
| `dictation` | **Nghe & Chép** | **Có** | Nghe 1.0× viết đúng ngay → `3 (Good)`; cần nghe chậm 0.75× hoặc gợi ý mới đúng → `2 (Hard)`; viết sai → `1 (Again)` | Áp dụng quy tắc same-day của FSRS-5 |
| `choice` | **Trắc nghiệm ABCD** | **Có (Mức thận trọng)** | Chọn đúng → `3 (Good)` cho thẻ `new`/`learning`, tối đa `2 (Hard)` nếu đang ở `review` sâu (vì nhận diện dễ hơn tự sản xuất); chọn sai → `1 (Again)` | Tránh thổi phồng độ bền thẻ dài hạn chỉ bằng nhận diện 4 đáp án |
| `test` | **Kiểm tra tổng hợp** | **Có (Khi nộp bài)** | Từng câu hỏi trong bài thi ghi nhận: đúng tự luận → `3 (Good)`, đúng trắc nghiệm/đúng-sai/nối cặp → `3 (Good)` (thẻ mới) hoặc `2 (Hard)` (thẻ cũ), sai → `1 (Again)` | Ghi hàng loạt 1 lần khi bấm `Nộp bài kiểm tra`, đồng thời cung cấp nút `Ôn lại các câu sai` |
| `flashcards` | **Flashcard tự do** | **Không** *(Chỉ ghi log hoặc lật tự do)* | Chế độ duyệt tự do không làm xáo trộn lịch FSRS trừ khi người dùng bật chế độ FSRS | Giữ trải nghiệm lật thẻ nhẹ nhàng kiểu Quizlet |
| `match` | **Ghép thẻ tốc độ** | **Không** *(Chơi phản xạ)* | Lưu kỷ lục thời gian cá nhân (`personalBestMs` theo `deckId`); không làm nhiễu lịch FSRS | Tách bạch trò chơi tốc độ khỏi lịch ghi nhớ dài hạn |

### Chiến lược chấm câu trả lời gõ tay (`gradeTypedAnswer`)
1. Chuẩn hóa văn bản: lowercase, bỏ dấu câu thừa đầu/cuối, gom nhiều khoảng trắng thành 1, tách các đáp án đồng nghĩa theo `,`, `;`, `/`, và hỗ trợ bỏ qua phần chú thích trong ngoặc đơn `(...)`.
2. Khớp chính xác → `status: 'exact'` (đúng 100%).
3. Khoảng cách Levenshtein `<= 1` (với chuỗi dài `>= 5` ký tự) hoặc `<= 2` (với chuỗi dài `>= 9` ký tự) → `status: 'almost'` (chấp nhận kèm cảnh báo nhẹ về chính tả).
4. Không khớp → `status: 'wrong'`, hiển thị so sánh trực quan và luôn cung cấp nút **"Vẫn tính là đúng"** (tôn trọng quyền tự chủ người học theo Apple HIG *User Agency*).

---

## 6. Hợp đồng Lưu trữ, Sao lưu & Kiểm thử xác minh

### 6.1. Persistence & Backup (`src/storage/db.ts`)
- **Kho dữ liệu chính:** IndexedDB (`lexifolio-db`, v1) với 4 object stores: `decks`, `cards` (index theo `deckId`), `reviewLogs` (index theo `cardId`, `reviewedAt`), `meta` (chứa `settings` và cờ khởi tạo `seeded`).
- **Fallback tự động:** Khi IndexedDB không khả dụng (Private mode hạn chế hoặc môi trường unit test `jsdom`), tự động chuyển trong suốt sang `localStorage` với tiền tố `lexifolio:v1:*`.
- **Ảnh minh họa thẻ:** Nén qua `compressImageFile(file, 640, 0.82)` xuống Data URL nhẹ (`~20–60 KB/ảnh`) trước khi lưu để đảm bảo ứng dụng mượt và tệp sao lưu JSON (`LexiFolioBackup`) gọn nhẹ.

### 6.2. Ma trận kiểm chứng chất lượng (Verification Checklist cho Engine & QA)
1. **FSRS-5 Math Invariants (`src/engine/fsrs.test.ts`):**
   - $R(S, S) = 0.9000$ với mọi $S > 0$; $I(0.90, S) \approx \operatorname{round}(S)$.
   - Khớp chính xác giá trị khởi tạo $S_0(1..4)$ và $D_0(1..4)$ (công thức hàm mũ).
   - Quỹ đạo 6 lần ôn (New → Good → Good → Easy → Again → Good) khớp bảng kiểm chứng trong [spaced-repetition-fsrs.md](./spaced-repetition-fsrs.md).
   - Thứ tự đơn điệu: $I(\text{Again}) < I(\text{Hard}) \le I(\text{Good}) \le I(\text{Easy})$ trên thẻ `review`; post-lapse $S'_f \le S$; `desiredRetention` tăng → khoảng cách giảm.
2. **Zero-Friction Auto POS (`src/engine/posDetector.test.ts`):**
   - Chuỗi thô không có thẻ POS (`ubiquitous`, `put off`, `come up with`, `climate change`, `meet a deadline`, `in terms of`, `take for granted`) tự nhận đúng `adjective`, `phrasal-verb`, `noun-phrase`, `verb-phrase`, `prepositional-phrase`, `idiom`.
   - Chuỗi có thẻ inline (`resilient (adj)`, `(phr.v) give up`) tách sạch `term` và giữ đúng `pos`.
3. **Dual-Accent IPA & Audio (`src/engine/ipaAudio.test.ts`):**
   - Tra từ offline trả ngay UK & US IPA khác biệt rõ rệt với các từ có dị biệt âm vị (`water`, `schedule`, `bottleneck`, `opportunity`).
   - Cụm nhiều từ ghép được chuỗi IPA mạch lạc; từ lạ hoàn toàn vẫn có IPA ước lượng đọc được; `speakTerm` fallback mượt sang Web Speech API hoặc `'unavailable'` mà không throw lỗi.
4. **Quizlet Importer & Study Logic (`importer.test.ts`, `studyLogic.test.ts`):**
   - Tự phát hiện chính xác `\t`, ` - `, ` : `, `,` và bỏ qua dòng trống; phân phối 4 đáp án nhiễu ưu tiên cùng POS; đề thi hỗn hợp 4 dạng bài chấm điểm chính xác và trích đúng danh sách câu sai.
