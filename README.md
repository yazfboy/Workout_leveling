# Workout Leveling

Ứng dụng tập luyện và thăng cấp cá nhân theo phong cách giao diện hệ thống (lấy cảm hứng từ *Solo Leveling*, toàn bộ tên nhân vật, boss, trang bị và vector SVG artwork đều nguyên gốc). Ứng dụng chạy cùng một lõi nghiệp vụ trên **Web** và **Android APK** (đóng gói bằng Capacitor 7).

---

## 1. Tổng quan dự án & Tính năng hoàn thiện (Phase 1–5)

| Phase | Nội dung hoàn thiện | Trạng thái |
| --- | --- | --- |
| **Phase 1 — Nền tảng & Kiểm tra đầu vào** | Khởi tạo hồ sơ Thợ Săn (tên, mục tiêu, nhóm cơ, dụng cụ gồm tùy chọn không dụng cụ), nhập bài kiểm tra thể lực đầu vào (`Hít đất`, `Squat`, `Plank`, `Chạy bộ km/phút`), tính chỉ số gốc (`STR`, `VIT`, `END`, `AGI`), Tổng lực chiến và Hạng **`E–S`**. | **PASS** (Web & APK) |
| **Phase 2 — Lịch tập & Quest theo ngày** | Tạo, chỉnh sửa, dời lịch tập thủ công; Quest mở đúng theo ngày địa phương (`YYYY-MM-DD`, xử lý chuẩn múi giờ địa phương/UTC+7); dời buổi quá hạn giữ nguyên danh tính; tự nhập kết quả thực tế để nhận XP và lên cấp với sổ cái chống thưởng trùng (`idempotent`, an toàn đa tab). | **PASS** (Web & APK) |
| **Phase 3 — Boss, Rơi đồ, Kho & Trang bị** | Đấu 3 Boss nguyên gốc (`Kaelen`, `Voryn`, `Zephyra`) phân thắng/thua; tỉ lệ rơi đồ từ Quest mới hoàn thành & Boss thắng có hỗ trợ **Seed RNG tái lập kiểm chứng**; Kho đồ + 3 ô trang bị (`Vũ khí`, `Giáp`, `Phụ kiện`) với **5 nội tại số học** tính chỉ số hiệu lực tách biệt hoàn toàn với chỉ số gốc Phase 1. | **PASS** (Web & APK) |
| **Phase 4 — Gợi ý Nguồn web & AI** | Gợi ý bài tập và lịch tập (**1–7 buổi nằm gọn trong đúng 1 tuần**) từ **Nguồn web Wikimedia thật** (chạy trực tiếp không cần API key trên cả Web tĩnh & Android APK) và **đường AI Proxy tùy chọn** phía server (`server/aiProxy.ts`) với bảo vệ **ZERO PII**, lọc nghiêm URL `https://` an toàn, cho phép sửa/hủy bản nháp và lưu nguyên tử 1 lần; khi dịch vụ lỗi vẫn lập lịch thủ công bình thường. | **PASS** (Web & APK) |
| **Phase 5 — Đóng gói & Nghiệm thu E2E** | Đóng gói Web production và Android APK (**Debug** & **Signed Release** đã `zipalign` + `apksigner verify`), nghiệm thu end-to-end toàn tuyến từ kiểm tra đầu vào → lập lịch/gợi ý → Quest/XP → Boss/Loot → Trang bị/Nội tại → lưu bền vững sau tải lại / đóng cưỡng bức ứng dụng. | **PASS** (Web & APK) |
| **Mở rộng — Bảng xếp hạng Chiến lực (Chu kỳ 12h & Rương Top 1)** | Bảng xếp hạng theo 8 chỉ tiêu (`Lực chiến`, `Thể lực gốc`, `Cấp độ & XP`, `Boss`, `STR/VIT/END/AGI`), chu kỳ cập nhật sức mạnh mỗi **12 giờ** (`00:00`/`12:00` địa phương) với đồng hồ đếm ngược trực tiếp, biến động 12h của 16 mốc chuẩn Hiệp hội và đồng bộ chênh lệch sức mạnh tức thì; **Rương Quán Quân Tuần** (1 trang bị Hiếm/Sử Thi) và **Rương Quán Quân Tháng** (2 trang bị Sử Thi khác nhau) cộng trực tiếp vào Kho đồ khi đạt Top 1 Lực chiến hoặc STR (có chống tự nhận 1 mình, idempotent và rollback giao dịch); kèm mã chia sẻ bạn bè `WL1-...`, biểu đồ Radar 4 trục và nền khí quyển Obsidian. | **PASS** (Web & APK) |

### Phạm vi ngoài bản đầu
- Không tự động đếm, đo hay xác minh kết quả tập luyện qua GPS, camera, cảm biến điện thoại hoặc thiết bị đeo.

---

## 2. Kiến trúc & Cấu trúc thư mục chính

Ứng dụng dùng **React 19 + TypeScript (strict) + Vite 7 + Tailwind CSS v4 + Framer Motion + Vitest + Capacitor 7**. Bản Android APK đóng gói trực tiếp bundle `dist/` của bản Web trong Capacitor WebView (`androidScheme: 'https'`), đảm bảo cùng một quy tắc tính chỉ số, lịch tập, XP, Boss và trang bị.

```text
workout_leveling/
├── src/
│   ├── domain/                 # Lõi nghiệp vụ thuần túy, deterministic & unit/integration tests
│   │   ├── statsEngine.ts      # Quy tắc tính chỉ số gốc STR/VIT/END/AGI & Hạng E–S (Phase 1)
│   │   ├── validation.ts       # Kiểm tra hợp lệ đầu vào Phase 1
│   │   ├── dateUtils.ts        # Ngày địa phương YYYY-MM-DD, múi giờ địa phương/UTC+7
│   │   ├── workoutEngine.ts    # Lịch tập, Quest, công thức XP & chống trùng (Phase 2)
│   │   ├── phase3Engine.ts     # Boss, PRNG tái lập, loot, trang bị & 5 nội tại số học (Phase 3)
│   │   ├── phase4Engine.ts     # Lọc ZERO PII, sắp lịch 1–7 buổi/tuần, kiểm duyệt URL & bản nháp (Phase 4)
│   │   ├── leaderboardEngine.ts # Xếp hạng 8 chỉ tiêu, chu kỳ cập nhật 12h, rương Top 1 tuần/tháng & mã WL1-...
│   │   └── __tests__/          # 73 test tự động (phase1–4, phase4.integration, leaderboard)
│   ├── storage/                # 5 lớp lưu trữ localStorage tách biệt (read-before-write + rollback)
│   │   ├── profileStorage.ts   # workout_leveling_phase1_v1
│   │   ├── phase2Storage.ts    # workout_leveling_phase2_v1
│   │   ├── phase3Storage.ts    # workout_leveling_phase3_v1
│   │   ├── phase4Storage.ts    # workout_leveling_phase4_v1
│   │   └── leaderboardStorage.ts # workout_leveling_leaderboard_v1
│   ├── services/               # Dịch vụ gợi ý Nguồn web (Wikimedia API) & gọi AI Proxy tùy chọn
│   │   ├── webSuggestionService.ts
│   │   └── aiSuggestionService.ts
│   └── components/             # Giao diện dark Solo Leveling responsive (390px & 1280px) & SVG artwork
├── server/
│   ├── aiProxy.ts              # AI Proxy phía server tùy chọn (giữ AI_API_KEY ngoài client bundle)
│   └── qaStubServer.ts         # Máy chủ stub OpenAI-compatible phục vụ kiểm thử không cần khóa trả phí
├── android/                    # Dự án Gradle Android sinh bởi Capacitor 7 (compileSdk/targetSdk 35, minSdk 23)
├── docs/                       # Báo cáo kiểm thử & bàn giao chi tiết theo từng Phase (1–5)
├── capacitor.config.ts         # Cấu hình đóng gói Capacitor (`com.workoutleveling.app`, `webDir: 'dist'`)
├── release/                    # Thư mục cục bộ chứa APK Debug/Release & SHA256SUMS.txt (NGOÀI GIT — xem .gitignore)
├── PLAN.md                     # Phạm vi dự án và lộ trình 5 Phase
└── STATUS.md                   # Trạng thái nghiệm thu tổng thể của dự án
```

> **Lưu ý về thư mục `release/`:** Các file nhị phân `.apk`, `.aab`, `.idsig` và keystore (`.keystore`, `.jks`) chỉ lưu cục bộ và đã được bỏ qua trong `.gitignore` để không bao giờ đưa file nhị phân nặng hay khóa ký lên kho Git.

---

## 3. Tách biệt lưu trữ cục bộ (`localStorage`)

Dữ liệu người dùng được tách thành **5 khóa độc lập, tương thích ngược hoàn toàn**:

| Khóa `localStorage` | Module quản lý | Dữ liệu lưu trữ |
| --- | --- | --- |
| `workout_leveling_phase1_v1` | `src/storage/profileStorage.ts` | Hồ sơ Thợ Săn, mục tiêu, nhóm cơ, dụng cụ, kết quả kiểm tra đầu vào và chỉ số gốc bất biến. |
| `workout_leveling_phase2_v1` | `src/storage/phase2Storage.ts` | Danh sách buổi tập, trạng thái Quest, kết quả hoàn thành, sổ cái XP (`xpLedger`) chống thưởng trùng. |
| `workout_leveling_phase3_v1` | `src/storage/phase3Storage.ts` | Lịch sử đấu Boss (`bossHistory`), sổ cái xét rơi đồ (`lootLedger`), kho đồ (`inventory`), 3 ô trang bị (`equipped`), và Seed RNG tùy chọn. |
| `workout_leveling_phase4_v1` | `src/storage/phase4Storage.ts` | Siêu dữ liệu chống nhập trùng bản nháp gợi ý (`importedDrafts`) cho cơ chế lưu nguyên tử 1 lần. |
| `workout_leveling_leaderboard_v1` | `src/storage/leaderboardStorage.ts` | Danh sách bạn bè (`WL1-...`), kỷ lục cá nhân (`personalBest`), ảnh chụp chu kỳ 12h (`currentSnapshot`/`previousSnapshot`) và lịch sử nhận Rương Top 1 Tuần/Tháng (`claimedChests`). |

Mọi thao tác ghi quan trọng đều áp dụng **read-before-write** và **rollback về snapshot cũ** khi gặp lỗi bộ nhớ (`QuotaExceededError`), đảm bảo không cộng XP giả hoặc phát vật phẩm trùng.

---

## 4. Cài đặt, Kiểm thử, Build và Chạy Web

Ứng dụng không yêu cầu biến môi trường `.env` để chạy chế độ tiêu chuẩn (đầy đủ Phase 1–4 với Nguồn web Wikimedia thật + Lập lịch thủ công).

### Môi trường A — WSL / Linux / macOS với Bun
```bash
bun install
bun run test          # Chạy 73/73 unit & integration test (Vitest)
bun run typecheck     # Kiểm tra kiểu TypeScript strict (tsc --noEmit)
bun run build         # Build production bundle -> dist/
bun run preview       # Chạy bản production preview tại http://127.0.0.1:4173
bun run dev           # (Tùy chọn) Chạy dev server tại http://127.0.0.1:5173
```

### Môi trường B — Windows (PowerShell / cmd) với Node.js + npm
```powershell
npm install
npm run test          # Chạy 73/73 unit & integration test (Vitest)
npm run typecheck     # Kiểm tra kiểu TypeScript strict (tsc --noEmit)
npm run build         # Build production bundle -> dist/
npm run preview       # Chạy bản production preview tại http://127.0.0.1:4173
npm run dev           # (Tùy chọn) Chạy dev server tại http://127.0.0.1:5173
```

---

## 5. Cấu hình AI Proxy tùy chọn (Server-side) & Chế độ QA Stub

> **Không cần API key để sử dụng ứng dụng:** Khi chưa bật AI Proxy hoặc chưa đặt `AI_API_KEY`, ứng dụng vẫn hoạt động đầy đủ với **Nguồn web Wikimedia thật** (gọi trực tiếp từ trình duyệt/WebView với `origin=*`, không gửi PII) và **Lập lịch thủ công**; nút gợi ý AI sẽ báo rõ trạng thái chưa cấu hình và **không giả lập kết quả AI**.

### 5.1. Chạy AI Proxy phía server (`server/aiProxy.ts`)
Toàn bộ khóa bí mật chỉ được nạp ở tiến trình server — **tuyệt đối không đặt API key vào bất kỳ biến `VITE_*` nào** (mọi biến `VITE_*` sẽ được nhúng trực tiếp vào bundle client `dist/`).

| Biến môi trường | Phạm vi | Mô tả |
| --- | --- | --- |
| `AI_API_KEY` | Server (`server/aiProxy.ts`) | Khóa API bí mật cho nhà cung cấp OpenAI-compatible. Thiếu khóa → trả HTTP `503` (`not_configured`). |
| `AI_BASE_URL` | Server | Base URL chuẩn OpenAI (mặc định `https://api.openai.com/v1`, gọi `${AI_BASE_URL}/chat/completions`). |
| `AI_UPSTREAM_URL` | Server | Endpoint đầy đủ tùy chỉnh (ưu tiên hơn `AI_BASE_URL` nếu được đặt). |
| `AI_MODEL` | Server | Tên model sử dụng (mặc định `gpt-4o-mini`). |
| `AI_PROXY_CORS_ORIGIN` | Server | Danh sách origin bổ sung được phép gọi proxy, phân tách bằng dấu phẩy. |
| `AI_PROXY_HOST` / `AI_PROXY_PORT` | Server | Địa chỉ lắng nghe (mặc định `127.0.0.1` và `8787`). |
| `AI_TIMEOUT_MS` | Server | Thời gian chờ upstream tính theo ms (mặc định `10000`). |
| `WEB_SOURCE_URL` | Server | (Tùy chọn) Endpoint nguồn web thay thế cho kiểm thử nội bộ qua proxy. |
| `VITE_AI_PROXY_BASE_URL` | Client (chỉ URL công khai) | (Tùy chọn) Chỉ dùng khi client/APK cần trỏ tới AI Proxy ở origin khác (ví dụ `https://proxy.example.com`). **Không bao giờ chứa khóa bí mật.** |

Ví dụ khởi chạy cục bộ trên WSL/Linux/macOS:
```bash
AI_API_KEY="<your-server-api-key>" \
AI_BASE_URL="https://api.openai.com/v1" \
AI_MODEL="gpt-4o-mini" \
bun run server:ai
```
Khi chạy `bun run preview` (cổng `4173`) hoặc `bun run dev` (cổng `5173`), Vite tự chuyển tiếp đường dẫn `/api/*` tới `http://127.0.0.1:8787` (có thể đổi bằng biến `AI_PROXY_ORIGIN`).

### 5.2. Chạy chế độ QA Stub Server (không cần khóa AI trả phí)
Phục vụ kiểm thử đầu-cuối đường AI và toàn bộ kịch bản lỗi/bảo mật mà không cần API key thật. Mở 3 terminal:

```bash
# Terminal 1: Chạy QA Stub Server (mặc định 127.0.0.1:8799)
bun run server:stub

# Terminal 2: Chạy AI Proxy trỏ về QA Stub Server
AI_API_KEY="stub-qa-key" \
AI_MODEL="qa-stub-model" \
AI_UPSTREAM_URL="http://127.0.0.1:8799/v1/chat/completions" \
bun run server:ai

# Terminal 3: Chạy Web production preview
bun run preview
```
Đổi kịch bản phản hồi nóng qua `POST http://127.0.0.1:8799/__control` với `mode` thuộc: `success`, `error_500`, `error_429`, `timeout`, `empty`, `invalid_json`, `invalid_schema`, `contract_mismatch`, `bad_links`, và kiểm tra payload không PII tại `GET http://127.0.0.1:8799/__last-request`.

### 5.3. Lưu ý bảo mật
- Không bao giờ commit `.env`, API key hay chứng chỉ ký vào kho Git.
- `server/aiProxy.ts` mặc định chỉ lắng nghe loopback **`127.0.0.1:8787`**, bắt buộc header **`Content-Type: application/json`** (trả HTTP **`415`** nếu sai) và kiểm tra **`Origin` allowlist** (trả HTTP **`403`** nếu nằm ngoài danh sách cho phép trước khi gọi upstream).
- Allowlist mặc định gồm: `http://127.0.0.1:4173`, `http://127.0.0.1:5173`, `http://localhost:4173`, `http://localhost:5173`, `capacitor://localhost`, `https://localhost`, `http://localhost` (mở rộng qua `AI_PROXY_CORS_ORIGIN`).
- **Khi triển khai ra mạng thật (production/public):** Bắt buộc đặt `server/aiProxy.ts` phía sau API Gateway có lớp xác thực người dùng và giới hạn lưu lượng (rate limit) để bảo vệ quota API.

---

## 6. Đồng bộ Capacitor, Build, Ký, Zipalign, Verify & Cài Android APK

### 6.1. Yêu cầu môi trường
- **JDK 21** (bắt buộc theo cấu hình Capacitor 7 / Java 21), thiết lập biến `JAVA_HOME`.
- **Android SDK** với:
  - `compileSdkVersion = 35`, `targetSdkVersion = 35`, `minSdkVersion = 23` (Android Platform API 35)
  - **Android SDK Build-Tools `35.0.0`** (cung cấp `zipalign` và `apksigner`)
  - **Android SDK Platform-Tools** (cung cấp `adb`)
  - Thiết lập biến `ANDROID_HOME` (hoặc `ANDROID_SDK_ROOT`).

### 6.2. Đồng bộ Web bundle sang dự án Android
Chạy tại thư mục gốc repo sau mỗi lần cập nhật Web:
```bash
# Với Bun (WSL/Linux/macOS)
bun run build && bunx cap sync android

# Hoặc với npm (Windows PowerShell)
npm run build; npx cap sync android
```

### 6.3. Build APK Debug
```bash
# Linux / macOS / WSL
cd android
./gradlew assembleDebug

# Windows PowerShell
cd android
.\gradlew.bat assembleDebug
```
- **Đầu ra:** `android/app/build/outputs/apk/debug/app-debug.apk`

### 6.4. Build, Zipalign, Ký và Xác minh APK Release
1. **Build APK Release chưa ký:**
   ```bash
   cd android
   ./gradlew assembleRelease
   ```
   Đầu ra: `android/app/build/outputs/apk/release/app-release-unsigned.apk`

2. **Tạo keystore phát hành riêng NẰM NGOÀI thư mục repo** *(chỉ thực hiện 1 lần; KHÔNG commit keystore hoặc lưu mật khẩu trong repo)*:
   ```bash
   keytool -genkeypair -v \
     -keystore /path/outside-repo/workout-leveling-release.keystore \
     -alias workout-leveling-release \
     -keyalg RSA -keysize 2048 -validity 10000
   ```

3. **Chạy `zipalign` TRƯỚC khi ký (`apksigner sign`):**
   > **Quan trọng:** Luôn chạy `zipalign` trước `apksigner sign` để không làm hỏng chữ ký APK Signature Scheme v2/v3.
   ```bash
   cd ..
   mkdir -p release
   "$ANDROID_HOME/build-tools/35.0.0/zipalign" -p -f 4 \
     android/app/build/outputs/apk/release/app-release-unsigned.apk \
     release/app-release-aligned.apk
   ```

4. **Ký APK Release bằng `apksigner`:**
   ```bash
   "$ANDROID_HOME/build-tools/35.0.0/apksigner" sign \
     --ks /path/outside-repo/workout-leveling-release.keystore \
     --ks-key-alias workout-leveling-release \
     --out release/workout-leveling-v1.0-release-signed.apk \
     release/app-release-aligned.apk
   ```
   *(Khuyến nghị nhập mật khẩu tương tác qua prompt hoặc truyền từ secret manager / file ngoài repo qua `--ks-pass`, không lưu mật khẩu vào lịch sử shell hay tài liệu.)*

5. **Xác minh chữ ký và căn chỉnh trang (`zipalign`):**
   ```bash
   "$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --verbose --print-certs \
     release/workout-leveling-v1.0-release-signed.apk

   "$ANDROID_HOME/build-tools/35.0.0/zipalign" -c -p 4 \
     release/workout-leveling-v1.0-release-signed.apk
   ```

### 6.5. Cài đặt lên thiết bị thật hoặc Android Emulator qua `adb`
```bash
# Kiểm tra thiết bị / emulator đã kết nối
adb devices

# Cài APK Debug (từ đầu ra Gradle mặc định; nếu đã gom bản phát hành vào release/ thì dùng release/workout-leveling-v1.0-debug.apk)
adb install -r android/app/build/outputs/apk/debug/app-debug.apk

# Khi chuyển từ bản Debug sang bản Release (khác chữ ký), cần gỡ bản cũ trước:
adb uninstall com.workoutleveling.app
adb install -r release/workout-leveling-v1.0-release-signed.apk
```

---

## 7. Tài liệu theo từng Phase

- [PLAN.md](PLAN.md) — Phạm vi dự án, ràng buộc và lộ trình 5 Phase.
- [STATUS.md](STATUS.md) — Trạng thái nghiệm thu tổng thể và bản đồ mã nguồn.
- [docs/PHASE1_HANDOFF.md](docs/PHASE1_HANDOFF.md) — Quy tắc kiểm tra đầu vào, công thức chỉ số gốc & chuẩn bị đóng gói Android.
- [docs/PHASE2_HANDOFF.md](docs/PHASE2_HANDOFF.md) — Lịch tập, Quest ngày địa phương (UTC+7), công thức XP & chống thưởng trùng.
- [docs/PHASE3_HANDOFF.md](docs/PHASE3_HANDOFF.md) — Boss, tỉ lệ rơi đồ, Seed RNG tái lập, 6 trang bị & 5 nội tại số học.
- [docs/PHASE4_HANDOFF.md](docs/PHASE4_HANDOFF.md) — Nguồn web Wikimedia thật, AI Proxy ZERO PII, QA Stub 9 chế độ lỗi & lưu nguyên tử.
- [docs/PHASE5_HANDOFF.md](docs/PHASE5_HANDOFF.md) — Báo cáo nghiệm thu End-to-End Phase 5 trên Web production và Android APK (Debug & Signed Release).
