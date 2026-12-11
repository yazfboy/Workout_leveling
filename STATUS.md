# Trạng thái Workout Leveling

## Trạng thái các Phase

- **Phase 1 (Nền tảng & Kiểm tra đầu vào):** **PASS** trên cả Web và Android APK. Reviewer đã duyệt đề bài và mã nguồn; QA đã nghiệm thu chỉ số gốc (`STR/VIT/END/AGI`, lực chiến, hạng `E–S`) và lưu trữ bền vững.
- **Phase 2 (Lịch tập, Quest & XP):** **PASS** trên cả Web và Android APK. Reviewer đã duyệt bản cuối; QA đã xác minh lịch ngày địa phương (kể cả mốc `00:30` UTC+7), dời lịch giữ danh tính và cộng XP chống thưởng trùng.
- **Phase 3 (Boss, Vật phẩm & Trang bị):** **PASS** trên cả Web và Android APK. Reviewer đã duyệt bản cuối; QA đã xác minh Boss thắng/thua, Seed RNG rơi đồ, 3 ô trang bị với 5 nội tại số học và phục hồi xét loot sau lỗi ghi chọn lọc.
- **Phase 4 (Gợi ý từ Nguồn web & AI):** **PASS** trên cả Web và Android APK. Reviewer đã duyệt bản sửa lịch 5–7 buổi gọn trong 1 tuần; QA đã nghiệm thu Nguồn web Wikimedia thật, AI Proxy ZERO PII + 9 chế độ lỗi QA Stub, lưu nguyên tử 1 lần và không rò rỉ bí mật.
- **Phase 5 (Đóng gói & Nghiệm thu bàn giao):** **PASS** toàn bộ **Phase 1–5 (Web & Android APK)**. Đã đóng gói Web production, APK Debug và APK Signed Release (`zipalign` + `apksigner verify`), nghiệm thu End-to-End đầy đủ trên Web và máy ảo Android 15 (`emulator-5554`).

## Stack & lệnh chạy

- Web dùng React 19, TypeScript (strict), Vite 7, Tailwind CSS v4, Framer Motion và Vitest. Capacitor 7 đóng gói cùng bản Web cho Android (`com.workoutleveling.app`).
- Trên WSL/Linux/macOS với Bun: `bun install`, `bun run test`, `bun run typecheck`, `bun run build`, `bun run preview`.
- Trên Windows với Node.js + npm: `npm install`, `npm run test`, `npm run typecheck`, `npm run build`, `npm run preview`.
- Hướng dẫn cài đặt, cấu hình AI Proxy tùy chọn, đồng bộ Capacitor, build/ký/zipalign/verify và cài APK chi tiết tại `README.md` và `docs/PHASE1_HANDOFF.md` – `docs/PHASE5_HANDOFF.md`.

## Bản đồ file và thư mục chính

- `README.md` — Tài liệu tổng quan sản phẩm, hướng dẫn cài/chạy Web, cấu hình AI Proxy & quy trình build/ký/cài Android APK.
- `PLAN.md` — Phạm vi dự án, ràng buộc và lộ trình 5 Phase.
- `src/domain/` — Quy tắc lõi dùng chung Web & APK: Phase 1 (`statsEngine.ts`, `validation.ts`), Phase 2 (`dateUtils.ts`, `workoutEngine.ts`), Phase 3 (`phase3Engine.ts`, `phase3Constants.ts`), Phase 4 (`phase4Engine.ts`) và bộ 44 test tự động (`src/domain/__tests__/`).
- `src/storage/` — 4 khóa `localStorage` tách biệt và tương thích ngược: `profileStorage.ts` (`workout_leveling_phase1_v1`), `phase2Storage.ts` (`workout_leveling_phase2_v1`), `phase3Storage.ts` (`workout_leveling_phase3_v1`), `phase4Storage.ts` (`workout_leveling_phase4_v1`).
- `src/services/` — Dịch vụ gợi ý Nguồn web Wikimedia (`webSuggestionService.ts`) và gọi AI Proxy tùy chọn (`aiSuggestionService.ts`).
- `src/components/` — Giao diện dark Solo Leveling responsive (390px & 1280px) cho hồ sơ, lịch tập, quest, đấu trường Boss, kho & trang bị, phòng gợi ý Web/AI và SVG artwork nguyên gốc.
- `server/` — AI Proxy phía server tùy chọn (`server/aiProxy.ts`) và máy chủ stub kiểm thử không cần API key (`server/qaStubServer.ts`).
- `capacitor.config.ts` và `android/` — Cấu hình đóng gói Capacitor và dự án Gradle Android (`compileSdk/targetSdk 35`, `minSdk 23`).
- `docs/PHASE1_HANDOFF.md` – `docs/PHASE5_HANDOFF.md` — Tài liệu kiểm thử và bàn giao chi tiết cho từng Phase.
- `release/` — Thư mục cục bộ chứa APK Debug, APK Signed Release và `SHA256SUMS.txt` (nằm ngoài Git, đã loại trừ trong `.gitignore`).

## Quyết định kỹ thuật

- Tách biệt hoàn toàn 4 khóa `localStorage` (`workout_leveling_phase1_v1` .. `workout_leveling_phase4_v1`) với cơ chế read-before-write và rollback khi gặp `QuotaExceededError`.
- Quest xác định theo ngày địa phương (`YYYY-MM-DD`, xử lý đúng múi giờ địa phương/UTC+7); dời lịch giữ danh tính buổi tập; XP và loot chống thưởng trùng bằng sổ cái định danh duy nhất.
- Chỉ số hiệu lực từ trang bị và 5 nội tại số học tính tách biệt, không ghi đè chỉ số gốc Phase 1.
- Không nhúng API key hay bí mật vào client bundle (`VITE_*`); đường gợi ý Nguồn web Wikimedia chạy trực tiếp trên Web tĩnh & Android WebView với 0 PII; AI Proxy chỉ đọc khóa phía server, chặn sai `Content-Type` (415) và sai `Origin` (403).

## Kết quả nghiệm thu đầy đủ (Phase 1–5)

- **Phase 1–3 Web — PASS QA:**
  - Phase 1 (`AC-Web1–4`): 10/10 unit test, kiểm chứng 2 bộ số liệu đầu vào và lưu bền vững sau reload ở `390px` & `1280px`.
  - Phase 2 (`AC-Web2.1–2.4`, `AC-Reg`): 21/21 unit test, kiểm chứng dời lịch qua nửa đêm UTC+7, chống thưởng trùng đa tab/tab cũ, lỗi ghi bộ nhớ không cộng XP giả và giữ nguyên hồ sơ Phase 1.
  - Phase 3 (`AC3.1–3.4`, `AC-Reg`): 28/28 unit test, kiểm chứng Boss thắng/thua, Seed RNG có/không rơi đồ, mặc/thay/tháo trang bị & nội tại, phục hồi đúng 1 lượt xét loot sau lỗi ghi chọn lọc mà không phát đồ hồi tố.
- **Phase 4 Web — PASS QA:**
  - **44/44 test tự động PASS** (`phase1`: 10, `phase2`: 11, `phase3`: 7, `phase4`: 9, `phase4.integration`: 7), `typecheck` 0 lỗi, `build` PASS, quét bí mật `dist/` 0 rò rỉ.
  - Chromium thật ở `390×844` & `1280×800` (11 trạng thái, 0 tràn ngang, 0 lỗi JS): Nguồn web Wikimedia thật (0 PII, link `https://` HTTP 200), AI Proxy (503 thiếu khóa, 415/403 bảo mật, đủ 9 chế độ QA Stub), lịch 5–7 buổi nằm gọn trong đúng 1 tuần (`[0,1,2,4,5]`, `[0..5]`, `[0..6]`), lưu nguyên tử 1 lần & reload F5 không trùng.
- **Phase 5 Web & Android APK — PASS QA:**
  - **Web Production E2E (`http://127.0.0.1:4173`):** PASS 7/7 chặng từ đầu vào (`182`, Hạng C) → lịch thủ công + Wikimedia thật → Quest `+130 XP` + `Chiến Giáp Vệ Thần` → Boss `Zephyra` rơi `Đại Kiếm Lõi Thép` → mặc/tháo trang bị `182 ↔ 225` với 2 nội tại → giữ nguyên byte-for-byte 4 khóa storage sau F5 và mở tab mới; 0 tràn ngang trên 6/6 tab ở `390×844` & `1280×800`.
  - **Android APK (`emulator-5554`, Android 15 API 35):** Cả **Debug APK** (`workout-leveling-v1.0-debug.apk`, WebView CDP 8/8 màn hình 0 tràn ngang, 0 JS error) và **Signed Release APK** (`workout-leveling-v1.0-release-signed.apk`, đã `zipalign -c -p 4` & `apksigner verify` v1/v2/v3, non-debuggable) đều **PASS 100%** trọn luồng E2E tương đương Web, kể cả `am force-stop` mở lại giữ nguyên 100% dữ liệu, 0 crash trong `logcat`.
- **Hạng mục chờ chặn bàn giao:** **Không còn.**
  - *Ghi chú phạm vi tùy chọn:* Khi triển khai đường AI với nhà cung cấp trả phí thật, cần cấu hình biến môi trường `AI_API_KEY` phía server (sau gateway xác thực & rate limit nếu mở ra mạng). Khi phát hành APK lên store/người dùng cuối, cần ký lại từ bản unsigned bằng production release keystore riêng (bản release trong `release/` hiện ký bằng keystore kiểm thử nội bộ nằm ngoài repo).
