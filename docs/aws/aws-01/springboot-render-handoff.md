# Bàn giao quyền Spring Boot và môi trường Render thử

Cập nhật 18/12/2026 theo ba mục Huy được giao. Bằng chứng Lambda AWS-01 trước đây không thay cho quyền của Spring Boot hoặc kết nối từ Render.

**AWS-01 đang làm, chưa hoàn thành toàn bộ phần Huy.** Huy phụ trách cấp quyền cho danh tính Spring Boot và cấu hình/bàn giao môi trường thử; Sơn phối hợp kiểm tra API. Kết luận hoàn thành trước đây mới dựa trên phần Lambda nên đã thiếu phạm vi. Đã sửa bảng tiến độ và bàn giao AWS-01; không dùng việc policy local vừa đạt để thay cho nghiệm thu Render.

## Trạng thái thực tế

| Mục | Đã chuẩn bị/kiểm tra | Còn thiếu |
|---|---|---|
| Policy Spring Boot riêng | Người dùng đã phê duyệt rõ. Đã tạo policy `utegear-springboot-image-access`, gắn vào `utegear-springboot-local-role` với trust đã duyệt. IAM Access Analyzer trả 0 finding cho policy; assume-role thành công. | Role hiện dành cho local; cần chọn/cấu hình danh tính ứng dụng Render sau khi xác nhận workspace/service. |
| Giao dịch hai item | Dùng role hạn chế ghi transaction hai item thành công, đọc lại đủ hai item. DeleteItem bị từ chối; chỉ hai item IAMCHECK do lượt kiểm tra tạo đã được dọn bằng phiên quản trị. | Chưa lặp lại nghiệm thu từ môi trường Render. |
| Render thử | Ngày 19/12 người dùng cung cấp `https://utegear-aws.onrender.com/` và ảnh Environment có đủ năm tên biến AWS. Đọc trực tiếp GET `/api/products/219` trả 200, có tham chiếu ảnh AWS; GET ảnh detail công khai trả 503. | Giá trị bị che nên chưa xác minh đủ; chưa xác định credential AWS, gói workspace và commit đang deploy. Chưa truy cập được cấu hình qua kết nối Render. HTTP 503 chưa đủ để kết luận riêng lỗi credential hay policy. |
| FE-05 vào main | Người dùng đã phê duyệt rõ; đã push merge commit `4eb7d77` lên main. Trước push: 339 test Maven (4 skipped), 94 test frontend đạt, không xung đột. | FE-05 vẫn còn clip dự phòng phụ thuộc FE-04; merge tài liệu không đồng nghĩa đã hoàn tất toàn bộ task. |
| HTTP runtime | Đã đối chiếu main ngày 19/12: PR #19 đã merge tại `896124c`, có HttpClient 5.6.4/HttpCore 5.4.3 và AwsImageClientStartupTest. Trước đó local đã đạt 340 test Maven, 0 failure/error, 4 skipped. | Dùng revision main `896124c` hoặc mới hơn có bản fix để deploy; vẫn cần kiểm tra khởi động/upload từ Render. |

## 1. Policy đúng phạm vi

Template xem trước: [springboot-policy.template.json](springboot-policy.template.json). Thay các placeholder bằng tài nguyên đã kiểm tra trước khi dùng. Bản có ARN thật được giữ ngoài Git tại `.build/backend-handoff/springboot-policy.json`.

- DynamoDB: `GetItem`, `PutItem`, `UpdateItem` trên đúng bảng job.
- S3 input: `PutObject`, `GetObject` chỉ với `jobs/*/original`.
- S3 output: `GetObject` chỉ với `jobs/*/thumbnail.jpg` và `jobs/*/detail.jpg`.
- Không cấp IAM, DeleteItem, bucket listing, ACL/tagging, KMS hoặc FullAccess. Tài nguyên hiện dùng S3 AES256 và DynamoDB mã hóa mặc định, không có customer-managed KMS key được xác minh trong phạm vi này.
- Mô phỏng IAM đã kiểm tra: GetItem/PutItem/UpdateItem được phép trên bảng đúng; DeleteItem bị implicitDeny. Với object output mẫu, GetObject được phép và PutObject bị implicitDeny.
- Sau phê duyệt đã kiểm tra thực tế bằng role mới: transaction hai item và đọc lại thành công, DeleteItem bị AccessDenied, đọc metadata ảnh gốc/thumbnail/detail thành công. Backend Java local đã được khởi động bằng profile `utegear-springboot-scoped`; cả hai ảnh công khai qua API trả HTTP 200. [Biên bản đã che định danh](springboot-scoped-check.json). Không tạo access key dài hạn.
- [Tài liệu DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html): quyền transaction dựa trên PutItem/UpdateItem/GetItem tương ứng; không thêm quyền IAM tên `dynamodb:TransactWriteItems`.

Lệnh đã dùng để sinh baseline (đường dẫn repo trên máy Huy, thay account bằng tài khoản đã xác minh):

```powershell
uvx iam-policy-autopilot@latest generate-policies `
  'D:\Huy\HCMUTE\Nam3\D2\AWS\Project_CK\UTEGear-AWS\src\main\java\com\utegear\media\aws\AwsImageUploadStore.java' `
  'D:\Huy\HCMUTE\Nam3\D2\AWS\Project_CK\UTEGear-AWS\src\main\java\com\utegear\media\aws\AwsImageReadStore.java' `
  --region ap-southeast-2 --account ACCOUNT_ID_REDACTED --service-hints dynamodb s3 --pretty
```

Baseline có quyền rộng và ARN wildcard do tên tài nguyên đến từ runtime. Bản giới hạn chỉ giữ các action người dùng đã yêu cầu, tách input/output và thay ARN bằng tài nguyên đã kiểm tra. Không áp dụng nguyên baseline.

Role local `utegear-springboot-local-role` đã được tạo, chỉ cho role quản trị hiện tại assume để thử bằng quyền hạn chế. Trust này không phải cấu hình Render, không tạo access key. Khi có workspace Render, chọn danh tính ứng dụng phù hợp rồi gắn cùng policy; không sao chép credential đăng nhập cá nhân lên Render.

## 2. Biến môi trường cần gắn vào dịch vụ Render thử

| Biến | Giá trị/phương thức |
|---|---|
| `SPRING_PROFILES_ACTIVE` | `prod` |
| `UTEGEAR_AWS_IMAGE_UPLOAD_ENABLED` | `true` |
| `UTEGEAR_AWS_IMAGE_UPLOAD_REGION` | `ap-southeast-2` |
| `UTEGEAR_AWS_IMAGE_UPLOAD_TABLE` | Tên bảng từ bản bàn giao riêng tư |
| `UTEGEAR_AWS_IMAGE_UPLOAD_BUCKET` | Tên bucket input từ bản bàn giao riêng tư |
| `UTEGEAR_AWS_IMAGE_OUTPUT_BUCKET` | Tên bucket output, phải khác input |
| `DATABASE_URL`, `DATABASE_USERNAME`, `DATABASE_PASSWORD` | Thông tin Supabase đã thống nhất, chỉ nhập qua cấu hình bí mật Render |
| `JWT_SECRET` | Secret ứng dụng, không ghi vào Git hoặc tài liệu công khai |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cấu hình Cloudinary đã thống nhất, nhập qua cấu hình Render |
| `WEBSOCKET_ALLOWED_ORIGINS` | Origin thật của dịch vụ thử |

File riêng tư `.build/backend-handoff/render-aws-env.private.json` chứa năm biến AWS theo tài nguyên đã kiểm tra, chưa có credential. Nó không tự được Spring Boot hoặc Render nạp. Cần gắn từng biến qua Render sau khi có quyền truy cập dịch vụ.

### Danh tính AWS cho Render

[Render managed OIDC](https://render.com/docs/oidc) hiện yêu cầu Pro workspace trở lên. Nếu workspace đã có Pro, giới hạn trust theo workspace/service cụ thể, dùng `AWS_ROLE_ARN` và token file do Render tự cấp. Nếu đang dùng gói miễn phí, không tự nâng gói; cần chốt cách dùng credential của danh tính ứng dụng riêng chỉ có policy trên, quản lý qua secret Render và kế hoạch thu hồi. Chưa tạo access key hoặc trust OIDC khi chưa biết workspace/service.

AWS vẫn giữ Free Plan. Nếu Console yêu cầu nâng gói cho một thao tác thì ghi bị chặn và dừng thao tác đó.

## 3. Checklist triển khai và nghiệm thu

**Đối soát cuối 19/12/2026:** Huy xác nhận đã cấu hình AWS credential và upload Render hoạt động; minh chứng FE-04/06 đọc thumbnail/detail trên Render được 200. Chưa đối chiếu danh tính/policy thực tế của Render hoặc nghiệm thu đầy đủ admin trên bản deploy cuối. Không yêu cầu gửi secret vào chat. [Bàn giao cuối](../../release/release-handoff-2026-12-19.md). Phát hiện 503 dưới đây là lịch sử đầu ngày, đã có minh chứng đọc ảnh thành công sau đó.

Lịch sử kiểm tra HTTP đầu ngày 19/12: service Render thử đã có, API sản phẩm hoạt động nhưng ảnh AWS trả 503. Cần đối chiếu giá trị năm biến AWS, `SPRING_PROFILES_ACTIVE=prod`, credential và commit deploy trước khi nghiệm thu. Ảnh Environment chưa hiển thị tên biến `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` hoặc `AWS_ROLE_ARN`; không mặc định các biến đó đã được cấu hình. Không yêu cầu người dùng gửi giá trị secret lên chat.

1. Kết nối Render, xác nhận workspace, gói và chọn/tạo dịch vụ thử riêng cho UTEGear-AWS. Không thay biến của website UTEGear cũ khi chưa thống nhất service.
2. Sau khi PR nhánh `task/fe-06-recovery-ui` được merge, chọn main mới nhất có BE-06, FE-06 và bản sửa HTTP runtime; dùng Dockerfile trong repo. Không chỉ chọn lại commit cũ `896124c`.
3. Gắn các biến và credential riêng của ứng dụng qua kênh secret. Không upload `application-local.properties` hoặc profile đăng nhập cá nhân.
4. Deploy và đọc log khởi động/Flyway, kiểm tra quyền bằng danh tính hạn chế, xác minh transaction hai item. Lưu kết quả đã che credential.
5. Sơn và Hương kiểm tra từ URL Render: POST 202, cùng jobId qua DynamoDB/S3/log, GET trạng thái/preview, Apply/public, retry, lỗi và 401/403. Ca local trước đó không đóng thay ca Render.
6. Giữ riêng trạng thái nghiệm thu dev và Render; BE-02–05 còn chờ chốt môi trường cuối. FE-04 đã nghiệm thu dev, FE-05 đã bỏ đầu việc quay clip theo yêu cầu Huy ngày 19/12. Không chạy lại test trong lượt đồng bộ tài liệu này.
