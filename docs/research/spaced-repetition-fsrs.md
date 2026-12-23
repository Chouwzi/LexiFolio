# Spaced Repetition & FSRS-5/6 Mathematical Engineering Specification

> **Mục tiêu tài liệu (Document Scope):** Cung cấp nền tảng khoa học trí nhớ và đặc tả toán học đầy đủ, chuẩn xác 100% cho bộ lập lịch lặp lại ngắt quãng **FSRS-5** (kèm đối chiếu nâng cấp **FSRS-6**) của ứng dụng học từ vựng **LexiFolio**. Tài liệu được thiết kế để kỹ sư có thể chuyển đổi trực tiếp sang TypeScript mà không mơ hồ về hằng số, thứ tự cập nhật, điều kiện biên hay tương tác giữa học nhanh ngắn hạn và ghi nhớ dài hạn.

---

## 1. Tiến hóa lịch sử của Spaced Repetition (Từ Ebbinghaus đến FSRS-5/6)

Khoa học về trí nhớ lặp lại ngắt quãng đã trải qua 5 thế hệ lớn, chuyển dịch từ trực giác thực nghiệm sang mô hình toán học xác suất được huấn luyện trên hàng trăm triệu bản ghi học tập thực tế:

| Thế hệ | Mô hình / Tác giả | Cơ chế cốt lõi | Ưu điểm | Hạn chế chí mạng |
| :--- | :--- | :--- | :--- | :--- |
| **Thế hệ 1 (1885)** | **Đường cong quên lãng Ebbinghaus** (*Hermann Ebbinghaus*) | Khảo sát sự suy giảm khả năng ghi nhớ theo thời gian với âm tiết vô nghĩa; xấp xỉ hàm mũ $R(t) = e^{-t/S}$. | Chứng minh định lượng hiện tượng quên phi tuyến và hiệu ứng tiết kiệm khi ôn lại (*savings effect*). | Giả định tốc độ quên đồng nhất; đường cong hàm mũ quá dốc ở đuôi dài so với dữ liệu thực tế hiện đại. |
| **Thế hệ 2 (1972)** | **Hệ thống hộp Leitner** (*Sebastian Leitner*) | Phân thẻ vào 3–5 hộp với chu kỳ cố định (1 ngày, 2 ngày, 4 ngày, 7 ngày, 14 ngày). Nhớ → tiến 1 hộp; quên → về hộp 1. | Trực quan, dễ áp dụng thủ công trên thẻ giấy. | Không phân biệt độ khó riêng của từng từ; phạt quá nặng khi quên một từ đã nhớ lâu (reset về hộp 1 gây lãng phí thời gian). |
| **Thế hệ 3 (1987)** | **SM-2 & Anki Legacy** (*Piotr Woźniak*) | Lưu *Ease Factor* ($EF \ge 1.3$, mặc định $2.5$) và nhân khoảng cách $I_n = I_{n-1} \times EF$. | Bước nhảy vọt cho phần mềm học từ vựng suốt 35 năm. | **"Ease Hell"** (thẻ nhấn *Hard/Again* nhiều lần bị khóa vĩnh viễn ở $EF = 1.3$); **không thưởng hiệu ứng khoảng cách** khi ôn trễ nhưng vẫn nhớ; không dự đoán được xác suất nhớ $R$ nên người dùng không thể chọn tỷ lệ ghi nhớ mục tiêu. |
| **Thế hệ 4 (2022–2024)** | **FSRS-4.5 & FSRS-5** (*Jarrett Ye / open-spaced-repetition*) | Mô hình **DSR** (*Difficulty, Stability, Retrievability*) kết hợp đường cong quên **hàm lũy thừa** (*power-law*) và hồi quy về trung bình (*mean reversion*). FSRS-5 (19 tham số) bổ sung mô hình hóa **ôn tập trong cùng ngày** (*same-day reviews*) và $D_0$ phi tuyến. | Vượt trội SM-2 trên `srs-benchmark` (hơn 700 triệu lượt ôn Anki): giảm mạnh **Log Loss** và **RMSE hiệu chuẩn**; cho phép chọn trực tiếp *Desired Retention* ($r \in [0.70, 0.97]$); triệt tiêu hoàn toàn *Ease Hell*; thưởng lớn cho lần nhớ lại sau khoảng trễ. | FSRS-5 cố định độ dốc đường cong quên ($\text{DECAY} = -0.5$) cho mọi người học. |
| **Thế hệ 5 (2025)** | **FSRS-6** (*open-spaced-repetition*) | Mở rộng lên **21 tham số** (`w[0]..w[20]`): thêm độ suy giảm ngắn hạn $S^{-w_{19}}$ cho same-day review và **tham số hóa độ dốc đường cong quên** $-w_{20}$ cho từng cá nhân. | Chính xác nhất trong các benchmark khi người học đã có hàng nghìn lượt ôn để tối ưu hóa cá nhân (*personal optimizer*). | Cần dữ liệu lịch sử lớn để tối ưu $w_{20}$; với bộ tham số mặc định trên web app không cần huấn luyện ML phía client, **FSRS-5** ổn định, minh bạch và cực kỳ nhẹ. |

> **Quyết định kiến trúc cho LexiFolio:** LexiFolio sử dụng **FSRS-5 (19 tham số mặc định chuẩn)** làm động cơ cốt lõi vì độ tin cậy cao trên người dùng mới (cold-start), công thức đóng (closed-form) không cần bộ tối ưu gradient descent nặng trên trình duyệt, đồng thời thiết kế cấu trúc trạng thái DSR hoàn toàn tương thích để nâng cấp lên FSRS-6 trong tương lai mà không phải di trú dữ liệu thẻ.

---

## 2. Mô hình trí nhớ ba thành phần DSR (Difficulty – Stability – Retrievability)

FSRS kế thừa mô hình hai thành phần trí nhớ của Bjork & Bjork (1992) (*Storage Strength* và *Retrieval Strength*) và mở rộng thành ba biến trạng thái định lượng của Piotr Woźniak & Jarrett Ye:

```mermaid
flowchart LR
    D["Difficulty D in [1, 10]\nĐộ khó nội tại của từ"] --> SR["Stability Update S'\nCập nhật độ bền trí nhớ"]
    S["Stability S (ngày)\nThời gian để R giảm 100% -> 90%"] --> R["Retrievability R(t, S)\nXác suất nhớ tại thời điểm t"]
    T["Elapsed Time t (ngày)\nThời gian từ lần ôn cuối"] --> R
    R --> SR
    G["Rating G in {1,2,3,4}\nAgain / Hard / Good / Easy"] --> SR
    G --> DU["Difficulty Update D'\nLinear Damping + Mean Reversion"]
    D --> DU
    SR --> IVL["Interval I(r, S')\nKhoảng cách tới lần ôn tiếp theo"]
    RET["Desired Retention r\nMục tiêu ghi nhớ (0.70 - 0.97)"] --> IVL
```

1. **Retrievability ($R \in (0, 1]$) — Khả năng truy xuất tức thời:**
   Xác suất tại thời điểm hiện tại (sau $t$ ngày kể từ lần ôn gần nhất) người học có thể nhớ chính xác từ vựng đó. Ngay sau khi vừa ôn xong ($t = 0$), $R = 1.0$ ($100\%$).
2. **Stability ($S > 0$, đơn vị: ngày) — Độ bền ký ức:**
   Số ngày cần thiết để xác suất nhớ $R$ suy giảm từ $100\%$ xuống đúng **$90\%$** ($R(S, S) = 0.9$). Ví dụ: $S = 14$ nghĩa là sau đúng 14 ngày không gặp lại, xác suất bạn vẫn nhớ từ đó là $90\%$. $S$ càng lớn, trí nhớ càng bền vững.
3. **Difficulty ($D \in [1, 10]$) — Độ khó nội tại:**
   Mức độ khó để tăng cường độ bền trí nhớ $S$ của một từ vựng cụ thể ($1$ = cực dễ, $10$ = cực khó). Từ có $D$ cao tăng $S$ chậm hơn sau mỗi lần ôn đúng, nhưng **không bao giờ bị khóa vĩnh viễn** nhờ cơ chế hồi quy trung bình (*mean reversion*).

---

## 3. Bộ công thức toán học chuẩn FSRS-5

### 3.1. Bộ 19 trọng số mặc định FSRS-5 (`w[0]..w[18]`)

Được huấn luyện bởi `open-spaced-repetition` trên tập dữ liệu quy mô lớn của hàng trăm triệu lượt ôn thực tế:

```ts
export const FSRS5_DECAY = -0.5;
export const FSRS5_FACTOR = 19 / 81; // ≈ 0.2345679012345679, đảm bảo R(S, S) = 0.9

export const FSRS5_DEFAULT_WEIGHTS: readonly number[] = [
  0.40255,  // w[0]  : S0(Again = 1) — độ bền khởi tạo nếu quên ngay lần đầu
  1.18385,  // w[1]  : S0(Hard = 2)  — độ bền khởi tạo nếu thấy khó
  3.173,    // w[2]  : S0(Good = 3)  — độ bền khởi tạo nếu nhớ tốt
  15.69105, // w[3]  : S0(Easy = 4)  — độ bền khởi tạo nếu quá dễ
  7.1949,   // w[4]  : Hệ số gốc cho độ khó ban đầu D0(G)
  0.5345,   // w[5]  : Hệ số mũ điều chỉnh độ giảm D0 khi rating tăng
  1.4604,   // w[6]  : Biên độ thay đổi độ khó ΔD theo rating (G - 3)
  0.0046,   // w[7]  : Trọng số hồi quy về trung bình (mean reversion) hướng tới D0(4)
  1.54575,  // w[8]  : Hệ số khuếch đại cơ bản (e^w8) cho tăng trưởng độ bền S'_r
  0.1192,   // w[9]  : Số mũ bão hòa S^(-w9) (độ bền càng cao, hệ số nhân tăng chậm dần)
  1.01925,  // w[10] : Hệ số thưởng hiệu ứng khoảng cách e^(w10 * (1 - R)) - 1
  1.9395,   // w[11] : Hệ số gốc cho độ bền sau khi quên S'_f
  0.11,     // w[12] : Số mũ phạt theo độ khó D^(-w12) khi quên
  0.29605,  // w[13] : Số mũ bảo toàn ký ức nền ((S + 1)^w13 - 1) khi quên
  2.2698,   // w[14] : Hệ số hiệu chỉnh theo (1 - R) khi quên
  0.2315,   // w[15] : Hệ số phạt Hard (hard_penalty) trong công thức S'_r
  2.9898,   // w[16] : Hệ số thưởng Easy (easy_bonus) trong công thức S'_r
  0.51655,  // w[17] : Hệ số khuếch đại cho ôn tập trong cùng ngày (same-day review)
  0.6621,   // w[18] : Độ lệch dịch chuyển cho ôn tập trong cùng ngày
] as const;
```

*(Tham chiếu so sánh — FSRS-6 21 trọng số mặc định chuẩn của `open-spaced-repetition`: `[0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542]`, trong đó `w[19]` kiểm soát giảm dần same-day và `w[20]` là số mũ đường cong quên cá nhân hóa.)*

---

### 3.2. Đường cong quên lãng dạng hàm lũy thừa — Retrievability $R(t, S)$

Khác với hàm mũ cổ điển $e^{-t/S}$, thực nghiệm tâm lý học (Wixted & Ebbesen, 1991; Rubin & Wenzel, 1996) và dữ liệu Anki chứng minh trí nhớ con người quên theo **hàm lũy thừa (power-law)** có đuôi dài hơn:

$$R(t, S) = \left(1 + F \cdot \frac{t}{S}\right)^{C}$$

Trong **FSRS-5**:
- $C = \text{DECAY} = -0.5$
- $F = \text{FACTOR} = 0.9^{1/C} - 1 = 0.9^{-2} - 1 = \frac{100}{81} - 1 = \frac{19}{81}$

Do đó:

$$R(t, S) = \left(1 + \frac{19}{81} \cdot \frac{t}{S}\right)^{-0.5} \quad (t \ge 0,\; S > 0)$$

**Kiểm chứng tính bất biến tại $t = S$:**

$$R(S, S) = \left(1 + \frac{19}{81}\right)^{-0.5} = \left(\frac{100}{81}\right)^{-0.5} = \frac{9}{10} = 0.90$$

Ví dụ với một thẻ có độ bền $S = 10$ ngày:

| Số ngày trôi qua ($t$) | 0 | 1 | 3 | 5 | **10 (= S)** | 20 | 30 | 60 | 90 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Xác suất nhớ $R(t, 10)$** | 100.00% | 98.85% | 96.66% | 94.61% | **90.00%** | 82.50% | 76.61% | 64.45% | 56.69% |

*(Trong FSRS-6, $C = -w_{20}$ và $F = 0.9^{-1/w_{20}} - 1$, vẫn bảo toàn đúng tính chất $R(S, S) = 0.9$.)*

---

### 3.3. Khởi tạo trạng thái cho thẻ mới — $S_0(G)$ và $D_0(G)$

Với đánh giá đầu tiên $G \in \{1: \text{Again},\; 2: \text{Hard},\; 3: \text{Good},\; 4: \text{Easy}\}$:

**Độ bền ban đầu:**
$$S_0(G) = w_{G - 1}$$

**Độ khó ban đầu (công thức hàm mũ của FSRS-5 — cải tiến so với hàm tuyến tính ở FSRS-4.5):**
$$D_0(G) = \operatorname{clamp}\!\left(w_4 - e^{w_5 \cdot (G - 1)} + 1,\; 1,\; 10\right)$$

Bảng giá trị khởi tạo chính xác với bộ trọng số mặc định FSRS-5:

| Rating ($G$) | Nhãn tiếng Việt | $S_0(G)$ (ngày) | $D_0(G)$ | $I(0.90, S_0)$ | $I(0.85, S_0)$ | $I(0.95, S_0)$ |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **1** | Quên (Again) | `0.40255` | `7.1949` | 1 ngày *(học lại ngay trong phiên)* | 1 ngày | 1 ngày |
| **2** | Khó (Hard) | `1.18385` | `6.4883` | 1 ngày | 2 ngày | 1 ngày |
| **3** | Tốt (Good) | `3.17300` | `5.2824` | 3 ngày | 5 ngày | 1 ngày |
| **4** | Dễ (Easy) | `15.69105` | `3.2245` | 16 ngày | 26 ngày | 7 ngày |

---

### 3.4. Cập nhật độ khó — Linear Damping & Mean Reversion ($D'$)

FSRS-5 cập nhật độ khó theo 3 bước kế tiếp nhau để vừa phản ánh tín hiệu từ lần ôn hiện tại, vừa ngăn thẻ bị đẩy dạt cực đoan tới biên $1$ hoặc $10$:

1. **Độ biến thiên thô:**
   $$\Delta D(G) = -w_6 \cdot (G - 3)$$
   - Nhấn `Again` ($G=1$): $\Delta D = +2w_6 \approx +2.9208$ (tăng khó mạnh)
   - Nhấn `Hard` ($G=2$): $\Delta D = +w_6 \approx +1.4604$ (tăng khó vừa)
   - Nhấn `Good` ($G=3$): $\Delta D = 0$
   - Nhấn `Easy` ($G=4$): $\Delta D = -w_6 \approx -1.4604$ (giảm khó)

2. **Giảm chấn tuyến tính (*Linear Damping* — mới ở FSRS-5):**
   $$D_{\text{damped}} = D + \Delta D(G) \cdot \frac{10 - D}{9}$$
   Khi thẻ đã rất khó ($D \to 10$), hệ số $\frac{10 - D}{9} \to 0$, ngăn $D$ tăng vọt thiếu kiểm soát.

3. **Hồi quy về trung bình (*Mean Reversion* — hướng về $D_0(4)$ ở FSRS-5):**
   $$D' = \operatorname{clamp}\!\left(w_7 \cdot D_0(4) + (1 - w_7) \cdot D_{\text{damped}},\; 1,\; 10\right)$$
   - Lưu ý quan trọng: Khác với FSRS-4.5 hồi quy về $D_0(3)$, **FSRS-5 hồi quy về $D_0(4) \approx 3.2245$**. Điều này giúp các thẻ từng bị nhấn *Again* vẫn dần hạ độ khó qua nhiều lần nhớ đúng (*Good*), chấm dứt hoàn toàn hiện tượng *Ease Hell* của SM-2.

---

### 3.5. Cập nhật độ bền sau khi nhớ đúng — $S'_r(D, S, R, G)$

Áp dụng khi $G \in \{2, 3, 4\}$ và thẻ được ôn ở ngày khác ($t \ge 1$ ngày, hoặc ở trạng thái `review`):

$$S'_r(D, S, R, G) = S \cdot \left(e^{w_8} \cdot (11 - D) \cdot S^{-w_9} \cdot \left(e^{w_{10} \cdot (1 - R)} - 1\right) \cdot \text{hard\_penalty} \cdot \text{easy\_bonus} + 1\right)$$

Trong đó:
- $\text{hard\_penalty} = w_{15} \text{ nếu } G = 2, \text{ ngược lại } 1$
- $\text{easy\_bonus} = w_{16} \text{ nếu } G = 4, \text{ ngược lại } 1$
- **Thứ tự tính toán chuẩn theo FSRS-5 (`fsrs-rs` / `ts-fsrs`):** $S'_r$ sử dụng giá trị độ khó **trước khi cập nhật ($D$)** (tính song song với $D'$ từ trạng thái đầu vào $(D, S, R, G)$), khớp chính xác với quá trình huấn luyện 19 trọng số của FSRS-5.

**Ý nghĩa 4 quy luật khoa học trí nhớ ẩn trong công thức $S'_r$:**
1. **Quy luật độ khó $(11 - D)$:** Thẻ càng khó ($D$ lớn), mức tăng độ bền sau mỗi lần nhớ càng nhỏ.
2. **Quy luật bão hòa $S^{-w_9}$:** Thẻ đã rất bền (ví dụ $S = 180$ ngày) có hệ số nhân tăng chậm hơn thẻ mới ($S = 3$ ngày), phù hợp dữ liệu trí nhớ dài hạn thực tế.
3. **Quy luật hiệu ứng khoảng cách (*Spacing / Desirable Difficulty*) $e^{w_{10}(1-R)} - 1$:** Khi bạn ôn quá sớm ($R \approx 0.99 \Rightarrow 1 - R \approx 0.01$), độ bền tăng rất ít. Khi bạn ôn đúng lúc sắp quên ($R \approx 0.70 - 0.90$) mà vẫn nhớ ra, $1 - R$ lớn tạo ra **cú nhảy mạnh về độ bền $S$**!
4. **Hệ số phản hồi chủ quan (`hard_penalty`, `easy_bonus`):** Phạt hệ số tăng khoảng $77\%$ khi người học phải vất vả mới nhớ (`Hard`, $w_{15} = 0.2315$) và nhân gần $3\times$ phần tăng trưởng khi câu trả lời bật ra tức thì (`Easy`, $w_{16} = 2.9898$).

---

### 3.6. Cập nhật độ bền sau khi quên (Lapse) — $S'_f(D, S, R)$

Áp dụng khi $G = 1$ (*Again*) ở trạng thái `review` (sau $t \ge 1$ ngày):

$$S'_f(D, S, R) = w_{11} \cdot D^{-w_{12}} \cdot \left((S + 1)^{w_{13}} - 1\right) \cdot e^{w_{14} \cdot (1 - R)}$$

**Ràng buộc bảo vệ bắt buộc (*Clamping*):**

$$S'_{\text{lapse}} = \max\!\left(S_{\min},\; \min\!\left(S'_f(D, S, R),\; S\right)\right), \quad S_{\min} = 0.01 \text{ (theo } \texttt{ts-fsrs}\text{ / LexiFolio)}$$

*(Trong FSRS-6, cận trên được siết nhẹ thành $\min\!\left(S'_f, \frac{S}{e^{w_{17} w_{18}}}\right)$ để tránh trường hợp quên rồi ôn lại trong cùng ngày lại ra $S$ lớn hơn trước khi quên.)*

**Tại sao công thức này ưu việt hơn Leitner và SM-2?**
Nhờ thừa số $((S + 1)^{w_{13}} - 1)$, một từ từng đạt độ bền $S = 200$ ngày nếu bất ngờ quên một lần **không bị xóa sạch về ngày 1** mà vẫn giữ lại dấu vết ký ức nền ($S'_f \approx 7\text{–}9$ ngày sau bước học lại ngắn hạn), phản ánh chính xác hiện tượng *relearning savings* của Ebbinghaus.

---

### 3.7. Cập nhật độ bền trong cùng ngày — Same-Day / Short-Term Stability ($S'_{\text{sd}}$)

Đây là nâng cấp đột phá của **FSRS-5** so với FSRS-4.5. Khi một thẻ được ôn lại trong cùng ngày ($t < 1$ ngày, ví dụ bước học lại sau `1 phút` hoặc `10 phút`, hoặc người dùng tự ôn sớm trong ngày):

$$S'_{\text{sd}}(S, G) = \max\!\left(S_{\min},\; S \cdot e^{w_{17} \cdot (G - 3 + w_{18})}\right)$$

Hệ số nhân cụ thể với trọng số mặc định FSRS-5 ($w_{17} = 0.51655,\; w_{18} = 0.6621$):

| Rating ($G$) | $G - 3 + w_{18}$ | Hệ số nhân $e^{w_{17}(G - 3 + w_{18})}$ | Tác động thực tế trong cùng ngày |
| :---: | :---: | :---: | :--- |
| **1 (Again)** | `-1.3379` | `× 0.5010` | Giảm một nửa độ bền ngắn hạn |
| **2 (Hard)** | `-0.3379` | `× 0.8398` | Điều chỉnh giảm nhẹ ~16% |
| **3 (Good)** | `+0.6621` | `× 1.4078` | Củng cố thêm ~41% độ bền |
| **4 (Easy)** | `+1.6621` | `× 2.3598` | Đẩy vọt độ bền ~2.36× để tốt nghiệp nhanh |

*(Lưu ý FSRS-6: bổ sung thêm thừa số giảm dần $S^{-w_{19}}$ để tránh hiệu ứng "cramming inflation" khi người học nhấn Good liên tục 10 lần trong cùng một ngày. Trong LexiFolio, ta cũng áp dụng quy tắc không cho các chế độ luyện tập tự do thổi phồng vô hạn $S$ trong cùng 1 ngày — xem Mục 6 và `architecture-spec.md`.)*

---

### 3.8. Tính khoảng cách ôn tập theo Desired Retention — $I(r, S)$

Giải ngược phương trình đường cong quên $R(I, S) = r$ với tỷ lệ ghi nhớ mục tiêu $r \in [0.70, 0.97]$:

$$I_{\text{raw}}(r, S) = \frac{S}{F} \cdot \left(r^{1/C} - 1\right) = \frac{S}{19 / 81} \cdot \left(r^{-2} - 1\right)$$

$$I(r, S) = \operatorname{clamp}\!\left(\operatorname{round}\!\left(I_{\text{raw}}(r, S)\right),\; 1,\; I_{\max}\right), \quad I_{\max} = 36500 \text{ ngày}$$

**Đường cong đánh đổi giữa Tỷ lệ ghi nhớ mục tiêu ($r$) và Khối lượng ôn tập hằng ngày:**

| Desired Retention ($r$) | Hệ số giãn khoảng cách $I(r,S)/S$ | Ý nghĩa thực tế với thẻ có $S = 30$ ngày | Khối lượng ôn hằng ngày (tương đối so với $r=0.90$) | Đối tượng phù hợp |
| :---: | :---: | :---: | :---: | :--- |
| **0.70** | `4.44×` | 133 ngày | Rất thấp (~0.35×) | Ôn duy trì thụ động dài hạn (tỷ lệ quên cao 30%) |
| **0.80** | `2.40×` | 72 ngày | Thấp (~0.55×) | Người bận rộn, học khối lượng từ khổng lồ |
| **0.85** | `1.64×` | 49 ngày | Nhẹ (~0.72×) | Học từ vựng đọc hiểu đại trà |
| **0.90 (Mặc định)** | **`1.00×`** | **30 ngày** | **Chuẩn (1.00×) — điểm tối ưu Pareto** | **Đa số người học tiếng Anh / IELTS / Giao tiếp** |
| **0.92** | `0.77×` | 23 ngày | Hơi cao (~1.25×) | Ôn thi cấp tốc 2–3 tháng |
| **0.95** | `0.46×` | 14 ngày | Cao (~2.0×) | Ôn nước rút trước kỳ thi quan trọng |
| **0.97** | `0.27×` | 8 ngày | Rất cao (~3.3×, dễ burnout) | Không khuyến nghị dùng lâu dài |

> **Cảnh báo UX (Burnout Prevention):** Tăng mục tiêu từ $90\%$ lên $97\%$ chỉ thêm $7\%$ xác suất nhớ tại thời điểm ôn nhưng **tăng hơn $3\times$ số thẻ phải ôn mỗi ngày**. Giao diện Cài đặt của LexiFolio giới hạn thanh trượt ở dải an toàn `0.80 – 0.95` (mặc định `0.90`) kèm giải thích trực quan mối quan hệ giữa độ nhớ và số lượt ôn mỗi ngày.

---

### 3.9. Nhiễu hóa khoảng cách (Interval Fuzzing) & Tính đơn điệu nút đánh giá

Nếu người học nhập 40 từ mới cùng một ngày và nhấn *Good* toàn bộ, sau đúng 3 ngày, 11 ngày, 35 ngày, toàn bộ 40 từ sẽ dồn lại thành một "cơn sóng thần" (*review bunching*). FSRS áp dụng chuẩn **Interval Fuzzing** của Anki / `ts-fsrs`:

```ts
const FUZZ_RANGES = [
  { start: 2.5, end: 7.0, factor: 0.15 },
  { start: 7.0, end: 20.0, factor: 0.10 },
  { start: 20.0, end: Infinity, factor: 0.05 },
] as const;

export function getFuzzRange(interval: number, elapsedDays: number, maxInterval = 36500): [number, number] {
  if (interval < 2.5) return [Math.round(interval), Math.round(interval)];
  let delta = 1.0;
  for (const range of FUZZ_RANGES) {
    delta += range.factor * Math.max(Math.min(interval, range.end) - range.start, 0);
  }
  const clamped = Math.min(interval, maxInterval);
  let minIvl = Math.max(2, Math.round(clamped - delta));
  const maxIvl = Math.min(Math.round(clamped + delta), maxInterval);
  if (clamped > elapsedDays) {
    minIvl = Math.max(minIvl, elapsedDays + 1);
  }
  minIvl = Math.min(minIvl, maxIvl);
  return [minIvl, maxIvl];
}
```

- **Bất biến đơn điệu (*Button Monotonicity*):** Khi hiển thị trước 4 nút đánh giá cho một thẻ ở trạng thái `review`, khoảng cách hiển thị phải luôn thỏa:
  $$I(\text{Again}) < I(\text{Hard}) \le I(\text{Good}) \le I(\text{Easy})$$
  Nếu do làm tròn mà `goodInterval <= hardInterval` (khi $I_{\text{hard}} \ge 1$), tăng `goodInterval = hardInterval + 1`; nếu `easyInterval <= goodInterval`, tăng `easyInterval = goodInterval + 1`.
- **Fuzzing chỉ áp dụng khi commit review (`reviewCard`)**, không làm nhảy số loạn xạ trên nhãn xem trước (`previewSchedule`) để giữ sự nhất quán thị giác.

---

### 3.10. Phát hiện và xử lý thẻ "Đỉa" (Leech Detection)

**Leech** là những từ vựng người học quên đi quên lại nhiều lần, tiêu tốn thời gian gấp 5–10 lần thẻ bình thường và gây nản chí.

- **Ngưỡng nhận diện áp dụng trong LexiFolio (`LEECH_LAPSE_THRESHOLD = 4`):**
  - Trong khi Anki truyền thống chờ tới `8` lần quên mới gắn cờ Leech (thường quá muộn khiến người học đã chán nản), LexiFolio can thiệp sớm ngay khi `card.fsrs.lapses >= 4` (và đặc biệt ưu tiên khi `difficulty >= 8.5`).
- **Quy trình can thiệp khoa học (không xóa thẻ im lặng):**
  1. Gắn thẻ phân loại "Từ khó nhằn (Leech)" để lọc nhanh trong Bộ thẻ và Bảng thống kê.
  2. Gợi ý người học áp dụng **Dual Coding & Elaboration**: thêm hình ảnh minh họa, viết 1 câu ví dụ cá nhân, thêm ghi chú mẹo nhớ (*mnemonic*), hoặc nghe lặp lại phát âm UK/US.
  3. Chuyển sang luyện riêng bằng **Chế độ Luyện tập thích ứng (Learn)** hoặc **Nghe & Chép (Dictation)** để mã hóa lại đường dẫn thần kinh trước khi quay lại hàng đợi FSRS dài hạn.

---

## 4. Bảng kiểm chứng số học mẫu (Worked Trajectory cho Unit Test)

Dưới đây là quỹ đạo tính toán chính xác bằng công thức FSRS-5 với 19 trọng số mặc định và $r = 0.90$ (đã kiểm chứng bằng mã nguồn thực thi — dùng làm tập chuẩn đối chiếu cho `src/engine/fsrs.test.ts`):

### Quỹ đạo A — Thẻ tiến triển dài hạn có 1 lần quên (Lapse)

| Lần ôn | Trạng thái trước | $t$ (ngày) | $R(t, S)$ | Rating ($G$) | $D$ trước | $D'$ sau | $S'$ sau (ngày) | Khoảng cách tiếp $I(0.90, S')$ |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1** | `new` | 0 | — | `3 (Good)` | — | `5.2824` | `3.1730` | **3 ngày** |
| **2** | `review` | 3 | `90.47%` | `3 (Good)` | `5.2824` | `5.2730` | `10.7389` | **11 ngày** |
| **3** | `review` | 11 | `89.79%` | `3 (Good)` | `5.2730` | `5.2635` | `34.5776` | **35 ngày** |
| **4** | `review` | 35 | `89.90%` | `4 (Easy)` | `5.2635` | `4.4891` | `232.4148` | **232 ngày (~7.7 tháng)** |
| **5** | `review` | 232 | `90.02%` | `1 (Again)` | `4.4891` | `6.2635` | `8.3000` | **8 ngày** *(sau bước học lại 1–10 phút)* |
| **6** | `review` | 8 | `90.31%` | `3 (Good)` | `6.2635` | `6.2496` | `23.1760` | **23 ngày** |

> Hãy chú ý **Lần ôn 5 & 6**: dù người học quên từ sau gần 8 tháng, FSRS-5 chỉ kéo $S$ về `8.3` ngày (không reset về 1 ngày như Leitner/SM-2) và chỉ cần 1 lần nhớ lại thành công ở ngày thứ 8, độ bền bật ngay lại `23.18` ngày!

### Quỹ đạo B — Thẻ gặp khó trong cùng ngày (Same-Day Review)

| Bước | Sự kiện | $D'$ | $S'$ (ngày) | Lịch hẹn tiếp theo |
| :---: | :--- | :---: | :---: | :--- |
| **1** | Thẻ `new` → nhấn `1 (Again)` | `7.1949` | `0.40255` | `learning` — nhắc lại sau **1 phút** |
| **2** | Sau 10 phút ($t < 1$) → nhấn `3 (Good)` | `7.1766` | `0.5667` (`0.40255 × 1.4078`) | Tốt nghiệp sang `review` — hẹn **1 ngày** |

---

## 5. Mô hình máy trạng thái FSRS-5 (Card Lifecycle State Machine)

```mermaid
stateDiagram-v2
    [*] --> new: Tạo / Nhập thẻ mới
    new --> learning: Again 1m / Hard 5m / Good 10m
    new --> review: Easy tốt nghiệp ngay
    learning --> learning: Again 1m / Hard 6m
    learning --> review: Good hoặc Easy tốt nghiệp
    review --> review: Hard / Good / Easy cập nhật S'_r
    review --> relearning: Again lapses++ và cập nhật S'_f
    relearning --> relearning: Again 1m
    relearning --> review: Hard / Good / Easy quay lại review
```

### Quy ước bước học ngắn hạn (Intraday Learning Steps) chuẩn theo khuyến nghị của Jarrett Ye

Nghiên cứu thực nghiệm của đội ngũ FSRS chỉ ra: **không nên đặt các bước học trong ngày quá dài** (ví dụ `1h 6h 12h`) hoặc vượt quá 1 ngày, vì sẽ phá vỡ ranh giới giữa trí nhớ làm việc ngắn hạn và mô hình FSRS-5 dài hạn.

LexiFolio áp dụng cấu hình bước ngắn hạn tối ưu, siêu gọn:
- **Thẻ `new`:**
  - `1 (Again)`: `1 phút` (`state = 'learning'`, khởi tạo $S_0(1), D_0(1)$)
  - `2 (Hard)`: `5 phút` (`state = 'learning'`, khởi tạo $S_0(2), D_0(2)$)
  - `3 (Good)`: `10 phút` (`state = 'learning'`, khởi tạo $S_0(3), D_0(3)$) — *hoặc tùy chọn tốt nghiệp ngay ở lần Good thứ 2 sang `I(r, S')`*
  - `4 (Easy)`: tốt nghiệp ngay (`state = 'review'`, khoảng cách $I(r, S_0(4)) \approx 16$ ngày tại $r=0.90$)
- **Thẻ `learning`:**
  - `1 (Again)`: `1 phút`, cập nhật $S'_{\text{sd}}(S, 1)$
  - `2 (Hard)`: `6 phút`, cập nhật $S'_{\text{sd}}(S, 2)$
  - `3 (Good)`: tốt nghiệp sang `review`, cập nhật $S'_{\text{sd}}(S, 3)$, hẹn `max(1, I(r, S'))` ngày
  - `4 (Easy)`: tốt nghiệp sang `review`, cập nhật $S'_{\text{sd}}(S, 4)$, hẹn `max(goodInterval + 1, I(r, S'))` ngày
- **Thẻ `relearning` (sau khi lapse từ `review`):**
  - `1 (Again)`: `1 phút`, cập nhật $S'_{\text{sd}}(S, 1)$
  - `2 (Hard)`: `5 phút`, cập nhật $S'_{\text{sd}}(S, 2)$
  - `3 (Good)`: quay lại `review`, hẹn `max(1, I(r, S'_{\text{sd}}))` ngày
  - `4 (Easy)`: quay lại `review`, hẹn `max(goodInterval + 1, I(r, S'_{\text{sd}}))` ngày

---

## 6. Kiến trúc lai "Nhớ Nhanh + Nhớ Lâu": Kết hợp Học chủ động ngắn hạn với FSRS dài hạn

Một điểm yếu cố hữu của Anki thuần túy là **nhớ rất lâu nhưng học từ mới khá chậm và khô khan** (chỉ lật thẻ và tự chấm điểm). Ngược lại, Quizlet truyền thống giúp **nhớ cực nhanh trong 15 phút trước giờ kiểm tra** nhưng lại **quên sạch sau 1–2 tuần** vì thiếu lịch ôn dài hạn có căn cứ toán học.

**LexiFolio giải quyết triệt để bài toán này bằng kiến trúc hai tầng (Dual-Horizon Successive Relearning):**

1. **Tầng 1 — Tiếp thu siêu tốc (Minutes-Level Active Acquisition, 0–20 phút):**
   - Khi vừa nhập một bộ 20–50 từ mới, người học bước vào **Luyện tập thích ứng (Learn Mode)** hoặc **Trắc nghiệm → Gõ đáp án → Nghe & Chép**.
   - Áp dụng nguyên lý **Học đạt chuẩn tiêu chí (*Criterion Learning*, Rawson & Dunlosky 2011)**: mỗi từ phải vượt qua **nấc nhận diện (ABCD)** rồi lên **nấc tự sản xuất (Gõ từ)**; từ nào sai sẽ tự động chèn lại sau 2–3 câu kèm phát âm UK/US và hình ảnh cho tới khi nhớ 100% trong phiên.
   - Kết quả: Sau chỉ 10–15 phút, người học đã thuộc trọn bộ từ mới trong trí nhớ làm việc và trí nhớ ngắn hạn.
2. **Tầng 2 — Củng cố bền vững không quá tải (FSRS-5 Long-Term Scheduling, ngày → tháng → năm):**
   - Khi người học hoàn tất một thẻ ở Learn / Write / Dictation / Multiple Choice, kết quả phiên đó được **ánh xạ có kiểm soát** vào trạng thái FSRS (ví dụ: đúng ngay lần đầu khi gõ tự do → tín hiệu `Good`; sai rồi mới đúng → tín hiệu `Hard` hoặc `Again`, có khóa chống lạm phát *same-day anti-inflation* để không cộng dồn vô hạn khi luyện nhiều lần trong một buổi).
   - Từ ngày hôm sau trở đi, **Bảng điều khiển Hôm nay (Today View)** chỉ gọi lại đúng những thẻ có xác suất nhớ $R(t, S)$ sắp chạm ngưỡng `desiredRetention` (mặc định $90\%$).
   - **Giới hạn chống kiệt sức (*Anti-Burnout Guardrails*):**
     - `dailyNewLimit` mặc định `20` từ mới/ngày (khuyến nghị khoa học: 15–25 từ mới/ngày sẽ ổn định ở ~100–160 lượt ôn/ngày ở trạng thái cân bằng, tức ~10–15 phút/ngày).
     - `dailyReviewLimit` mặc định `100` lượt ôn/ngày (người dùng có thể nâng tùy chọn trong Cài đặt), sắp xếp ưu tiên theo thứ tự: thẻ `learning`/`relearning` đến hạn trước → thẻ `review` có độ ưu tiên truy xuất tối ưu → thẻ `new`.
     - Hiển thị **Dự báo 14 ngày (*Review Forecast*)** trong `StatsView` để người học chủ động điều chỉnh tốc độ nạp từ mới.

---

## 7. Tài liệu tham chiếu khoa học & kỹ thuật

1. Ye, J. et al. (2022). *A Stochastic Shortest Path Algorithm for Optimizing Spaced Repetition Scheduling*. Proceedings of the 28th ACM SIGKDD Conference on Knowledge Discovery and Data Mining.
2. `open-spaced-repetition/fsrs4anki` — *The Algorithm (FSRS-4.5 / FSRS-5 / FSRS-6 Specification)* & `srs-benchmark`.
3. `open-spaced-repetition/ts-fsrs` & `open-spaced-repetition/fsrs-rs` — Reference TypeScript & Rust implementations, default weights, and Anki fuzzing bands.
4. Bjork, R. A., & Bjork, E. L. (1992, 2011). *A New Theory of Disuse and an Old Theory of Stimulus Fluctuation*; *Making Things Hard on Yourself, But in a Good Way*.
5. Rawson, K. A., & Dunlosky, J. (2011, 2022). *Optimizing schedules of retrieval practice for durable and efficient student learning: How much is enough?* Journal of Experimental Psychology: General.
6. Wixted, J. T., & Ebbesen, E. B. (1991). *On the Form of Forgetting*. Psychological Science, 2(6), 409–415.
