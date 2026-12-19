# Nhật ký xử lý ảnh AWS

## IMG-01 — Ảnh mẫu và kiểm tra đầu vào

- Ngày kiểm tra: 06/12/2026. Trạng thái: **Hoàn thành** theo tiêu chí kế hoạch v1.3: có ảnh ngang, dọc, nhỏ, hỏng và kiểm tra định dạng/kích thước.
- Bộ mẫu tổng hợp và lệnh tái tạo: [`img01/README.md`](../../img01/README.md), [`generate_samples.py`](../../img01/generate_samples.py). Có thêm PNG trong suốt, ảnh xoay EXIF và APNG để kiểm tra hợp đồng BE-01 v1.3.
- Bộ kiểm tra: [`input_validation.py`](../../img01/input_validation.py) kiểm tra byte ảnh thật, MIME nếu được cung cấp, 4 MiB, 25 triệu pixel, ảnh động và ảnh hỏng; trả ảnh đã chỉnh hướng EXIF cho IMG-02.
- Minh chứng: chạy `python img01/generate_samples.py` và `python -m unittest discover -s img01 -p 'test_*.py' -v`: **5/5 test đạt**. Test bao gồm đúng ngưỡng 4 MiB và vượt 1 byte, ảnh vượt 25 triệu pixel, ảnh hỏng, GIF, APNG, MIME không khớp, các ảnh mẫu hợp lệ.
- Phạm vi: kiểm tra tại máy cục bộ. IMG-02 nhận `ValidatedImage.image` và đóng ảnh sau khi dùng; mã IMG-03 ghi kết quả AWS được ghi nhận bên dưới.

## IMG-02 — Thumbnail và ảnh có watermark

- Ngày kiểm tra: 06/12/2026. Trạng thái: **Hoàn thành** theo tiêu chí tạo hai file đúng tỷ lệ, watermark nhìn rõ và ảnh nhỏ không phóng to.
- Mã: [`image_processing.py`](../../img01/image_processing.py), [`render_watermark.py`](../../img01/render_watermark.py), [`watermark.png`](../../img01/watermark.png). PNG watermark được dựng từ favicon.svg hiện có; đã mở ảnh detail thử để kiểm tra vị trí và độ rõ.
- Test: ảnh ngang, dọc, nhỏ, EXIF xoay giữ tỷ lệ; PNG alpha thành nền trắng; watermark chỉ có trên detail. `python -m unittest discover -s img01 -p 'test_*.py' -v`: **13/13 test đạt** tính cả IMG-01/03.
- Giới hạn: chưa đo dung lượng ảnh theo từng mẫu; đó là IMG-04.

## IMG-03 — Lưu đầu ra và cập nhật trạng thái

- Ngày kiểm tra: 06/12/2026. Trạng thái: **Hoàn thành** theo phạm vi mã xử lý IMG-03. AWS-02 đã triển khai Lambda/trigger và AWS-04 đã kiểm tra độc lập trên tài khoản thật; xem [biên bản AWS-02–04](../../aws02-04/ket-qua-nghiem-thu.json).
- Mã: [`lambda_handler.py`](../../img01/lambda_handler.py). S3 ObjectCreated → claim PENDING có điều kiện → kiểm tra/tạo ảnh → PUT hai file → cập nhật READY có điều kiện. Ảnh hỏng FAILED/INVALID_IMAGE, lỗi PUT FAILED/OUTPUT_WRITE_FAILED; event lặp và READY cạnh tranh timeout được xử lý.
- Test: fake S3/DynamoDB xác nhận có đủ hai object trước lúc ghi READY, không ghi READY khi PUT thứ hai lỗi, ảnh hỏng có mã lỗi, event lặp không chạy lại, trạng thái timeout thắng ghi muộn. `python -m unittest discover -s img01 -p 'test_*.py' -v`: **13/13 test đạt** tính cả IMG-01/02.
- Mã mới đã chạy trên AWS thật: ca JPEG `READY` có hai output; ca ảnh hỏng `FAILED/INVALID_IMAGE` không có output; log tra được theo jobId. Bằng chứng chi tiết trong biên bản AWS-04. Tích hợp Spring Boot vẫn thuộc BE-02–05.

## Đối soát IMG-01–05 ngày 18/12/2026

- Chạy lại 13/13 test IMG-01–03 đạt; giữ Hoàn thành theo phạm vi cũ. Chưa phát lại T05 trên AWS dev trong lượt đối soát này.
- IMG-04 chưa có báo cáo đo theo bộ mẫu; số liệu một ca JPEG AWS-04 chưa đủ để nghiệm thu bộ đo. IMG-05 chưa có bàn giao kết quả đo phụ thuộc IMG-04. Hai task giữ Chưa làm.
- [Biên bản kiểm tra](../progress-review-2026-12-18.md).
