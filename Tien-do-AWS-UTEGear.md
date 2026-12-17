# Tiến độ đồ án AWS UTEGear

Quyết định ngày 05/12/2026: quay lại kế hoạch v1.3 dùng DynamoDB cho trạng thái tác vụ; PostgreSQL trên Supabase tiếp tục lưu dữ liệu UTEGear và ảnh đã áp dụng. Phương án PostgreSQL cho trạng thái tác vụ là lịch sử, không còn là kế hoạch hiện hành.

Mỗi dòng là một task trong kế hoạch v1.3. Người phụ trách cập nhật **chính dòng task** khi đổi trạng thái, đặc biệt ngay khi hoàn thành. Đây là bảng tổng hợp của nhóm. Khi làm việc trong repo, diễn biến kỹ thuật và vòng đời PR vẫn được ghi trong nhật ký vai trò theo AGENTS.md. Dán đường dẫn đến mục liên quan thay cho việc chép lại nội dung.

- **Chưa làm → Đang làm → Chờ kiểm tra → Hoàn thành.** Có thể dùng **Bị chặn** ở bất kỳ bước nào và ghi rõ vướng mắc cùng người cần phối hợp.
- Khi làm xong, cập nhật ngay ngày, kết quả và minh chứng. Dùng **Chờ kiểm tra** nếu còn chờ review, merge hoặc chạy lại. Chuyển sang **Hoàn thành** khi tiêu chí nghiệm thu đạt và công việc đã được kiểm tra. Task có PR đối chiếu trạng thái với nhật ký của repo. Task không có PR dùng ảnh, log hoặc biên bản kiểm tra.
- Minh chứng tối thiểu gồm kết quả ngắn và một liên kết hoặc đường dẫn kiểm tra được, ví dụ mục nhật ký, PR, commit, file/hàm, log đã che thông tin nhạy cảm hoặc ảnh demo.
- Khi đổi người, cập nhật cột phụ trách. Không ghi tỷ lệ đóng góp theo số task. Dùng phần việc và minh chứng thực tế cho báo cáo.

| Mã | Người phụ trách | Task | Giờ công | Phụ thuộc | Trạng thái | Ngày cập nhật | Kết quả, minh chứng hoặc vướng mắc |
|---|---|---|---:|---|---|---|---|
| BE-01 | TV1 (Sơn) | Chốt API, dữ liệu mẫu và luồng trạng thái | 2 | — | Hoàn thành | 16/12/2026 | Hợp đồng và mock v1.3 đã merge qua [PR #6](https://github.com/NgocYuh/UTEgear-AWS/pull/6) và [PR #7](https://github.com/NgocYuh/UTEgear-AWS/pull/7) ngày 06/12. [Nhật ký BE-01](reports/backend/progress-log.md#be-01-hợp-đồng-api-và-dữ-liệu-aws-image-jobs). |
| BE-02 | TV1 (Sơn) | Tạo tác vụ và upload ảnh lên S3 | 3 | BE-01, AWS-01 | Chờ kiểm tra | 16/12/2026 | API ADMIN đăng ký job và upload chống trùng đã qua kiểm thử local. Chờ môi trường Render thử và quyền AWS của Spring Boot để nghiệm thu. [Nhật ký BE-02](reports/backend/progress-log.md#be-02-tạo-tác-vụ-và-upload-ảnh-lên-s3). |
| BE-03 | TV1 (Sơn) | Đọc trạng thái và phục vụ ảnh xem trước | 2 | BE-01, AWS-01 | Chờ kiểm tra | 16/12/2026 | Đã triển khai GET trạng thái, timeout và preview ADMIN. Cần thử trên Render với bucket output. [Nhật ký BE-03](reports/backend/progress-log.md#be-03-trạng-thái-và-ảnh-xem-trước). |
| BE-04 | TV1 (Sơn) | Lưu và đọc ảnh đại diện đã áp dụng | 3 | BE-01 | Chờ kiểm tra | 16/12/2026 | Đã triển khai áp dụng ảnh, đọc ảnh công khai và DTO danh mục. [Nhật ký BE-04](reports/backend/progress-log.md#be-04-áp-dụng-ảnh-sản-phẩm). |
| BE-05 | TV1 (Sơn) | Kiểm thử tích hợp backend và hồi quy | 2 | BE-02–04, IMG-03 | Chờ kiểm tra | 16/12/2026 | Build đạt, đã thử API với PostgreSQL 18 và AWS mock. Còn nghiệm thu Render và AWS thật. [Nhật ký BE-05](reports/backend/progress-log.md#be-05-kiểm-thử-tích-hợp-và-hồi-quy). |
| AWS-01 | TV2 (Huy) | Dựng môi trường thử và quyền IAM | 3 | — | Hoàn thành | 06/12/2026 | Hai bucket chặn public, DynamoDB Active; role Lambda thử đã đọc/ghi S3 và cập nhật/đọc DynamoDB. [Bàn giao và kết quả](aws01-kiem-tra/ban-giao-aws01.md). Quyền và kết nối Spring Boot trên Render cần triển khai, kiểm thử tại BE-02/03; hiện chỉ có website Render cũ. |
| AWS-02 | TV2 (Huy) | Đóng gói Lambda và nối trigger S3 | 3 | AWS-01, IMG-02 | Hoàn thành | 06/12/2026 | Lambda Python 3.12 Active, timeout 60 giây; trigger ObjectCreated từ bucket input đã chạy. [Cấu hình và vận hành](aws02-04/van-hanh.md). |
| AWS-03 | TV2 (Huy) | Bật CloudWatch và ghi quy trình vận hành | 2 | AWS-02 | Hoàn thành | 06/12/2026 | Log group giữ 7 ngày; tra được log theo jobId READY/FAILED. [Quy trình vận hành](aws02-04/van-hanh.md). |
| AWS-04 | TV2 (Huy) | Chạy nghiệm thu độc lập trên AWS | 2 | AWS-02–03, IMG-03 | Hoàn thành | 06/12/2026 | Ca JPEG: 2 output S3 + DynamoDB READY + log; ca ảnh hỏng: DynamoDB FAILED/INVALID_IMAGE, 0 output + log. [Kết quả AWS thật](aws02-04/ket-qua-nghiem-thu.json). Chưa bao gồm backend Render. |
| AWS-05 | TV2 (Huy) | Chuẩn bị sơ đồ và minh chứng hạ tầng | 2 | AWS-04 | Hoàn thành | 06/12/2026 | Sơ đồ khớp cấu hình AWS đã đọc lại; có 3 ảnh minh chứng dựng từ AWS API, snapshot nguồn và kịch bản demo IAM/trigger/READY/FAILED. [Bộ minh chứng AWS-05](aws05/so-do-va-demo.md). |
| IMG-01 | TV3 (Minh) | Chuẩn bị ảnh mẫu và kiểm tra đầu vào | 2 | — | Hoàn thành | 06/12/2026 | Có ảnh mẫu ngang, dọc, nhỏ, hỏng; kiểm tra định dạng, APNG, MIME, EXIF và giới hạn 4 MiB/25 triệu pixel. 5/5 test đạt. [Nhật ký IMG-01](reports/image/progress-log.md#img-01--ảnh-mẫu-và-kiểm-tra-đầu-vào). |
| IMG-02 | TV3 (Minh) | Tạo thumbnail và ảnh có watermark | 3 | IMG-01 | Hoàn thành | 06/12/2026 | Hai JPEG đúng tỷ lệ, không phóng to; detail có watermark từ favicon, thumbnail không có. [Nhật ký IMG-02](reports/image/progress-log.md#img-02--thumbnail-và-ảnh-có-watermark). |
| IMG-03 | TV3 (Minh) | Lưu đầu ra và cập nhật trạng thái | 3 | IMG-02, AWS-01 | Hoàn thành | 06/12/2026 | PUT đủ hai file mới READY, ảnh hỏng FAILED có mã lỗi; test cục bộ và AWS-04 đều đạt. [Nhật ký IMG-03](reports/image/progress-log.md#img-03--lưu-đầu-ra-và-cập-nhật-trạng-thái). |
| IMG-04 | TV3 (Minh) | Kiểm thử và đo dung lượng ảnh | 2 | IMG-03, AWS-02 | Chưa làm | — | — |
| IMG-05 | TV3 (Minh) | Bàn giao cấu hình ảnh và kịch bản demo | 2 | IMG-04 | Chưa làm | — | — |
| FE-01 | TV4 (Hương) | Dựng form upload và trạng thái bằng mock | 2 | BE-01 | Chờ kiểm tra | 09/12/2026 | Đã dựng form upload AWS, 4 trạng thái PENDING/PROCESSING/READY/FAILED, polling 2s/30s, nút Kiểm tra lại, xem trước Blob URL và mock BE-01 v1.3 trong `list.html` + `aws-image-jobs.js`; giữ nguyên Cloudinary. 87/87 JS test đạt (`aws-image-jobs.test.mjs`). [Nhật ký FE-01](reports/frontend/progress-log.md#fe-01-dựng-form-upload-và-trạng-thái-ảnh-aws-bằng-mock). |
| FE-02 | TV4 (Hương) | Nối upload, xem trước và Áp dụng ảnh | 3 | FE-01, BE-02–04 | Chờ kiểm tra | 18/12/2026 | Đã chuyển `/admin/products` sang chế độ `live` nối BE-02–04, bổ sung refresh JWT khi tải preview, retry giữ `Idempotency-Key` khi mất mạng và xem ảnh AWS hiện có của sản phẩm `INACTIVE`. 11/11 test `aws-image-jobs.test.mjs` đạt. Chờ Render bật AWS thật để nghiệm thu. [Nhật ký FE-02](reports/frontend/progress-log.md#fe-02-nối-upload-xem-trước-và-áp-dụng-ảnh-với-api-thật). |
| FE-03 | TV4 (Hương) | Hiển thị thumbnail và ảnh chi tiết | 3 | BE-04 | Chờ kiểm tra | 18/12/2026 | Đã ưu tiên `awsPrimaryImage` (thumbnail ở thẻ SP/autocomplete/giỏ/wishlist, detail có watermark ở `#mainProductImage` + nút gallery mở detail) và giữ fallback Cloudinary tại `product-card.html`, `product-detail.html`, `main.js`, `autocomplete.js`, `views.js`. 94/94 JS test đạt (`aws-storefront-images.test.mjs`). Chờ kiểm chứng trình duyệt với AWS thật ở FE-04. [Nhật ký FE-03](reports/frontend/progress-log.md#fe-03-hiển-thị-thumbnail-và-ảnh-chi-tiết-có-watermark-trên-storefront). |
| FE-04 | TV4 (Hương) | Kiểm thử toàn luồng tại trình duyệt | 2 | FE-02–03, BE-05, AWS-04 | Bị chặn | 18/12/2026 | Đã chuẩn bị sẵn biểu mẫu và các ca T01–T04 trong [tài liệu kiểm thử/bàn giao](docs/frontend/aws-image-demo-and-handoff.md). Đang chờ TV1 (Sơn) & TV2 (Huy) cấu hình môi trường Render thử và quyền IAM AWS thật cho Spring Boot để chạy trình duyệt và thu ảnh minh chứng. |
| FE-05 | TV4 (Hương) | Điều phối demo và bàn giao phần giao diện | 2 | FE-04 | Đang làm | 18/12/2026 | Đã hoàn thiện checklist trình duyệt, kịch bản chuyển người 6 phút, bảng file/hàm bàn giao và tài liệu vấn đáp tại [docs/frontend/aws-image-demo-and-handoff.md](docs/frontend/aws-image-demo-and-handoff.md). Còn quay clip dự phòng sau khi xong FE-04. [Nhật ký FE-05](reports/frontend/progress-log.md#fe-05-điều-phối-demo-và-bàn-giao-phần-giao-diện). |

## Phân công đã chốt

Mỗi thành viên theo dõi các task mang mã vai trò của mình trong bảng.

- TV1 (Sơn) phụ trách tích hợp Spring Boot.
- TV2 (Huy) phụ trách hạ tầng và vận hành AWS.
- TV3 (Minh) phụ trách lambda xử lý ảnh.
- TV4 (Hương) phụ trách giao diện và kiểm thử trình duyệt.

## Ví dụ cách cập nhật

Ví dụ minh họa. Sau khi thử trigger, người phụ trách cập nhật dòng AWS-02 thành **Chờ kiểm tra**, điền ngày, ghi “Upload ảnh thử đã gọi Lambda, log theo jobId” và dán đường dẫn minh chứng. Khi ca kiểm thử đạt và phần việc đã được review, cập nhật dòng đó thành **Hoàn thành** và ghi ngày xác nhận.
