# Hướng dẫn chạy, kiểm thử & bàn giao Phase 2 Web — Workout Leveling

Tài liệu này phục vụ kiểm thử độc lập của QA cho **AC-Web2.1 – AC-Web2.4** và **AC-Reg** (chỉ chốt PASS Web Phase 2, không chốt APK). Toàn bộ cấu hình Capacitor (`capacitor.config.ts`) và mã Android (`android/`) được giữ nguyên.

---

## 1. Môi trường & Lệnh chạy / test / build

Stack giữ nguyên từ Phase 1: **React 19 + TypeScript (strict) + Vite 7 + Tailwind CSS v4 + Framer Motion + Vitest**.

### WSL (bash) với Bun *(đã tự kiểm chứng)*
```bash
bun install
bun run test
bun run typecheck
bun run build
bun run preview
```
- **URL bản production preview (khuyến nghị cho QA):** `http://127.0.0.1:4173`
- **URL dev server (tùy chọn, `bun run dev`):** `http://127.0.0.1:5173`

### Windows (PowerShell / cmd) với Node.js + npm
```powershell
npm install
npm run test
npm run typecheck
npm run build
npm run preview
```
- **Biến môi trường:** Không cần `.env`.

---

## 2. Cấu trúc lưu trữ & Tách biệt Phase 1 (AC-Reg)

- **Khóa Phase 1 (giữ nguyên 100%):** `workout_leveling_phase1_v1` (`src/storage/profileStorage.ts`).
- **Khóa Phase 2 (tách riêng):** `workout_leveling_phase2_v1` (`src/storage/phase2Storage.ts`) lưu:
  - `sessions`: danh sách buổi tập (`id` bất biến, `title`, `scheduledDate` dạng `YYYY-MM-DD`, `exercises`, `status: 'planned' | 'completed'`, `completion`).
  - `xpLedger`: sổ cái XP định danh duy nhất theo `sessionId`.
  - `totalXp`: luôn được đối chiếu lại bằng tổng `xpAwarded` trong `xpLedger`.
- **Đảm bảo hồi quy:**
  - Hoàn thành quest chỉ ghi vào `workout_leveling_phase2_v1`, **không bao giờ ghi đè** `workout_leveling_phase1_v1`.
  - Chỉnh sửa hoặc tính lại chỉ số hồ sơ Phase 1 chỉ ghi vào `workout_leveling_phase1_v1`, **không làm mất** lịch tập, kết quả quest hay XP.

---

## 3. Quy tắc tính XP & Dữ liệu mẫu kiểm chứng (AC-Web2.3)

Công thức thuần túy (deterministic) nằm tại `src/domain/workoutEngine.ts` (`XP_RULES` trong `src/domain/phase2Constants.ts`):

- **XP nền hoàn thành Quest:** `baseXp = 50 XP` / buổi.
- **XP từng bài tập** (theo tỉ lệ `ratio = actualValue / targetValue`, yêu cầu `actualValue > 0` và sau làm tròn 2 chữ số `>= 0.01`):
  - `ratio >= 1.0` (đạt hoặc vượt chỉ tiêu): **`+30 XP`**
  - `0.5 <= ratio < 1.0` (đạt từ 50% đến dưới 100%): **`+15 XP`**
  - `0 < ratio < 0.5` (dưới 50% chỉ tiêu): **`+5 XP`**
- **Thưởng hoàn hảo (`fullCompletionBonus`):** **`+20 XP`** nếu **tất cả** bài tập trong buổi đều đạt `actualValue >= targetValue`, ngược lại **`0 XP`**.
- **Tổng XP buổi:** `totalXp = 50 + sum(exerciseXp) + fullCompletionBonus`.
- **Cấp độ hiển thị:** `LV = 1 + floor(Tổng XP / 200)` (mỗi 200 XP lên 1 cấp).
- **Chống thưởng trùng (Idempotency):**
  - Mỗi `sessionId` chỉ có tối đa 1 bản ghi trong `xpLedger`.
  - `completeQuestInStorage()` luôn **đọc lại trạng thái mới nhất từ `localStorage` trước khi ghi** (read-before-write) kết hợp khóa chống double-click và sự kiện `storage` giữa các tab. Nhờ vậy gửi lặp, nhấp nhanh, tải lại trang hoặc bấm hoàn thành từ tab đã cũ đều giữ đúng 1 lần thưởng và 1 bản ghi hoàn thành.

### Dữ liệu mẫu kiểm chứng XP cho QA

| Bộ thử | Tên buổi | Ngày | Bài tập & Chỉ tiêu | Kết quả thực tế nhập tay | XP kỳ vọng | Tổng XP cộng dồn |
| --- | --- | --- | --- | --- | --- | --- |
| **Mẫu Q1 (Đạt đủ)** | `Quest Đẩy & Core` | Hôm nay | 1. `Hít đất` — `30 lần`<br>2. `Plank` — `60 giây` | 1. `30`<br>2. `75` | `50 + 30 + 30 + 20` = **`130 XP`** | **`130 XP`** (LV.1) |
| **Mẫu Q2 (Bán phần)** | `Quest Sức Bền` | Hôm nay | 1. `Hít đất` — `30 lần`<br>2. `Chạy bộ` — `2 km` | 1. `20` (67%)<br>2. `2` (100%) | `50 + 15 + 30 + 0` = **`95 XP`** | **`225 XP`** (LV.2, `25/200`) |

---

## 4. Cách dựng trạng thái đúng ngày & Kiểm thử ca 00:30 UTC+7 (AC-Web2.2)

- Ứng dụng luôn lấy ngày địa phương bằng `formatLocalDateKey(new Date())` (`getFullYear / getMonth / getDate`), **không dùng** `toISOString().slice(0, 10)`.
- **Dựng 3 trạng thái ngày trong giao diện:**
  1. Vào tab **Lịch tập**, tạo buổi với ngày **Hôm nay**, buổi với ngày **Ngày mai** (tương lai), và buổi với ngày **Hôm qua** (quá hạn).
  2. Kiểm tra nhãn phân biệt: `Hôm nay · Quest sẵn sàng`, `Tương lai · Đã lên lịch`, `Đã qua · Quá hạn chưa hoàn thành`.
  3. Mở tab **Quest hôm nay**: chỉ buổi hôm nay xuất hiện để nhập kết quả. Buổi quá hạn hiển thị ở khu vực **Buổi quá hạn chưa hoàn thành** với nút **Dời về hôm nay**.
  4. Bấm **Dời về hôm nay** trên buổi quá hạn → buổi chuyển sang hôm nay (giữ nguyên mã buổi) và xuất hiện **đúng 1 lần** trong danh sách Quest hôm nay.
- **Kiểm thử ca 00:30 theo múi giờ UTC+7 (khi ngày UTC vẫn là hôm trước):**
  - **Unit test tự động:** Trong `src/domain/__tests__/phase2.test.ts`, test xác minh thời điểm `2026-12-10T17:30:00.000Z` (= `00:30` ngày `2026-12-11` tại `Asia/Ho_Chi_Minh`, trong khi UTC là `2026-12-10`) trả về `localVnDateKey = '2026-12-11'` và phân loại `2026-12-10 = past`, `2026-12-11 = today`, `2026-12-12 = upcoming`.
  - **Trên trình duyệt (Chromium / Playwright):** Mở trang với timezone `Asia/Ho_Chi_Minh` và đồng hồ giả lập `2026-12-10T17:30:00.000Z` (tức `2026-12-11 00:30:00+07:00`). Kiểm tra nhãn `Ngày địa phương hiện tại` hiển thị **`11/12/2026`** (không phải `10/12/2026`), và buổi có `scheduledDate = '2026-12-11'` mở đúng trong **Quest hôm nay**.
- **Kiểm thử tab đã cũ (Stale Tab — AC-Web2.3):**
  1. Tạo 1 quest cho hôm nay. Mở cùng URL ở **Tab A** và **Tab B** (cả hai đều mở tab **Quest hôm nay**).
  2. Ở **Tab A**, nhập kết quả hợp lệ và bấm **Hoàn thành Quest & Nhận XP** → nhận XP lần 1.
  3. Ngay cả khi **Tab B** chưa reload (hoặc bỏ qua sự kiện `storage`), bấm hoàn thành lại cho cùng buổi → hệ thống đọc `localStorage` mới nhất, từ chối cộng trùng, giữ nguyên đúng 1 lần thưởng và đồng bộ lại UI.

---

## 5. Các file mã nguồn Phase 2 vừa thêm / cập nhật

- `src/domain/dateUtils.ts` — Xử lý ngày địa phương, phân loại `past / today / upcoming`, kiểm tra hợp lệ lịch và múi giờ.
- `src/domain/phase2Types.ts` — Kiểu dữ liệu strict cho buổi tập, bài tập, quest, sổ cái XP.
- `src/domain/phase2Constants.ts` — Danh mục đơn vị (`lần`, `giây`, `phút`, `km`, `m`, `hiệp`) và hằng số XP.
- `src/domain/workoutEngine.ts` — Kiểm tra hợp lệ đầu vào (bao gồm chặn số thập phân làm tròn về 0 như `0.001 km`), công thức XP thuần túy và chuyển trạng thái bất biến.
- `src/storage/phase2Storage.ts` — Lưu trữ tách biệt `workout_leveling_phase2_v1` với cơ chế đọc-trước-khi-ghi chống trùng thưởng.
- `src/components/SystemHeader.tsx`, `src/components/ScheduleManager.tsx`, `src/components/TodayQuestsView.tsx`, `src/App.tsx` — Giao diện điều hướng 3 tab, quản lý lịch tập, quest hôm nay, đồng bộ đa tab và giữ nguyên luồng Phase 1.
- `src/domain/__tests__/phase2.test.ts` — Bộ unit test & regression test cho AC-Web2.1–2.3 và AC-Reg.

---

## 6. Kết quả tự kiểm thử của Coder

- **Unit test (`bun run test`):** 21/21 PASS (`src/domain/__tests__/phase1.test.ts`: 10/10, `src/domain/__tests__/phase2.test.ts`: 11/11 — gồm ca biên `00:30` UTC+7, ca dời ngày sau nửa đêm UTC+7, chặn số thập phân nhỏ như `0.001 km`, xử lý lỗi `storage.setItem` giữ nguyên snapshot cũ & không cộng XP giả, chống thưởng trùng tab cũ / gửi lặp, và tách biệt lưu trữ `workout_leveling_phase1_v1` vs `workout_leveling_phase2_v1`).
- **Typecheck (`bun run typecheck`):** PASS (`tsc --noEmit`, 0 lỗi).
- **Production build (`bun run build`):** PASS (`dist/` sẵn sàng cho Web & Capacitor WebView; đã gỡ `AnimatePresence mode="wait"` ở `src/App.tsx` để chuyển tab nhanh và chuyển chế độ chỉnh sửa hồ sơ Phase 1 luôn đồng bộ tức thì kể cả khi bật reduced-motion).
- **Preview server (`bun run preview`):** Chạy tại `http://127.0.0.1:4173` (đã xác minh HTTP `200` trả về bundle production mới nhất).
- **Ranh giới giữ nguyên:** Không chỉnh `STATUS.md`, `capacitor.config.ts`, `android/`, không sửa mã lõi Phase 1, không tạo commit/tag.
