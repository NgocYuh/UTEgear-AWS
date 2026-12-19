# IMG-01–03 — Xử lý ảnh AWS

Đầu vào của Lambda là byte object S3. `input_validation.py` kiểm tra byte thực tế: JPEG/PNG tĩnh, không rỗng, tối đa 4 MiB và 25 triệu pixel; phát hiện ảnh hỏng, APNG, MIME sai nếu có truyền MIME; áp dụng hướng EXIF trước khi trả ảnh cho IMG-02. Lỗi có `ImageInputError.code` theo hợp đồng BE-01. Không truy cập AWS ở bước này.

Các file trong `samples/` là ảnh **tổng hợp**: ngang, dọc, nhỏ, trong suốt, có EXIF xoay, APNG và JPEG hỏng. Không phải ảnh sản phẩm hoặc dữ liệu thật. Tạo lại và kiểm tra bằng:

```powershell
python -m pip install -r img01/requirements.txt
python img01/generate_samples.py
python -m unittest discover -s img01 -p 'test_*.py' -v
```

Ảnh vượt giới hạn byte và pixel được dựng trong test để repo không chứa file lớn.

## IMG-02

`image_processing.py` nhận ảnh đã chỉnh EXIF, tạo `thumbnail.jpg` cạnh dài tối đa 320 px và `detail.jpg` cạnh dài tối đa 1.200 px. Cả hai giữ tỷ lệ, không phóng to, JPEG chất lượng 85; PNG trong suốt được đặt trên nền trắng. Watermark chỉ có ở detail, dùng `watermark.png` dựng từ biểu tượng `src/main/resources/static/favicon.svg`, rộng 20% ảnh detail, lề 3% cạnh ngắn, opacity 75%. Tạo lại PNG bằng `python img01/render_watermark.py` nếu cần. Khi SVG thay đổi, cần đối chiếu lại bản PNG vì script dựng lại các hình và màu của bản hiện tại.

## IMG-03

`lambda_handler.py` xử lý S3 ObjectCreated cho `jobs/{jobId}/original`: chỉ nhận job PENDING có inputKey khớp, cập nhật có điều kiện thành PROCESSING và ghi `processingStartedAt`, đọc/kiểm tra ảnh, PUT cả hai ảnh riêng tư vào bucket output, sau đó mới cập nhật có điều kiện thành READY cùng metadata. Ảnh hỏng hoặc lỗi ghi ảnh chuyển FAILED và có mã lỗi. Event lặp, object khác bucket hoặc job đã đổi trạng thái được bỏ qua. Nếu backend đã đánh dấu timeout, Lambda không ghi READY muộn.

AWS-02 đã đóng gói các file `input_validation.py`, `image_processing.py`, `lambda_handler.py`, `watermark.png` cùng dependencies trong `requirements-lambda.txt`; handler là `lambda_handler.lambda_handler`. Cấu hình môi trường `INPUT_BUCKET`, `OUTPUT_BUCKET`, `JOBS_TABLE`, role Lambda, timeout 60 giây và trigger S3 input được ghi tại [quy trình AWS-02–04](../docs/aws/aws-02-04/van-hanh.md). Không ghi thông tin đăng nhập trong mã. AWS-04 đã nghiệm thu độc lập trên tài khoản thật.

## IMG-04–05

- Đo dung lượng & kích thước trên 10 ảnh trong repo bằng `python img01/measure_images.py` (xuất kết quả ra [`reports/image/img04-measurement-results.json`](../reports/image/img04-measurement-results.json)).
- Hướng dẫn chỉnh thông số ảnh, giải thích số liệu đo và kịch bản demo phần TV3 xem tại [`reports/image/img05-handover-and-demo.md`](../reports/image/img05-handover-and-demo.md).

## IMG-06 — Phân loại lỗi thực thi & phục hồi job dev có kiểm soát

- `lambda_handler.py` tách rõ hai nhóm lỗi:
  - Lỗi dữ liệu ảnh (`ImageInputError`: `INVALID_IMAGE`, `UNSUPPORTED_FORMAT`, `IMAGE_TOO_LARGE`, `FILE_TOO_LARGE`): ghi `FAILED` kèm mã lỗi và kết thúc bình thường (`T02`).
  - Lỗi thực thi (`ExecutionFailureError`: lỗi đọc/ghi S3, lỗi runtime ngoài ý muốn, hoặc lượt retry gặp job đang kẹt ở `PROCESSING` / `FAILED` lỗi thực thi): không trả `SKIPPED` thành công; ném lỗi để AWS Lambda retry bất đồng bộ và đẩy invocation record sang SQS On-failure destination (`T06`).
- Mỗi lần claim `PENDING → PROCESSING` cấp `attemptId` mới; cập nhật `READY`/`FAILED` kiểm tra cả `status`, `processingStartedAt` và `attemptId`, đồng thời `REMOVE #error` khi về `READY`.
- `recover_job.py` (công cụ dev ngoài gói Lambda) dùng để trích `requestPayload` từ bản ghi SQS On-failure và mở lại có điều kiện job `PROCESSING` treo hoặc `FAILED` lỗi thực thi về `PENDING` cùng `jobId` (không mở lại job `READY` hoặc lỗi ảnh, không ghi đè ảnh gốc S3 hay PostgreSQL).
