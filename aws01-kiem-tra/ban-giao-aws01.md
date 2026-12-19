# Bàn giao môi trường thử AWS-01

Cập nhật 18/12/2026. Đây là cấu hình thử của project AWS Future Unicorn; không chứa thông tin xác thực.

## Đính chính trạng thái nghiệm thu AWS-01

**Trạng thái: Đang làm.** Kết quả ngày 06/12 bên dưới xác minh tài nguyên và IAM của Lambda. Việc trước đây dùng kết quả đó để đánh dấu toàn bộ AWS-01 Hoàn thành đã bỏ sót IAM riêng của Spring Boot và cấu hình/bàn giao môi trường Render thử thuộc phần Huy phụ trách.

Ngày 18/12 đã bổ sung policy riêng, role kiểm tra local và xác minh transaction hai item, quyền đọc ảnh cùng backend local chạy bằng role hạn chế. **Render vẫn chưa được cấu hình/nghiệm thu**, nên chưa đóng AWS-01. Huy tiếp tục phụ trách danh tính AWS cho dịch vụ, biến môi trường và bàn giao qua cấu hình bí mật; Sơn phối hợp kiểm tra các API từ Render. [Bàn giao chi tiết](springboot-render-handoff.md), [bằng chứng role local](springboot-scoped-check.json).

Chỉ chuyển AWS-01 sang Hoàn thành sau khi có đủ: policy giới hạn dùng được cho danh tính ứng dụng trên dịch vụ thử; các biến môi trường và credential đã gắn/bàn giao qua kênh riêng; kiểm tra kết nối và thao tác AWS cần thiết từ chính backend Render thử, có minh chứng đã che bí mật. Bằng chứng local không thay điều kiện cuối.

## Tài nguyên đã kiểm tra

| Thành phần | Giá trị | Kiểm tra |
|---|---|---|
| Region | `ap-southeast-2` | Sydney |
| Bucket ảnh gốc | `INPUT_BUCKET_REDACTED` | Block all public access bật |
| Bucket ảnh xử lý | `OUTPUT_BUCKET_REDACTED` | Block all public access bật |
| Bảng trạng thái | `IMAGE_JOBS_TABLE_REDACTED` | Active; khóa `jobId` kiểu String; provisioned 1 RCU / 1 WCU |
| Role Lambda thử | `LAMBDA_ROLE_REDACTED` | Đọc object input, ghi object output, đọc/cập nhật item trên bảng; có quyền ghi log cơ bản |
| Function thử | `IAM_TEST_FUNCTION_REDACTED` | Kiểm tra IAM, không phải Lambda xử lý ảnh và không phải trigger S3 |

Ngày 05/12 function thử đã đọc input, ghi output, cập nhật và đọc job; [kết quả](ket-qua-test.json) có `result: OK` và `status: AWS01_TEST`. Ngày 06/12 kiểm tra lại chỉ đọc cho thấy hai object thử còn tồn tại và item vẫn có trạng thái `AWS01_TEST`. Test trước đó không chứng minh các quyền Spring Boot hay cấu hình Render.

## Việc tiếp theo khi tích hợp Spring Boot (BE-02/03)

- Chốt dịch vụ Render **thử** và quyền thao tác trên dịch vụ đó, không mặc định website cũ là môi trường thử.
- Xác định gói Render và cơ chế xác thực ứng dụng: [Render OIDC](https://render.com/docs/oidc) yêu cầu Pro workspace trở lên. Nếu không có OIDC, nhóm cần chọn cơ chế thông tin xác thực phù hợp môi trường và quy trình quản lý, không dùng phiên đăng nhập AWS cá nhân cho ứng dụng.
- Sơn triển khai các lệnh AWS SDK trong BE-02/03 theo hợp đồng; khi có mã thực tế, tạo policy backend giới hạn theo hành vi và tài nguyên, tách khỏi role Lambda. Không gắn policy `FullAccess` để thay cho phân quyền cần thiết.
- Cấp cấu hình vào môi trường thử bằng kênh bí mật của dịch vụ, không ghi khóa vào repository hoặc chat; kiểm tra backend được cấp quyền đúng và quyền ngoài phạm vi bị từ chối.
- Thử từ chính môi trường Render: xác thực danh tính không in bí mật, đọc/tạo job thử và upload ảnh thử; ghi kết quả đã che thông tin nhạy cảm và đối chiếu với log. Không coi phép thử Lambda của AWS-01 là bằng chứng backend đã kết nối.

Tên biến môi trường và policy backend hiện đã được chốt trong [bàn giao Spring Boot](springboot-render-handoff.md). Phần chưa hoàn tất là cấu hình danh tính/biến trên Render và nghiệm thu từ môi trường đó.
