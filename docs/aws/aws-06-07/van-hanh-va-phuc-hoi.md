# AWS-06 / AWS-07 — Bản ghi lỗi và chạy lại dev

Người phụ trách: Huy (TV2). Region: `ap-southeast-2`. Giữ Free Plan, không nâng gói. Ngày thực hiện: 19/12/2026.

## Cấu hình AWS-06

- Lambda xử lý ảnh hiện tại: async On-failure → SQS **Standard** `utegear-image-failures-dev` trong cùng tài khoản/Region.
- Maximum retry attempts: **2**; maximum event age: **3600 giây**. Không thay timeout 60 giây, code hoặc S3 trigger hiện có.
- Queue: retention **604800 giây (7 ngày)**, visibility **60 giây**, long polling **20 giây**, mã hóa **SSE-SQS**. Không gắn queue làm trigger và không bật tự động redrive.
- Inline policy `utegear-image-failure-destination` trên execution role của processor chỉ thêm `sqs:SendMessage` vào đúng ARN queue. Không cấp quyền Receive/Delete cho processor.
- Tên processor, role, bucket và bảng dùng lại cấu hình bàn giao AWS-02–04. Bản snapshot đầy đủ chỉ lưu cục bộ tại `.build/aws06/`, không commit.

Policy mẫu để dựng lại (thay đúng ARN queue):

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "SendFailedInvocationRecord",
    "Effect": "Allow",
    "Action": "sqs:SendMessage",
    "Resource": "arn:aws:sqs:ap-southeast-2:ACCOUNT_ID:utegear-image-failures-dev"
  }]
}
```

## Dựng lại bằng Console

1. Chọn Sydney `ap-southeast-2`. SQS → Create queue → Standard; đặt tên như trên, retention 7 ngày, visibility 60 giây, receive wait 20 giây, encryption SSE-SQS. Không tạo FIFO/KMS key riêng.
2. Lambda processor → Configuration → Permissions → execution role → Add permissions → Create inline policy. Thêm policy ở trên với ARN queue thực tế. Chờ quyền IAM lan truyền nếu Console báo chưa có SendMessage.
3. Lambda → Configuration → Asynchronous invocation: retry attempts 2, maximum age 1 giờ.
4. Function overview → Add destination → Source **Asynchronous invocation**, Condition **On failure**, type **SQS queue**, chọn queue. Không chọn event source mapping hay legacy dead-letter queue.
5. Đọc lại cấu hình và queue attributes; lưu ảnh đã che thông tin định danh. Theo dõi metric `DestinationDeliveryFailures` và log lỗi của function. Queue rỗng không chứng minh xử lý thành công.
6. Nếu Console yêu cầu nâng gói, dừng tại bước đó, ghi task Bị chặn; không nâng Free Plan.

## Kiểm tra AWS-06 độc lập

Probe `utegear-aws06-failure-probe-dev` không có S3 trigger và không thao tác dữ liệu sản phẩm. Probe luôn raise lỗi thực thi, retry **1 lần**, maximum age **300 giây** để kiểm tra nhanh; cấu hình này chỉ áp dụng probe. Processor giữ retry 2 / age 3600.

Nghiệm thu: invoke probe bằng kiểu **Event**; sau retry, SQS có invocation record với `requestContext.condition=RetriesExhausted`, `approximateInvokeCount=2`, `responseContext.functionError`, và `requestPayload` khớp sự kiện thử. Đây là minh chứng hạ tầng destination, chưa chứng minh phục hồi ảnh của AWS-07. Xóa probe/log và riêng message thử sau khi lưu bằng chứng; giữ queue/destination processor.

## AWS-07 — Đã nghiệm thu trên dev ngày 19/12/2026

IMG-06 đã merge PR #22; bộ dev dùng nguồn main `5ed739c`. Ca timeout thật → retry → SQS → phục hồi cùng jobId về READY, attempt mới và đúng hai output đã đạt. Phát lại READY không đổi item và recovery READY bị từ chối. Tài nguyên test tạm đã dọn; không deploy IMG-06 lên processor website trong lượt này.

Xem [quy trình và biên bản AWS-07](nghiem-thu-aws07.md), [minh chứng JSON](ket-qua-aws07.json) và [fixture dev](aws07_timeout_fixture.py). BE-06/FE-06 vẫn cần nghiệm thu riêng.

## Nguồn đối chiếu

- [Lambda async destinations, permission và requestPayload](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-retain-records.html)
- [Async retry và timeout](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html)
