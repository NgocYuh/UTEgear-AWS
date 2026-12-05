# Điều chỉnh kế hoạch đồ án AWS UTEGear

> **Đã thay thế ngày 05/12/2026:** Huy chọn quay lại kế hoạch Word v1.3 dùng DynamoDB cho trạng thái tác vụ. PostgreSQL trên Supabase vẫn giữ dữ liệu UTEGear và tham chiếu ảnh đã áp dụng theo kế hoạch gốc. Nội dung dưới đây chỉ lưu lịch sử phương án dự phòng, không dùng làm kiến trúc hiện hành.

Ngày 04/12/2026. Tài liệu này điều chỉnh kế hoạch Word v1.3 theo quyết định của Huy: dùng PostgreSQL thay DynamoDB để lưu trạng thái tác vụ. Đọc cùng kế hoạch gốc; các nội dung dưới đây thay thế nội dung tương ứng có nhắc DynamoDB. Các chi tiết hợp đồng API và xác thực cần nhóm review trước khi triển khai.

## Phạm vi và môi trường

- Giữ luồng S3 kích hoạt Lambda tạo thumbnail và ảnh có watermark. Dùng PostgreSQL hiện có của UTEGear cho tác vụ và tham chiếu ảnh đã áp dụng; giữ luồng Cloudinary cũ.
- Sandbox Cloud Foundations hiện tại chỉ dùng `us-east-1`, xóa tài nguyên khi hết phiên, IAM chỉ đọc và Lambda dùng LabRole có sẵn. IDE và Console đều đã bị từ chối quyền tạo bảng DynamoDB. Chưa kiểm chứng đầy đủ quyền S3, Lambda và kết nối Render.
- Chưa chốt môi trường AWS chính thức. Sandbox có thể dùng thử theo phiên; cần xác minh quyền và khả năng dựng lại. Chỉ dùng tài khoản, môi trường và tài nguyên được người phụ trách giao rõ.

## Luồng dự kiến

1. Backend xác thực ADMIN, tạo tác vụ PENDING trong PostgreSQL với `jobId`, `productId` và input key; sau đó upload ảnh gốc vào bucket đầu vào. Trả 202 và `jobId` nếu upload thành công. Xử lý lỗi và kết quả upload chưa rõ theo hợp đồng được nhóm chốt.
2. S3 phát sự kiện cho Lambda. Lambda kiểm tra ảnh, chỉnh hướng EXIF, tạo thumbnail và ảnh có watermark, rồi lưu cả hai vào bucket đầu ra riêng tư.
3. Phương án đề xuất: Lambda gọi API nội bộ được bảo vệ để báo PROCESSING, READY hoặc FAILED; backend xác thực yêu cầu và cập nhật PostgreSQL. READY chỉ ghi khi hai ảnh đã được lưu. Thiết kế xác thực, timeout, retry, sự kiện trùng và xử lý khi backend không nhận được thông báo cần TV1, TV2 và TV3 thống nhất trước khi triển khai. Không coi callback là đã được xác minh.
4. Admin xem trạng thái và ảnh xem trước qua route quản trị; backend kiểm tra job thuộc sản phẩm. Khi admin áp dụng, backend cập nhật tham chiếu ảnh trong PostgreSQL bằng giao dịch. Ảnh đang dùng tiếp tục hiển thị cho đến khi ảnh mới được áp dụng.

## Điều chỉnh thành phần và kiểm thử

- **PostgreSQL / backend:** thay bảng DynamoDB bằng bảng tác vụ PostgreSQL thông qua migration Flyway mới. Trường dự kiến gồm `jobId`, `productId`, input key, status, output keys, thông số ảnh, thời gian và mã lỗi; hợp đồng chi tiết cần chốt.
- **Lambda / IAM:** không cần quyền DynamoDB. Quyền đọc bucket đầu vào và ghi bucket đầu ra phải phù hợp môi trường thực tế; LabRole có thể rộng hơn quyền tối thiểu, không khẳng định đã giới hạn quyền khi chưa kiểm tra.
- **AWS-01:** kiểm tra môi trường, tạo hai bucket riêng tư và xác minh quyền S3/Lambda theo khả năng được cấp; ghi rõ quyền chưa đáp ứng. Không còn yêu cầu tạo bảng DynamoDB.
- **AWS-04 và IMG-03:** đối chiếu hai ảnh trên S3, trạng thái trong PostgreSQL thông qua backend và log theo `jobId`. Kiểm thử ảnh lỗi, callback thất bại hoặc gửi lại và sự kiện lặp theo hợp đồng đã chốt.
- **T01–T05:** thay bằng chứng trạng thái DynamoDB bằng trạng thái PostgreSQL/API; tiếp tục kiểm thử ảnh hợp lệ, ảnh lỗi, áp dụng và hồi quy Cloudinary, quyền truy cập, sự kiện lặp.
- **Sơ đồ, báo cáo và demo:** thể hiện PostgreSQL giữ trạng thái tác vụ và ảnh đã áp dụng; Lambda gửi kết quả qua backend theo phương án được phê duyệt. Không trình bày DynamoDB như thành phần đã triển khai.

## Các điểm cần nhóm thống nhất

- Hợp đồng callback, danh tính và cách xác thực giữa Lambda và backend, cấp và thay đổi secret, xác thực job/key, hành vi khi callback thất bại hoặc gửi lại.
- Cách xử lý chuyển trạng thái có điều kiện, chống kết quả cũ ghi đè trạng thái cuối và phục hồi khi Lambda dừng giữa chừng.
- Môi trường AWS, quyền thực tế, cách dựng lại tài nguyên sandbox và thời gian hoạt động của backend Render trong demo.
- Định dạng ảnh đầu ra và giới hạn kích thước vẫn cần nhóm chốt; các con số trong v1.3 là thông số khởi đầu.
