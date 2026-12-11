# Workout Leveling — Phase 4 Handoff (Gợi ý từ Nguồn web & AI)

## 1. Lệnh cài, kiểm thử, build và chạy

```bash
bun install
bun run test          # 44/44 tests (Phase 1–3 regression + Phase 4 unit & real HTTP integration)
bun run typecheck     # tsc --noEmit (strict, 0 lỗi)
bun run build         # tsc -b && vite build -> dist/
bun run preview       # http://127.0.0.1:4173 (proxy /api -> http://127.0.0.1:8787)
```

## 2. Kiến trúc & Phạm vi bảo mật

- **Không chứa API key trong bundle client (`dist/`):** Tuyệt đối không dùng biến `VITE_*` cho khóa bí mật. Biến `AI_API_KEY`, `AI_BASE_URL`, `AI_UPSTREAM_URL`, `AI_MODEL`, `WEB_SOURCE_URL` chỉ đọc phía tiến trình server (`server/aiProxy.ts`).
- **Tách biệt dữ liệu:**
  - `workout_leveling_phase1_v1`, `workout_leveling_phase2_v1`, `workout_leveling_phase3_v1` giữ nguyên 100%.
  - Siêu dữ liệu chống nhập trùng bản nháp (`importedDrafts`) lưu riêng ở khóa **`workout_leveling_phase4_v1`** (`src/storage/phase4Storage.ts`), ghi nguyên tử theo `draftId` và rollback sạch nếu gặp `QuotaExceededError`.
- **Không gửi PII ra ngoài:** `buildSanitizedSuggestionContext()` (client) và `server/aiProxy.ts` (server) chỉ cho phép gửi `{ goal, muscleGroups, equipment, sessionDurationMinutes, sessionsPerWeek, startDate }`. Tuyệt đối không gửi `displayName`, kết quả kiểm tra đầu vào, hay chỉ số nhân vật.
- **Chặn URL không an toàn:** `isSafeHttpsUrl()` chỉ cho phép `https://` hợp lệ, mở với `target="_blank" rel="noopener noreferrer"`; chặn `javascript:`, `http://`, `data:`, và không tự bịa URL cho AI.

## 3. Cách test Nguồn web thật (không cần API key — AC4.1)

1. Chạy `bun run preview` (không cần bật AI proxy) và mở `http://127.0.0.1:4173`.
2. Chọn tab **Gợi ý Web/AI** (hoặc nút **Nhận gợi ý từ Nguồn web / AI** trong tab Lịch tập).
3. Kiểm tra 2 bộ đầu vào khác nhau:
   - **Bộ A:** Mục tiêu *Tăng sức mạnh*, nhóm cơ *Ngực + Bụng & Core*, dụng cụ *Bodyweight*, `25 phút`, `2 buổi`.
   - **Bộ B:** Mục tiêu *Tăng sức bền*, nhóm cơ *Chân + Lưng*, dụng cụ *Tạ đơn + Xà đơn*, `60 phút`, `3 buổi`.
4. Bấm **Nhận gợi ý từ Nguồn web (không cần key)**.
   - Trình duyệt gọi thẳng Wikimedia API (`https://vi.wikipedia.org/w/api.php?...&origin=*`, fallback `en.wikipedia.org`). Hoạt động độc lập trên bản build tĩnh Web và Capacitor Android WebView.
   - Kiểm tra DevTools Network: URL gửi đi chỉ chứa từ khóa bài tập, **không chứa tên nhân vật hay chỉ số đầu vào**.
   - Kiểm tra UI hiển thị badge **Nguồn web tham khảo**, danh sách bài tập khác biệt giữa Bộ A và Bộ B, và liên kết `https://` thật mở được đúng bài viết khớp nội dung.

## 4. Cách test Đường AI (Chưa cấu hình vs Đã cấu hình với Stub HTTP — AC4.2 & AC4.4)

### 4a. Khi CHƯA cấu hình khóa AI (`not_configured`)
- **Trường hợp 1 (Chưa bật proxy — bản tĩnh/APK):** Mở `bun run preview` trực tiếp → badge trạng thái AI báo `Chưa bật proxy`, bấm **Nhận gợi ý từ AI** báo lỗi rõ ràng, **không giả kết quả AI**; đường Nguồn web và Lập lịch thủ công dùng bình thường.
- **Trường hợp 2 (Bật proxy nhưng thiếu `AI_API_KEY`):**
  ```bash
  bun run server:ai
  ```
  - `GET http://127.0.0.1:8787/api/ai-status` trả `{"configured":false,"status":"not_configured",...}`.
  - Bấm **Nhận gợi ý từ AI** nhận HTTP `503` `not_configured`, hiển thị thông báo rõ ràng + nút chuyển nhanh sang Nguồn web / Lập lịch thủ công.

### 4b. Khi ĐÃ cấu hình khóa AI qua Stub HTTP xác định được (không cần khóa trả phí)
Mở 3 terminal riêng:
```bash
# Terminal 1: QA Stub Server (hỗ trợ đổi chế độ nóng qua POST /__control)
bun run server:stub

# Terminal 2: AI Proxy trỏ về Stub Server với khóa server-side
AI_API_KEY=stub-qa-key AI_MODEL=qa-stub-model AI_UPSTREAM_URL=http://127.0.0.1:8799/v1/chat/completions bun run server:ai

# Terminal 3: Web preview
bun run preview
```
Đổi kịch bản lỗi bất kỳ lúc nào (không cần khởi động lại):
```bash
# Chế độ: success | error_500 | error_429 | timeout | empty | invalid_json | invalid_schema | contract_mismatch | bad_links
curl -s -X POST http://127.0.0.1:8799/__control -H 'Content-Type: application/json' -d '{"mode":"error_500"}'
curl -s -X POST http://127.0.0.1:8799/__control -H 'Content-Type: application/json' -d '{"mode":"error_429"}'
curl -s -X POST http://127.0.0.1:8799/__control -H 'Content-Type: application/json' -d '{"mode":"timeout"}'
curl -s -X POST http://127.0.0.1:8799/__control -H 'Content-Type: application/json' -d '{"mode":"invalid_schema"}'
curl -s -X POST http://127.0.0.1:8799/__control -H 'Content-Type: application/json' -d '{"mode":"bad_links"}'
curl -s -X POST http://127.0.0.1:8799/__control -H 'Content-Type: application/json' -d '{"mode":"success"}'

# Kiểm tra bằng chứng ZERO PII gửi qua mạng:
curl -s http://127.0.0.1:8799/__last-request
```
Để kiểm thử stub cho nguồn web (khi mạng bị chặn): thêm `WEB_SOURCE_URL=http://127.0.0.1:8799/web` ở Terminal 2.

### Phạm vi xác minh nhà cung cấp AI thật
- Đã kiểm chứng tích hợp HTTP thật đầu-cuối (OpenAI-compatible `POST /v1/chat/completions` + Bearer auth + JSON schema validation + xử lý lỗi 500/429/timeout/empty/malformed) thông qua `server/aiProxy.ts` và `server/qaStubServer.ts`.
- **Chưa chạy kiểm thử với API key trả phí thật** trong phiên tự động (do không có khóa thật trong môi trường). Để nối nhà cung cấp thật (vd OpenAI / OpenAI-compatible gateway), chỉ cần đặt env phía server:
  ```bash
  AI_API_KEY=<your-server-key> AI_BASE_URL=https://api.openai.com/v1 AI_MODEL=gpt-4o-mini bun run server:ai
  ```

## 5. Cách test Sửa bản nháp, Hủy, Lưu nguyên tử 1 lần & Chịu lỗi (AC4.3 & AC4.4)

1. **Hủy bản nháp:** Tạo bản nháp → bấm **Hủy bản nháp** → kiểm tra `workout_leveling_phase2_v1` không đổi.
2. **All-or-nothing:** Tạo bản nháp ≥ 2 buổi → sửa chỉ tiêu buổi 2 thành `-5` hoặc xóa tên buổi → bấm **Lưu nguyên tử** → hệ thống báo lỗi đỏ và **không ghi bất kỳ buổi nào** vào Lịch tập.
3. **Sửa & Lưu nguyên tử 1 lần:** Sửa tên buổi 1, đặt ngày là hôm nay (`Đặt hôm nay`), sửa chỉ tiêu hợp lệ → bấm **Lưu nguyên tử** → nút khóa ở trạng thái đã lưu. Tải lại trang (F5): buổi đã sửa xuất hiện đúng ngày ở **Lịch tập** và mở đúng ở **Quest hôm nay**.
4. **Mất mạng & giữ bản nháp:** Khi đang có bản nháp đã sửa, bật Offline trong DevTools → bấm tạo lại gợi ý → hiện banner lỗi có nút **Thử lại** và **Chuyển sang Lập lịch thủ công**, **giữ nguyên bộ lọc và bản nháp đang sửa**.

## 6. Ghi chú triển khai Web & Android APK (Phase 5)

- **Bundle tĩnh / Capacitor APK:** Đường tra cứu mặc định (Wikimedia API với `origin=*`) hoạt động trực tiếp trong WebView mà không cần backend. Khi APK không cấu hình backend AI, UI hiển thị rõ trạng thái chưa cấu hình và vẫn giữ toàn bộ luồng Nguồn web + Lập lịch thủ công.
- **Endpoint AI khác origin (tùy chọn) & bảo vệ quota:** Chỉ cấu hình URL công khai qua biến `VITE_AI_PROXY_BASE_URL` (tuyệt đối không đặt API key). `server/aiProxy.ts` lắng nghe mặc định trên loopback `127.0.0.1:8787`, bắt buộc `Content-Type: application/json` (trả HTTP `415` nếu là `text/plain`/no-cors) và từ chối ngay `Origin` ngoài allowlist bằng HTTP `403` trước khi gọi upstream. **Cảnh báo bảo mật:** Proxy có `AI_API_KEY` chỉ nên chạy local; nếu mở ra mạng (cho thiết bị/APK thực tế), bắt buộc đặt sau lớp xác thực / access control (gateway auth, rate limit theo người dùng). Allowlist mặc định: `http://127.0.0.1:4173`, `http://127.0.0.1:5173`, `capacitor://localhost`, `https://localhost` (Capacitor Android WebView với `androidScheme: 'https'`), `http://localhost` (mở rộng qua env `AI_PROXY_CORS_ORIGIN`).
