# AWS-02–04 — Triển khai, vận hành và nghiệm thu độc lập

Cấu hình đã kiểm tra ngày 06/12/2026 trên project Future Unicorn, Region `ap-southeast-2`. Mã xử lý ở [`img01/`](../../../img01/README.md); [biên bản nghiệm thu](ket-qua-nghiem-thu.json) đã che account ID, tên resource và jobId để công khai trên GitHub. Bản đầy đủ được giữ cục bộ trong `.build/private-aws-evidence/`, không push.

## Cấu hình đang chạy

| Thành phần | Giá trị |
|---|---|
| Lambda | `IMAGE_PROCESSOR_REDACTED`, Python 3.12, x86_64, 512 MB, timeout 60 giây, handler `lambda_handler.lambda_handler` |
| IAM | `LAMBDA_ROLE_REDACTED`: đọc input, ghi output, đọc/cập nhật item DynamoDB và ghi log cơ bản |
| S3 input | `INPUT_BUCKET_REDACTED`, trigger ObjectCreated với prefix `jobs/`, suffix `/original` |
| S3 output | `OUTPUT_BUCKET_REDACTED`, hai file `thumbnail.jpg` và `detail.jpg` trên cùng jobId; không có trigger Lambda này |
| DynamoDB | `IMAGE_JOBS_TABLE_REDACTED`, khóa `jobId` String |
| CloudWatch | `/aws/lambda/IMAGE_PROCESSOR_REDACTED`, retention 7 ngày |

Bucket input/output vẫn chặn public access. Quyền invoke Lambda chỉ cấp cho bucket input trong đúng tài khoản AWS. `IAM_TEST_FUNCTION_REDACTED` là function kiểm tra IAM cũ, không được nối trigger.

## Dựng lại hoặc cập nhật

1. Trên máy có Python và internet, từ thư mục gốc repo, tải đúng wheel Linux và tạo ZIP:

   ```powershell
   python -m pip download -r img01/requirements-lambda.txt --only-binary=:all: --platform manylinux2014_x86_64 --python-version 312 --implementation cp --abi cp312 -d .build/aws02/wheels
   python scripts/build-image-lambda.py
   ```

2. Upload `.build/aws02/IMAGE_PROCESSOR_REDACTED.zip` vào bucket output riêng tư dưới `deploy/`, rồi tạo hoặc cập nhật Lambda từ S3 object đó. Giữ Runtime Python 3.12, kiến trúc x86_64, handler, role, 512 MB và timeout như bảng. Không đưa khóa AWS vào ZIP.
3. Đặt environment variables `INPUT_BUCKET`, `OUTPUT_BUCKET`, `JOBS_TABLE` bằng các tên ở bảng. Cho bucket input quyền gọi Lambda với `SourceArn` đúng ARN bucket và `SourceAccount` đúng tài khoản. Kiểm tra notification filter prefix/suffix. Khi sửa notification, đọc và giữ lại các cấu hình khác hiện có vì thao tác ghi sẽ thay thế toàn bộ cấu hình notification của bucket.
4. Bật log group như bảng và đặt retention 7 ngày. Sau khi cập nhật code, kiểm tra trạng thái Lambda `Active` và `LastUpdateStatus=Successful` trước khi thử upload.

## Kiểm tra và tra log

1. Tạo job thử `PENDING` trong DynamoDB với `jobId` UUID v4, `inputKey=jobs/{jobId}/original`, `input.contentType=image/jpeg` và `uploadState=CONFIRMED`.
2. Upload JPEG thật vào đúng key trong bucket input, `Content-Type: image/jpeg`. Kiểm tra job chuyển `PROCESSING → READY`; có cả `jobs/{jobId}/thumbnail.jpg` và `detail.jpg` trong bucket output, Content-Type `image/jpeg`.
3. Lặp với file JPEG hỏng: job phải thành `FAILED`, `error.code=INVALID_IMAGE`, không có output.
4. Mở CloudWatch Logs → log group `/aws/lambda/IMAGE_PROCESSOR_REDACTED` → **Search log group**, tìm chính xác `jobId`. Log hiện ghi `jobId`, `result`, `code` hoặc `reason`; không ghi credential hay nội dung ảnh. [Biên bản nghiệm thu](ket-qua-nghiem-thu.json) ghi hai jobId đã kiểm tra ngày 06/12/2026.
   Hai output của ca thành công đã được tải về và mở bằng bộ giải mã JPEG: thumbnail 320×180, detail 640×360; watermark detail đã được xem trực tiếp.
5. Nếu job còn `PENDING`, kiểm tra bucket/key, filter trigger và quyền invoke. Nếu `PROCESSING` quá 5 phút, BE-03 sẽ chuyển `FAILED/PROCESSING_TIMEOUT` khi admin GET theo hợp đồng; không có GET thì không tự đổi. Nếu `FAILED`, xem `error.code` và log theo jobId. Nếu có output nhưng chưa READY, kiểm tra lỗi cập nhật DynamoDB hoặc cạnh tranh timeout; output vẫn ở bucket riêng tư và không được tự công bố.

## Dọn dữ liệu thử

Khi đã lưu minh chứng, chỉ xóa hai jobId trong [biên bản](ket-qua-nghiem-thu.json): object input tương ứng, hai output của ca READY và hai item DynamoDB. Kiểm tra chính xác khóa trước khi xóa; không xóa bucket, bảng, function hoặc log group đang dùng cho đồ án. ZIP `deploy/IMAGE_PROCESSOR_REDACTED-20261206.zip` có thể xóa sau khi không còn cần rollback bản triển khai này.

## Ranh giới nghiệm thu

AWS-04 đã kiểm tra luồng **S3 → Lambda → S3/DynamoDB/CloudWatch** trên AWS thật. Backend Spring Boot trên Render, quyền AWS của backend, giao diện admin và thao tác áp dụng ảnh thuộc BE-02–05 và FE-01–04; hiện chưa được xác nhận bởi biên bản này.
