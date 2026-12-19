# AWS-07 — Timeout thật, SQS và phục hồi cùng job

Phụ trách: Huy (TV2), phối hợp mã IMG-06 của Minh. Region `ap-southeast-2`, ngày 19/12/2026. Nguồn IMG-06: PR #22, đã có trong `main` tại `5ed739c`. Minh chứng máy đọc tại [ket-qua-aws07.json](ket-qua-aws07.json).

## Phạm vi thử

Tạo tạm hai bucket private, bảng DynamoDB, Lambda dev và IAM role riêng theo phạm vi người dùng phê duyệt. Role chỉ đọc ảnh gốc trong bucket dev, ghi output bucket dev, đọc/cập nhật bảng dev, gửi đúng queue lỗi và ghi đúng log group dev. Không dùng dữ liệu Supabase hay thay ảnh sản phẩm. Không sửa code/timeout/env của processor website, không nâng Free Plan.

Gói dev sử dụng nguyên mã `lambda_handler.py`, `image_processing.py`, `input_validation.py` và watermark từ bản main đã merge. Chỉ thêm [fixture timeout dev](aws07_timeout_fixture.py) làm entrypoint. Fixture chặn tại `make_variants` sau khi IMG-06 đã claim PROCESSING; sleep 20 giây trong khi timeout Lambda là 5 giây. Đây là timeout runtime thật, không phải tự tạo message lỗi vào queue.

Dev cấu hình retry 1 lần, maximum event age 120 giây và SQS On-failure dùng queue AWS-06. Processor website giữ retry 2 lần và age 3600 giây. Không gắn SQS làm trigger tự chạy lại.

## Trình tự và tiêu chí

1. Tạo job UUID v4 duy nhất ở bảng dev, PENDING và inputKey `jobs/{jobId}/original`; upload ảnh mẫu tổng hợp landscape. Invoke async sự kiện S3 vào Lambda dev, nhận 202. Hai bucket dev không gắn S3 trigger để tránh thêm invocation ngoài kiểm soát.
2. CloudWatch có dấu chèn lỗi sau claim và báo timeout runtime. DynamoDB giữ PROCESSING kèm attemptId của lượt cũ.
3. Lượt retry gặp PROCESSING phải ném `PROCESSING_UNRESOLVED`. Nhận invocation record trong SQS với `condition=RetriesExhausted`, `approximateInvokeCount=2`, payload gốc đúng sự kiện thử. Lỗi cuối trong envelope là lỗi unresolved của retry; bằng chứng timeout lượt đầu nằm trong CloudWatch.
4. Đợi hơn 130 giây từ lần invoke ban đầu: vượt cửa sổ age dev 120 giây và timeout cũ 5 giây; đồng thời xác nhận retries đã exhausted, không có invocation cũ chạy. Tắt `AWS07_TIMEOUT`, tăng timeout dev lên 30 giây và chờ update Successful.
5. Trích **requestPayload** từ chính bản ghi SQS bằng `extract_s3_event_from_sqs_record`; xác minh ARN function dev, đúng một S3 record, bucket/key/jobId đúng. Không invoke envelope SQS nguyên khối.
6. Dùng chính `recover_job()` của Minh với lý do và operator Huy: cập nhật có điều kiện PROCESSING → PENDING, lưu errorHistory/recoveryCount. Invoke async requestPayload gốc, giữ cùng jobId.
7. Nghiệm thu READY, attemptId mới khác lượt cũ, recoveryCount=1, không còn error và đúng hai key thumbnail/detail. Kiểm tra ảnh JPEG, kích thước và watermark bằng đối chiếu byte với `make_variants` trên cùng ảnh nguồn.
8. Phát lại cùng sự kiện khi READY: phải `SKIPPED/JOB_ALREADY_READY`, item không đổi và không sinh thêm key. Gọi recovery trên READY phải bị từ chối. Ca này bổ sung minh chứng T05, không tạo task trùng.
9. Lưu snapshot/log/message và ảnh đầu ra ở thư mục private cục bộ; công bố bản đã che định danh. Chỉ xóa đúng message thử sau khi đạt; dọn các tài nguyên dev tạm. Giữ queue AWS-06 và destination processor.

## Vận hành lại khi có lỗi thật ở dev

- Huy hoặc Minh được phân công vận hành dev mới chạy recovery; không cấp thao tác này qua frontend. Người thao tác cần quyền đọc bản ghi SQS, đọc/cập nhật bảng dev, kiểm tra ảnh input và invoke function dev; execution role của Lambda chỉ có SendMessage, không có quyền đọc/xóa queue.
- Lấy jobId từ S3 key trong requestPayload, đọc ConsistentRead và đối chiếu log timeout, processingStartedAt và attemptId. Chỉ PROCESSING lâu chưa đủ kết luận; backend có thể đã ghi FAILED do deadline.
- Chờ async cũ hết hiệu lực và execution cũ kết thúc trước khi reopen. Với processor hiện tại, age 3600 giây cộng timeout 60 giây là cửa sổ tối thiểu kiểm tra; không lấy 130 giây của bài test áp dụng cho processor đó. Cần đối chiếu log và retries, không chỉ đếm đồng hồ.
- Khắc phục nguyên nhân trước, lưu bản ghi lỗi, chạy helper rồi invoke event gốc. Helper không tự invoke Lambda và không tự chờ retry cũ. Fencing attemptId bảo vệ cập nhật trạng thái; không thay thế yêu cầu chờ lượt cũ dừng ghi object S3.
- Không mở READY; ảnh hỏng INVALID_IMAGE cần upload ảnh mới. Không PurgeQueue, không sửa item vô điều kiện bằng Console. Xóa đúng message chỉ sau khi xác minh READY và đủ hai ảnh.

Ví dụ helper trên bộ dev đã xác minh (thay các placeholder, không nhập secret vào lệnh):

```powershell
$env:AWS_PROFILE = 'utegear-backend-local'
$env:AWS_DEFAULT_REGION = 'ap-southeast-2'
python img01/recover_job.py --table DEV_TABLE --job-id DEV_JOB_UUID --reason 'Da sua nguyen nhan; retry cu da ket thuc' --operator Huy --input-bucket DEV_INPUT_BUCKET --sqs-record-file .build/failure-record.private.json --payload-out .build/replay.private.json
```

Sau đó dùng Lambda Console → Test với **nội dung file replay**, hoặc invoke async bằng CLI. Không làm lại bài thử với tài nguyên tạm đã được dọn; cần dựng bộ dev mới trước.

## Giới hạn nghiệm thu

AWS-07 xác nhận luồng Lambda/SQS/DynamoDB/S3 trên môi trường dev tách biệt. Không đồng nghĩa đã deploy IMG-06 lên processor website hoặc đã đạt BE-06/FE-06: Sơn và Hương tiếp tục kiểm tra API/UI và race timeout backend riêng.
