# Đối soát tiến độ và bàn giao bản deploy cuối — 19/12/2026

Nguồn đối soát: main `1dc475b`, thay đổi FE-06 tại `cdd6203`, bảng tiến độ, nhật ký vai trò và minh chứng đã lưu. Lượt đồng bộ này **không chạy lại test, không gọi API/AWS và không deploy**. Huy tự tạo/merge PR, sau đó deploy. **Cập nhật sau đó:** PR #25 đã merge tại `a14ad09`; FE-05/06 và bản sửa IMG-05 đã được chốt theo merge. Phần xác nhận deployment cuối vẫn tách riêng.

## Trạng thái hiện tại

| Nhóm | Kết luận và phần còn lại |
|---|---|
| BE-01 | Đã hoàn thành phần hợp đồng và merge. |
| BE-02–05 | Mã đã merge và có nghiệm thu dev với backend/AWS thật. Giữ Chờ kiểm tra cho việc chốt admin trên bản Render cuối; không còn ghi chưa có môi trường hay chỉ dùng AWS mock. |
| BE-06 | Hoàn thành, PR #24 đã merge tại `1dc475b` (triển khai `cd8c255`), có minh chứng API trước/sau recovery từ FE-06. |
| AWS-01 | Hạ tầng/IAM local đã có bằng chứng; Huy xác nhận credential/upload Render hoạt động và đọc ảnh Render 200 đã được lưu. Chờ đối chiếu danh tính/policy Render và chốt revision cuối; HTTP 200 không chứng minh quyền tối thiểu. |
| AWS-02–07 | Đã có minh chứng tương ứng; AWS-07 nghiệm thu timeout/retry/SQS/recovery trên dev riêng. Tài nguyên test tạm đã dọn. |
| IMG-01–04 | Đã có mã và minh chứng; IMG-04 có 10 kết quả đo và log T05 từ AWS-07. Thời gian xử lý local không phải thời gian upload → READY trên AWS. |
| IMG-05 | Tài liệu gốc đã merge PR #21 tại `5ed739c`; bản sửa mô tả event trùng và demo v1.4 đã merge PR #25 tại `a14ad09`. |
| IMG-06 | Hoàn thành mã và nghiệm thu dev; PR #22 đã merge tại `75bfb7b`. Không mặc định đã deploy source này lên processor demo đang dùng. |
| FE-01, FE-03–04 | Có nghiệm thu tương ứng. FE-03/04 dùng cả browser dev/AWS thật và bằng chứng chỉ đọc Render. |
| FE-02 | Mã đã merge và form dev đã đạt. Giữ Chờ kiểm tra phần chốt admin Render cuối. |
| FE-05–06 | Nội dung/mã đã hoàn thiện và có nghiệm thu dev; đã merge PR #25 tại `a14ad09`. FE-05 bỏ yêu cầu quay clip, vẫn giữ demo 6 phút; chưa mặc định đã deploy bản mới. |

Không đổi người phụ trách, mã task hoặc giờ công. Không tự chuyển tất cả sang Hoàn thành chỉ vì đã push. Các mục chưa có minh chứng môi trường cuối vẫn ghi Chờ kiểm tra cùng phần thiếu cụ thể.

## Minh chứng hiện có được tái sử dụng

- [AWS-07](../aws/aws-06-07/ket-qua-aws07.json): timeout thật, native retry, SQS invocation record, phục hồi cùng jobId về READY với attempt mới và đúng hai ảnh, event READY lặp an toàn.
- [FE-04/06](../../reports/frontend/fe04-fe06-acceptance-2026-12-19.json): 26 kiểm tra browser toàn luồng dev, CUSTOMER kiểm tra riêng, 7 kiểm tra chỉ đọc Render; 96 test frontend và Maven 342 test, 0 failure/error, 4 bỏ qua Docker. Đây là kết quả trước lượt đồng bộ, không phải test vừa chạy lại.
- [BE local](../../reports/backend/aws-local-manual-check-2026-12-18.md): POST 202, GET/preview, idempotency và Apply/public theo minh chứng trước đó.
- [IMG-04](../../reports/image/img04-measurement-results.json): số liệu 10 ảnh. Log CloudWatch T05 được đối soát từ snapshot AWS-07 đã lưu, không gọi cloud lại.

## Việc Huy thực hiện sau khi merge PR

1. **Render:** deploy commit main sau khi PR `task/fe-06-recovery-ui` đã merge; ghi commit và thời điểm deploy. Bản đó phải có BE-06, FE-06 và bản sửa AWS HTTP client. Giữ Supabase cũ cùng cấu hình AWS qua secret Render; không đưa secret vào Git hoặc chat.
2. **Lambda:** deploy gói IMG-06 từ source main, handler thật `lambda_handler.lambda_handler`, Python 3.12/x86_64 theo AWS-02. **Redeploy Render không cập nhật Lambda.** Không deploy `aws07_fixture` hoặc fixture gây lỗi/timeout, không dùng tên bucket/table đã bị dọn của bài test.
3. Giữ đúng bucket input/output, bảng job, execution role và S3 trigger đã bàn giao; giữ On-failure → SQS Standard, quyền SendMessage đúng queue, retry/age của processor. Không áp cấu hình retry rút ngắn của fixture dev lên processor.
4. Ghi phiên bản code Lambda và revision Render trong nhật ký. Chỉ cập nhật phần deploy khi có xác nhận thực tế. Các ca admin trên Render chưa có biên bản ở lượt này; không lấy ảnh public 200 hoặc nghiệm thu H2 để tự kết luận phần đó đạt.
5. Đối chiếu danh tính AWS dùng trên Render với policy ứng dụng đã bàn giao, không cần gửi giá trị access key lên chat. Giữ AWS Free Plan; gặp yêu cầu nâng gói thì ghi Bị chặn và dừng nâng gói.
6. FE-05, FE-06 và bản chỉnh IMG-05 đã được chốt Hoàn thành theo PR #25 đã merge. Chốt biên bản Render theo minh chứng thực có, không yêu cầu chạy lại toàn bộ suite trong lượt đồng bộ hiện tại.

## Tài liệu bảo vệ

- [Kế hoạch v1.4](../planning/Ke-hoach-cuoi-ky-AWS-UTEGear-v1.4.docx), [demo chung 6 phút](../frontend/aws-image-demo-and-handoff.md), [phần IMG](../../reports/image/img05-handover-and-demo.md).
- Ba ca: hợp lệ, sự kiện lặp, lỗi thực thi và chạy lại. Chuẩn bị trước bản ghi lỗi dev sau retry; không rút ngắn bước chờ lượt cũ kết thúc khi trình diễn. Không cần quay clip.
- Word đã bỏ ba đoạn yêu cầu clip/video và giữ các phần khác. Cần người dùng xem bố cục trực tiếp vì chưa có bản render được kiểm tra trong môi trường hiện tại.

Nhật ký giữ các ghi nhận cũ theo ngày; đoạn **đối soát hiện tại 19/12/2026** là trạng thái mới nhất cho task tương ứng. Phạm vi này không bao gồm tự merge hoặc tự deploy thay Huy.
