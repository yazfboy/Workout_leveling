# Workout Leveling

## Mục tiêu & Phạm vi

- Tạo và tùy chỉnh bài tập, buổi tập và lịch theo mục tiêu, nhóm cơ, thời gian và dụng cụ. Người dùng có thể lập lịch thủ công hoặc lấy gợi ý từ AI và nguồn web có trích dẫn, rồi sửa trước khi lưu.
- Làm bài kiểm tra đầu vào để nhận chỉ số nhân vật. Đến ngày tập, lịch tạo quest. Người dùng tự nhập số lần, thời gian hoặc quãng đường thực tế để hoàn thành quest hoặc đấu boss. Quest và boss có tỉ lệ rơi đồ. Trang bị thay đổi chỉ số và có thể kích hoạt nội tại.
- Ngoài phạm vi bản đầu gồm tự động đếm, đo hay xác minh kết quả qua GPS, camera, cảm biến hoặc thiết bị đeo.

## Ràng buộc cấp cao

- Bàn giao web và APK Android cài được, với cùng quy tắc lịch tập và tiến trình nhân vật. Dùng phong cách giao diện hệ thống và thăng cấp lấy cảm hứng từ Solo Leveling, với tên, boss và hình ảnh nguyên gốc.
- Từ cuối Phase 4 trở đi, Manager điều phối trực tiếp bằng Antigravity Native (Antigravity App + `/goal` + subagents) thay cho Codex/`multiagents`, giữ nguyên quy tắc tách vai kiểm soát chất lượng: Reviewer rà soát thiết kế/mã nguồn, Coder phụ trách toàn bộ thay đổi mã nguồn (áp dụng `ui-ux-pro-max` cho giao diện và `motion-framer` khi có chuyển động phù hợp), QA chạy build, test tự động, kiểm thử trình duyệt và kiểm thử APK trên thiết bị/emulator. Chuyển phase sau khi QA xác nhận tiêu chí nghiệm thu và `STATUS.md` đã cập nhật.

## Bản đồ các Phase

| Phase | Phụ thuộc | Demo khi kết thúc |
| --- | --- | --- |
| 1. Nền tảng và kiểm tra đầu vào | — | Mở web và cài APK debug. Nhập mục tiêu, nhóm cơ, dụng cụ và kết quả kiểm tra đầu vào. Xem chỉ số nhân vật và mở lại dữ liệu đã lưu. |
| 2. Lịch tập và quest | 1 | Tạo, sửa, dời buổi tập. Mở quest đúng ngày, nhập kết quả thủ công và nhận XP. Gửi lại cùng kết quả chỉ tính thưởng một lần. |
| 3. Boss, vật phẩm và trang bị | 2 | Nhập kết quả thử thách để phân thắng thua. Nhận vật phẩm nếu rơi, xem kho đồ, trang bị hoặc tháo đồ và thấy chỉ số, nội tại cập nhật. |
| 4. Gợi ý từ AI và nguồn web | 2, 3 | Nhận gợi ý bài tập và lịch theo hồ sơ, mở nguồn tham khảo khi có tra cứu web, sửa bản nháp rồi lưu vào lịch. Khi dịch vụ lỗi, vẫn tạo lịch thủ công được. |
| 5. Nghiệm thu và bàn giao | 1–4 | QA chạy luồng từ kiểm tra đầu vào đến nhận và trang bị đồ trên web và APK. Bàn giao bản web, APK bản phát hành và hướng dẫn cấu hình, build, cài đặt. |
