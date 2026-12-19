# Đối soát tiến độ AWS UTEGear ngày 18/12/2026

Đối chiếu code tại `f63c8e9`, nhánh `origin/main` sau fetch và phần tài liệu v1.4 đang sửa. Không deploy, không sửa tài khoản hay chạy lại tác vụ AWS. Phân công giữ theo kế hoạch nhóm: Sơn backend, Huy AWS, Minh Lambda, Hương giao diện. Kiểm tra này xác nhận phạm vi và minh chứng có trong repo; không coi test mock là nghiệm thu Render/AWS thật.

## Kết quả và quyết định trạng thái

| Mã | Kết quả đối chiếu | Quyết định |
|---|---|---|
| BE-01 | Hợp đồng, mô hình và mock đã có trong main qua PR #6/#7; test frontend đối chiếu mock được phục vụ với hợp đồng. | Giữ Hoàn thành. |
| BE-02 | Có controller ADMIN, đăng ký/upload chống trùng và test HTTP/service/store. Đã merge PR #9/#14. | Giữ Chờ kiểm tra: còn cần HTTP 202, job DynamoDB và object S3 từ chính backend Render thử. |
| BE-03 | Có GET trạng thái, preview ADMIN, cập nhật timeout có điều kiện và test. Đã merge PR #10/#15. | Giữ Chờ kiểm tra: cần đọc trạng thái và cả hai preview từ Render với quyền AWS thật. |
| BE-04 | Có service áp dụng, repository/khóa phiên bản, migration V7, route public và DTO. Đã merge PR #11/#16. | Giữ Chờ kiểm tra: cần nghiệm thu áp dụng/đổi ảnh và quyền public trên Render. |
| BE-05 | Có AwsImageFlowTest và bộ hồi quy. Code đã vào main qua PR #12. Lượt này dùng H2 và AWS SDK mock; các test PostgreSQL Testcontainers vẫn bị bỏ qua khi thiếu Docker. | Giữ Chờ kiểm tra: không coi kết quả này là chạy lại PostgreSQL 18 hay luồng AWS thật. |
| AWS-01 | Ngày 06/12 mới có bằng chứng môi trường và IAM Lambda. Sau đó đã bổ sung policy/role Spring Boot, kiểm tra bằng role hạn chế tại local. | Đính chính sang Đang làm ngày 18/12: vẫn thiếu danh tính/cấu hình/bàn giao Render thử và kiểm tra từ chính dịch vụ đó. Đây là phần Huy phụ trách, Sơn phối hợp test API; không chuyển trách nhiệm cấu hình sang task backend. |
| AWS-02–05 | Có vận hành, biên bản AWS-04 ngày 06/12 và bộ minh chứng AWS-05. Biên bản bao phủ S3 → Lambda → S3/DynamoDB/CloudWatch. | Giữ Hoàn thành theo phạm vi độc lập đã nghiệm thu. Các task này không xác nhận kết nối backend Render và không chứng minh mọi việc của Huy đã xong. |
| IMG-01–03 | Đủ bộ mẫu, validation, resize/watermark, ghi đầu ra và trạng thái có điều kiện; 13 test chạy lại đạt. Bằng chứng AWS hai ca ở AWS-04. | Giữ Hoàn thành. Test lặp cục bộ không thay nghiệm thu T05 trên AWS dev. |
| IMG-04 | Có kích thước/dung lượng của một ca JPEG trong AWS-04; chưa có báo cáo đo theo bộ ảnh cho IMG-04. | Giữ Chưa làm; không lấy số liệu một ca để đánh dấu hoàn tất bộ đo. |
| IMG-05 | Có README xử lý ảnh, nhưng chưa có bàn giao kết quả đo IMG-04 và mục nghiệm thu riêng IMG-05. | Giữ Chưa làm. |
| FE-01 | Giao diện mock, JSON, trạng thái/polling/retry đã có; test mock chạy lại đạt; nhật ký có kiểm tra trình duyệt local trước đây. PR #8 đã merge tại `1416efa` ngày 18/12. | Chuyển Hoàn thành cho phạm vi mock. Luồng live thuộc FE-02/04. |
| FE-02 | FE live đã ghép vào main tại `a33b0c5`; có kiểm thử upload/refresh preview/apply/retry. | Giữ Chờ kiểm tra: thiếu nghiệm thu trình duyệt với backend Render và AWS thật. |
| FE-03 | Đã merge PR #18 tại `f63c8e9`. Có ưu tiên ảnh AWS và fallback Cloudinary trong templates/JS; 5 test storefront mới đạt trong bộ 94 test. | Giữ Chờ kiểm tra: chưa có kiểm chứng trực quan ảnh AWS thật ở FE-04. |
| FE-04 | Trên nhánh FE-05 có biểu mẫu T01–T04 nhưng các ô chưa có kết quả thực chạy; chưa có ảnh/clip nghiệm thu Render. | Giữ Chưa làm. Checklist chuẩn bị không phải kết quả kiểm thử trình duyệt. |
| FE-05 | Nhánh `origin/docs/fe-05-aws-demo-handoff`, commit `cf61eed`, đã có checklist, kịch bản 6 phút, bảng file/hàm và câu hỏi vấn đáp; nhánh chưa vào main. Nhật ký nhánh ghi IN PROGRESS, chưa có video dự phòng. | Chuyển Đang làm; còn đồng bộ demo với v1.4, FE-04, video và bàn giao/merge. |
| AWS-06/07, IMG-06, BE-06, FE-06 | Chỉ có kế hoạch v1.4; chưa có triển khai/nghiệm thu của phạm vi mới. | Giữ Chưa làm. |

## Minh chứng và lệnh chạy lại

- Frontend: PowerShell lấy danh sách `tests/frontend/*.test.mjs` bằng `Get-ChildItem`, truyền danh sách đường dẫn thực vào `node --test`. Kết quả **94/94 đạt**, không bỏ qua. Trong đó `aws-image-jobs.test.mjs` 11 ca, `aws-storefront-images.test.mjs` 5 ca. Đây là test tự động, không phải phiên trình duyệt trên Render.
- Lambda: `python -m unittest discover -s img01 -p 'test_*.py' -v`: **13/13 đạt**. Bao gồm event lặp, ảnh hỏng, lỗi PUT thứ hai và timeout thắng ghi READY muộn.
- Backend: Maven `clean verify` **BUILD SUCCESS**, 339 test, 0 failure, 0 error, 4 bỏ qua (thiếu Docker cho PostgreSQL Testcontainers); 335 test thực chạy đạt. Lệnh dùng `-Dmaven.repo.local=C:\Users\HUY\.m2\repository` và `-DargLine=-Dnet.bytebuddy.experimental=true` vì máy đang dùng Java 26. Log thô lưu nội bộ tại `.build/progress-review/`, không commit.
- Bằng chứng lịch sử AWS: [AWS-04](../../docs/aws/aws-02-04/ket-qua-nghiem-thu.json), [vận hành](../../docs/aws/aws-02-04/van-hanh.md), [AWS-05](../../docs/aws/aws-05/so-do-va-demo.md). Những tệp này phản ánh ngày 06/12; không xác nhận tài nguyên còn chạy hôm nay.
- Bản nháp FE-05 được đọc tại [commit cf61eed](https://github.com/NgocYuh/UTEgear-AWS/blob/cf61eed/docs/frontend/aws-image-demo-and-handoff.md). Không chép hoặc merge nhánh này trong lần đối soát tài liệu.

## Phần cần nhóm nghiệm thu tiếp

1. Backend Render thử được cấp đúng cấu hình và quyền AWS, kiểm tra BE-02–05 theo cùng jobId. Không dùng website cũ làm môi trường thử khi chưa thống nhất.
2. Hương chạy FE-04 trên môi trường đó, lưu kết quả upload, preview, áp dụng, fallback và quyền truy cập; hoàn thiện video FE-05.
3. Minh hoàn thiện IMG-04/05. Huy và Minh thu bằng chứng T05 trên AWS dev; giữ riêng với T06/T07 mới của v1.4.
4. SQS và phục hồi chỉ triển khai sau theo các task v1.4; giữ Free Plan. Nếu Console đòi nâng gói thì ghi Bị chặn, không tự nâng.

## Bổ sung sau lượt kiểm tra thủ công local

Sau bản đối soát trên, người dùng đã chạy ca hợp lệ bằng Postman và mở trang chi tiết local. Đã ghi nhận POST 202/READY, preview detail, áp dụng ảnh và hai ảnh công khai trả 200. FE-04 đổi từ Chưa làm sang Đang làm; BE-02–05, FE-02–03 giữ Chờ kiểm tra. [Biên bản bổ sung](../backend/aws-local-manual-check-2026-12-18.md) nêu rõ phần đã thấy và phần chưa nghiệm thu. Kết quả Maven sau sửa lỗi HTTP: 340 test, 0 lỗi, 4 bỏ qua.
