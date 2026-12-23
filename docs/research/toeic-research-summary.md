# Báo cáo Kiểm toán Dữ liệu TOA & Nghiên cứu Chuẩn hóa Chương trình TOEIC (LexiFolio Master Curriculum)

> **Tệp dữ liệu chuẩn (Single Source of Truth):** [`toeic-master-curriculum.json`](./toeic-master-curriculum.json)  
> **Ngày hoàn tất:** `2026-12-22`  
> **Phạm vi:** Trích xuất 100% không bỏ sót toàn bộ 5 nguồn tài liệu TOEIC của người dùng (18 sheet Excel + 3 tệp PDF + 2 ảnh chụp đối chiếu), kiểm toán làm sạch lỗi chính tả/dịch máy/lệch cột/từ loại, tách sạch toàn bộ dòng đồng nghĩa dạng phương trình (`a = b, c`), và bổ sung nghiên cứu chuyên sâu chuẩn **ETS TOEIC (New Format Parts 1–7)**.

---

## 1. Thống kê Trích xuất & Kiểm toán Không bỏ sót (100% Zero-Miss Audit)

| Nguồn tài liệu người dùng | Chi tiết cấu trúc | Số dòng dữ liệu thô | Trạng thái đối chiếu |
| :--- | :--- | :---: | :--- |
| **`từ vựng TOA.xlsx`** | **18 sheet** (`Unit 1-1`..`Unit 1-3`, `Unit 2-1`..`Unit 2-3`, `Unit 3-1`..`Unit 3-3`, `Unit 4-1`..`Unit 4-3`, `Unit 5-1`..`Unit 5-3`, `Unit 6-1`..`Unit 6-2`, `Từ vựng reading`) | **582** dòng hợp lệ *(478 chuỗi thô duy nhất, lọc bỏ tiêu đề & dòng lỗi `#VALUE!`)* | **100% khớp & ánh xạ** (0 từ bị sót) |
| **`Từ vựng Reading A cuối kì - Google Sheets.pdf`** | 2 trang bảng từ vựng tổng hợp cuối kỳ (nhiều cụm đồng nghĩa `=`) | **60** dòng | **100% khớp & tách sạch** |
| **`từ vựng TOA Unit 5-1 - Google Sheets.pdf`** | 2 trang kèm cột `Từ đồng nghĩa` | **31** dòng | **100% khớp** (đối chiếu 1:1 với sheet `Unit 5-1`) |
| **`từ vựng TOA unit 5-2- Google Sheets.pdf`** | 2 trang bảng từ vựng | **26** dòng | **100% khớp** (đối chiếu 1:1 với sheet `Unit 5-2` & `starterDecks.ts`) |
| **2 ảnh chụp màn hình tải lên** | `media_1797954715003_0b1978e6.jpg` (dòng 1–24) & `media_1797954715022_5386da96.png` (dòng 25–32) | **31** dòng | **100% trùng khớp Unit 5-1** (xác nhận lỗi `hiring commitee` trong PDF đã được sửa) |
| **Tổng cộng đầu vào thô** | 18 sheet + 3 PDF + 2 ảnh | **699 dòng thô** | → **505 mục từ duy nhất** sau khi tách đồng nghĩa & hợp nhất trùng lặp |
| **Bổ sung nghiên cứu ETS TOEIC** | Giới từ (38), Liên từ & Trạng từ liên kết (35), Lỗ hổng cốt lõi ETS Part 5–7 (51) | **+124 mục từ** | 0 trùng lặp với 505 mục từ người dùng |
| **TỔNG CỘNG CHƯƠNG TRÌNH CHUẨN** | **10 nhóm chủ đề chuyên biệt dưới `TOA — TOEIC`** | **629 thẻ từ vựng chuẩn** | **0 trùng lặp · 100% hợp lệ `PosCategory` · 100% ví dụ & ghi chú TOEIC** |

---

## 2. Nhật ký Kiểm toán & Sửa lỗi Dữ liệu Gốc (Data Quality Audit Log)

Quá trình đối soát từng dòng đã phát hiện và khắc phục **4 nhóm lỗi nghiêm trọng** phổ biến trong các bảng Google Sheets tự tổng hợp, kèm ghi chú minh bạch trong trường `note` của từng thẻ:

### 2.1. Sửa lỗi chính tả tiếng Anh & ký tự ẩn (`\u200b`)
| Từ sai trong nguồn gốc | Nguồn phát hiện | Chuẩn hóa đúng |
| :--- | :--- | :--- |
| `attemp to` | `ReadingA.pdf` | **`attempt to`** |
| `headquarter = headoffice` | `ReadingA.pdf` | **`headquarters`** (luôn có `-s`) + **`head office`** (tách 2 từ) |
| `hiring commitee` | `Unit 5-1` (Excel/PDF) | **`hiring committee`** |
| `fill out a survay` | `Unit 5-2` (Excel/PDF) | **`fill out a survey`** |
| `Q&A sesion` | `Unit 5-2` (Excel/PDF) | **`Q&A session`** |
| `accomodation` | `Unit 3-1` | **`accommodation`** (2 chữ `c`, 2 chữ `m`) |
| `availabilty` | `Unit 1-3` | **`availability`** |
| `explaination` | `Unit 2-1` | **`explanation`** (không có `i` trước `n`) |
| `faciliate` | `Unit 2-3` | **`facilitate`** |
| `sucessfully` | `Unit 2-1` | **`successfully`** |
| `sliverware` | `Unit 1-2` | **`silverware`** |
| `whinning` | `Unit 1-2` | **`whining`** |
| `an agrument` | `Unit 3-3` | **`argument`** |
| `pack a suit case` | `Unit 3-3` | **`pack a suitcase`** |
| `board of director` | `Unit 2-1` | **`board of directors`** |
| `under construcion` | `Unit 4-1` / `Từ vựng reading` | **`under construction`** |
| `beforehadn` | `Từ vựng reading` | **`beforehand`** |
| `procudures` | `Unit 6-1` | **`procedures`** |
| `quarterly budger` | `Unit 6-2` | **`quarterly budget`** |
| `earing and necklace` | `Unit 6-2` | **`earring and necklace`** |
| `flexible schedulé` | `Unit 6-2` | **`flexible schedule`** |
| `detemine` | `Unit 6-2` | **`determine`** |
| `recuit`, `phamplet`, `quaterly` | Cột đồng nghĩa `Unit 1-1`, `2-2`, `3-1` | Sửa đúng trong `note`: `recruit`, `pamphlet`, `quarterly` |
| Chuỗi chứa ký tự zero-width `\u200b` | `Unit 2-1`, `2-2`, `3-1`, `4-3`, `5-1`, `5-3` | Đã lọc sạch **100%** trên toàn bộ `term` & `definition` |

### 2.2. Sửa lỗi lệch nghĩa, dịch máy sai ngữ cảnh TOEIC & sai từ loại
| Mục từ | Lỗi trong nguồn gốc | Sửa chuẩn theo ngữ cảnh ETS TOEIC |
| :--- | :--- | :--- |
| `customer service desk` | `Unit 5-2` lệch nghĩa thành *"vé vào cửa"* | **quầy dịch vụ khách hàng** (`noun-phrase`) |
| `sales figures` | `Unit 5-2` lệch nghĩa thành *"thắc mắc"* | **số liệu doanh số, doanh thu bán hàng** (`noun-phrase`) |
| `interview` | `Unit 1-1` lệch nghĩa thành *"tiến hành, thực hiện"* | **phỏng vấn; cuộc phỏng vấn** (`verb`) |
| `conduct` | `ReadingA.pdf` ghi nhầm *"diễn ra"* | **tiến hành, thực hiện** (`verb`, đồng nghĩa `carry out`) |
| `representative` | `ReadingA.pdf` ghi *"tiêu biểu"* | **người đại diện, đại diện bán hàng** (`noun`) |
| `pedestrian` | `Unit 5-1` ghi *"đi bộ"* (như động từ) | **người đi bộ** (`noun`) |
| `address complaints` | `Unit 4-2` dịch máy *"địa chỉ khiếu nại"* | **giải quyết các khiếu nại** (`verb-phrase`) |
| `rolling up some blind` | `Unit 1-3` dịch máy *"cuốn một ít mù"* | **`rolling up some blinds`** = **đang kéo/cuốn rèm cửa sổ lên** (`verb-phrase`) |
| `the check` | `Unit 1-2` dịch *"kiểm tra"* dù đồng nghĩa là `receipt, bill, invoice` | **hóa đơn tính tiền (nhà hàng); tờ séc** (`noun-phrase`) |
| `adopt` | `Unit 5-3` dịch máy *"nhận nuôi"* | **áp dụng, thông qua (chính sách/công nghệ)** (`verb`) |
| `overlook` | `Unit 6-2` dịch máy *"n / Điểm nhìn"* | **bỏ sót, sơ suất không chú ý; nhìn ra (khung cảnh)** (`verb`) |
| `launch` | `Unit 4-2` dịch máy *"phóng"* | **ra mắt, tung ra (sản phẩm/chiến dịch)** (`verb`) |
| `candidate = application` | `ReadingA.pdf` gộp sai nghĩa *"ứng viên = đơn xin việc"* | Tách thành 3 thẻ chuẩn: **`candidate`** (ứng viên), **`applicant`** (người nộp đơn/ứng viên), và **`application`** (đơn xin việc — lưu ý bẫy Part 5!) |
| Cột đồng nghĩa copy lệch hàng | `cater` (`announce, notify`), `receive` (`ask`), `seekers` (`book`), `registration` (`refund`), `urban planners` (`carry out`) | Xóa bỏ hoàn toàn đồng nghĩa bị copy lệch, thay bằng đồng nghĩa TOEIC chính xác |
| Hàng loạt lỗi nhãn từ loại (POS) | `allocation (v)`, `selections (prep)`, `renew (n)`, `interviewer (b)`, `departure (v)`, `assets (v)`, `promptly (n)`, `understaffed (prep)`, `durable (n)`, `resolve (adj)`, `temporary (adv)`, `terminals (adv)`, `tax laws (v)`, `top-selling (v)`, `maintain (n)`, `remind (n)`... | Đã kiểm định và gán chuẩn **100%** theo 14 nhãn `PosCategory` của LexiFolio |

### 2.3. Tách sạch toàn bộ dòng đồng nghĩa dạng phương trình (`=`, `#`, `,`, `/`)
Không để bất kỳ `term` nào chứa dấu `=`, `#`, hay `/` (gây hỏng tra IPA, phát âm TTS và chấm gõ đáp án). Tất cả đã được tách thành mục từ độc lập kèm liên kết đồng nghĩa/trái nghĩa trong `note`:
- `attached, enclosed` → `attached`, `enclosed`
- `division = department` → `division`, `department`
- `notify = inform, announce` → `notify`, `inform`, `announce`
- `restrict = ban, prohibit` → `restrict`, `ban`, `prohibit`
- `venue = place, site` → `venue`, `place`, `site`
- `invoice, receipt, bill` → `invoice`, `receipt`, `bill`
- `launch = release` → `launch`, `release`
- `rent = lease` / `to lease = to rent` → `rent`, `lease`
- `resident = tenant` → `resident`, `tenant`
- `revise = fix` → `revise`, `fix`
- `occur= happen` → `occur`, `happen`
- `consumer = customer, visitors, buyers` → `consumer`, `customer`, `visitor`, `buyer`
- `register = sign up = enroll` → `register`, `sign up`, `enroll`
- `reimburse = refund` → `reimburse`, `refund`
- `hand out = distribute` → `hand out`, `distribute`
- `stack = pile up` → `stack`, `pile up`
- `monitor = screen` → `monitor`, `screen`
- `aisle seat # window seat` → `aisle seat`, `window seat`
- `branch office # head office` → `branch office`, `head office`
- `arrive # leave` → `arrive`, `leave`
- `fortunately #unfortunately` → `fortunately`, `unfortunately`
- `in/with regard to` → `in regard to`, `with regard to`
- `in advance, beforehand, prior to` → `in advance`, `beforehand`, `prior to`
- `annually, quarterly, monthly, daily, weekly, yearly` → tách thành 6 thẻ trạng từ tần suất độc lập
- `out of order, broken down, malfunction, defective, not work properly` → tách thành `out of order`, `break down`, `malfunction`, `defective`, `not function properly`

---

## 3. Phân tích Chuyên sâu Đóng góp ETS TOEIC (+124 mục từ cốt lõi)

Đối chiếu với đề thi **ETS TOEIC New Format (Parts 1–7)** cho thấy tài liệu gốc của học viên rất mạnh về từ vựng đọc hiểu văn phòng/nhà hàng/tài chính nhưng **thiếu hụt nghiêm trọng 2 mảng ăn điểm nhanh nhất ở Part 5/6** và một số từ khóa paraphrase Part 7 thiết yếu:

1. **Giới từ & Cụm giới từ Trọng tâm TOEIC (+38 từ ETS, tổng 61 thẻ):**
   - Nhóm nguyên nhân (`due to`, `owing to`, `because of`, `on account of`, `as a result of`), nhượng bộ/đối chiếu (`despite`, `in spite of`, `contrary to`, `unlike`), thời gian/hạn chót (`until`, `within`, `throughout`, `during`, `upon`, `as of`, `pending`, `ahead of`, `following`), tuân thủ & đại diện (`concerning`, `in accordance with`, `pursuant to`, `on behalf of`, `subject to`, `in compliance with`), bổ sung/loại trừ/phương tiện (`in addition to`, `besides`, `apart from`, `by means of`, `via`, `excluding`, `including`, `between`, `among`, `alongside`, `in charge of`, `in terms of`, `in favor of`, `on top of`).
   - **Mọi thẻ đều có ghi chú ngữ pháp Part 5 cụ thể** (`+ Danh từ / V-ing`, đối chiếu trực tiếp với bẫy liên từ cùng nghĩa).

2. **Liên từ & Trạng từ liên kết Trọng tâm TOEIC (+35 từ ETS, tổng 37 thẻ):**
   - Liên từ phụ thuộc (`+ Mệnh đề S+V`): nhượng bộ (`although`, `even though`, `though`, `whereas`, `while`, `even if`), điều kiện (`unless`, `provided that`, `as long as`, `in case`, `only if`), thời gian (`once`, `as soon as`, `by the time`, `whenever`, `since`), mục đích/nguyên nhân (`so that`, `in order that`, `now that`).
   - Liên từ tương quan theo cặp (Parallelism & chia động từ Part 5): `not only ... but also`, `either ... or`, `neither ... nor`, `both ... and`.
   - Trạng từ liên kết (quy tắc dấu `.` / `;` + `,` Part 5/6): `however`, `nevertheless`, `nonetheless`, `therefore`, `consequently`, `thus`, `moreover`, `furthermore`, `otherwise`, `meanwhile`, `accordingly`, `in contrast`.

3. **Lỗ hổng Từ vựng & Paraphrase ETS Part 7 (+51 từ ETS — hoàn toàn không trùng với 505 từ người dùng):**
   - **Tài chính/Kế toán (+6):** `fiscal`, `audit`, `expenditure`, `discrepancy`, `payroll`, `overdue`.
   - **Nhân sự (+6):** `eligible`, `mandatory`, `probation`, `appraisal`, `resign`, `vacancy`.
   - **Chiến lược/Hợp đồng (+8):** `comply`, `compliance`, `authorize`, `subsidiary`, `stakeholder`, `consensus`, `outsource`, `streamline`.
   - **Marketing/CSKH (+4):** `voucher`, `compliment`, `premiere`, `affordable`.
   - **Vận hành/Hạ tầng (+3):** `inventory`, `shipment`, `adjacent`.
   - **Văn phòng/Sự kiện (+4):** `memorandum`, `minutes`, `deadline`, `tentative`.
   - **Động từ, Tính từ & Trạng từ Công sở (+20):** `reschedule`, `incur`, `waive`, `revamp`, `expedite`, `rectify`, `alleviate`, `comprehensive`, `substantial`, `consecutive`, `valid`, `feasible`, `stringent`, `preliminary`, `collaborative`, `competitive`, `thoroughly`, `exclusively`, `presumably`, `diligently`.

---

## 4. Cấu trúc 10 Nhóm Chủ đề dưới Bộ thẻ Gốc `TOA — TOEIC` (Không còn chia theo Unit)

| STT | Mã nhóm (`groupId`) | Tên nhóm hiển thị | Từ nguồn người dùng | Từ ETS nghiên cứu | **Tổng thẻ** |
| :-: | :--- | :--- | :---: | :---: | :---: |
| 1 | `deck-toeic-prepositions` | **Giới từ & Cụm giới từ TOEIC** | 23 | 38 | **61** |
| 2 | `deck-toeic-conjunctions` | **Liên từ & Trạng từ liên kết TOEIC** | 2 | 35 | **37** |
| 3 | `deck-toeic-finance` | **Tài chính, Đầu tư & Kế toán** | 43 | 6 | **49** |
| 4 | `deck-toeic-hr` | **Nhân sự, Tuyển dụng & Đào tạo** | 47 | 6 | **53** |
| 5 | `deck-toeic-business` | **Chiến lược, Kinh doanh & Hợp đồng** | 49 | 8 | **57** |
| 6 | `deck-toeic-marketing` | **Bán hàng, Marketing & Khách hàng** | 44 | 4 | **48** |
| 7 | `deck-toeic-operations` | **Vận hành, Sản xuất & Bất động sản** | 55 | 3 | **58** |
| 8 | `deck-toeic-office-travel` | **Văn phòng, Sự kiện, Ẩm thực & Du lịch** | 86 | 4 | **90** |
| 9 | `deck-toeic-core-verbs` | **Động từ & Cụm động từ Công sở** | 114 | 7 | **121** |
| 10 | `deck-toeic-adj-adv` | **Tính từ & Trạng từ Trọng tâm TOEIC** | 42 | 13 | **55** |
| | **TỔNG CỘNG** | **TOA — TOEIC (10 nhóm chủ đề)** | **505** | **124** | **629** |

### Phân bố theo Từ loại (`PosCategory`)
- `noun`: **159** · `verb`: **124** · `noun-phrase`: **107** · `verb-phrase`: **56** · `prepositional-phrase`: **41** · `adverb`: **41** · `adjective`: **41** · `conjunction`: **24** · `preposition`: **21** · `phrasal-verb`: **14** · `idiom`: **1** — Tổng **629/629** hợp lệ tuyệt đối với `src/types/vocab.ts`.

---

## 5. Lưu ý bàn giao cho `@engine-lead`
- Tệp JSON chuẩn đặt tại `e:\Projects\LexiFolio\docs\research\toeic-master-curriculum.json`, đã vượt qua kiểm định tự động: **0 trùng lặp term (lowercase)**, **0 ký tự `\u200b`**, **0 ký hiệu phương trình (`=`, `#`, `/`) trong `term`**, **100% có `definition`, `pos`, `example`, `note`, `origin`, `sources`**.
- Lưu ý các mục từ đặc thù khi tạo IPA UK/US trong `offlineLexicon.ts` / `toeicLexicon.ts`:
  - Liên từ tương quan có dấu ba chấm (`not only ... but also`, `either ... or`, `neither ... nor`, `both ... and`) cần phiên âm sạch kèm dấu phân tách nhịp.
  - Các cụm có ký hiệu `&` (`Q&A session`, `operations & infrastructure`) cần IPA chính xác (`/ˌkjuː.əndˈeɪ ˈseʃ.ən/`, `/ˌɒp.ərˈeɪ.ʃənz ænd ˈɪn.frəˌstrʌk.tʃər/`).
  - Các từ đọc câm hoặc dị biệt UK/US rõ (`aisle seat` `/aɪl/`, `brochure` UK `/ˈbrəʊ.ʃər/` vs US `/broʊˈʃʊr/`, `schedule` UK `/ˈʃedʒ.uːl/` vs US `/ˈskedʒ.uːl/`, `clerk`/`inventory`/`advertisement`/`record` (n vs v)).
