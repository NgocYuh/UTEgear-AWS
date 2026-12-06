# Tiến độ đồ án AWS UTEGear

Quyết định ngày 05/12/2026: quay lại kế hoạch v1.3 dùng DynamoDB cho trạng thái tác vụ; PostgreSQL trên Supabase tiếp tục lưu dữ liệu UTEGear và ảnh đã áp dụng. Phương án PostgreSQL cho trạng thái tác vụ là lịch sử, không còn là kế hoạch hiện hành.

Mỗi dòng là một task trong kế hoạch v1.3. Người phụ trách cập nhật **chính dòng task** khi đổi trạng thái, đặc biệt ngay khi hoàn thành. Đây là bảng tổng hợp của nhóm. Khi làm việc trong repo, diễn biến kỹ thuật và vòng đời PR vẫn được ghi trong nhật ký vai trò theo AGENTS.md. Dán đường dẫn đến mục liên quan thay cho việc chép lại nội dung.

- **Chưa làm → Đang làm → Chờ kiểm tra → Hoàn thành.** Có thể dùng **Bị chặn** ở bất kỳ bước nào và ghi rõ vướng mắc cùng người cần phối hợp.
- Khi làm xong, cập nhật ngay ngày, kết quả và minh chứng. Dùng **Chờ kiểm tra** nếu còn chờ review, merge hoặc chạy lại. Chuyển sang **Hoàn thành** khi tiêu chí nghiệm thu đạt và công việc đã được kiểm tra. Task có PR đối chiếu trạng thái với nhật ký của repo. Task không có PR dùng ảnh, log hoặc biên bản kiểm tra.
- Minh chứng tối thiểu gồm kết quả ngắn và một liên kết hoặc đường dẫn kiểm tra được, ví dụ mục nhật ký, PR, commit, file/hàm, log đã che thông tin nhạy cảm hoặc ảnh demo.
- Khi đổi người, cập nhật cột phụ trách. Không ghi tỷ lệ đóng góp theo số task. Dùng phần việc và minh chứng thực tế cho báo cáo.

| Mã | Người phụ trách | Task | Giờ công | Phụ thuộc | Trạng thái | Ngày cập nhật | Kết quả, minh chứng hoặc vướng mắc |
|---|---|---|---:|---|---|---|---|
| BE-01 | TV1 (Sơn) | Chốt API, dữ liệu mẫu và luồng trạng thái | 2 | — | Chờ kiểm tra | 06/12/2026 | Hợp đồng và mock v1.2 bổ sung retry upload, phiên bản Apply và mã lỗi. Chờ review nhóm. [Nhật ký BE-01](reports/backend/progress-log.md#be-01-hợp-đồng-api-và-dữ-liệu-aws-image-jobs). |
| BE-02 | TV1 (Sơn) | Tạo tác vụ và upload ảnh lên S3 | 3 | BE-01, AWS-01 | Chưa làm | — | — |
| BE-03 | TV1 (Sơn) | Đọc trạng thái và phục vụ ảnh xem trước | 2 | BE-01, AWS-01 | Chưa làm | — | — |
| BE-04 | TV1 (Sơn) | Lưu và đọc ảnh đại diện đã áp dụng | 3 | BE-01 | Chưa làm | — | — |
| BE-05 | TV1 (Sơn) | Kiểm thử tích hợp backend và hồi quy | 2 | BE-02–04, IMG-03 | Chưa làm | — | — |
| AWS-01 | TV2 (Huy) | Dựng môi trường thử và quyền IAM | 3 | — | Chờ kiểm tra | 05/12/2026 | Hai bucket chặn public, DynamoDB Active; Lambda thử dùng role riêng đã đọc input, ghi output và cập nhật/đọc job thành công. [Kết quả](aws01-kiem-tra/ket-qua-test.json). Cần nhóm kiểm tra lại và chốt quyền/kết nối Spring Boot trên Render; thông tin đăng nhập CLI không phải cấu hình cho ứng dụng. |
| AWS-02 | TV2 (Huy) | Đóng gói Lambda và nối trigger S3 | 3 | AWS-01, IMG-02 | Chưa làm | — | — |
| AWS-03 | TV2 (Huy) | Bật CloudWatch và ghi quy trình vận hành | 2 | AWS-02 | Chưa làm | — | — |
| AWS-04 | TV2 (Huy) | Chạy nghiệm thu độc lập trên AWS | 2 | AWS-02–03, IMG-03 | Chưa làm | — | — |
| AWS-05 | TV2 (Huy) | Chuẩn bị sơ đồ và minh chứng hạ tầng | 2 | AWS-04 | Chưa làm | — | — |
| IMG-01 | TV3 (Minh) | Chuẩn bị ảnh mẫu và kiểm tra đầu vào | 2 | — | Chưa làm | — | — |
| IMG-02 | TV3 (Minh) | Tạo thumbnail và ảnh có watermark | 3 | IMG-01 | Chưa làm | — | — |
| IMG-03 | TV3 (Minh) | Lưu đầu ra và cập nhật trạng thái | 3 | IMG-02, AWS-01 | Chưa làm | — | — |
| IMG-04 | TV3 (Minh) | Kiểm thử và đo dung lượng ảnh | 2 | IMG-03, AWS-02 | Chưa làm | — | — |
| IMG-05 | TV3 (Minh) | Bàn giao cấu hình ảnh và kịch bản demo | 2 | IMG-04 | Chưa làm | — | — |
| FE-01 | TV4 (Hương) | Dựng form upload và trạng thái bằng mock | 2 | BE-01 | Chưa làm | — | — |
| FE-02 | TV4 (Hương) | Nối upload, xem trước và Áp dụng ảnh | 3 | FE-01, BE-02–04 | Chưa làm | — | — |
| FE-03 | TV4 (Hương) | Hiển thị thumbnail và ảnh chi tiết | 3 | BE-04 | Chưa làm | — | — |
| FE-04 | TV4 (Hương) | Kiểm thử toàn luồng tại trình duyệt | 2 | FE-02–03, BE-05, AWS-04 | Chưa làm | — | — |
| FE-05 | TV4 (Hương) | Điều phối demo và bàn giao phần giao diện | 2 | FE-04 | Chưa làm | — | — |

## Phân công đã chốt

Mỗi thành viên theo dõi các task mang mã vai trò của mình trong bảng.

- TV1 (Sơn) phụ trách tích hợp Spring Boot.
- TV2 (Huy) phụ trách hạ tầng và vận hành AWS.
- TV3 (Minh) phụ trách lambda xử lý ảnh.
- TV4 (Hương) phụ trách giao diện và kiểm thử trình duyệt.

## Ví dụ cách cập nhật

Ví dụ minh họa. Sau khi thử trigger, người phụ trách cập nhật dòng AWS-02 thành **Chờ kiểm tra**, điền ngày, ghi “Upload ảnh thử đã gọi Lambda, log theo jobId” và dán đường dẫn minh chứng. Khi ca kiểm thử đạt và phần việc đã được review, cập nhật dòng đó thành **Hoàn thành** và ghi ngày xác nhận.
