# Báo cáo

Nhật ký hiện hành được chia theo vai trò đồ án AWS. Ghi nhận môn Lập trình Web được lưu riêng, không xóa lịch sử.

- [Backend — Sơn](backend/progress-log.md).
- [AWS — Huy](aws/progress-log.md).
- [Xử lý ảnh — Minh](image/progress-log.md).
- [Frontend — Hương](frontend/progress-log.md).
- [Tiến độ chung](../docs/planning/Tien-do-AWS-UTEGear.md), [bàn giao deploy](../docs/release/release-handoff-2026-12-19.md).
- [Biên bản đối soát cũ](reviews) và [nhật ký môn Web](archive/web-course).

`crawler/`, `testing/` và `final/` giữ tài liệu theo mảng tương ứng. Minh chứng hạ tầng nằm trong [docs/aws](../docs/aws/README.md).

## Nhật ký bắt buộc

- Backend cập nhật `backend/progress-log.md`.
- Frontend cập nhật `frontend/progress-log.md`.
- Người phụ trách cập nhật cùng một mục Task ID khi task chuyển trạng thái.
- `IN PROGRESS`: đã bắt đầu làm.
- `IN REVIEW`: đã mở Pull Request và đang chờ review hoặc CI.
- `BLOCKED`: chưa thể tiếp tục; phải ghi rõ đang thiếu gì và cần ai hoặc task nào xử lý.
- `DONE`: phạm vi task đã hoàn tất, kiểm thử đã pass và Pull Request đã được duyệt.

Mỗi mục phải ghi Task ID, branch, Pull Request, việc đã làm, kết quả kiểm thử, vướng mắc hoặc
phần còn thiếu, bước tiếp theo và ngày cập nhật. Nếu chưa có vướng mắc, ghi `Không có`.

Nhật ký là nguồn báo cáo duy nhất của task. Mô tả Pull Request chỉ ghi Task ID và đường dẫn đến mục
nhật ký; không tạo checklist riêng và không chép lại nội dung kiểm thử, migration hoặc cấu hình.

Người thực hiện cập nhật `DONE` trong commit cuối của chính branch task, ngay trước khi merge.
Nhờ vậy, `main` chỉ nhận trạng thái `DONE` cùng lúc với mã nguồn của task.

Không commit artifact build, application log, log debug, credential, dữ liệu crawler thô hoặc
file nhị phân lớn không cần thiết.
