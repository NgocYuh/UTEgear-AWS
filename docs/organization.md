# Bản đồ thư mục sau khi sắp xếp

Mục tiêu: giữ mã chạy ứng dụng ở vị trí cũ, gom tài liệu theo mục đích và tách lịch sử môn Web khỏi tiến độ AWS hiện hành. Không thay đổi chức năng, cấu hình AWS/Render hoặc chạy lại test trong lượt sắp xếp này.

| Trước đây ở gốc repo | Hiện tại |
|---|---|
| Kế hoạch v1.4, tiến độ, hướng dẫn agent | `docs/planning/` |
| `aws01-kiem-tra/` | `docs/aws/aws-01/` |
| `aws02-04/` | `docs/aws/aws-02-04/` |
| `aws05/` | `docs/aws/aws-05/` |
| `aws06-07/` | `docs/aws/aws-06-07/` |
| Kế hoạch ban đầu và phương án PostgreSQL đã bỏ | `docs/archive/planning/` |
| PRODUCT và kế hoạch phát triển môn Web | `docs/archive/web-course/` |
| Bàn giao deploy cuối trong reports | `docs/release/` |
| Biên bản đối soát tiến độ cũ ở reports | `reports/reviews/` |
| Review frontend, ý tưởng/roadmap và release của môn Web | `docs/archive/web-course/` |

Nhật ký `reports/backend/progress-log.md` và `reports/frontend/progress-log.md` hiện chỉ giữ các task AWS. Nội dung môn Web cũ được tách nguyên văn vào `reports/archive/web-course/`; liên kết tới các mục lịch sử được điều chỉnh theo nơi lưu mới.

## Mã nguồn và công cụ

- `src/`: backend Spring Boot và giao diện website.
- `img01/`: Lambda xử lý ảnh; giữ nguyên tên/path để không làm đổi lệnh đóng gói hiện có.
- `crawler/`, `tests/`, `scripts/`: giữ nguyên vị trí. Script dựng ảnh minh chứng AWS-05 chỉ cập nhật đường dẫn thư mục output.
- `.mvn/`, `mvnw`, `mvnw.cmd`, `pom.xml`, `Dockerfile` giữ ở gốc. Docker context bỏ qua `.build/` và mã Lambda riêng.

## File riêng trên máy

Trong workspace `Project_CK`, `_local/` chứa bộ cài, Maven cache cũ, log và bản kế hoạch bên ngoài repo. `.github` tooling ẩn ngoài repo được giữ nguyên.

Các bản nháp cục bộ trước khi cập nhật checkout được sao lưu kèm manifest ở `.build/local-drafts-before-organization/`. File bí mật bị Git ignore không được đưa vào commit. VS Code cục bộ được cấu hình ẩn `.build/`, `target/` và cache Python; có thể mở trực tiếp bằng đường dẫn khi cần.

Mở [mục lục tài liệu](README.md) để tìm bản hiện hành. Các lệnh trong tài liệu chạy từ gốc repository trừ khi có chỉ dẫn khác.

## Đối chiếu sau sắp xếp

Đã gom 41 file tài liệu/minh chứng, đối chiếu đường dẫn Markdown và các file Word. Mã trong `src/`, `img01/`, `crawler/` và `tests/` giữ nguyên so với main đã merge PR #25; README của Lambda chỉ đổi liên kết tài liệu. Ảnh, JSON minh chứng và Word được giữ nguyên nội dung khi chuyển chỗ. Không chạy test ứng dụng, không gọi API cloud và không deploy trong lượt này.
