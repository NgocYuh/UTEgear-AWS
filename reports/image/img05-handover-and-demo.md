# IMG-05 — Bàn giao cấu hình ảnh, phân tích số liệu và kịch bản demo (TV3 — Nhật Minh)

Tài liệu bàn giao của thành viên **TV3 (Nhật Minh)** cho phần xử lý ảnh AWS (`img01/`), tổng hợp từ mã nguồn đang chạy trên AWS (`IMG-01`–`IMG-03`), kết quả đo dung lượng `IMG-04` ([`img04-measurement-results.json`](img04-measurement-results.json)) và hướng dẫn bảo vệ theo kế hoạch v1.3.

---

## 1. Bảng cấu hình thông số ảnh hiện hành và cách chỉnh sửa

Toàn bộ mã Lambda xử lý ảnh nằm trong [`img01/`](../../img01/README.md) và được đóng gói bằng [`scripts/build-image-lambda.py`](../../scripts/build-image-lambda.py) (chỉ gồm 4 file runtime: `input_validation.py`, `image_processing.py`, `lambda_handler.py`, `watermark.png` cùng wheel Linux `Pillow==11.3.0`, `boto3==1.44.19`).

| Tham số | Giá trị hiện hành | File & ký hiệu | Cách thay đổi khi cần |
|---|---|---|---|
| Dung lượng tối đa ảnh gốc | `4 MiB` (`4_194_304` byte) | [`img01/input_validation.py`](../../img01/input_validation.py) (`MAX_FILE_BYTES`) | Đổi hằng số và đồng bộ lại giới hạn phía Spring Boot (`AwsImageUploadService.MAX_FILE_BYTES`) & hợp đồng API. |
| Số pixel tối đa ảnh gốc | `25.000.000` pixel | [`img01/input_validation.py`](../../img01/input_validation.py) (`MAX_PIXELS`) | Đổi hằng số `MAX_PIXELS`; kiểm tra trước khi decode toàn ảnh để tránh tốn RAM Lambda (512 MB). |
| Định dạng đầu vào | JPEG và PNG tĩnh (`CONTENT_TYPES`) | [`img01/input_validation.py`](../../img01/input_validation.py) (`validate_image`, `_has_apng_actl`) | Chặn GIF, ảnh động nhiều frame và APNG có chunk `acTL`; tự xoay ảnh theo EXIF bằng `ImageOps.exif_transpose`. |
| Cạnh dài tối đa `thumbnail` | `320` px | [`img01/image_processing.py`](../../img01/image_processing.py) (`make_variants`) | Sửa phần tử `("thumbnail", 320)` → ví dụ `("thumbnail", 400)`. Dùng `Image.thumbnail(..., LANCZOS)` nên giữ tỉ lệ và không phóng to ảnh nhỏ. |
| Cạnh dài tối đa `detail` | `1.200` px | [`img01/image_processing.py`](../../img01/image_processing.py) (`make_variants`) | Sửa phần tử `("detail", 1200)`. |
| Định dạng & chất lượng xuất | JPEG `quality=85, optimize=True` | [`img01/image_processing.py`](../../img01/image_processing.py) (`_encode`) | Sửa tham số `quality` trong `_encode`. PNG có kênh alpha được ghép lên nền trắng (`_white_background`) trước khi lưu JPEG. |
| Ảnh watermark | `watermark.png` (512×512 RGBA) | [`img01/render_watermark.py`](../../img01/render_watermark.py) → [`img01/watermark.png`](../../img01/watermark.png) | Nếu thay logo từ `src/main/resources/static/favicon.svg`, cập nhật script hoặc thay `watermark.png` rồi chạy `python img01/render_watermark.py`. |
| Kích thước, lề, độ mờ watermark | Rộng `20%` ảnh detail, lề `3%` cạnh ngắn, `opacity 75%`, góc dưới phải | [`img01/image_processing.py`](../../img01/image_processing.py) (`make_variants`) | Sửa các hệ số `0.20`, `0.03`, `0.75` trong nhánh `if variant == "detail":`. Thumbnail **không** đóng watermark. |

### Quy trình kiểm thử & đóng gói lại khi chỉnh cấu hình

1. Chạy lại toàn bộ unit test cục bộ (phải đạt 100% sau khi cập nhật kỳ vọng test nếu đổi kích thước):
   ```powershell
   python -m unittest discover -s img01 -p "test_*.py" -v
   ```
2. Chạy lại script đo dung lượng 10 ảnh để cập nhật số liệu mới:
   ```powershell
   python img01/measure_images.py
   ```
3. Đóng gói lại file ZIP cho Lambda Python 3.12 x86_64 và bàn giao cho TV2 (Huy) cập nhật lên AWS theo [`docs/aws/aws-02-04/van-hanh.md`](../../docs/aws/aws-02-04/van-hanh.md):
   ```powershell
   python -m pip download -r img01/requirements-lambda.txt --only-binary=:all: --platform manylinux2014_x86_64 --python-version 312 --implementation cp --abi cp312 -d .build/aws02/wheels
   python scripts/build-image-lambda.py
   ```

---

## 2. Giải thích kết quả đo dung lượng 10 ảnh (`IMG-04`)

Đo bằng `python img01/measure_images.py` trên **10 ảnh** có sẵn trong repository (5 ảnh mẫu tổng hợp ở `img01/samples/` và 5 ảnh banner/sản phẩm gaming gear ở `src/main/resources/static/images/banners/`):

| Nhóm / Mẫu ảnh | Kích thước gốc | Gốc (byte) | Thumbnail (px / byte) | Giảm thumb | Detail (px / byte) | Thời gian local |
|---|---:|---:|---:|---:|---:|---:|
| `img01/samples/landscape.jpg` | 640×360 | 8.884 | 320×180 / 2.857 | **67,84%** | 640×360 / 9.872 | 36,86 ms |
| `img01/samples/portrait.png` | 360×640 | 2.864 | 180×320 / 2.966 | -3,56% | 360×640 / 8.089 | 47,62 ms |
| `img01/samples/small.jpg` | 80×60 | 1.356 | 80×60 / 1.003 | **26,03%** | 80×60 / 1.120 | 12,51 ms |
| `img01/samples/transparent.png` | 120×90 | 484 | 120×90 / 1.466 | -202,89% | 120×90 / 1.705 | 18,06 ms |
| `img01/samples/exif-rotated.jpg` | 120×80 *(→80×120)* | 1.503 | 80×120 / 1.223 | **18,63%** | 80×120 / 1.469 | 36,93 ms |
| `banners/home-compact-hero.png` | 1536×1024 | 1.921.355 | 320×213 / 12.568 | **99,35%** | 1200×800 / 104.172 | 313,30 ms |
| `banners/home-compact-mouse.png` | 1536×1024 | 2.119.867 | 320×213 / 7.749 | **99,63%** | 1200×800 / 98.803 | 149,66 ms |
| `banners/home-compact-headset.png` | 1536×1024 | 2.073.901 | 320×213 / 8.878 | **99,57%** | 1200×800 / 99.777 | 182,00 ms |
| `banners/home-flash-sale.jpg` | 1240×130 | 105.913 | 320×34 / 8.000 | **92,45%** | 1200×126 / 53.305 | 37,32 ms |
| `banners/home-main.jpg` | 920×420 | 58.200 | 320×146 / 7.655 | **86,85%** | 920×420 / 37.580 | 79,41 ms |

### Tóm tắt số liệu khi trình bày
- **Tổng hợp 10 ảnh:** Tổng dung lượng gốc **6.294.327 byte (~6,00 MiB)** giảm xuống còn **54.365 byte (~53,1 KiB)** cho toàn bộ 10 thumbnail — **tỷ lệ giảm gộp 99,14%**, trung vị theo từng ảnh **77,34%**.
- **Nhóm ảnh kích thước lớn (> 320 px, 7 ảnh):** Tỷ lệ giảm gộp đạt **99,19%**; riêng 3 ảnh sản phẩm gaming gear PNG ~2 MiB (`hero`, `mouse`, `headset`) đều giảm xuống chỉ còn **7,7–12,6 KiB** ở bản thumbnail và **~99–104 KiB** ở bản detail có watermark.
- **Nhận xét kỹ thuật cho hai ảnh nhỏ PNG (`portrait.png` 2,8 KB và `transparent.png` 484 B):** Đây là ảnh đồ họa tổng hợp mảng phẳng nén PNG siêu nhỏ (< 3 KB). Khi xuất sang JPEG có nền trắng và header Huffman chuẩn, dung lượng file tăng nhẹ lên ~1,5–3 KB — điều này bình thường với ảnh icon/đồ họa tổng hợp siêu nhỏ và không ảnh hưởng mục tiêu tiết kiệm băng thông cho ảnh chụp sản phẩm thực tế.
- **Thời gian xử lý cục bộ (Python/Pillow trên Windows):** Trung vị **42,47 ms** (nhanh nhất **12,51 ms**, chậm nhất **313,30 ms** cho ảnh 1536×1024).
- **Đối chiếu với AWS thật (`AWS-04`):** Trong [`docs/aws/aws-02-04/ket-qua-nghiem-thu.json`](../../docs/aws/aws-02-04/ket-qua-nghiem-thu.json), mẫu `landscape.jpg` (8.884 byte) chạy qua S3 → Lambda trên `ap-southeast-2` tạo đúng `thumbnail.jpg` **2.857 byte (320×180)** và `detail.jpg` **9.872 byte (640×360)** — khớp chính xác từng byte với kết quả đo cục bộ. *(Lưu ý: thời gian end-to-end từ upload S3 tới `READY` trên AWS thật cần đo trực tiếp trên phiên AWS của nhóm khi chạy nghiệm thu tích hợp).*

---

## 3. Kịch bản demo phần TV3 (Mốc 2:10–3:30 trong kịch bản 6 phút)

Kịch bản điều phối v1.4 hiện hành ở [bàn giao chung](../../docs/frontend/aws-image-demo-and-handoff.md). Giữ mốc thời gian này; ba ca của nhóm gồm hợp lệ, sự kiện lặp READY và lỗi thực thi/chạy lại từ SQS đã chuẩn bị trước. Phần ảnh hỏng dưới đây là ca giải thích bổ sung hoặc phương án demo khi môi trường SQS chưa sẵn sàng, không thay thế minh chứng phục hồi AWS-07.

1. **Mở đầu (15 giây):** Tiếp nhận phần TV2 vừa tra log CloudWatch theo `jobId`, TV3 chuyển sang bucket S3 Output và bảng DynamoDB.
2. **Kiểm tra 2 file đầu ra trên S3 Output (25 giây):**
   - Chỉ đúng đường dẫn `jobs/{jobId}/thumbnail.jpg` và `jobs/{jobId}/detail.jpg`.
   - Mở trực tiếp 2 ảnh đã tải về để đối chiếu: `thumbnail.jpg` kích thước nhỏ (≤ 320 px), không có watermark; `detail.jpg` (≤ 1.200 px) có logo UTEGear mờ 75% ở góc dưới phải.
3. **Đối chiếu DynamoDB + ca ảnh lỗi / sự kiện lặp (40 giây):**
   - Mở item `READY` trong DynamoDB: chỉ `input` (độ phân giải gốc, byte), `outputs` (`thumbnail` và `detail` width/height/sizeBytes) và `outputKeys`.
   - Mở item `FAILED`: chỉ `error.code = "INVALID_IMAGE"`, `outputs = null` và S3 Output có `0` object.
   - Giải thích cơ chế chống **sự kiện lặp (T05)**: Lambda đọc nhất quán (`ConsistentRead=True`), claim PENDING có điều kiện và cấp attemptId. Theo IMG-06 hiện hành: event gặp READY trả `SKIPPED / JOB_ALREADY_READY`, giữ kết quả; event gặp PROCESSING chưa giải quyết ném `PROCESSING_UNRESOLVED` để native retry tiếp tục tới SQS khi thất bại. FAILED lỗi ảnh được bỏ qua, FAILED lỗi thực thi tiếp tục báo lỗi. Không mô tả mọi event trùng là thành công SKIPPED.

---

## 4. Bài tập tự sửa nhanh & Câu hỏi luyện vấn đáp

### Bài tự sửa trực tiếp (theo [`docs/planning/Huong-dan-agent-UTEGear.md`](../../docs/planning/Huong-dan-agent-UTEGear.md))
- **Đề bài mẫu:** Đổi kích thước tối đa thumbnail từ `320` px sang `400` px.
  1. Sửa `("thumbnail", 320)` → `("thumbnail", 400)` trong [`img01/image_processing.py`](../../img01/image_processing.py).
  2. Cập nhật kỳ vọng kích thước trong [`img01/test_image_processing.py`](../../img01/test_image_processing.py) (`(320, 180)` → `(400, 225)` v.v.) và [`img01/test_lambda_handler.py`](../../img01/test_lambda_handler.py).
  3. Chạy `python -m unittest discover -s img01 -p "test_*.py" -v` để xác nhận toàn bộ test pass. *(Chỉ thực hành khi được yêu cầu lúc vấn đáp; bình thường giữ nguyên `320` px theo hợp đồng v1.3).*

### 5 câu hỏi vấn đáp trọng tâm cho TV3
1. **Tại sao phải chỉnh hướng EXIF (`ImageOps.exif_transpose`) trước khi resize?**  
   Ảnh chụp điện thoại có thể lưu pixel ngang nhưng gắn thẻ EXIF xoay 90°. Nếu resize trước khi xoay sẽ tính sai tỉ lệ/cạnh dài và làm ảnh đầu ra bị xoay ngược.
2. **Tại sao phải chuyển PNG trong suốt qua nền trắng (`_white_background`) trước khi lưu JPEG?**  
   JPEG không hỗ trợ kênh alpha. Nếu ép chuyển `RGBA → RGB` trực tiếp, vùng trong suốt thường bị đen; ghép lên nền trắng giữ hình sản phẩm sạch sẽ khi hiển thị trên web.
3. **Tại sao chỉ ghi `READY` vào DynamoDB sau khi `put_object` thành công cả `thumbnail.jpg` lẫn `detail.jpg`?**  
   Để đảm bảo bất biến dữ liệu: nếu PUT file thứ hai bị lỗi (mất mạng/quyền), Lambda chuyển job thành `FAILED` với mã `OUTPUT_WRITE_FAILED` thay vì báo `READY` giả khiến backend/admin đọc nhầm file chưa tồn tại.
4. **Nếu S3 kích hoạt Lambda 2 lần cho cùng một `jobId`, hoặc Lambda chạy quá 5 phút bị backend đánh dấu `PROCESSING_TIMEOUT` thì xử lý thế nào?**  
   Bước nhận job dùng `ConditionExpression` `#status = :pending AND inputKey = :key` nên lần gọi thứ 2 bị từ chối (`ALREADY_CLAIMED` / `JOB_NOT_PENDING`). Bước ghi cuối `READY`/`FAILED` dùng điều kiện `#status = :processing AND processingStartedAt = :started` nên kết quả ghi muộn không ghi đè được trạng thái `FAILED` do timeout của backend.
5. **Tại sao ảnh nhỏ hơn 320 px không được phóng to lên 320 px?**  
   Phóng to ảnh nhỏ vừa làm mờ/vỡ hạt, vừa tăng dung lượng file vô ích; dùng `Image.thumbnail()` giữ nguyên kích thước gốc khi ảnh đã nhỏ hơn ngưỡng.
