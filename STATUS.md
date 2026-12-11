# Trạng thái Workout Leveling

## Trạng thái các Phase

- Phase 1: Web đạt nghiệm thu. Reviewer đã duyệt đề bài và mã nguồn. Android chờ môi trường để nghiệm thu.
- Phase 2 Web: **PASS QA** cho lịch tập, quest và XP. Reviewer đã duyệt mã nguồn bản cuối. Web Phase 2 được triển khai độc lập trong khi Android Phase 1 chờ môi trường.
- Phase 3 Web: **PASS QA**, gồm boss, loot, kho và trang bị. Reviewer đã duyệt bản sửa cuối. QA xác minh phục hồi lượt xét loot sau lỗi ghi mà vẫn giữ XP và không thưởng trùng.
- Phase 4 Web: Đã hoàn tất sửa lỗi chọn 5–7 buổi để toàn bộ lịch gợi ý nằm gọn trong 1 tuần. Reviewer đã duyệt và 44/44 kiểm thử tự động đã PASS. Đang chờ QA xác nhận lại trên trình duyệt (luồng Wikimedia thật + sửa/hủy/lưu nháp + lịch 5–7 buổi) trước khi mở Phase 5.
- Phase 5 Android: Máy ảo Android 15 (emulator-5554) đã khởi động và adb đã nhận, sẵn sàng build và kiểm thử bản APK cuối ngay sau khi Phase 4 QA PASS.

## Stack & lệnh chạy

- Web dùng React, TypeScript, Vite, Tailwind CSS và Framer Motion. Capacitor đóng gói cùng bản web cho Android.
- Trên WSL với Bun: `bun install`, `bun run test`, `bun run build`, `bun run preview`. Hướng dẫn và dữ liệu thử ở `docs/PHASE1_HANDOFF.md`.
- Hướng dẫn chạy, mẫu lịch và kết quả XP kỳ vọng ở `docs/PHASE2_HANDOFF.md`.
- Script chọn model đã qua `bash -n` và kiểm thử với `agy` giả lập cho ba vai. Các cờ stream JSON và nối lại conversation được chuyển tiếp nguyên vẹn.
- Cấu hình MCP đã được nạp khi mở lại phiên. Ba agent đã kết nối lại.

## Bản đồ file và thư mục chính

- `PLAN.md` mô tả phạm vi và các phase.
- `src/` chứa giao diện, quy tắc hồ sơ và chỉ số, cùng lớp lưu trữ cục bộ.
- `src/domain/workoutEngine.ts` xử lý lịch, quest và XP. `src/storage/phase2Storage.ts` lưu tiến độ Phase 2 riêng với hồ sơ Phase 1.
- `capacitor.config.ts` và `android/` chứa cấu hình đóng gói và dự án Gradle Android.
- `scripts/agy-by-role.sh` chọn model khi mở phiên Antigravity.

## Quyết định kỹ thuật

- Tiếp tục session `workout-leveling`. Model mục tiêu của Reviewer, Coder và QA lần lượt là `gemini-4-neon-high`, `gemini-4-neon-medium` và `gemini-4-hydrogen-medium`.
- Đã đối chiếu ID model của các vai với transcript runtime. Coder Phase 2 dùng conversation mới và đã xác nhận `gemini-4-neon-medium`.
- Đã lưu mốc mã nguồn Phase 1 trước khi triển khai Phase 2. QA lưu riêng hồ sơ mẫu do web Phase 1 tạo để kiểm tra hồi quy.
- Quest được xác định theo ngày địa phương. Dời lịch giữ danh tính buổi tập. XP được tính từ các lượt hoàn thành theo buổi; dữ liệu Phase 1 và Phase 2 được lưu riêng.

## Kiểm thử và phần còn chờ

- **PASS Web (AC-Web1–4).** QA chạy build thành công, 10/10 unit test đạt. Chromium ở viewport 390 px và 1280 px dùng được luồng chính, không cuộn ngang và không có lỗi console hoặc lỗi trang.
- QA kiểm tra nhập thiếu hoặc sai, đối chiếu hai bộ số liệu với chỉ số kỳ vọng, và xác nhận dữ liệu tồn tại sau khi tải lại hoặc đóng rồi mở lại trình duyệt với cùng hồ sơ.
- **PASS Web Phase 2 (AC-Web2.1–2.4, AC-Reg).** QA chạy production build, 21/21 unit test đạt, typecheck không có lỗi. Kiểm thử Chromium tại 390 px và 1280 px đạt, gồm chuyển tab nhanh với chế độ giảm chuyển động.
- QA xác nhận dời lịch qua nửa đêm UTC+7 đúng ngày, gửi lặp từ tab cũ chỉ nhận XP một lần và lỗi ghi bộ nhớ không cộng XP. Mở và chỉnh được hồ sơ Phase 1 đã lưu, giữ nguyên lịch, kết quả quest và XP.
- **PASS Web Phase 3 (AC3.1–3.4, AC-Reg).** QA chạy build và 28/28 unit test. Chromium kiểm tra boss thắng/thua, có/không loot, mặc/thay/tháo đồ và nội tại ở 390 px và 1280 px. QA retest sau lỗi ghi chọn lọc: reload phục hồi đúng một lượt xét loot, XP giữ nguyên và lịch sử quest cũ không phát đồ hồi tố.
- **AC-APK-Prep đạt.** Đã kiểm tra `android/`, Gradle wrapper, cấu hình đóng gói và hướng dẫn tạo/cài APK debug trong tài liệu bàn giao.
- **Android build thử đã chạy.** QA cài riêng JDK Temurin 21, Android SDK Platform API 35, Build-Tools 35.0.0 và Gradle 8.11.1 tại `~/.cache/android-qa`. Bản snapshot tạo được `snapshot-build/android/app/build/outputs/apk/debug/app-debug.apk` trong thư mục này. `apksigner verify` đã đạt. Đây là bản debug thử trước Phase 3.
- **Môi trường chạy APK đã sẵn sàng.** Reviewer đã khởi động Windows Emulator `qa_api35` (Android 15, API 35, WHPX) và `adb.exe` nhận `emulator-5554`. QA đang thử bản snapshot; APK bản cuối sẽ build lại ở Phase 5.
- Repo đích `yazfboy/Workout_leveling` đã được kiểm tra. GitHub báo nhánh mặc định `main`, repo trống và kết nối có quyền push.
