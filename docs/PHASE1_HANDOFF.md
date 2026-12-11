# Hướng dẫn chạy, kiểm thử & bàn giao Phase 1 — Workout Leveling

Tài liệu này phục vụ kiểm thử **AC-Web1 – AC-Web4**, **AC-APK-Prep**, và chuẩn bị môi trường cho **AC-APK** (khi có JDK, Android SDK và thiết bị/emulator).

---

## 1. Môi trường, Shell & Lệnh cài / build / chạy / test (AC-Web1)

Ứng dụng sử dụng **React 19 + TypeScript (strict) + Vite 7 + Tailwind CSS v4 + Framer Motion + Capacitor 7**.

### Tùy chọn A — WSL (bash) với Bun 1.4.5 *(đã chạy kiểm chứng bởi Coder)*
- **Shell:** WSL `bash`
- **Runtime:** `Bun 1.4.5`
- **Lệnh cài đặt:**
  ```bash
  bun install
  ```
- **Lệnh chạy unit test:**
  ```bash
  bun run test
  ```
- **Lệnh kiểm tra kiểu & build production:**
  ```bash
  bun run build
  ```
- **Lệnh chạy bản production preview (khuyến nghị cho QA):**
  ```bash
  bun run preview
  ```
  URL mặc định: `http://127.0.0.1:4173`
- **Lệnh chạy dev server (tùy chọn):**
  ```bash
  bun run dev
  ```
  URL mặc định: `http://127.0.0.1:5173`

### Tùy chọn B — Windows (PowerShell / cmd) với Node.js v24.20.0 + npm
- **Shell:** Windows PowerShell / cmd
- **Runtime:** `Node.js v24.20.0` (`node.exe` / `npm`)
- **Lệnh cài / test / build / chạy:**
  ```powershell
  npm install
  npm run test
  npm run build
  npm run preview
  ```
  URL mặc định: `http://127.0.0.1:4173` (hoặc `npm run dev` tại `http://127.0.0.1:5173`).

- **Biến môi trường:** Không cần `.env` cho Phase 1.
- **Responsive checklist (AC-Web1):** Kiểm tra tại viewport rộng **390 px** (mobile) và **1280 px** (desktop): toàn bộ nút chọn mục tiêu, nhóm cơ, dụng cụ, ô nhập bài kiểm tra, nút kích hoạt và bảng chỉ số hiển thị rõ, thao tác được, không có thanh cuộn ngang toàn trang (`scrollWidth <= innerWidth`).

---

## 2. Quy tắc kiểm tra dữ liệu đầu vào (AC-Web2)

- **Bắt buộc:**
  - `Tên Thợ Săn`: 2–40 ký tự (sau khi trim).
  - `Mục tiêu tập luyện`: chọn 1 trong 5 mục tiêu.
  - `Nhóm cơ ưu tiên`: chọn ít nhất 1 nhóm cơ.
  - `Dụng cụ hiện có`: chọn ít nhất 1 mục; có mục **`Không có dụng cụ (Bodyweight)`** (tự động loại trừ lẫn nhau với các dụng cụ khác).
  - **5 chỉ số bài kiểm tra đầu vào** (kèm đơn vị rõ ràng):
    1. Hít đất tối đa: số nguyên `0–500`, đơn vị **`lần`**
    2. Squat liên tục tối đa: số nguyên `0–500`, đơn vị **`lần`**
    3. Plank giữ tư thế: số nguyên `0–3600`, đơn vị **`giây`**
    4. Quãng đường chạy thử: số thực `0–100`, đơn vị **`km`**
    5. Thời gian chạy thử: số thực `0–600`, đơn vị **`phút`** (nếu quãng đường `> 0 km` thì thời gian bắt buộc `> 0 phút`)
- **Trường hợp bị từ chối:** Bỏ trống trường bắt buộc, nhập số âm (`-5`), nhập số thập phân ở trường yêu cầu số nguyên (VD: `12.5` lần squat), vượt biên trên, hoặc nhập quãng đường `> 0` với thời gian `= 0`. Hệ thống từ chối lưu và hiển thị thông báo lỗi ngay dưới từng trường tương ứng.

---

## 3. Quy tắc tính chỉ số nhân vật & Dữ liệu mẫu kiểm chứng (AC-Web3)

Quy tắc tính thuần túy (deterministic) nằm tại `src/domain/statsEngine.ts`, dùng chung cho cả Web và Android APK:

- `STR = clamp(round(10 + min(pushupsReps, 100) * 0.6 + min(squatsReps, 120) * 0.25), 10, 100)`
- `VIT = clamp(round(10 + min(plankSeconds, 300) * 0.2 + min(squatsReps, 120) * 0.25), 10, 100)`
- `END = clamp(round(10 + min(runDistanceKm, 15) * 6), 10, 100)`
- `speedKmh = (runDistanceKm > 0 && runDurationMinutes > 0) ? round2(runDistanceKm / (runDurationMinutes / 60)) : 0`
- `AGI = speedKmh > 0 ? clamp(round(10 + min(speedKmh, 18) * 5), 10, 100) : 10`
- `Tổng lực chiến (powerScore) = STR + VIT + END + AGI` (40–400)
- `Cấp khởi đầu (level) = 1`
- **Mốc hạng (Rank):**
  - `< 110`: **E** (*Tân Binh Khởi Thức*)
  - `110–164`: **D** (*Chiến Binh Sơ Cấp*)
  - `165–224`: **C** (*Kỵ Sĩ Thép*)
  - `225–284`: **B** (*Tinh Anh Bóng Đêm*)
  - `285–339`: **A** (*Chúa Tể Đấu Trường*)
  - `>= 340`: **S** (*Bậc Thầy Thức Tỉnh*)

### Cặp dữ liệu hợp lệ mẫu cho QA kiểm chứng

| Trường | Mẫu A (Không dụng cụ) | Mẫu B (Nâng cấp) | Thay đổi kỳ vọng (B − A) |
| --- | --- | --- | --- |
| Tên Thợ Săn | `Minh Khôi` | `Minh Khôi` | — |
| Mục tiêu | `Tăng sức mạnh` | `Toàn diện` | — |
| Nhóm cơ | `Ngực`, `Bụng & Core` | `Ngực`, `Lưng`, `Chân`, `Bụng & Core` | — |
| Dụng cụ | `Không có dụng cụ (Bodyweight)` | `Tạ đơn (Dumbbells)`, `Xà đơn (Pull-up bar)` | — |
| Hít đất (`lần`) | `20` | `50` | `+30 lần` |
| Squat (`lần`) | `30` | `60` | `+30 lần` |
| Plank (`giây`) | `60` | `120` | `+60 giây` |
| Quãng đường chạy (`km`) | `2` | `5` | `+3 km` |
| Thời gian chạy (`phút`) | `15` (8 km/h) | `25` (12 km/h) | `+4 km/h` |
| **STR kỳ vọng** | **`30`** | **`55`** | **`+25`** |
| **VIT kỳ vọng** | **`30`** | **`49`** | **`+19`** |
| **END kỳ vọng** | **`22`** | **`40`** | **`+18`** |
| **AGI kỳ vọng** | **`50`** | **`70`** | **`+20`** |
| **Tổng lực chiến** | **`132`** | **`214`** | **`+82`** |
| **Hạng kỳ vọng** | **Hạng `D`** (*Chiến Binh Sơ Cấp*) | **Hạng `C`** (*Kỵ Sĩ Thép*) | **`D -> C`** |

- Nhập **Mẫu A** hai lần liên tiếp luôn trả về chính xác `STR=30, VIT=30, END=22, AGI=50, powerScore=132, Rank=D`.
- Đổi từ **Mẫu A** sang **Mẫu B** tăng đúng từng chỉ số theo bảng trên.

---

## 4. Lưu trữ cục bộ & Khôi phục sau khi tải lại (AC-Web4)

- Dữ liệu được lưu vào `window.localStorage` với khóa phiên bản **`workout_leveling_phase1_v1`** thông qua `src/storage/profileStorage.ts`.
- Khi tải lại trang (`F5`) hoặc đóng tab/trình duyệt rồi mở lại đúng URL trong cùng hồ sơ trình duyệt, ứng dụng tự nạp lại hồ sơ, kết quả kiểm tra đầu vào và tính/hiển thị lại đúng bảng chỉ số nhân vật đã lưu.

---

## 5. Chuẩn bị đóng gói Android APK (AC-APK-Prep & AC-APK)

### Cấu hình đích Android trong repo
- **File cấu hình đóng gói:** `capacitor.config.ts` (`appId: "com.workoutleveling.app"`, `appName: "Workout Leveling"`, `webDir: "dist"`, `server.androidScheme: "https"`).
- **Thư mục đích Android Gradle:** `android/` (được sinh từ `@capacitor/android` v7, gồm `android/app/build.gradle`, `android/gradlew`, `AndroidManifest.xml`).

### Cách bản Android dùng chung quy tắc với Web
- Bản Android APK đóng gói trực tiếp bundle `dist/` của cùng mã nguồn TypeScript/React thông qua Capacitor WebView (`androidScheme: "https"`).
- Toàn bộ quy tắc kiểm tra hợp lệ (`src/domain/validation.ts`), công thức tính chỉ số (`src/domain/statsEngine.ts`), hằng số danh mục (`src/domain/constants.ts`) và lớp lưu trữ (`src/storage/profileStorage.ts`) được dùng chung 100% giữa Web và Android APK — không tách hai bản logic khác nhau.

### Yêu cầu môi trường để build & cài APK debug (đang chờ cho AC-APK)
1. **JDK 21 (bắt buộc cho cấu hình hiện tại)** — `android/app/capacitor.build.gradle` (dòng 5–6) và `@capacitor/android` v7 cấu hình `sourceCompatibility = JavaVersion.VERSION_21` và `targetCompatibility = JavaVersion.VERSION_21`; thiết lập biến `JAVA_HOME` trỏ tới JDK 21.
2. **Android SDK** (`compileSdkVersion = 35`, `targetSdkVersion = 35`, `minSdkVersion = 23` trong `android/variables.gradle` — gồm Android SDK Platform API 35, Build-Tools, Platform-Tools/`adb`), thiết lập `ANDROID_HOME` (hoặc `ANDROID_SDK_ROOT`).
3. **Thiết bị Android thật** (bật USB Debugging) hoặc **Android Emulator** (Android 6.0 / API 23 trở lên) đang chạy.

### Lệnh đồng bộ, build và cài APK debug
```bash
# 1. Build web và đồng bộ sang dự án Android (từ thư mục gốc repo)
bun run build
bunx cap sync android

# (Hoặc với npm trên Windows: npm run build && npx cap sync android)

# 2. Build APK debug (trong thư mục android/)
cd android
./gradlew assembleDebug
# (Trên Windows PowerShell/cmd: .\gradlew.bat assembleDebug)

# 3. Cài APK debug lên thiết bị / emulator qua adb (đang đứng trong android/)
adb install -r app/build/outputs/apk/debug/app-debug.apk
# (Nếu chạy từ thư mục gốc repo: adb install -r android/app/build/outputs/apk/debug/app-debug.apk)
```
- **Đường dẫn APK đầu ra:** `android/app/build/outputs/apk/debug/app-debug.apk`
- **Trạng thái AC-APK hiện tại:** Chờ bổ sung JDK, Android SDK và thiết bị/emulator.
