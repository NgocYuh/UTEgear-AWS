# AWS-05 — Sơ đồ, minh chứng hạ tầng và kịch bản demo

Đối chiếu lúc **22:09–22:10 ngày 06/12/2026 (GMT+7)** tại AWS Region `ap-southeast-2`. Đây là phần hạ tầng **đã chạy và đã nghiệm thu trực tiếp**. Nguồn kiểm tra là [snapshot AWS API đã che định danh](evidence-live.json) và [biên bản AWS-04 đã che định danh](../aws-02-04/ket-qua-nghiem-thu.json). Các hình dưới đây được dựng từ kết quả AWS API, **không phải ảnh chụp màn hình AWS Console**. Tên resource và jobId trong bản công khai là placeholder; bản đầy đủ chỉ lưu cục bộ ở `.build/private-aws-evidence/` và không được push.

## Sơ đồ hạ tầng đã chạy

![Sơ đồ hạ tầng AWS đã chạy](so-do-ha-tang.png)

```mermaid
flowchart LR
    T["Job thử PENDING + upload"] --> I["S3 input riêng tư<br/>jobs/{jobId}/original"]
    I -->|"ObjectCreated: jobs/ + /original"| L["Lambda IMAGE_PROCESSOR_REDACTED<br/>Python 3.12, 512 MB, 60 giây"]
    L -->|"GetObject"| I
    L -->|"PutObject: thumbnail.jpg + detail.jpg"| O["S3 output riêng tư"]
    L -->|"GetItem / UpdateItem<br/>PENDING → PROCESSING → READY hoặc FAILED"| D[("DynamoDB IMAGE_JOBS_TABLE_REDACTED")]
    L -->|"log theo jobId"| C["CloudWatch Logs<br/>giữ 7 ngày"]
    R["IAM role LAMBDA_ROLE_REDACTED"] -. "quyền thực thi" .-> L
```

Bucket input `INPUT_BUCKET_REDACTED` có notification `s3:ObjectCreated:*`, prefix `jobs/`, suffix `/original`, trỏ đến Lambda. Bucket output `OUTPUT_BUCKET_REDACTED` không có notification Lambda. Cả hai bucket bật đủ bốn cờ Block Public Access. DynamoDB `IMAGE_JOBS_TABLE_REDACTED` đang `ACTIVE`, khóa `jobId` kiểu String, 1 RCU/1 WCU provisioned. Lambda `IMAGE_PROCESSOR_REDACTED` đang `Active` và `LastUpdateStatus=Successful`; SHA-256 gói chạy khớp ZIP đã dựng trong AWS-02.

## Hình minh chứng

| Hình | Điều có thể chỉ ra khi trình bày | Nguồn |
|---|---|---|
| [IAM](minh-chung-iam.png) | Lambda trust role; role đọc input, ghi output, đọc/cập nhật bảng và ghi log; S3 chỉ được gọi function từ bucket input đúng tài khoản | `GetRole`, `GetRolePolicy`, `ListAttachedRolePolicies`, Lambda `GetPolicy` |
| [Trigger và hai ca nghiệm thu](minh-chung-trigger.png) | Bộ lọc event của S3; job hợp lệ READY có hai output; job ảnh hỏng FAILED/INVALID_IMAGE không có output | S3 `GetBucketNotificationConfiguration`, `HeadObject`, `ListObjectsV2`; DynamoDB `GetItem`; CloudWatch `FilterLogEvents` |
| [Sơ đồ PNG](so-do-ha-tang.png) | Thành phần và luồng đang chạy, dùng được trong slide | Tổng hợp từ [snapshot](evidence-live.json) |

Snapshot ghi tên resource, cấu hình quyền, trạng thái và log của **hai job thử**, không chứa khóa truy cập hay ảnh người dùng. Bằng chứng ảnh thật: output JPEG 320×180 và 640×360 đã tải về, mở được; detail có watermark. Xem [AWS-04](../aws-02-04/van-hanh.md#kiểm-tra-và-tra-log).

## Demo IAM và trigger trong AWS Console

Thay các placeholder như `INPUT_BUCKET_REDACTED`, `IMAGE_PROCESSOR_REDACTED` và `JOB_READY_REDACTED` bằng tên thật từ Console của tài khoản nhóm hoặc từ bản minh chứng cục bộ đã lưu ngoài Git.

1. Chọn **Asia Pacific (Sydney) / ap-southeast-2**. Mở **Lambda → Functions → `IMAGE_PROCESSOR_REDACTED`**. Ở **Configuration**, chỉ timeout 60 giây, memory 512 MB, role `LAMBDA_ROLE_REDACTED`; ở **Triggers**, chỉ bucket input. Function `IAM_TEST_FUNCTION_REDACTED` là bản kiểm tra quyền cũ, không dùng để demo pipeline ảnh.
2. Mở **S3 → `INPUT_BUCKET_REDACTED` → Properties → Event notifications**. Chỉ filter prefix `jobs/`, suffix `/original`, event ObjectCreated và destination `IMAGE_PROCESSOR_REDACTED`. Ở **Permissions**, chỉ Block all public access đang bật. Mở bucket output để chỉ Block Public Access và hai file trong `jobs/JOB_READY_REDACTED/`.
3. Mở **IAM → Roles → `LAMBDA_ROLE_REDACTED`**. Ở **Trust relationships**, principal là `lambda.amazonaws.com`. Ở **Permissions**, chỉ `AWSLambdaBasicExecutionRole` và inline policy `LAMBDA_POLICY_REDACTED`: GetObject input, PutObject output, GetItem/UpdateItem trên đúng bảng. Quay lại **Lambda → Configuration → Permissions → Resource-based policy**, chỉ statement `AllowS3InputBucketInvoke` có SourceArn bucket input và SourceAccount đúng tài khoản.
4. Mở **DynamoDB → Explore items → `IMAGE_JOBS_TABLE_REDACTED`**, tìm `jobId=JOB_READY_REDACTED`: `READY`, có `thumbnail` và `detail`. Tìm `jobId=JOB_FAILED_REDACTED`: `FAILED`, mã `INVALID_IMAGE`, không có output. Chỉ xem hai item thử; không sửa dữ liệu.
5. Mở **CloudWatch → Logs → Log groups → `/aws/lambda/IMAGE_PROCESSOR_REDACTED`**. Tìm lần lượt hai jobId trên: một dòng `READY`, một dòng `FAILED`/`INVALID_IMAGE`. Ở log group, chỉ retention 7 ngày.

**Lời giải thích ngắn khi demo:** “S3 chỉ gọi Lambda khi ảnh gốc vào đúng thư mục job. Role Lambda chỉ có quyền đọc bucket input, ghi bucket output, cập nhật bảng job và ghi log. Ảnh hợp lệ tạo hai JPEG rồi mới thành READY. Ảnh hỏng thành FAILED kèm mã lỗi và không sinh output.”

## Phạm vi đã xác minh

Sơ đồ và minh chứng này bao phủ luồng **S3 → Lambda → S3/DynamoDB/CloudWatch**. Tích hợp upload từ Spring Boot trên Render, quyền AWS của backend và thao tác áp dụng ảnh từ giao diện vẫn thuộc BE/FE; chúng chưa được trình bày như phần đã chạy. Hình minh chứng được tạo lại bằng `python scripts/render-aws05-evidence.py` từ snapshot; nếu demo vào ngày khác, đọc lại cấu hình AWS trước khi khẳng định trạng thái hiện tại.
