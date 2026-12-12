# Báo cáo Nghiệm thu & Bàn giao Phase 5 — Workout Leveling

Tài liệu này tổng hợp đầy đủ kết quả chốt kiểm thử Phase 4 Web, artifact bàn giao Android APK (Debug & Signed Release) và kết quả nghiệm thu End-to-End Phase 5 trên cả **Web production** và **Android APK**.

---

## 1. Tổng kết trạng thái bàn giao Phase 1–5

| Hạng mục | Web Production | Android APK (Debug & Signed Release) | Kết luận |
| --- | --- | --- | --- |
| **Phase 1:** Hồ sơ, kiểm tra đầu vào, chỉ số gốc `STR/VIT/END/AGI`, Hạng `E–S` | PASS | PASS | **Đạt nghiệm thu** |
| **Phase 2:** Lịch tập thủ công, Quest ngày địa phương (UTC+7), XP & chống thưởng trùng | PASS | PASS | **Đạt nghiệm thu** |
| **Phase 3:** Đấu Boss thắng/thua, Seed RNG rơi đồ, Kho đồ, 3 ô trang bị & 5 nội tại | PASS | PASS | **Đạt nghiệm thu** |
| **Phase 4:** Gợi ý Nguồn web Wikimedia thật, AI Proxy ZERO PII, lịch 1–7 buổi/tuần, lưu nguyên tử | PASS | PASS | **Đạt nghiệm thu** |
| **Phase 5:** Đóng gói, ký/zipalign/verify APK & nghiệm thu E2E toàn tuyến | PASS | PASS | **Đạt nghiệm thu** |

---

## 2. Kết quả chốt Phase 4 Web QA (trước khi mở Phase 5)

### 2.1. Kiểm thử tự động, Build & Quét bí mật
- **`bun run test`:** **44/44 PASS**
  - `src/domain/__tests__/phase1.test.ts`: **10/10 PASS**
  - `src/domain/__tests__/phase2.test.ts`: **11/11 PASS**
  - `src/domain/__tests__/phase3.test.ts`: **7/7 PASS**
  - `src/domain/__tests__/phase4.test.ts`: **9/9 PASS**
  - `src/domain/__tests__/phase4.integration.test.ts`: **7/7 PASS**
- **`bun run typecheck`:** **PASS** (`tsc --noEmit`, 0 lỗi).
- **`bun run build`:** **PASS** (`dist/` build thành công).
- **Quét bí mật trên `dist/`:** **0 kết quả rò rỉ** (không chứa API key, biến bí mật hay secret).

### 2.2. Kiểm thử trình duyệt Chromium thật (`390×844` & `1280×800`)
- Đã kiểm chứng **11 trạng thái giao diện**, **0 lỗi tràn ngang**, **0 `pageerror`**, **0 lỗi JavaScript**:
  - **Nguồn web Wikimedia thật (không cần API key):** Bộ A và Bộ B cho danh sách bài tập khác biệt rõ ràng; **0 PII** trong yêu cầu mạng; toàn bộ liên kết tham khảo `https://` đều trả **HTTP 200** và mở an toàn với `target="_blank" rel="noopener noreferrer"`.
  - **Đường AI Proxy & bảo mật:**
    - Khi chưa bật proxy: hiển thị trạng thái an toàn, không giả lập kết quả AI.
    - Khi bật proxy nhưng thiếu `AI_API_KEY`: trả **HTTP 503 `not_configured`**, hướng dẫn chuyển sang Nguồn web / Lập lịch thủ công.
    - Kiểm tra bảo mật proxy: từ chối sai `Content-Type` bằng **HTTP 415**, từ chối `Origin` ngoài allowlist bằng **HTTP 403**.
    - Kiểm chứng đủ **9 chế độ QA Stub:** `error_500`, `error_429`, `timeout`, `empty`, `invalid_json`, `invalid_schema`, `contract_mismatch`, `bad_links` (lọc sạch toàn bộ link nguy hiểm), và `success` với **0 PII** gửi lên upstream.
  - **Bản nháp, phân bổ lịch 1 tuần & chịu lỗi:**
    - **Hủy bản nháp:** không làm thay đổi `workout_leveling_phase2_v1`.
    - **All-or-nothing validation:** chỉ cần 1 buổi trong bản nháp lỗi → chặn toàn bộ, không lưu một phần.
    - **Chế độ Offline:** hiển thị thông báo lỗi rõ ràng, giữ nguyên bộ lọc và bản nháp đang chỉnh sửa.
    - **Lịch 5 / 6 / 7 buổi trong đúng 1 tuần:** xác minh phân bổ ngày offsets chuẩn `[0, 1, 2, 4, 5]` (5 buổi), `[0..5]` (6 buổi), `[0..6]` (7 buổi).
    - **Lưu nguyên tử 1 lần & tải lại (F5):** lưu đầy đủ không trùng lặp, khóa nhập lại cùng `draftId` và giữ nguyên sau reload.

---

## 3. Artifact bàn giao Android APK

Các file APK bàn giao được đặt cục bộ trong thư mục `release/` (đã thêm `release/`, `*.apk`, `*.aab`, `*.idsig`, `*.keystore`, `*.jks` vào `.gitignore` để không commit nhị phân hay chứng chỉ ký lên Git):

| Artifact | Dung lượng | SHA-256 | Kết quả xác minh |
| --- | --- | --- | --- |
| `release/workout-leveling-v1.0-debug.apk` | 4.2 MB (`4,445,141` bytes) | `7e01229328946bd1168c12767bfe2d0b18addc8fb9495142e7226adc0ac64833` | `apksigner verify` **PASS** (v1, v2) |
| `release/workout-leveling-v1.0-release-signed.apk` | 3.2 MB (`3,353,953` bytes) | `95a95fadc83cf69c04cd1c1598fc7fc431deca6626bfb4cf342360002bc3d9ef` | `zipalign -c -p 4` **PASS**; `apksigner verify` **PASS** (v1, v2, v3, RSA 2048-bit, **không có cờ `DEBUGGABLE`**) |
| `release/SHA256SUMS.txt` | 221 bytes | — | Chứa checksum SHA-256 của cả 2 file APK |

> **Lưu ý về khóa ký phát hành:** Bản `release/workout-leveling-v1.0-release-signed.apk` trong thư mục cục bộ `release/` được ký bằng keystore kiểm thử nội bộ lưu ngoài kho Git (`~/.cache/android-qa/workout-leveling-release.keystore`). Khi phát hành chính thức lên Google Play hoặc tới người dùng cuối, cần ký lại từ `app-release-unsigned.apk` bằng **production release keystore riêng** theo đúng quy trình `zipalign` → `apksigner sign` → `apksigner verify` trong [README.md](../README.md).

---

## 4. Kết quả nghiệm thu Phase 5 End-to-End (Web + Android APK)

### 4.1. Web Production E2E (`http://127.0.0.1:4173`, không bật AI proxy) — **PASS 7/7 chặng**
1. **Đầu vào (Phase 1):** Tạo hồ sơ `Minh Khôi` → chỉ số gốc chính xác **`STR 44 / VIT 38 / END 40 / AGI 60`**, Tổng lực chiến **`182`**, Hạng **`C`**.
2. **Lịch thủ công + Gợi ý Wikimedia thật (Phase 2 & 4):** Tạo lịch thủ công kết hợp gọi gợi ý từ **Wikimedia thật** (**0 PII** gửi đi, lưu nguyên tử 1 lần, tổng **3 buổi**).
3. **Seed `QA_DROP_2` + Hoàn thành Quest (Phase 2 & 3):** Hoàn thành Quest nhận **`+130 XP`** và rơi **`Chiến Giáp Vệ Thần`**.
4. **Đấu Boss (Phase 3):**
   - `Kaelen`: **Thua** (lưu lịch sử, không xét loot), sau đó **Thắng** (không rơi đồ theo roll).
   - `Zephyra`: **Thắng** và rơi **`Đại Kiếm Lõi Thép`**.
5. **Trang bị & Nội tại số học (Phase 3):**
   - Mặc cả 2 món kích hoạt đồng thời **`Pháo Đài Bền Bỉ`** và **`Ý Chí Bất Khuất`** → chỉ số hiệu lực tăng lên **`59 / 56 / 50 / 60`**, Tổng lực chiến hiệu lực **`225`**, trong khi chỉ số gốc Phase 1 giữ nguyên **`182`**.
   - Tháo toàn bộ trang bị → chỉ số hiệu lực quay về đúng **`182`**.
6. **Bền vững dữ liệu đa phiên:** Toàn bộ 4 khóa `workout_leveling_phase1_v1` .. `workout_leveling_phase4_v1` giữ nguyên **byte-for-byte** sau khi tải lại trang (`F5`) và mở tab mới.
7. **Responsive & Ổn định:** **0 tràn ngang** trên **6/6 tab** ở cả **`390×844`** và **`1280×800`**, **0 `pageerror`**, **0 lỗi JS**.

### 4.2. Android APK E2E trên `emulator-5554` (Android 15 API 35, `1080×1920 @ 420dpi`, WebView 124)

#### Bản Debug APK (`workout-leveling-v1.0-debug.apk`, kiểm chứng qua WebView CDP) — **PASS 100%**
- **8/8 màn hình** đạt `scrollWidth = 412 <= innerWidth = 412` (không tràn ngang).
- **0 JS error**, **0 crash**.
- Tra cứu **Wikimedia thật** trả **HTTP 200** từ origin `https://localhost` với **0 PII**.
- Nhãn trạng thái AI hiển thị **`Chưa bật proxy`** an toàn khi không kết nối AI proxy.

#### Bản Signed Release APK (`workout-leveling-v1.0-release-signed.apk`, non-debuggable) — **PASS 100%**
- Hoàn thành đủ **6 bước E2E tương đương bản Web**:
  1. Tạo hồ sơ `Minh Khoi` với chỉ số gốc **`182`**.
  2. Tạo lịch thủ công + nhận gợi ý từ **Wikimedia thật** và lưu nguyên tử.
  3. Hoàn thành Quest nhận **`+130 XP`** và rơi **`Chiến Giáp Vệ Thần`**.
  4. Đấu Boss `Zephyra` thắng và rơi **`Đại Kiếm Lõi Thép`**.
  5. Mặc / tháo trang bị xác nhận chỉ số hiệu lực chuyển chính xác **`182 ↔ 225`** với **2 nội tại** cùng kích hoạt.
  6. Chạy **`am force-stop com.workoutleveling.app`** và mở lại ứng dụng → **giữ nguyên 100%** toàn bộ hồ sơ, lịch tập, XP, lịch sử Boss, kho đồ và trang bị.
- **`logcat`:** **0 crash**.
- Đã kiểm duyệt trực quan **9 ảnh chụp màn hình** trên toàn bộ luồng.

---

## 5. Kiểm tra bảo mật, phạm vi & Lưu ý không chặn (Non-blocking notes)

### 5.1. Bảo mật & Vệ sinh kho mã nguồn
- **Không có API key thật hoặc bí mật** trong `src/`, `dist/`, hay lịch sử theo dõi Git.
- Toàn bộ nhị phân APK và chứng chỉ ký (`release/`, `*.apk`, `*.aab`, `*.idsig`, `*.keystore`, `*.jks`) đã được loại trừ trong `.gitignore`.

### 5.2. Phạm vi nhà cung cấp AI trả phí thật
- Đường tích hợp OpenAI-compatible HTTP (`POST /v1/chat/completions`, Bearer auth, lọc PII, chuẩn hóa JSON schema, xử lý lỗi 500/429/timeout/empty/malformed) đã được xác minh đầu-cuối qua `server/aiProxy.ts` + `server/qaStubServer.ts`.
- Phiên nghiệm thu chưa chạy với API key trả phí thật; khi triển khai thực tế chỉ cần thiết lập `AI_API_KEY`, `AI_BASE_URL` và `AI_MODEL` phía server (xem mục 5 trong [README.md](../README.md)).

### 5.3. Cập nhật hoàn thiện UI/Motion/Background & Bảng xếp hạng sau bàn giao
1. **Bản nâng cấp UI/UX & Motion:** Đã bổ sung `.safe-area-top` (`env(safe-area-inset-top)`) cho Android 15 edge-to-edge, inline SVG `<link rel="icon">` (0 lỗi `404 /favicon.ico`), sửa accessibility `aria-labelledby` cho nhóm mục tiêu trong bộ lọc gợi ý, thêm nền khí quyển đa lớp `AmbientBackground`, biểu đồ radar 4 trục `StatRadarChart`, `AnimatedNumber`, live % progress bar trên Quest, tinh giản câu chữ (0 jargon `Phase 1–5`).
2. **Tính năng Bảng xếp hạng Chiến lực (`Xếp hạng`):** Bổ sung 8 chỉ tiêu xếp hạng (`Lực chiến`, `Thể lực gốc`, `Cấp độ & XP`, `Boss`, `STR/VIT/END/AGI`), 16 mốc chuẩn Hiệp hội minh bạch, Top 3 Podium, mục tiêu đối thủ kế tiếp, kỷ lục cá nhân và mã chia sẻ bạn bè `WL1-...` (lưu cô lập tại `workout_leveling_leaderboard_v1`, chống gian lận biên chỉ số & prototype pollution); thanh điều hướng 7 tab responsive `4+3` trên mobile `390px` và 1 hàng trên `768px`/`1280px`.
3. **Chu kỳ cập nhật 12h & Rương Thưởng Top 1 Tuần/Tháng:** Bổ sung chu kỳ cập nhật sức mạnh mỗi **12 giờ** (`00:00` / `12:00` địa phương) kèm đồng hồ đếm ngược 1 giây, biến động 12h tất định của 16 mốc chuẩn Hiệp hội, thanh báo chênh lệch sức mạnh chờ chốt với nút `Cập nhật sức mạnh ngay`; bổ sung **Rương Quán Quân Tuần** (1 trang bị Hiếm/Sử Thi) và **Rương Quán Quân Tháng** (2 trang bị Sử Thi khác nhau) cộng trực tiếp vào Kho đồ (`lootLedger` `sourceKind: 'chest'`, hiển thị `Thưởng đảm bảo 100%`), chặn khai thác Top 1 một mình trên bảng Bạn bè và giữ nguyên trạng thái đã nhận kể cả khi reset hồ sơ; giao dịch chéo giữa `workout_leveling_phase3_v1` và `workout_leveling_leaderboard_v1` có rollback đầy đủ khi `QuotaExceededError`. Reviewer **APPROVED** và QA Web **PASS 100%** (**73/73** test tự động, `tsc --noEmit` 0 lỗi, 0 tràn ngang trên 21 lượt đo `3 viewport × 7 tab`, 0 lỗi console, đã đồng bộ lại 2 bản APK debug/release & GitHub Pages).
4. **Lưu ý nhỏ còn lại (Non-blocking):** Đồng bộ mã badge `empty_response` phía client khi proxy trả HTTP `502` với `body.code === "empty_response"`.
