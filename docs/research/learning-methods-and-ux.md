# Cognitive Learning Science, Quizlet-Class UX, Dual-Accent IPA & Zero-Friction POS Classification

> **Mục tiêu tài liệu (Document Scope):** Tổng hợp bằng chứng khoa học nhận thức hiện đại, giải phẫu nguyên nhân khiến trải nghiệm nhập & học từ kiểu Quizlet trở nên "mượt mà không ma sát", đồng thời thiết kế kiến trúc chuẩn mực cho **phiên âm IPA + phát âm song giọng Anh–Anh (UK) / Anh–Mỹ (US)** và **hệ thống tự động phân loại từ loại & cụm từ (Zero-Friction POS & Phrase Engine)** của **LexiFolio**.

---

## 1. Giải phẫu trải nghiệm "Không ma sát" kiểu Quizlet (Why Quizlet Feels Effortless)

Trong khi các công cụ SRS học thuật như Anki nổi tiếng về hiệu quả dài hạn nhưng lại có **rào cản khởi tạo rất cao** (phải chọn Note Type, cấu hình HTML card template, gắn thẻ thủ công, cài add-on mới có âm thanh và IPA), Quizlet chinh phục hàng chục triệu người học nhờ 5 trụ cột UX cốt lõi:

1. **Nhập liệu hàng loạt không ma sát (Copy-Paste Bulk Import):**
   - Người học thường đã có sẵn danh sách từ trong Google Docs, Excel, Notion, Quizlet, hay ghi chú lớp học dưới dạng `term<Tab>meaning`, `term - meaning`, hoặc `term, meaning`.
   - Quy tắc vàng UX: **Dán 1 lần → Xem trước tức thì (0ms) → Nhập 1 bấm.** Hệ thống tự động đoán dấu phân cách (`\t`, ` - `, ` : `, ` | `, `,`, `;`) giữa thuật ngữ và nghĩa, đồng thời hỗ trợ tùy chỉnh nhanh khi cần.
   - **Điểm vượt trội của LexiFolio so với Quizlet:** Ngay khi người dùng dán danh sách từ thô (không hề ghi `(n)`, `(v)`, `(phr.v)`), bảng xem trước lập tức sáng lên với **từ loại/cụm từ tự động nhận diện** + **phiên âm IPA chuẩn UK & US** + **nút nghe trực tiếp ngay trong preview**.
2. **Chuyển đổi chế độ học tức thì (Instant Study Switching):**
   - Cùng một bộ thẻ, người học có thể chuyển qua lại trong 1 cú nhấp chuột (không cần tạo bộ mới hay xuất dữ liệu) giữa 8 chế độ: *FSRS Ôn thông minh*, *Flashcard*, *Luyện tập thích ứng (Learn)*, *Gõ đáp án (Write)*, *Trắc nghiệm ABCD*, *Kiểm tra tổng hợp (Test)*, *Ghép thẻ tốc độ (Match)* và *Nghe & Chép (Dictation)*.
3. **Vòng lặp phản hồi siêu nhanh (Rapid Feedback Loops):**
   - Thời gian phản hồi từ lúc nhấn phím đến lúc thấy kết quả đúng/sai + nghe phát âm chuẩn phải `< 100ms`.
   - Hỗ trợ đầy đủ phím tắt bàn phím (`Space` lật thẻ, `1–4` đánh giá FSRS hoặc chọn ABCD, `A` nghe phát âm, `S` đánh dấu sao, `Enter` nộp bài / qua câu kế).
4. **Học thích ứng tiến cấp (Progressive Mastery — Learn Mode):**
   - Không bắt người mới học phải tự gõ ngay một từ dài 12 chữ cái ngay lần gặp đầu tiên (dễ gây quá tải nhận thức và bỏ cuộc). Thay vào đó, hệ thống dẫn dắt tự nhiên từ **Nhận diện (Trắc nghiệm 4 đáp án)** lên **Tự sản xuất (Gõ chính tả)**.
5. **Chỉnh sửa thẻ & gắn ảnh ít ma sát (Low-Friction Editing & Visual Attachment):**
   - Chỉnh sửa trực tiếp trên danh sách thẻ của bộ từ (*inline editor*) không phải mở nhiều lớp popup lồng nhau.
   - Hỗ trợ gắn ảnh minh họa theo mọi thói quen tự nhiên: **dán ảnh trực tiếp từ clipboard (`Ctrl+V` / `Cmd+V`)**, kéo-thả tệp ảnh, chọn tệp từ máy, hoặc dán URL; ảnh tự động nén phía client bằng `<canvas>` (chiều rộng tối đa `640px`, JPEG/WebP chất lượng `0.82`) để lưu bền vững và nhẹ trong IndexedDB.

---

## 2. Cơ sở khoa học nhận thức cho học từ vựng (Evidence-Based Learning Science)

Mỗi tính năng trong LexiFolio đều ánh xạ trực tiếp tới các cơ chế trí nhớ đã được kiểm chứng qua thực nghiệm tâm lý học nhận thức:

### 2.1. Hiệu ứng kiểm tra & Truy xuất chủ động (*Active Recall & Testing Effect*)
- **Bằng chứng:** Roediger & Karpicke (2006) và tổng quan phân tích 10 kỹ thuật học tập của Dunlosky et al. (2013, *Psychological Science in the Public Interest*) xếp **Practice Testing (Tự kiểm tra truy xuất)** và **Distributed Practice (Luyện tập phân tán)** ở nhóm hiệu quả cao nhất (*High Utility*), vượt xa việc đọc lại thụ động hay tô sáng dòng (*rereading/highlighting* — *Low Utility*).
- **Ứng dụng vào LexiFolio:** Ngay cả chế độ đơn giản nhất (Flashcard) cũng ẩn nghĩa cho tới khi người dùng chủ động gọi nhớ trước khi lật thẻ; toàn bộ các chế độ còn lại đều buộc não thực hiện hành vi truy xuất chủ động ở độ sâu tăng dần.

### 2.2. Khó khăn mong muốn (*Desirable Difficulty*)
- **Bằng chứng:** Robert & Elizabeth Bjork (1994, 2011) chứng minh những thử thách đòi hỏi nỗ lực truy xuất vừa sức (như gõ câu trả lời thay vì nhìn đáp án, hoặc ôn lại khi sắp quên ở mức $R \approx 85\text{–}90\%$) giúp tăng mạnh **Storage Strength** (độ bền lưu trữ dài hạn), dù cảm giác chủ quan lúc học có vẻ "khó hơn" đọc lại.
- **Ứng dụng vào LexiFolio:**
  - Chế độ **Gõ đáp án (Write)** & **Nghe & Chép (Dictation)** cung cấp gợi ý tiến cấp từng chữ cái (*Progressive Letter Hint*) để giữ người học trong vùng thử thách tối ưu thay vì bỏ cuộc hoặc xem đáp án quá sớm.
  - Chế độ **Trắc nghiệm ABCD** dùng bộ sinh đáp án nhiễu thông minh (*Smart Distractors*): ưu tiên chọn 3 từ nhiễu có **cùng từ loại (`PosCategory`)** và độ dài gần nhau, buộc não phải phân biệt đúng ngữ nghĩa thay vì đoán mẹo bằng đuôi từ hay loại từ.

### 2.3. Thuyết mã hóa kép (*Dual Coding Theory*) & Học đa giác quan
- **Bằng chứng:** Allan Paivio (1971, 1986) và Richard Mayer (2009, *Multimedia Learning*) chỉ ra rằng bộ não xử lý thông tin qua hai kênh độc lập nhưng liên kết chặt chẽ: **kênh ngôn ngữ–thính giác (verbal/phonological)** và **kênh hình ảnh–không gian (visual/imagery)**. Một từ vựng được mã hóa đồng thời qua **chữ viết + phiên âm IPA + âm thanh giọng bản xứ + hình ảnh minh họa + ngữ cảnh câu ví dụ** tạo ra nhiều đường dẫn truy xuất song song, giảm tỷ lệ quên đáng kể.
- **Ứng dụng vào LexiFolio:** Mỗi thẻ hỗ trợ đồng thời `term`, `ipaUk`/`ipaUs`, âm thanh UK/US, `definition` tiếng Việt, `example`, `pos` và `imageDataUrl` (bao gồm ảnh thumbnail SVG minh họa sẵn trên bộ thẻ mẫu).

### 2.4. Thực hành phân tán (*Spacing Effect*), Tái học liên tiếp (*Successive Relearning*) & Đan xen (*Interleaving*)
- **Bằng chứng:**
  - Cepeda et al. (2006) thực hiện phân tích tổng hợp (meta-analysis) trên 254 nghiên cứu xác nhận khoảng cách phân tán tối ưu tỷ lệ thuận với thời hạn cần ghi nhớ.
  - Rawson & Dunlosky (2011, 2022) chứng minh **Successive Relearning** (học cho tới khi nhớ đúng tiêu chí trong 1 phiên, sau đó lặp lại quy trình đó qua các khoảng giãn thời gian) mang lại hiệu quả thực tế cao nhất trong học từ vựng đại học.
  - Paul Nation (2001, 2013 — *Learning Vocabulary in Another Language*) phân biệt rõ **tri thức tiếp nhận (receptive: đọc/nghe hiểu nghĩa)** và **tri thức sản xuất (productive: nghĩ ý → viết/nói đúng từ, đúng chính tả, đúng ngữ âm và kết hợp từ)**.
  - Kornell & Bjork (2008) chỉ ra việc trộn đan xen các loại từ và dạng câu hỏi (*Interleaving*) giúp tăng khả năng phân biệt và vận dụng thực tế.

### 2.5. Thang truy xuất 5 nấc (The 5-Stage Retrieval Ladder) ánh xạ sang 8 chế độ học

```mermaid
flowchart LR
    S1["Nấc 1: Nhận diện\n(Recognition)\nFlashcards · ABCD · Match"] --> S2["Nấc 2: Gợi nhớ có manh mối\n(Cued Recall)\nLearn Mode · Progressive Hints"]
    S2 --> S3["Nấc 3: Tự sản xuất chính tả\n(Free Production)\nWrite Mode (Fuzzy + Agency)"]
    S3 --> S4["Nấc 4: Thính giác -> Chính tả\n(Auditory Production)\nDictation (UK/US 1.0x & 0.75x)"]
    S4 --> S5["Nấc 5: Kiểm tra tổng hợp & Dài hạn\n(Transfer + Spacing)\nComprehensive Test · FSRS-5"]
```

| Nấc truy xuất | Mục tiêu nhận thức | Chế độ trong LexiFolio | Thiết kế tinh tế chống ma sát |
| :--- | :--- | :--- | :--- |
| **1. Tiếp nhận & Nhận diện** | Tạo dấu vết ký ức ban đầu, phản xạ nhanh hình–âm–nghĩa | **Flashcards**, **Trắc nghiệm ABCD**, **Ghép thẻ tốc độ (Match)** | Đảo chiều Anh↔Việt hoặc Nghe→Chọn nghĩa; đáp án nhiễu cùng từ loại; bấm giờ cá nhân kích thích tập trung. |
| **2. Gợi nhớ tiến cấp** | Đưa từ mới từ 0% lên thuộc trong 15 phút | **Luyện tập thích ứng (Learn)** | Vòng 1: Trắc nghiệm nhận diện → Vòng 2: Gõ đáp án; trả lời sai tự lặp lại gần kèm phát âm ngay lập tức. |
| **3. Tự sản xuất chủ động** | Củng cố chính tả chính xác và triệu hồi chủ động | **Gõ đáp án (Write)** | Chấm mờ thông minh (chấp nhận nhiều nghĩa cách bằng `, ; / ()`, khoan dung lỗi gõ 1–2 ký tự ở từ dài), gợi ý từng chữ cái, và nút **"Vẫn tính là đúng"** tôn trọng quyền tự chủ người học (*User Agency*). |
| **4. Thính giác → Chính tả** | Nối trực tiếp âm vị UK/US với mặt chữ (khắc phục "đọc hiểu nhưng nghe không ra") | **Nghe & Chép (Dictation)** | Tự động phát giọng UK hoặc US, có nút nghe chậm **0.75×** cho cụm từ nhanh, hiển thị diff chính tả + IPA sau khi nộp. |
| **5. Chuyển giao & Dài hạn** | Kiểm định năng lực tổng hợp và giữ nhớ nhiều năm | **Kiểm tra tổng hợp (Test)** & **FSRS Ôn thông minh** | Đề thi tùy chỉnh 4 dạng bài (ABCD, Tự luận, Đúng/Sai, Nối cặp), chấm điểm tổng thể và ôn lại ngay các câu sai; đồng bộ vào lịch FSRS-5. |

---

## 3. Phiên âm chuẩn IPA & Phát âm song giọng Anh–Anh (UK) vs. Anh–Mỹ (US)

### 3.1. Tại sao người học Việt Nam cần cả hai chuẩn UK (RP) và US (GA)?

Người học tiếng Anh tại Việt Nam liên tục tiếp xúc song song cả hai hệ ngữ âm: bài thi IELTS/Cambridge và sách giáo khoa thiên về **Anh–Anh (Received Pronunciation / Standard Southern British — `en-GB`)**, trong khi công việc công nghệ, phim ảnh, TOEIC và giao tiếp toàn cầu sử dụng mạnh **Anh–Mỹ (General American — `en-US`)**.

Các khác biệt âm vị học cốt lõi mà bộ IPA song giọng của LexiFolio phải thể hiện chính xác:

| Hiện tượng âm vị | Ví dụ | UK (RP / `en-GB`) | US (GA / `en-US`) | Ghi chú cho người học |
| :--- | :--- | :--- | :--- | :--- |
| **Âm /r/ cuối âm tiết (Rhoticity)** | *water*, *scalable*, *hard* | `/ˈwɔːtə/`, `/ˈskeɪləbl/`, `/hɑːd/` | `/ˈwɑːtər/`, `/ˈskeɪləbəl/`, `/hɑːrd/` | UK không bật `/r/` cuối âm tiết; US phát âm rõ `/r/`. |
| **Phân tách TRAP–BATH** | *ask*, *fast*, *example*, *can't* | `/ɑːsk/`, `/ɪɡˈzɑːmpl/`, `/kɑːnt/` | `/æsk/`, `/ɪɡˈzæmpəl/`, `/kænt/` | Khác biệt dễ nghe nhầm nhất giữa hai giọng. |
| **Nguyên âm LOT** | *bottleneck*, *hot*, *opportunity* | `/ˈbɒtlnek/`, `/ˌɒpəˈtjuːnəti/` | `/ˈbɑːtəlnek/`, `/ˌɑːpərˈtuːnəti/` | UK tròn môi `/ɒ/`; US mở rộng `/ɑː/`. |
| **Âm /t/ đập nhẹ (Flapping)** | *better*, *mitigate*, *water* | `/ˈbetə/`, `/ˈmɪtɪɡeɪt/` | `/ˈbetər/` (`[ˈbeɾər]`), `/ˈmɪtɪɡeɪt/` | US làm mềm `/t/` giữa hai nguyên âm. |
| **Lược âm /j/ (Yod-dropping)** | *new*, *student*, *ubiquitous* | `/njuː/`, `/ˈstjuːdənt/`, `/juːˈbɪkwɪtəs/` | `/nuː/`, `/ˈstuːdənt/`, `/juːˈbɪkwɪtəs/` | UK giữ `/j/` sau `/n, t, d/`; US thường lược. |
| **Trọng âm khác biệt** | *schedule*, *advertisement*, *laboratory* | `/ˈʃedjuːl/`, `/ədˈvɜːtɪsmənt/` | `/ˈskedʒuːl/`, `/ˌædvərˈtaɪzmənt/` | Cần hiển thị đúng IPA riêng từng giọng, không copy 1 chuỗi cho cả hai! |

### 3.2. Kiến trúc 4 tầng tra cứu IPA & Audio tức thì (Zero-Wait Resolution Cascade)

Để người học **thấy ngay IPA và nghe được lập tức ngay sau khi dán từ** (kể cả khi mất mạng hoặc dán 100 từ một lúc), LexiFolio triển khai thác 4 tầng với cơ chế cache 2 lớp (In-Memory Map + IndexedDB):

```mermaid
flowchart TD
    IN["Thuật ngữ đầu vào (từ đơn hoặc cụm từ)"] --> T1{"Tầng 1: Offline Lexicon\n(0ms đồng bộ)"}
    T1 -- "Khớp chính xác" --> HIT["Trả ngay UK IPA + US IPA + POS\n(ipaSource: 'offline')"]
    T1 -- "Chưa có / Cần audio MP3" --> T2{"Tầng 2: Free Dictionary API\napi.dictionaryapi.dev\n(CORS *, keyless, cap 4 req)"}
    T2 -- "Tìm thấy" --> PARSE["Bóc tách -uk.mp3 / -us.mp3\n& IPA riêng từng giọng + POS\n(ipaSource: 'dictionary')"]
    T2 -- "404 (cụm từ / từ hiếm)" --> T3{"Tầng 3: Wiktionary MediaWiki API\nen.wiktionary.org/w/api.php?origin=*\n(tuỳ chọn online)"}
    T3 -- "Tìm thấy {{IPA|en|...}}" --> WIK["Tách RP/UK và GA/US IPA\n(ipaSource: 'dictionary')"]
    T3 -- "Offline / Không khớp" --> T4["Tầng 4: Phrase Composer +\nDeterministic UK/US G2P Estimator\n(ipaSource: 'estimated')"]
```

**Đánh giá kỹ thuật các API từ điển miễn phí cho ứng dụng Web tĩnh (Client-Side CORS):**

| Nguồn API | Endpoint | CORS trên trình duyệt | Giới hạn & Khóa | Dữ liệu thu được | Vai trò trong LexiFolio |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Offline Lexicon** (`src/data/offlineLexicon.ts`) | Nội bộ (0ms) | Không phụ thuộc mạng | Vô hạn | ~300–500 từ học thuật/IELTS/công nghệ/cụm động từ chuẩn UK+US IPA & POS | **Tầng 1 (Synchronous Instant Preview)** |
| **Free Dictionary API** | `https://api.dictionaryapi.dev/api/v2/entries/en/<word>` | **Hỗ trợ đầy đủ (`*`)** | Miễn phí, không cần key; ~450 req / 5 phút | `phonetics[]` (audio `-uk.mp3`, `-us.mp3` từ Wikimedia Commons + chuỗi IPA), `meanings[].partOfSpeech`, ví dụ | **Tầng 2 (Primary Online Enricher)** — chạy batch với giới hạn đồng thời `concurrency = 4` |
| **Wiktionary MediaWiki API** | `https://en.wiktionary.org/w/api.php?action=parse&page=<word>&prop=wikitext&format=json&origin=*` | **Hỗ trợ đầy đủ khi có `origin=*`** | Miễn phí, không cần key | Wikitext chứa mẫu `{{a|RP}}`/`{{a|UK}}`, `{{a|GA}}`/`{{a|US}}` và `{{IPA|en|...}}`; **mạnh với phrasal verb & idiom** | **Tầng 3 (Secondary Online Fallback)** |
| **Datamuse API** | `https://api.datamuse.com/words?sp=<word>&md=pr&ipa=1` | Không nhất quán tùy trình duyệt/proxy | 100k/ngày | Chỉ có phát âm US (từ CMUdict), **không có UK RP và không có audio** | **Không dùng trực tiếp** cho song giọng UK/US |

**Lưu ý xử lý dữ liệu tinh tế khi phân tích `api.dictionaryapi.dev`:**
- Trong mảng `phonetics[]`, nhiều mục có `audio: "...-uk.mp3"` nhưng `text: ""` (hoặc ngược lại). Thuật toán trích xuất cần:
  1. Ưu tiên ghép `audio` chứa `-uk.mp3` / `-gb.mp3` → `audioUkUrl` và `text` đi kèm (nếu có) → `ipaUk`.
  2. Ghép `audio` chứa `-us.mp3` → `audioUsUrl` và `text` đi kèm → `ipaUs`.
  3. Nếu chỉ có 1 chuỗi IPA chung (`entry.phonetic`) cho cả hai giọng, ưu tiên đối chiếu `offlineLexicon` hoặc áp dụng quy tắc chuyển đổi âm vị UK↔US nhẹ (ví dụ rhotic hóa `/ə$/ → /ər/`, `/ɑː/ → /ɑːr/` khi có chữ `r` trong mặt chữ) thay vì để thiếu một giọng.
- **Ghép IPA cấp cụm từ (*Phrase-Level IPA Assembly*):** Với cụm nhiều từ như `take for granted` hoặc `artificial intelligence`, tách thành các token (giữ nguyên cấu trúc cụm từ, xử lý từ rút gọn như `don't`, gạch nối như `well-known`), tra từng từ qua Tầng 1 → Tầng 4 (với dạng yếu *weak form* chuẩn cho các hư từ không mang trọng âm như `to` → `/tə/`, `for` → `/fə/` UK vs `/fər/` US, `of` → `/əv/`, `a` → `/ə/`, `the` → `/ðə/` hoặc `/ði/` trước nguyên âm), rồi ghép thành một chuỗi `/... .../` sạch đẹp!

### 3.3. Kiến trúc phát âm thanh lai (Native MP3 + Ranked Web Speech API)

Khi người học nhấn nút Nghe (hoặc bấm phím `A`):
1. **Ưu tiên âm thanh người bản xứ (`HTMLAudioElement`):** Nếu thẻ có `audioUkUrl` (khi chọn UK) hoặc `audioUsUrl` (khi chọn US) **và** tốc độ phát là `1.0×`, phát trực tiếp tệp MP3 (hoặc dùng `audio.playbackRate = 0.75` khi nghe chậm, kèm `preservesPitch = true` để giọng không bị méo cao độ!).
2. **Dự phòng tức thì sang Web Speech API (`window.speechSynthesis`):** Khi không có MP3, đang offline, là cụm từ dài, hoặc lỗi tải mạng, tự động chuyển sang TTS không gây trễ hay báo lỗi.
3. **Bảng xếp hạng chọn giọng đọc chất lượng cao theo nền tảng:**
   - **Anh–Anh (`en-GB`):**
     1. `Google UK English Female` / `Google UK English Male` (Chrome)
     2. `Microsoft Libby Online (Natural)` / `Microsoft Sonia Online (Natural)` / `Microsoft Ryan Online (Natural)` (Edge/Windows)
     3. `Daniel` / `Serena` / `Martha` / `Arthur` / `Kate` (macOS / iOS)
     4. Bất kỳ giọng nào có `lang` bắt đầu bằng `en-GB` / `en_GB`.
   - **Anh–Mỹ (`en-US`):**
     1. `Google US English` (Chrome)
     2. `Microsoft Aria Online (Natural)` / `Microsoft Jenny Online (Natural)` / `Microsoft Guy Online (Natural)` (Edge/Windows)
     3. `Samantha` / `Ava` / `Allison` / `Alex` / `Nicky` (macOS / iOS)
     4. Bất kỳ giọng nào có `lang` bắt đầu bằng `en-US` / `en_US`.
   - Luôn gọi `speechSynthesis.cancel()` trước khi phát lượt mới để tránh xếp hàng dồn tiếng khi người học chuyển thẻ nhanh.

---

## 4. Hệ thống tự động phân loại Từ loại & Cụm từ không ma sát (Zero-Friction Automatic POS & Phrase Classification)

### 4.1. Bài toán thực tế
Trong quá trình học tiếng Anh thực tế, người học **không chỉ học từ đơn** (`ubiquitous`, `mitigate`) mà học rất nhiều **cụm động từ** (`put off`, `come up with`), **cụm danh từ** (`climate change`, `cognitive load`), **cụm kết hợp động từ / collocation** (`meet a deadline`, `make a decision`), **cụm giới từ** (`in terms of`, `on behalf of`) và **thành ngữ** (`break the ice`, `take for granted`).

Nếu buộc người dùng tự gõ `(n)`, `(v)`, `(phr.v)`, `(idiom)` vào từng dòng khi nhập 50 từ, ma sát tăng gấp 3 lần và đa số người học sẽ bỏ qua. LexiFolio giải quyết bằng **động cơ phân loại đa tầng (Multi-Layer Automatic POS & Phrase Engine)** chạy đồng bộ 0ms khi gõ/dán và tinh chỉnh thêm khi tra từ điển online.

### 4.2. Bộ phân loại 14 nhãn chuẩn hóa (Taxonomy + Nhãn tiếng Việt)

| Mã `PosCategory` | Tên tiếng Anh | Nhãn tiếng Việt hiển thị | Viết tắt gọn | Ví dụ chuẩn |
| :--- | :--- | :--- | :---: | :--- |
| `noun` | Noun | **Danh từ** | `n.` | *bottleneck*, *resilience*, *algorithm* |
| `verb` | Verb | **Động từ** | `v.` | *mitigate*, *deploy*, *allocate* |
| `adjective` | Adjective | **Tính từ** | `adj.` | *ubiquitous*, *scalable*, *resilient* |
| `adverb` | Adverb | **Trạng từ** | `adv.` | *significantly*, *ultimately*, *seamlessly* |
| `phrasal-verb` | Phrasal Verb | **Cụm động từ** | `phr.v.` | *put off*, *figure out*, *come up with*, *look forward to* |
| `noun-phrase` | Noun Phrase | **Cụm danh từ** | `n.phr.` | *climate change*, *cognitive load*, *supply chain* |
| `verb-phrase` | Verb Phrase | **Cụm động từ / Collocation** | `v.phr.` | *meet a deadline*, *make a decision*, *pay attention* |
| `prepositional-phrase` | Prepositional Phrase | **Cụm giới từ** | `prep.phr.` | *in terms of*, *on behalf of*, *at the expense of* |
| `idiom` | Idiom | **Thành ngữ** | `idm.` | *break the ice*, *take for granted*, *hit the nail on the head* |
| `preposition` | Preposition | **Giới từ** | `prep.` | *despite*, *throughout*, *regarding* |
| `conjunction` | Conjunction | **Liên từ** | `conj.` | *nevertheless*, *whereas*, *although* |
| `interjection` | Interjection | **Thán từ** | `interj.` | *alas*, *bravo*, *oops* |
| `pronoun` | Pronoun | **Đại từ** | `pron.` | *ourselves*, *whoever*, *neither* |
| `other` | Expression | **Từ / Cụm từ** | `expr.` | Mẫu câu đặc thù chưa xác định rõ |

### 4.3. Chuỗi suy luận 6 tầng (Zero-Friction Multi-Layer Pipeline)

```mermaid
flowchart TD
    RAW["Dòng thuật ngữ thô người dùng dán"] --> L0{"Tầng 0: Tách ký hiệu POS có sẵn?\nVD: resilient (adj), (phr.v) give up"}
    L0 -- "Có thẻ inline" --> EXPLICIT["Làm sạch term + gán POS\n(posSource: 'manual' / high)"]
    L0 -- "Không có thẻ (95% trường hợp)" --> L1{"Tầng 1: Từ điển Offline / API\n(Exact Lexicon Match)"}
    L1 -- "Khớp" --> LEX["Trả POS chuẩn\n(confidence: 'high')"]
    L1 -- "Chưa khớp" --> SPLIT{"Đếm số từ (wordCount)"}
    SPLIT -- "Nhiều từ (>= 2)" --> L2["Tầng 2: Bộ phân tích Cụm từ\n1. Idiom lexicon & patterns\n2. Phrasal Verb (Verb + Particle)\n3. Prepositional Phrase (Prep + ...)\n4. Verb Phrase / Collocation\n5. Noun Phrase (Adj/Noun + Noun)"]
    SPLIT -- "1 từ đơn" --> L3["Tầng 3: Từ đóng (Function Words)\n+ Hình thái học hậu tố (Morphology)\n+ Đối chiếu nghĩa tiếng Việt"]
    L2 --> CONF["Gán posConfidence (high/medium/low)\n& cho phép sửa tay 1 bấm"]
    L3 --> CONF
```

**Chi tiết các quy tắc ngôn ngữ học ở từng tầng:**

1. **Tầng 0 — Trích xuất ký hiệu nội tuyến (nếu người dùng có dán sẵn từ nguồn ngoài):**
   - Nhận diện các mẫu phổ biến ở đầu hoặc cuối thuật ngữ như `(n)`, `(n.)`, `(v)`, `(adj)`, `(adv)`, `(phr.v)`, `(pv)`, `(idiom)`, `(np)`, `(vp)`, `(pp)`, `[adj]`, `/v/`, tự động **tách sạch khỏi `term`** (ví dụ `resilient (adj)` → `term: "resilient"`, `pos: "adjective"`) để không làm hỏng bước tra IPA, chấm gõ đáp án hay đọc TTS!
2. **Tầng 1 — Từ điển nội bộ (`offlineLexicon.ts`) & Từ điển API (`dictionaryapi.dev`):**
   - Khớp trực tiếp các từ và cụm từ cốt lõi (độ tin cậy `high`). Khi tra API online trả về nhiều từ loại (ví dụ *deploy* = `verb`, *project* = `noun`/`verb`), sử dụng **gợi ý từ nghĩa tiếng Việt** để phân giải nhập nhằng!
   - **Tín hiệu phân giải từ nghĩa tiếng Việt (Vietnamese Gloss Disambiguation — bí quyết đặc hữu cho người học Việt Nam):**
     - Nghĩa bắt đầu bằng *"sự ..."*, *"việc ..."*, *"tính ..."*, *"cái ..."*, *"người ..."*, *"hệ thống ..."* → ưu tiên **`noun` / `noun-phrase`**.
     - Nghĩa bắt đầu bằng *"làm ..."*, *"thực hiện ..."*, *"triển khai ..."*, *"giảm thiểu ..."*, *"trì hoãn ..."*, *"đạt được ..."* → ưu tiên **`verb` / `phrasal-verb` / `verb-phrase`**.
     - Nghĩa bắt đầu bằng *"có tính ..."*, *"mang tính ..."*, *"dễ ..."*, *"phổ biến ..."*, *"kiên cường ..."*, *"rất ..."* → ưu tiên **`adjective`**.
     - Nghĩa bắt đầu bằng *"một cách ..."*, *"đáng kể ..."*, *"cuối cùng thì ..."* → ưu tiên **`adverb`**.
3. **Tầng 2 — Bộ phân tích Cụm từ đa từ (`wordCount >= 2`):**
   - **Idiom (`Thành ngữ`):** Đối chiếu danh sách thành ngữ phổ biến (*break the ice*, *piece of cake*, *once in a blue moon*, *burn the midnight oil*, *take for granted*, *cost an arm and a leg*, *under the weather*, *bite the bullet*, *hit the nail on the head*, *cutting corners*, *the ball is in your court*, ...) hoặc cụm ẩn dụ dài $\ge 4$ từ có cấu trúc mệnh đề / so sánh (`as ... as ...`, `like a ...`).
   - **Phrasal Verb (`Cụm động từ`):** Nhận diện cấu trúc `[Động từ cơ sở phổ biến] + [Tiểu từ (particle)]` (2 từ như `put off`, `figure out`, `carry out`, `turn down`, `give up`, `break down`, `bring about`, `point out`, `set up`, `run into`) và **3 từ** (`[Verb] + [Adverb Particle] + [Preposition]` như `come up with`, `look forward to`, `get rid of`, `put up with`, `keep up with`, `run out of`, `live up to`, `cut down on`, `get away with`). Hỗ trợ cả trường hợp có tân ngữ giữa như `take sth into account` / `put sb off`!
   - **Prepositional Phrase (`Cụm giới từ`):** Bắt đầu bằng giới từ chuẩn (`in`, `on`, `at`, `by`, `for`, `with`, `without`, `under`, `out of`, `according to`, `due to`, `owing to`, `apart from`, `regardless of`, `in terms of`, `on behalf of`, `in spite of`, `at the expense of`, `by means of`, `in addition to`, `with regard to`, ...).
   - **Verb Phrase / Collocation (`Cụm động từ cố định`):** Bắt đầu bằng động từ hành động/động từ rỗng phổ biến (`make`, `take`, `do`, `have`, `give`, `meet`, `reach`, `bridge`, `raise`, `draw`, `pay`, `keep`, `lose`, `gain`, `set`, `play`, `solve`, `tackle`, `address`, `build`, `maintain`, `deliver`, `conduct`, `achieve`, `miss`, `strike`) theo sau là mạo từ/tính từ + danh từ (VD: `meet a deadline`, `make a decision`, `pay attention`, `bridge the gap`, `take responsibility`, `raise awareness`, `conduct research`) mà từ thứ hai **không phải** tiểu từ phrasal verb thuần túy.
   - **Noun Phrase (`Cụm danh từ`):** Các cụm `Adj + Noun` (`artificial intelligence`, `cognitive load`, `sustainable development`, `critical thinking`) hoặc `Noun + Noun` (`climate change`, `supply chain`, `user experience`, `machine learning`, `data pipeline`, `carbon footprint`), hoặc cụm có cấu trúc `Noun + of + Noun` (`quality of life`, `return on investment`, `state of the art`).
4. **Tầng 3 — Bộ phân loại từ đơn (`wordCount === 1`):**
   - **Từ chức năng đóng (*Closed-Class Lookup*):** Danh sách chính xác các `preposition`, `conjunction`, `pronoun`, `interjection`.
   - **Hình thái học hậu tố (*Derivational Suffix Classifier*):**
     - `noun`: `-tion`, `-sion`, `-ment`, `-ness`, `-ity`, `-ance`, `-ence`, `-ship`, `-hood`, `-ism`, `-ist`, `-ology`, `-graphy`, `-ery`, `-ure`, `-dom` (trừ ngoại lệ đã biết).
     - `adjective`: `-ous`, `-ious`, `-eous`, `-ive`, `-able`, `-ible`, `-al`, `-ial`, `-ic`, `-ical`, `-ful`, `-less`, `-ish`, `-ary`, `-ory`, `-ent`, `-ant` (kết hợp loại trừ danh từ `-ment`/`-ance`).
     - `verb`: `-ize`, `-ise`, `-ify`, `-ate` (khi không trùng danh/tính từ trong ngoại lệ), tiền tố động hóa `en-`, `em-`, `out-`, `over-`, `under-`.
     - `adverb`: `-ly` (loại trừ nhóm tính từ đuôi `-ly` kinh điển: *friendly, likely, lovely, lonely, lively, costly, daily, weekly, monthly, yearly, elderly, scholarly, timely, orderly, ugly, silly, early*).
   - **Thang độ tin cậy (`posConfidence`):**
     - `high`: khớp từ điển offline/API, thẻ inline tường minh, hoặc cụm Idiom/Phrasal Verb khớp danh mục.
     - `medium`: suy luận từ cấu trúc cụm từ (`VP`/`NP`/`PP`) hoặc hậu tố hình thái mạnh có hỗ trợ bởi nghĩa tiếng Việt.
     - `low`: rơi vào nhánh mặc định (UI vẫn hiển thị nhãn gọn gàng và cho phép đổi bằng 1 cú bấm trên `PosBadge`).

---

## 5. Tài liệu tham chiếu khoa học nhận thức & ngôn ngữ học

1. Roediger, H. L., & Karpicke, J. D. (2006). *Test-Enhanced Learning: Taking Memory Tests Improves Long-Term Retention*. Psychological Science, 17(3), 249–255.
2. Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J., & Willingham, D. T. (2013). *Improving Students' Learning With Effective Learning Techniques*. Psychological Science in the Public Interest, 14(1), 4–58.
3. Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). *Distributed Practice in Verbal Recall Tasks: A Review and Quantitative Synthesis*. Psychological Bulletin, 132(3), 354–380.
4. Bjork, E. L., & Bjork, R. A. (2011). *Making Things Hard on Yourself, But in a Good Way: Creating Desirable Difficulties to Enhance Learning*. Psychology and the Real World, 56–64.
5. Paivio, A. (1986). *Mental Representations: A Dual Coding Approach*. Oxford University Press.
6. Nation, I. S. P. (2013). *Learning Vocabulary in Another Language* (2nd ed.). Cambridge University Press.
7. Wells, J. C. (2008). *Longman Pronunciation Dictionary* (3rd ed.) — chuẩn đối chiếu UK RP vs. US GA.
8. `open-dict-data/ipa-dict` & Carnegie Mellon Pronouncing Dictionary (CMUdict) — tài liệu tham chiếu biên dịch âm vị học mở.
