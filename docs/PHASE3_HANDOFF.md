# Hướng dẫn chạy, kiểm thử & bàn giao Phase 3 Web — Workout Leveling

Tài liệu này phục vụ rà soát và kiểm thử độc lập cho **AC3.1 – AC3.4** và **AC-Reg** (chốt `PASS Web Phase 3`, không phụ thuộc build/cài APK). Toàn bộ cấu hình Capacitor (`capacitor.config.ts`), thư mục `android/`, `PLAN.md`, `STATUS.md`, `scripts/agy-by-role.sh` và khóa lưu trữ Phase 1–2 được giữ nguyên.

---

## 1. Môi trường & Lệnh chạy / test / build

Stack giữ nguyên: **React 19 + TypeScript (strict) + Vite 7 + Tailwind CSS v4 + Framer Motion + Vitest**.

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
- **Biến môi trường:** Không cần `.env`.

### Windows (PowerShell / cmd) với Node.js + npm
```powershell
npm install
npm run test
npm run typecheck
npm run build
npm run preview
```

---

## 2. Cấu trúc lưu trữ tách biệt & Chống trùng / Rollback

- **Phase 1 (bất biến):** `workout_leveling_phase1_v1` (`src/storage/profileStorage.ts`) — chỉ số gốc `STR/VIT/END/AGI` và `powerScore` không bao giờ bị ghi đè bởi Phase 3.
- **Phase 2 (tách riêng):** `workout_leveling_phase2_v1` (`src/storage/phase2Storage.ts`) — lịch tập, quest và sổ cái XP. Các buổi đã hoàn thành sẵn trong Phase 2 **không bao giờ bị phát đồ hồi tố**.
- **Phase 3 (tách riêng):** `workout_leveling_phase3_v1` (`src/storage/phase3Storage.ts`) lưu:
  - `bossHistory`: danh sách lượt thử boss định danh duy nhất theo `attemptId`.
  - `inventory`: kho đồ theo từng `instanceId` riêng biệt (`itemId`, `sourceKey`, `sourceLabel`, `acquiredAt`).
  - `equipped`: 3 ô trang bị `{ weapon, armor, accessory }` trỏ tới `instanceId` hợp lệ.
  - `lootLedger`: sổ cái xét rơi đồ định danh duy nhất theo `sourceKey` (`quest:<sessionId>` hoặc `boss:<attemptId>`).
  - `activeRngSeed`: chuỗi seed kiểm chứng RNG tùy chọn (mặc định rỗng = ngẫu nhiên chuẩn).
- **Read-before-write & Rollback:** Mọi thao tác ghi Phase 3 (`recordBossAttemptInStorage`, `evaluateQuestLootInStorage`, `equipItemInStorage`, `unequipSlotInStorage`, `setActiveRngSeedInStorage`) đều đọc lại snapshot mới nhất từ `localStorage` trước khi ghi và **rollback về snapshot cũ** khi gặp lỗi ghi (`QuotaExceededError`), không báo thành công hay nhận vật phẩm giả.
- **Khôi phục xét loot khi lỗi ghi chọn lọc (Selective Storage Failure):** Khi hoàn thành quest mới ở Phase 3+, cờ tùy chọn `lootEligible: true` được lưu **nguyên tử trong cùng lần ghi** bản ghi hoàn thành & XP ở `workout_leveling_phase2_v1` (bản ghi Phase 2 cũ không có cờ này). Nếu ngay sau đó việc ghi `workout_leveling_phase3_v1` gặp lỗi `QuotaExceededError`, tiến độ & XP vẫn an toàn và không tạo đồ giả; khi tải lại trang hoặc bấm nút **Thử xét lại rơi đồ** lúc bộ nhớ sẵn sàng, hệ thống tự đối chiếu các buổi có `lootEligible: true` chưa có trong `lootLedger` để xét loot **đúng 1 lần** (`quest:<sessionId>`) mà tuyệt đối không phát đồ hồi tố cho lịch sử Phase 2 cũ.

---

## 3. Bảng quy tắc Boss, Rơi vật phẩm, Trang bị & Nội tại

### 3.1. Danh sách Boss nguyên gốc (`src/domain/phase3Constants.ts`)

| Mã Boss | Tên & Danh hiệu | Bài tập & Mục tiêu thắng | Đơn vị & Kiểu | Tỉ lệ rơi khi thắng | Nhóm vật phẩm rơi (`dropPool`) |
| --- | --- | --- | --- | --- | --- |
| `boss_iron_warden` | **Kaelen — Vệ Binh Thiết Giáp** (Hạng D) | Hít đất chuẩn form `≥ 40` | `lần` (số nguyên dương) | **70%** | `Song Đao Thiết Ảnh`, `Giáp Lưới Hắc Thiết`, `Đại Kiếm Lõi Thép` |
| `boss_sandstorm_sentinel` | **Voryn — Hộ Vệ Bão Cát** (Hạng C) | Plank giữ thân thẳng `≥ 90` | `giây` (số nguyên dương) | **75%** | `Giáp Lưới Hắc Thiết`, `Chiến Giáp Vệ Thần`, `Nhẫn Mạch Nhịp Tim` |
| `boss_shadow_zephyr` | **Zephyra — Bóng Ma Hắc Phong** (Hạng B) | Chạy bền liên tục `≥ 3.5` | `km` (thập phân `≥ 0.01`, làm tròn 2 chữ số) | **80%** | `Nhẫn Mạch Nhịp Tim`, `Bùa Hộ Mệnh Cuồng Phong`, `Đại Kiếm Lõi Thép` |

- **Phân thắng / thua:** Kết quả hợp lệ `< targetValue` → **Thua** (lưu lịch sử, **không xét loot**); `>= targetValue` → **Thắng** (lưu lịch sử, xét loot **đúng 1 lần** theo `boss:<attemptId>`).
- **Chặn dữ liệu sai:** Thiếu, `<= 0`, số âm, số thập phân cho `lần`/`giây` (vd `40.5`), hoặc số nhỏ làm tròn về 0 (vd `0.001 km`) đều bị chặn kèm thông báo tại trường tương ứng.
- **Quy tắc thử lại & chống trùng:** Mỗi lượt thử có mã `att_<bossId>_<số_thứ_tự>` hiển thị trực tiếp trên thẻ Boss. Sau khi nộp, bấm **Thử lại (lượt mới)** để cấp `attemptId` mới. Gửi lặp, nhấp nhanh hoặc bấm nộp lại cùng `attemptId` từ tab cũ đều bị chặn (`already_recorded`).

### 3.2. Tỉ lệ rơi đồ từ Quest mới hoàn thành (Phase 3+)

- Chỉ kích hoạt khi `completeQuestInStorage()` trả `status === 'completed'` (bỏ qua `already_completed`, lỗi ghi bộ nhớ và lịch sử Phase 2 cũ).
- **Tỉ lệ rơi:** **45%** (hoàn thành thường) · **65%** (đạt `≥ 100%` mọi chỉ tiêu trong buổi).
- Định danh chống trùng: `quest:<sessionId>` trong `lootLedger`.

### 3.3. Danh mục Trang bị & Nội tại kiểm chứng số học

**Công thức chỉ số hiệu lực:**
- `Effective(stat) = Base_Phase1(stat) + EquipmentBonus(stat) + PassiveBonus(stat)` với `stat ∈ {STR, VIT, END, AGI}`.
- `EffectivePowerScore = Effective(STR) + Effective(VIT) + Effective(END) + Effective(AGI)`.
- Chỉ số gốc Phase 1 trong `workout_leveling_phase1_v1` **giữ nguyên không đổi**.

| Mã vật phẩm | Tên vật phẩm | Ô | Hiếm | Chỉ số cộng | Nội tại & Điều kiện kích hoạt | Tác động số học |
| --- | --- | --- | --- | --- | --- | --- |
| `item_twin_blades` | Song Đao Thiết Ảnh | Vũ khí | Hiếm | `+6 STR, +3 AGI` | **Nhịp Đột Kích:** Mặc cùng ≥ 1 món khác (`≥ 2` ô) | `+4 STR, +2 AGI` |
| `item_iron_greatsword` | Đại Kiếm Lõi Thép | Vũ khí | Sử thi | `+10 STR, +4 VIT` | **Ý Chí Bất Khuất:** `STR gốc ≥ 30` | `+5 STR` |
| `item_shadow_mesh` | Giáp Lưới Hắc Thiết | Giáp | Thường | `+5 VIT, +4 END` | *(Không có)* | `0` |
| `item_titan_plate` | Chiến Giáp Vệ Thần | Giáp | Sử thi | `+8 VIT, +6 END` | **Pháo Đài Bền Bỉ:** `VIT gốc ≥ 25` | `+6 VIT, +4 END` |
| `item_pulse_ring` | Nhẫn Mạch Nhịp Tim | Phụ kiện | Hiếm | `+5 END, +5 AGI` | **Xung Nhịp Bền Bỉ:** Luôn kích hoạt khi mặc | `+round(10% × END gốc)` vào `END` |
| `item_gale_amulet` | Bùa Hộ Mệnh Cuồng Phong | Phụ kiện | Sử thi | `+4 STR, +7 AGI` | **Cộng Hưởng Toàn Bộ:** Mặc đủ cả 3 ô | `+5 STR, +5 VIT, +5 END, +5 AGI` (`+20` Lực chiến) |

---

## 4. Cách tái lập Có rơi đồ vs Không rơi đồ cho QA (AC3.2)

Hệ thống dùng hàm PRNG thuần túy `computeDeterministicRoll(seed, "${sourceKind}:${ledgerIndex}")` (FNV-1a 32-bit + Mulberry32).

### Cách bật Seed trên Web Build
1. **Qua UI:** Vào tab **Đấu Boss** → mở mục **Tỉ lệ rơi đồ & Seed RNG kiểm chứng** → nhập seed → bấm **Áp dụng Seed**.
2. **Hoặc qua URL:** Mở trực tiếp `http://127.0.0.1:4173/?lootSeed=QA_DROP_2` hoặc `http://127.0.0.1:4173/?lootSeed=QA_NO_DROP_31`.

### Dữ liệu mẫu tái lập (với `lootLedger` đang rỗng, `ledgerIndex = 0`)

| Kịch bản | Seed | Nguồn kiểm thử | `dropRoll` kỳ vọng | Tỉ lệ ngưỡng | Kết quả kỳ vọng |
| --- | --- | --- | --- | --- | --- |
| **Có rơi đồ (Boss)** | `QA_DROP_2` | Thắng Boss `Kaelen` (`40` lần) | `0.1518` (`15.18%`) | `70%` | **CÓ RƠI ĐỒ** → nhận **Song Đao Thiết Ảnh** (`item_twin_blades`) |
| **Có rơi đồ (Quest)** | `QA_DROP_2` | Hoàn thành Quest hôm nay | `0.2295` (`22.95%`) | `45%` / `65%` | **CÓ RƠI ĐỒ** → nhận **Chiến Giáp Vệ Thần** (`item_titan_plate`) |
| **Không rơi đồ (Boss)** | `QA_NO_DROP_31` | Thắng bất kỳ Boss nào | `0.8868` (`88.68%`) | `70%–80%` | **KHÔNG RƠI ĐỒ** (ghi nhận thắng & 1 dòng `lootLedger` `dropped: false`) |
| **Không rơi đồ (Quest)** | `QA_NO_DROP_31` | Hoàn thành Quest hôm nay | `0.9363` (`93.63%`) | `45%` / `65%` | **KHÔNG RƠI ĐỒ** (vẫn nhận XP Phase 2 bình thường) |

### Ví dụ kiểm chứng số học Trang bị & Nội tại (AC3.3)
- Giả sử hồ sơ Phase 1 có đầu vào: `Hít đất = 40`, `Squat = 40`, `Plank = 90s`, `Chạy = 5 km / 30 phút`:
  - **Chỉ số gốc Phase 1 (bất biến):** `STR = 44, VIT = 38, END = 40, AGI = 60` → `powerScore = 182` (Hạng C).
- Trang bị **Song Đao Thiết Ảnh** (1/3 ô):
  - Nội tại `Nhịp Đột Kích` **chưa kích hoạt** (`1/2 món`).
  - Hiệu lực: `STR = 44 + 6 = 50`, `AGI = 60 + 3 = 63`, `powerScore = 191`.
- Trang bị thêm **Giáp Lưới Hắc Thiết** (2/3 ô):
  - Nội tại `Nhịp Đột Kích` **kích hoạt** (`+4 STR, +2 AGI`).
  - Hiệu lực: `STR = 44 + 6 + 4 = 54`, `VIT = 38 + 5 = 43`, `END = 40 + 4 = 44`, `AGI = 60 + 3 + 2 = 65` → `powerScore = 206`.
- Tháo **Giáp Lưới Hắc Thiết** → nội tại tự tắt; tháo nốt Vũ khí → chỉ số hiệu lực quay về đúng `182` (bằng chỉ số gốc).

---

## 5. Các file mã nguồn Phase 3 vừa thêm / cập nhật

- `src/domain/phase3Types.ts` — Kiểu dữ liệu strict cho Boss, Loot Ledger, Kho đồ, Trang bị, Nội tại, Chỉ số hiệu lực.
- `src/domain/phase3Constants.ts` — 3 Boss nguyên gốc, 6 trang bị (3 ô), 5 nội tại số học, hằng số tỉ lệ rơi.
- `src/domain/phase3Engine.ts` — PRNG tái lập (FNV-1a + Mulberry32), xử lý thắng/thua Boss, xét loot 1 lần, mặc/thay/tháo đồ và tính chỉ số hiệu lực.
- `src/storage/phase3Storage.ts` — Lưu trữ tách biệt `workout_leveling_phase3_v1`, read-before-write chống trùng & rollback khi `QuotaExceededError`.
- `src/components/Phase3Artwork.tsx` — Vector SVG nguyên gốc cho 3 Boss và 6 Trang bị.
- `src/components/BossArenaView.tsx` — Giao diện Đấu trường Boss, nhập kết quả, thử lại, lịch sử lượt thử, bảng tỉ lệ rơi & Seed RNG.
- `src/components/InventoryEquipmentView.tsx` — Giao diện Kho đồ, 3 ô trang bị, bảng trạng thái nội tại và phân rã chỉ số Gốc + Đồ + Nội tại = Hiệu lực.
- `src/components/SystemHeader.tsx`, `src/components/TodayQuestsView.tsx`, `src/components/CharacterStatusSheet.tsx`, `src/App.tsx`, `src/domain/workoutEngine.ts` — Tích hợp 5 tab responsive (390px / 1280px), xét loot cho Quest mới hoàn thành, hiển thị khối chỉ số hiệu lực tách biệt trên Hồ sơ và đồng bộ đa tab.
- `src/domain/__tests__/phase3.test.ts` — Bộ unit test & regression test cho AC3.1–AC3.3, AC-Reg và storage rollback.

---

## 6. Kết quả tự kiểm thử của Coder

- **Unit test (`bun run test`):** 28/28 PASS (`phase1.test.ts`: 10/10, `phase2.test.ts`: 11/11, `phase3.test.ts`: 7/7 — gồm selective storage-write failure/recovery và kiểm tra an toàn prototype-key).
- **Typecheck (`bun run typecheck`):** PASS (0 lỗi).
- **Production build (`bun run build`):** PASS (`dist/` sẵn sàng cho Web & Capacitor WebView, không dùng `AnimatePresence mode="wait"`).
- **Preview server (`bun run preview`):** Đã xác minh `http://127.0.0.1:4173` trả HTTP `200`.
- **Ranh giới giữ nguyên:** Không sửa `STATUS.md`, `PLAN.md`, `capacitor.config.ts`, `android/`, `scripts/agy-by-role.sh`, không tạo git commit.
