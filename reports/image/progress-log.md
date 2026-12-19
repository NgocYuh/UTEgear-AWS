# Nhật ký xử lý ảnh AWS

## IMG-01 — Ảnh mẫu và kiểm tra đầu vào

- Ngày kiểm tra: 06/12/2026. Trạng thái: **Hoàn thành** theo tiêu chí kế hoạch v1.3: có ảnh ngang, dọc, nhỏ, hỏng và kiểm tra định dạng/kích thước.
- Bộ mẫu tổng hợp và lệnh tái tạo: [`img01/README.md`](../../img01/README.md), [`generate_samples.py`](../../img01/generate_samples.py). Có thêm PNG trong suốt, ảnh xoay EXIF và APNG để kiểm tra hợp đồng BE-01 v1.3.
- Bộ kiểm tra: [`input_validation.py`](../../img01/input_validation.py) kiểm tra byte ảnh thật, MIME nếu được cung cấp, 4 MiB, 25 triệu pixel, ảnh động và ảnh hỏng; trả ảnh đã chỉnh hướng EXIF cho IMG-02.
- Minh chứng: chạy `python img01/generate_samples.py` và `python -m unittest discover -s img01 -p 'test_*.py' -v`: **5/5 test đạt**. Test bao gồm đúng ngưỡng 4 MiB và vượt 1 byte, ảnh vượt 25 triệu pixel, ảnh hỏng, GIF, APNG, MIME không khớp, các ảnh mẫu hợp lệ.
- Phạm vi: kiểm tra tại máy cục bộ. IMG-02 nhận `ValidatedImage.image` và đóng ảnh sau khi dùng; mã IMG-03 ghi kết quả AWS được ghi nhận bên dưới.

## IMG-02 — Thumbnail và ảnh có watermark

- Ngày kiểm tra: 06/12/2026. Trạng thái: **Hoàn thành** theo tiêu chí tạo hai file đúng tỷ lệ, watermark nhìn rõ và ảnh nhỏ không phóng to.
- Mã: [`image_processing.py`](../../img01/image_processing.py), [`render_watermark.py`](../../img01/render_watermark.py), [`watermark.png`](../../img01/watermark.png). PNG watermark được dựng từ favicon.svg hiện có; đã mở ảnh detail thử để kiểm tra vị trí và độ rõ.
- Test: ảnh ngang, dọc, nhỏ, EXIF xoay giữ tỷ lệ; PNG alpha thành nền trắng; watermark chỉ có trên detail. `python -m unittest discover -s img01 -p 'test_*.py' -v`: **13/13 test đạt** tính cả IMG-01/03.
- Giới hạn: chưa đo dung lượng ảnh theo từng mẫu; đó là IMG-04.

## IMG-03 — Lưu đầu ra và cập nhật trạng thái

- Ngày kiểm tra: 06/12/2026. Trạng thái: **Hoàn thành** theo phạm vi mã xử lý IMG-03. AWS-02 đã triển khai Lambda/trigger và AWS-04 đã kiểm tra độc lập trên tài khoản thật; xem [biên bản AWS-02–04](../../aws02-04/ket-qua-nghiem-thu.json).
- Mã: [`lambda_handler.py`](../../img01/lambda_handler.py). S3 ObjectCreated → claim PENDING có điều kiện → kiểm tra/tạo ảnh → PUT hai file → cập nhật READY có điều kiện. Ảnh hỏng FAILED/INVALID_IMAGE, lỗi PUT FAILED/OUTPUT_WRITE_FAILED; event lặp và READY cạnh tranh timeout được xử lý.
- Test: fake S3/DynamoDB xác nhận có đủ hai object trước lúc ghi READY, không ghi READY khi PUT thứ hai lỗi, ảnh hỏng có mã lỗi, event lặp không chạy lại, trạng thái timeout thắng ghi muộn. `python -m unittest discover -s img01 -p 'test_*.py' -v`: **13/13 test đạt** tính cả IMG-01/02.
- Mã mới đã chạy trên AWS thật: ca JPEG `READY` có hai output; ca ảnh hỏng `FAILED/INVALID_IMAGE` không có output; log tra được theo jobId. Bằng chứng chi tiết trong biên bản AWS-04. Tích hợp Spring Boot vẫn thuộc BE-02–05.

## Đối soát IMG-01–05 ngày 18/12/2026

- Chạy lại 13/13 test IMG-01–03 đạt; giữ Hoàn thành theo phạm vi cũ. Chưa phát lại T05 trên AWS dev trong lượt đối soát này.
- IMG-04 chưa có báo cáo đo theo bộ mẫu; số liệu một ca JPEG AWS-04 chưa đủ để nghiệm thu bộ đo. IMG-05 chưa có bàn giao kết quả đo phụ thuộc IMG-04. Hai task giữ Chưa làm.
- [Biên bản kiểm tra](../progress-review-2026-12-18.md).

## IMG-04 — Kiểm thử và đo dung lượng ảnh

- Ngày kiểm tra: 19/12/2026. Trạng thái: **Chờ kiểm tra** (đã hoàn thành đo đạc cục bộ 10 ảnh và bổ sung unit test T02/T05; chờ review/merge PR và đo bổ sung trên AWS thật cho thời gian `upload → READY` và log CloudWatch phát lại sự kiện T05).
- Mã & số liệu đo: [`measure_images.py`](../../img01/measure_images.py), [`img04-measurement-results.json`](img04-measurement-results.json).
- Kết quả đo cục bộ trên 10 ảnh có sẵn trong repo (5 mẫu `img01/samples/` + 5 ảnh banner/gaming gear `src/main/resources/static/images/banners/`):
  - Tổng dung lượng gốc: `6.294.327` byte → tổng dung lượng thumbnail: `54.365` byte (**giảm gộp 99,14%**, trung vị theo từng ảnh **77,34%**).
  - Nhóm 7 ảnh > 320 px: giảm gộp **99,19%**; riêng 3 ảnh gaming gear PNG ~2 MiB (`hero`, `mouse`, `headset` 1536×1024) giảm xuống `7.749`–`12.568` byte cho thumbnail 320×213 và `98.803`–`104.172` byte cho detail 1200×800 có watermark.
  - Mẫu `landscape.jpg` cho ra thumbnail `2.857` byte (giảm `67,84%`) và detail `9.872` byte — khớp từng byte với kết quả chạy AWS thật trong [`aws02-04/ket-qua-nghiem-thu.json`](../../aws02-04/ket-qua-nghiem-thu.json).
  - Thời gian xử lý cục bộ (Python/Pillow trên Windows): trung vị **42,47 ms** (min `12,51 ms`, max `313,30 ms`).
- Kiểm thử bổ sung trong [`test_lambda_handler.py`](../../img01/test_lambda_handler.py) và [`test_measure_images.py`](../../img01/test_measure_images.py):
  - Bổ sung kiểm tra sự kiện lặp sau `READY` (giữ nguyên `outputKeys`/`outputs`, trả `SKIPPED`), sự kiện lặp sau lỗi dữ liệu `FAILED`, ảnh APNG (`UNSUPPORTED_FORMAT`) và ảnh vượt 25 triệu pixel (`IMAGE_TOO_LARGE`) đi qua `process_record`.
  - Chạy `python -m unittest discover -s img01 -p "test_*.py" -v` sau khi đồng bộ `main`: **22/22 test đạt** (gồm 16 test `IMG-01..04` + test `IMG-06`).
- Phạm vi / phần còn thiếu: máy cục bộ không có credential AWS nên chưa đo thời gian S3→READY và chưa lấy log CloudWatch trực tiếp của ca phát lại sự kiện T05 trên AWS dev (tách riêng với phạm vi `IMG-06` của v1.4).

## IMG-05 — Bàn giao cấu hình ảnh và kịch bản demo

- Ngày kiểm tra: 19/12/2026. Trạng thái: **Chờ kiểm tra** (hoàn thiện tài liệu bàn giao cục bộ, chờ review/merge PR và phối hợp chạy demo thực tế).
- Tài liệu bàn giao: [`img05-handover-and-demo.md`](img05-handover-and-demo.md) và cập nhật [`img01/README.md`](../../img01/README.md).
- Nội dung đã bàn giao:
  - Bảng cấu hình toàn bộ tham số ảnh (`4 MiB`, `25M pixel`, `320 px`, `1.200 px`, JPEG `quality=85`, watermark 20%/3%/75% từ `watermark.png`), kèm lệnh test và đóng gói lại ZIP Lambda.
  - Bảng phân tích chi tiết số liệu đo 10 ảnh từ `IMG-04` để đưa vào báo cáo và slide bảo vệ.
  - Kịch bản demo cho TV3 (mốc 2:10–3:30 trong 6 phút), bài tập tự sửa nhanh (`320 px → 400 px`) và 5 câu hỏi luyện vấn đáp kèm đáp án kỹ thuật.

## IMG-06 — Phân loại lỗi thực thi và phục hồi job có kiểm soát

- Ngày kiểm tra: 19/12/2026. Trạng thái: **Chờ kiểm tra** (đã hoàn thiện mã xử lý & unit test cục bộ; chờ review/merge PR và nghiệm thu thực tế trên AWS dev cùng `AWS-06`, `AWS-07` và `BE-06`).
- Mã nguồn & công cụ phục hồi dev: [`lambda_handler.py`](../../img01/lambda_handler.py), [`recover_job.py`](../../img01/recover_job.py), [`img01/README.md`](../../img01/README.md).
- Đã làm:
  - Phân biệt rõ lỗi dữ liệu (`ImageInputError` → ghi `FAILED` và kết thúc bình thường cho `T02`) với lỗi thực thi (`ExecutionFailureError` khi lỗi đọc/ghi S3, exception runtime, hoặc lượt retry gặp job đang `PROCESSING` / `FAILED` lỗi thực thi → ném lỗi ra khỏi `lambda_handler` để AWS Lambda retry và đẩy vào SQS On-failure destination).
  - Giữ bảo vệ `READY` tuyệt đối (`JOB_ALREADY_READY` → trả `SKIPPED` bình thường cho `T05`), giữ `JOB_TERMINAL_INPUT_ERROR` trả `SKIPPED` khi phát lại ảnh lỗi dữ liệu.
  - Bổ sung `attemptId` (UUID v4) mỗi lần claim `PENDING → PROCESSING`; `_transition` kiểm tra đồng thời `status`, `processingStartedAt` và `attemptId`, đồng thời `REMOVE #error` khi chuyển `READY`.
  - Xây dựng [`recover_job.py`](../../img01/recover_job.py) hỗ trợ trích `requestPayload` từ bản ghi SQS On-failure (từ chối envelope SQS thô) và mở lại có điều kiện job `PROCESSING` treo hoặc `FAILED` lỗi thực thi về `PENDING` (ghi `errorHistory`, tăng `recoveryCount`, dọn `processingStartedAt`/`attemptId`/`outputs`/`outputKeys`/`error`, từ chối `READY` và lỗi dữ liệu ảnh).
- Kết quả kiểm thử (`python -m unittest discover -s img01 -p "test_*.py" -v`): **21/21 test đạt** (`test_lambda_handler.py` 10 test, `test_recover_job.py` 3 test, `test_input_validation.py` 5 test, `test_image_processing.py` 3 test). Bao gồm ca `lambda_handler` truyền lỗi thực thi ra runtime, retry trên `PROCESSING` không trả `SKIPPED`, lượt cũ mang `attemptId` cũ bị từ chối sau phục hồi, trích `requestPayload` SQS và phục hồi về `READY` không còn `error`.
- Phần còn thiếu: phối hợp TV2 (Huy) cấu hình `AWS-06` (SQS On-failure), TV1 (Sơn) đối chiếu `attemptId` ở `BE-06` và chạy nghiệm thu `AWS-07` (`T06`–`T07`) trên AWS dev (Free Plan).
