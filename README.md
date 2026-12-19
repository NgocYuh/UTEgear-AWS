# UTEGear-AWS

[![Backend CI](https://github.com/NgocYuh/UTEgear-AWS/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/NgocYuh/UTEgear-AWS/actions/workflows/backend-ci.yml)

> Đồ án Điện toán đám mây: tự động tạo thumbnail và watermark trên nền website UTEGear.

Luồng ảnh: **S3 input → Lambda → S3 output**, DynamoDB lưu trạng thái, CloudWatch ghi log và SQS lưu bản ghi lỗi sau retry. Dữ liệu website tiếp tục dùng Supabase, ảnh cũ giữ Cloudinary.

## Bắt đầu tại đây

- [Mục lục tài liệu](docs/README.md).
- [Tiến độ nhóm](docs/planning/Tien-do-AWS-UTEGear.md) và [kế hoạch v1.4](docs/planning/Ke-hoach-cuoi-ky-AWS-UTEGear-v1.4.docx).
- [Hạ tầng và vận hành AWS](docs/aws/README.md).
- [Demo 6 phút](docs/frontend/aws-image-demo-and-handoff.md) và [bàn giao deploy](docs/release/release-handoff-2026-12-19.md).
- [Nhật ký hiện hành](reports/README.md); [tài liệu môn Web/kế hoạch cũ](docs/archive/README.md).

## Nền tảng website được tái sử dụng

Xây dựng website thương mại điện tử UTEGear theo mô hình chuỗi cửa hàng bán lẻ công nghệ chuyên biệt (B2C), phục vụ sinh viên, game thủ và người dùng đam mê công nghệ.

## Công nghệ sử dụng

- **Backend:** Java 21, Spring Boot 3.3.x, Spring Data JPA, Spring Security (JWT), WebSocket (STOMP), Flyway Migration.
- **Frontend:** Thymeleaf Template Engine, HTML5/CSS3, JavaScript (ES6+), Bootstrap 5.3.3, Bootstrap Icons 1.11.3.
- **Cơ sở dữ liệu & Đám mây:** PostgreSQL (Supabase), Cloudinary CDN (quản lý hình ảnh đa phương tiện).
- **Cổng thanh toán:** Tích hợp cổng VNPay Sandbox (hỗ trợ QR-Code, thẻ ATM nội địa NCB).
- **Hỗ trợ dữ liệu:** Python Crawler thu thập và làm sạch danh mục dữ liệu ban đầu.

## Các tính năng chính của hệ thống (Demo Checklist)

### 1. Dành cho Khách hàng & Người dùng (Storefront)
- **Trang chủ & Danh mục sản phẩm:** Phân loại theo Bàn phím cơ, Chuột, Tai nghe, Phụ kiện; hỗ trợ tìm kiếm từ khóa, lọc theo thương hiệu, sắp xếp giá và phân trang.
- **Chi tiết sản phẩm & Tồn kho biến thể:**
  - Lựa chọn màu sắc, biến thể, hiển thị trực quan số lượng tồn kho từng loại Switch (`Còn X sp` / `Hết hàng`).
  - Thử âm thanh switch bàn phím cơ bằng HTML5 Web Audio API, xoay mô hình 3D 360°, đổi chế độ đèn LED RGB.
- **Giỏ hàng thông minh (Smart Cart):**
  - Cho phép **tick chọn từng món hàng muốn mua** thay vì phải thanh toán toàn bộ giỏ.
  - Tự động tính tổng tiền theo các món được chọn; nút "Mua ngay" hỗ trợ mua nhanh trực tiếp.
  - Giữ lại các món chưa chọn trong giỏ hàng sau khi đặt hàng thành công.
- **Thanh toán đa phương thức (Checkout):**
  - Thanh toán khi nhận hàng (COD).
  - Thanh toán trực tuyến qua **Cổng thanh toán VNPay Sandbox** (hỗ trợ quét mã QR, thẻ ATM demo NCB).
  - Tích hợp chọn chi nhánh xuất hàng và thêm nhanh địa chỉ nhận hàng mới.
- **Đánh giá & Nhận xét sản phẩm (Reviews & Rating):**
  - Ràng buộc tài khoản đã mua đơn hoàn tất (`COMPLETED`) mới được đánh giá (chống đánh giá ảo).
  - Chấm điểm 1–5 sao, tối thiểu 50 ký tự, đính kèm link ảnh thật.
  - Tự động cập nhật điểm trung bình sao và số lượt đánh giá của sản phẩm.
- **Sản phẩm đã xem gần đây (Recently Viewed):**
  - Tự động ghi nhớ lịch sử các sản phẩm người dùng đã mở xem và hiển thị ở chân trang chi tiết.
- **Trợ lý tư vấn cấu hình Gear AI (Gear Consultant):**
  - Hộp thoại trò chuyện tư vấn chọn bàn phím, chuột theo tầm giá và nhu cầu sử dụng.

### 2. Dành cho Quản trị viên (Admin)
- **Dashboard quản trị:**
  - Thống kê **Tổng doanh thu thực tế (VNĐ)** từ các đơn hàng giao thành công.
  - Đếm số lượng đơn hoàn tất, đơn đang xử lý, đơn đã hủy.
  - Bảng xếp hạng **Top 5 sản phẩm bán chạy nhất** hệ thống.
- **Quản lý danh mục & Sản phẩm:** Thêm mới, chỉnh sửa thông tin, giá bán, upload ảnh Cloudinary.
- **Quản lý tồn kho theo Chi nhánh:** Quản lý số lượng tồn theo từng cặp `Store + ProductVariant`, hỗ trợ luân chuyển hàng giữa các showroom.
- **Quản lý & Duyệt đơn hàng:** Theo dõi trạng thái đơn (`PENDING` -> `CONFIRMED` -> `SHIPPING` -> `COMPLETED` / `CANCELLED`), kiểm soát trạng thái thanh toán online trước khi duyệt đơn.

## Cấu trúc dự án

- `src/`: ứng dụng Spring Boot, tài nguyên Thymeleaf và kiểm thử.
- `img01/`: Lambda xử lý ảnh, công cụ recovery và mẫu ảnh; giữ đường dẫn để không ảnh hưởng đóng gói.
- `crawler/`: công cụ hỗ trợ thu thập dữ liệu ban đầu; không phải dịch vụ chạy liên tục.
- `docs/`: kế hoạch, tiến độ, AWS, demo và tài liệu kiến trúc/API; bắt đầu từ `docs/README.md`.
- `scripts/`: hướng dẫn script cơ sở dữ liệu và nhập sản phẩm.
- `reports/`: nhật ký AWS hiện hành, số liệu và biên bản; lịch sử môn Web ở `reports/archive/`.
- `.github/`: CI và CODEOWNERS.

## Phân công đồ án AWS

- Sơn (TV1): backend Spring Boot.
- Huy (TV2): hạ tầng và vận hành AWS.
- Minh (TV3): Lambda xử lý ảnh.
- Hương (TV4): giao diện và kiểm thử trình duyệt.

Backend công bố model contract, endpoint contract và JSON mẫu trước. Frontend dùng các JSON
mẫu để làm giao diện song song; việc nối API thật được thực hiện ở task tích hợp riêng.

## Chuẩn bị môi trường

1. Sao chép `.env.example` thành `.env` cho công cụ hỗ trợ nếu cần.
2. Sao chép `src/main/resources/application-local.example.properties` thành
   `src/main/resources/application-local.properties` và điền cấu hình phát triển cục bộ.
3. Tuyệt đối không commit các tệp chứa mật khẩu, URL database thật, JWT secret hoặc API secret.

Các biến ứng dụng cần có: `SPRING_PROFILES_ACTIVE`, `DATABASE_URL`, `DATABASE_USERNAME`,
`DATABASE_PASSWORD`, `JWT_SECRET`, `JWT_EXPIRATION`, `CLOUDINARY_CLOUD_NAME`,
`CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` và `CLOUDINARY_FOLDER`.

Spring Boot không tự đọc file `.env`. Hãy nạp biến bằng IDE, terminal hoặc dùng file
`application-local.properties` đã được Git bỏ qua. Profile `prod` chỉ lấy credential từ biến
môi trường; profile `test` luôn dùng H2 trong bộ nhớ.

## Tài khoản demo / thử nghiệm hệ thống

Dưới đây là thông tin tài khoản mẫu để đăng nhập và trải nghiệm các tính năng của UTEGear:

| Vai trò | Email đăng nhập | Mật khẩu | Quyền hạn & Chức năng |
|---|---|---|---|
| **Quản trị viên (Admin)** | `admin@utegear.vn` | `admin123` | Quản trị hệ thống: Dashboard doanh thu & đơn hàng, top sản phẩm bán chạy, quản lý tồn kho chi nhánh, quản lý danh mục và duyệt đơn hàng |
| **Khách hàng (Customer)** | `user@utegear.vn` | `user1234` | Trải nghiệm mua sắm: chọn từng sản phẩm trong giỏ hàng để thanh toán, thanh toán COD / VNPay Sandbox, lưu địa chỉ giao hàng, viết đánh giá & nhận xét sản phẩm (chọn số sao, tối thiểu 50 ký tự, đính kèm ảnh) |
| **Nhân viên (Employee) — NV-7** | `employee.cn1.1@demo.utegear.test` | `446rDQwwkkLkqRwpDHsl5aBf` | CN-1 — UTEGear Demo: hỗ trợ khách hàng tại `/admin/support`, chỉ truy cập hội thoại thuộc chi nhánh được phân công |
| **Nhân viên (Employee) — NV-8** | `employee.cn1.2@demo.utegear.test` | `_DTlgp4LjuD6jnB9npjz4nR-` | CN-1 — UTEGear Demo: hỗ trợ khách hàng tại `/admin/support`, chỉ truy cập hội thoại thuộc chi nhánh được phân công |
| **Nhân viên (Employee) — NV-9** | `employee.cn1.3@demo.utegear.test` | `vZHMoigQohurmUOzMOc-NOuu` | CN-1 — UTEGear Demo: hỗ trợ khách hàng tại `/admin/support`, chỉ truy cập hội thoại thuộc chi nhánh được phân công |
| **Nhân viên (Employee) — NV-10** | `employee.cn2.1@demo.utegear.test` | `1ZRy5RqF85AQWyZJlct3zDTx` | CN-2 — UTEGear Demo Hà Nội: hỗ trợ khách hàng tại `/admin/support`, chỉ truy cập hội thoại thuộc chi nhánh được phân công |
| **Nhân viên (Employee) — NV-11** | `employee.cn2.2@demo.utegear.test` | `oALq7lcUjSq8IJp6PoXhwFj9` | CN-2 — UTEGear Demo Hà Nội: hỗ trợ khách hàng tại `/admin/support`, chỉ truy cập hội thoại thuộc chi nhánh được phân công |
| **Nhân viên (Employee) — NV-12** | `employee.cn2.3@demo.utegear.test` | `G-CGJgvNacVYMBgzsJoUOQOK` | CN-2 — UTEGear Demo Hà Nội: hỗ trợ khách hàng tại `/admin/support`, chỉ truy cập hội thoại thuộc chi nhánh được phân công |
| **Nhân viên (Employee) — NV-13** | `employee.cn3.1@demo.utegear.test` | `icHjnsEX3w2OVOHaqQ4uNBrf` | CN-3 — UTEGear Demo Đà Nẵng: hỗ trợ khách hàng tại `/admin/support`, chỉ truy cập hội thoại thuộc chi nhánh được phân công |
| **Nhân viên (Employee) — NV-14** | `employee.cn3.2@demo.utegear.test` | `yKQUBL3_YAnps7cUuHP3wmgQ` | CN-3 — UTEGear Demo Đà Nẵng: hỗ trợ khách hàng tại `/admin/support`, chỉ truy cập hội thoại thuộc chi nhánh được phân công |
| **Nhân viên (Employee) — NV-15** | `employee.cn3.3@demo.utegear.test` | `wOlIIkLbxKRGaa8tYGi4fv-e` | CN-3 — UTEGear Demo Đà Nẵng: hỗ trợ khách hàng tại `/admin/support`, chỉ truy cập hội thoại thuộc chi nhánh được phân công |

Các tài khoản trên chỉ dùng cho demo/development. Nhân viên có role `EMPLOYEE` và đăng nhập bằng email; `NV-…` là mã hiển thị. Danh sách email/mật khẩu nhân viên lấy từ report demo local, chưa xác minh lại đăng nhập trên database hiện tại. Mật khẩu có thể khác nếu môi trường đã đặt lại hoặc tạo tài khoản bằng report khác.

## Chạy ứng dụng và kiểm thử

```bash
./mvnw spring-boot:run -Dspring-boot.run.profiles=local
./mvnw -B clean verify
```

Trên Windows, thay `./mvnw` bằng `mvnw.cmd`.

Xem [hướng dẫn cài đặt và demo](docs/setup/setup-and-demo.md) để cấu hình Supabase, Cloudinary,
Flyway và tài khoản QA an toàn. Hướng dẫn không chứa credential thật.

Xem [kế hoạch phát triển](docs/archive/web-course/UTEGear_INCREMENTAL_DEVELOPMENT_PLAN.md), [quy trình nhóm](docs/team/workflow.md) và
[hướng dẫn đóng góp](CONTRIBUTING.md) trước khi bắt đầu một task.

Backend cập nhật [nhật ký Backend](reports/backend/progress-log.md); Frontend cập nhật
[nhật ký Frontend](reports/frontend/progress-log.md) mỗi khi task đổi trạng thái.
