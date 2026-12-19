# Kiểm tra thủ công luồng ảnh AWS trên backend local

Ngày 18/12/2026. Backend `localhost:8080`, kết nối Supabase cũ theo lựa chọn của người dùng và AWS tại `ap-southeast-2`. Đây là bằng chứng local gọi AWS thật, không phải nghiệm thu trên Render. Không lưu token, mật khẩu hoặc credential AWS trong báo cáo.

## Kết quả đã quan sát

| Bước | Minh chứng và kết quả | Phạm vi |
|---|---|---|
| Khởi động | Flyway kiểm tra V1–V7, áp dụng V7 tạo `product_aws_image`; ứng dụng Started. Đã sửa dependency HTTP khi tạo AWS client thật. | BE local; chưa triển khai Render. |
| Upload | Người dùng gửi JPEG mẫu cho sản phẩm thử qua Postman, nhận HTTP 202, jobId và trạng thái READY. | Ca hợp lệ BE-02; chưa thử gửi lặp cùng key/tệp. |
| Trạng thái | Người dùng GET trạng thái, ảnh kết quả cho thấy `error: null`, `isApplied: false`, `imageVersion: 0`. | BE-03; không coi đây là test timeout hoặc lỗi. |
| Preview admin | Ảnh Postman cho thấy HTTP 200 và ảnh detail có watermark. | Preview detail đã quan sát; chưa có ảnh kết quả riêng cho preview thumbnail admin. |
| Áp dụng | Sau hướng dẫn Apply, ảnh trình duyệt do người dùng gửi cho thấy ảnh AWS có watermark trên trang chi tiết và thumbnail mới cạnh ảnh Cloudinary cũ. API public sau đó xác nhận tham chiếu đúng job thử đã upload. | Ca áp dụng hợp lệ BE-04 và hiển thị trang chi tiết FE-02/03; chưa thử Apply lặp/xung đột phiên bản. |
| Đọc công khai | Đọc hai URL từ `awsPrimaryImage` không gửi Authorization: cả hai HTTP 200, `image/jpeg`, giải mã được JPEG. Thumbnail 320×180, 2.857 byte; detail 640×360, 9.872 byte. | Ảnh đã áp dụng được phục vụ công khai qua backend local. Chưa kiểm tra quyền ảnh chưa áp dụng hoặc ảnh bị thay thế trong lượt thủ công này. |

Kết quả kiểm tra URL lưu cục bộ tại `.build/be-startup/local-public-image-check.json`; log khởi động và build ở `.build/be-startup/`, không commit log thô. Ảnh do người dùng cung cấp trong phiên làm việc chưa được lưu thành file minh chứng trong repo. Báo cáo này ghi nhận quan sát và phép đọc lại API, không phải bộ ảnh chụp màn hình đã đóng gói.

## Phần còn thiếu để nghiệm thu đầy đủ

- Gửi lại cùng Idempotency-Key và cùng file, xác nhận cùng jobId, không thêm object; thử đổi file nhưng giữ key.
- Preview thumbnail với token Admin; kiểm tra 401/403 và sai productId.
- Ảnh hỏng, Apply khi chưa READY, Apply lặp, xung đột phiên bản và ảnh cũ sau khi thay ảnh.
- Trình duyệt: danh sách, Quick View, autocomplete, giỏ hàng, wishlist và fallback Cloudinary. Ảnh gallery còn hiện không đủ để xác nhận toàn bộ hồi quy Cloudinary.
- Môi trường Render thử và FE-04 theo checklist; video FE-05. Ca T05 trên AWS và phần SQS/phục hồi v1.4 vẫn chưa được nghiệm thu ở đây.

Giữ BE-02–05, FE-02–03 ở Chờ kiểm tra. FE-04 ghi Đang làm vì đã có lượt kiểm tra thủ công local một phần; không đánh dấu Hoàn thành cho toàn bộ luồng.
