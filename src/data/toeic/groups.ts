import type { ToeicThematicGroup } from './types';

export const TOEIC_THEMATIC_GROUPS: readonly ToeicThematicGroup[] = [
  {
    "id": "deck-toeic-prepositions",
    "title": "Giới từ & Cụm giới từ TOEIC",
    "description": "Các giới từ và cụm giới từ trọng tâm ETS TOEIC Part 5/6/7 (nguyên nhân, nhượng bộ, thời gian, tuân thủ, bổ sung) kèm lưu ý né bẫy ngữ pháp.",
    "tags": [
      "TOEIC",
      "Ngữ pháp",
      "Giới từ",
      "Part 5"
    ]
  },
  {
    "id": "deck-toeic-conjunctions",
    "title": "Liên từ & Trạng từ liên kết TOEIC",
    "description": "Liên từ phụ thuộc (+ S+V), liên từ tương quan theo cặp và trạng từ liên kết (+ dấu chấm/chấm phẩy) hay ra nhất trong ETS TOEIC Part 5/6.",
    "tags": [
      "TOEIC",
      "Ngữ pháp",
      "Liên từ",
      "Part 5"
    ]
  },
  {
    "id": "deck-toeic-finance",
    "title": "Tài chính, Đầu tư & Kế toán",
    "description": "Ngân sách, doanh thu, đầu tư cổ phiếu, hóa đơn, hoàn trả chi phí và các thuật ngữ kế toán – thuế doanh nghiệp.",
    "tags": [
      "TOEIC",
      "Tài chính",
      "Đầu tư",
      "Kế toán"
    ]
  },
  {
    "id": "deck-toeic-hr",
    "title": "Nhân sự, Tuyển dụng & Đào tạo",
    "description": "Quy trình phỏng vấn, tuyển dụng, đánh giá hiệu suất, phúc lợi, nghỉ phép, thăng chức và đào tạo nhân viên.",
    "tags": [
      "TOEIC",
      "Nhân sự",
      "Tuyển dụng",
      "Công sở"
    ]
  },
  {
    "id": "deck-toeic-business",
    "title": "Chiến lược, Kinh doanh & Hợp đồng",
    "description": "Quản trị doanh nghiệp, sáp nhập, đàm phán, dự án, đề xuất, tuân thủ quy định và hợp đồng thương mại.",
    "tags": [
      "TOEIC",
      "Kinh doanh",
      "Chiến lược",
      "Hợp đồng"
    ]
  },
  {
    "id": "deck-toeic-marketing",
    "title": "Bán hàng, Marketing & Khách hàng",
    "description": "Khảo sát khách hàng, quảng bá, ra mắt sản phẩm, doanh số bán lẻ, bảo hành và dịch vụ chăm sóc khách hàng.",
    "tags": [
      "TOEIC",
      "Marketing",
      "Bán hàng",
      "Khách hàng"
    ]
  },
  {
    "id": "deck-toeic-operations",
    "title": "Vận hành, Sản xuất & Bất động sản",
    "description": "Sản xuất, lắp ráp, bảo trì cơ sở vật chất, sự cố thiết bị, bất động sản cho thuê, xây dựng và hạ tầng đô thị.",
    "tags": [
      "TOEIC",
      "Vận hành",
      "Sản xuất",
      "Bất động sản"
    ]
  },
  {
    "id": "deck-toeic-office-travel",
    "title": "Văn phòng, Sự kiện, Ẩm thực & Du lịch",
    "description": "Lịch trình công tác, đặt phòng khách sạn, hội nghị, nhà hàng – tiệc công ty, văn phòng phẩm và mô tả tranh Part 1.",
    "tags": [
      "TOEIC",
      "Văn phòng",
      "Sự kiện",
      "Du lịch"
    ]
  },
  {
    "id": "deck-toeic-core-verbs",
    "title": "Động từ & Cụm động từ Công sở",
    "description": "Các động từ hành động, cụm động từ (phrasal verbs) và mẫu câu công sở xuất hiện dày đặc xuyên suốt TOEIC Part 1–7.",
    "tags": [
      "TOEIC",
      "Động từ",
      "Cụm động từ",
      "Part 1-7"
    ]
  },
  {
    "id": "deck-toeic-adj-adv",
    "title": "Tính từ & Trạng từ Trọng tâm TOEIC",
    "description": "Tính từ mô tả chất lượng/trạng thái và trạng từ tần suất/mức độ cực hay ra bẫy chia từ loại trong TOEIC Part 5/6.",
    "tags": [
      "TOEIC",
      "Tính từ",
      "Trạng từ",
      "Part 5"
    ]
  }
];

export const TOEIC_THEMATIC_DECK_IDS: readonly string[] = TOEIC_THEMATIC_GROUPS.map((g) => g.id);
