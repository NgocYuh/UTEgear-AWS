# UTEGear — BE-01: Hợp đồng AWS image jobs

Bản v1.4, ngày 19/12/2026 (BE-06). TV1 (Sơn) phụ trách theo kế hoạch cuối kỳ. Huy chốt thông số ảnh, giới hạn upload và quy tắc job treo cho triển khai; đây là hợp đồng thiết kế, chưa xác nhận hành vi đã chạy trên Render. Phạm vi gồm đặc tả API, mô hình dữ liệu và [mock JSON](mock/aws-image-jobs.json).

## 1. Luồng ảnh và quy ước

Admin tải JPG/PNG vào S3. Lambda tạo thumbnail 320 px và ảnh chi tiết tối đa 1.200 px có watermark, ghi kết quả vào S3 và trạng thái vào DynamoDB. PostgreSQL giữ tham chiếu ảnh đã áp dụng. Hai bucket S3 riêng tư. Ảnh cũ và luồng import tiếp tục dùng Cloudinary.

`productId` là số nguyên dương (Java Long, PostgreSQL BIGINT, DynamoDB Number). `jobId` là UUID v4 chữ thường do Spring Boot cấp. JSON dùng camelCase, thời gian ISO 8601 UTC, kích thước px và dung lượng byte. Các API quản trị yêu cầu Bearer token và role ADMIN.

## 2. API

Base admin: `/api/admin/products/{productId}/aws-image-jobs`.

| Method | Path | Request | Thành công |
|---|---|---|---|
| POST | Base admin | Multipart `file`, header `Idempotency-Key` | 202 với productId, jobId, status, statusUrl. Location bằng statusUrl. |
| GET | Base admin + `/{jobId}` | — | 200 JSON trạng thái. |
| GET | Base admin + `/{jobId}/preview/{variant}` | variant là thumbnail hoặc detail | 200 ảnh nhị phân khi READY. |
| POST | Base admin + `/{jobId}/apply` | JSON `{"expectedImageVersion":0}` | 200 với productId, jobId, status, isApplied, imageVersion, appliedAt, thumbnailUrl, detailUrl. |
| GET | `/api/products/{productId}/aws-images/{jobId}/{variant}` | variant là thumbnail hoặc detail | 200 ảnh nhị phân nếu sản phẩm ACTIVE và job đang được áp dụng. |

GET trạng thái, preview và ảnh công khai trả `Cache-Control: no-store`. API admin đối chiếu job với sản phẩm ở URL. Job sai sản phẩm trả 404. Route public kiểm tra tham chiếu PostgreSQL, trả 404 khi chưa công bố, khi ảnh đã bị thay thế hoặc khi sản phẩm không ACTIVE. Preview dùng fetch có Bearer token, đọc blob rồi tạo URL tạm và giải phóng khi đóng hoặc thay ảnh. Không có route public cho ảnh gốc.

### 2.0 Thông số ảnh và giới hạn upload đã chốt

- Chấp nhận JPEG và PNG tĩnh; từ chối file rỗng, định dạng khác và PNG động (APNG). Backend kiểm tra MIME khai báo và dung lượng; Lambda xác minh byte thực tế, số frame và định dạng trước khi xử lý. Ảnh lỗi hoặc APNG bị từ chối với `INVALID_IMAGE` hoặc `UNSUPPORTED_FORMAT` tương ứng.
- Tối đa **4 MiB = 4.194.304 byte/tệp** (được phép bằng đúng giới hạn) và **25.000.000 pixel** (rộng × cao, được phép bằng đúng giới hạn). Dung lượng vượt giới hạn trả `400 FILE_TOO_LARGE`; kích thước pixel vượt giới hạn trả job `FAILED` với `IMAGE_TOO_LARGE`.
- Giới hạn request multipart tối thiểu **5 MiB = 5.242.880 byte** và file tối thiểu 4 MiB trong cấu hình backend, đồng thời kiểm tra riêng giới hạn file 4 MiB cho API AWS. Cấu hình hiện tại dùng chung `CLOUDINARY_MAX_FILE_SIZE` và mặc định 5MB cho cả file/request; BE-02 phải kiểm tra giá trị thực tế tại môi trường thử, xử lý phần phụ multipart, kiểm thử sát ngưỡng và giữ nguyên hành vi Cloudinary. Không khẳng định Render đã được kiểm tra.
- Chỉnh hướng theo EXIF trước khi resize; giữ tỷ lệ, không phóng to. Cạnh dài thumbnail tối đa **320 px**, detail tối đa **1.200 px**. Cả hai xuất JPEG chất lượng **85**, chuyển PNG có alpha sang nền trắng. Thumbnail không watermark.
- Detail đóng watermark bằng biểu tượng UTEGear hiện có `src/main/resources/static/favicon.svg`, chuẩn bị bản PNG trong suốt đóng gói cùng Lambda; rộng 20% chiều rộng ảnh detail, không quá kích thước ảnh, lề 3% cạnh ngắn, góc dưới phải, opacity 75%. Minh kiểm tra độ rõ trên ảnh nhỏ và ghi nhận kết quả; font/logo khác chỉ thay sau khi nhóm thống nhất.

### 2.1 Upload và retry

1. FE sinh UUID v4 mới cho mỗi lượt tải chủ động. Thiếu key hoặc key sai định dạng trả `400 INVALID_REQUEST`. Cùng cặp productId/key và cùng byte ảnh dùng lại một jobId. Nếu byte ảnh khác, trả `409 IDEMPOTENCY_KEY_CONFLICT`.
2. Spring Boot đăng ký cặp productId/key, fingerprint SHA-256 của tệp và job PENDING bằng một thao tác nguyên tử trong DynamoDB trước PUT. Bản đăng ký giữ cùng vòng đời job. Đọc nhất quán mạnh khi xác minh đăng ký hoặc xử lý retry. Kiểm tra file rỗng, dung lượng và MIME khai báo ở Backend, Lambda xác minh nội dung thật.
3. PUT dùng key S3 cố định và điều kiện chỉ tạo nếu object chưa tồn tại. Nếu đã có object hoặc kết quả PUT chưa rõ, xác minh đúng object trước khi trả thành công. Retry song song giữ nguyên job và object. Upload đã xác nhận trả 202 trên cùng job, với trạng thái quan sát được. Job đã FAILED không khởi động lại bằng key cũ.
4. **Chưa xác nhận đăng ký job** trả `503 SERVICE_UNAVAILABLE`, không có statusUrl. FE thử lại cùng tệp và key. Nếu lần trước đã đăng ký thành công, retry sẽ dùng lại job đó.
5. **Đã đăng ký job, chưa xác nhận PUT** trả `503 UPLOAD_UNCERTAIN` có details.jobId và details.statusUrl. FE tra GET mỗi 2 giây trong tối đa 30 giây, dừng ở READY/FAILED. Hết thời gian hiển thị **Kiểm tra lại** và giữ mã job. Nếu GET trả 404 cho mã đã cấp, báo lỗi tra cứu và giữ key để kiểm tra hoặc thử lại cùng tệp. Nếu mất toàn bộ phản hồi POST, retry dùng cùng key. FE không tự tạo lượt tải mới trong các trường hợp này.
6. **Upload thất bại dứt khoát** trả `502 UPLOAD_FAILED` kèm mã nếu đã tạo job. Chỉ chuyển PENDING → FAILED khi đã xác định không còn PUT chưa rõ kết quả cho job. Khi xác nhận FAILED, admin có thể chủ động bắt đầu lượt tải mới bằng key mới.

### 2.2 Trạng thái và preview

GET trả productId, jobId, status, createdAt, updatedAt, input, outputs, error, isApplied và imageVersion. Input có contentType, sizeBytes, width, height. Kích thước là null cho đến khi xác minh. Outputs là null khi chưa READY. Khi READY, cả thumbnail và detail có contentType, width, height, sizeBytes và previewUrl. Error chỉ có khi FAILED. isApplied và imageVersion lấy từ PostgreSQL.

imageVersion thuộc sản phẩm và GET trả cả khi job đang xem chưa được áp dụng. Phiên bản là 0 khi chưa từng áp dụng. Mỗi lần đổi tham chiếu tăng một, kể cả thao tác bỏ ảnh nếu được bổ sung sau này. Preview chưa READY trả `409 JOB_NOT_READY`, object READY thiếu hoặc không đọc được trả `503 OUTPUT_UNAVAILABLE`.

### 2.3 Áp dụng và xung đột

- ACTIVE và INACTIVE đều được tải ảnh, xem trạng thái và preview. Chỉ ACTIVE được Apply. INACTIVE trả `409 PRODUCT_NOT_ACTIVE`. DELETED trả 404.
- FE gửi expectedImageVersion lấy từ GET khi admin xác nhận Apply. Khi mất phản hồi, FE tra lại isApplied hoặc retry đúng phiên bản ban đầu. Chỉ gửi phiên bản mới sau khi tải lại và admin xác nhận thao tác mới.
- Kiểm tra ACTIVE và tham chiếu hiện tại trong giao dịch PostgreSQL. Nếu job đã là ảnh hiện tại, trả lại tham chiếu và giữ nguyên appliedAt cùng imageVersion. Trường hợp này không cần đọc lại ảnh từ S3.
- Khi đổi ảnh, job phải READY và cả hai output truy cập được. Kiểm tra ACTIVE và đối chiếu phiên bản tại thời điểm ghi, kể cả lần ghi đầu tiên. Nếu phiên bản đã đổi, trả `409 IMAGE_VERSION_CONFLICT`. Nếu khớp, ghi tham chiếu và tăng phiên bản trong cùng giao dịch.
- Ca kiểm tra bắt buộc: A áp dụng từ phiên bản 0 lên 1, B từ 1 lên 2, retry A với phiên bản 0 nhận 409 và ảnh hiện tại vẫn là B.

## 3. Dữ liệu dùng chung

| Kho | Mô hình logic đề xuất |
|---|---|
| S3 input | `jobs/{jobId}/original`. Bucket input phát ObjectCreated gọi Lambda. |
| S3 output | `jobs/{jobId}/thumbnail.jpg` và `jobs/{jobId}/detail.jpg`. Bucket output không kích hoạt Lambda này. |
| DynamoDB job | PK jobId String. Lưu productId, inputKey, status, timestamps, input, outputKeys, outputs, error và uploadState nội bộ (REGISTERED, CONFIRMED, REJECTED). |
| DynamoDB đăng ký upload | Bản ghi duy nhất theo productId/key, lưu fingerprint và jobId. Có thể dùng prefix cho item đăng ký trong cùng bảng. Ánh xạ và job được tạo cùng nhau. |
| PostgreSQL | Bảng ứng viên product_aws_image gồm product_id BIGINT PK/FK, job_id UUID UNIQUE, thumbnail_key, detail_key, applied_at timestamptz, image_version BIGINT. |

Spring Boot tạo PENDING, Lambda chuyển PENDING → PROCESSING khi job và inputKey khớp event. Chỉ ghi READY và metadata khi cả hai output đã ghi thành công. Ảnh hỏng hoặc lỗi cuối cùng chuyển PROCESSING → FAILED. Spring Boot có thể chuyển PENDING → FAILED theo quy tắc upload. Dùng cập nhật có điều kiện và chỉ cho phép mở lại job theo mục 3.2. Ghi log theo jobId, không công bố credential.

### 3.1 Xử lý job treo đã chốt

- Cấu hình Lambda xử lý ảnh timeout **60 giây**. Khi nhận event hợp lệ, chỉ một lần gọi được chuyển `PENDING → PROCESSING` bằng điều kiện; lưu `processingStartedAt` UTC và `attemptId` UUID v4 mới cho từng lượt. Event trùng khi job đã PROCESSING hoặc ở trạng thái cuối không khởi chạy thêm xử lý và không ghi đè kết quả.
- Khi admin gọi GET trạng thái và thấy `PROCESSING` quá **5 phút** kể từ `processingStartedAt`, backend thử cập nhật có điều kiện: chỉ chuyển sang `FAILED`/`PROCESSING_TIMEOUT` nếu status vẫn là PROCESSING và `productId`, `processingStartedAt`, `attemptId` cùng khớp bản đã đọc. Nếu job cũ thiếu `attemptId`, điều kiện phải kiểm tra `attribute_not_exists(attemptId)` để tránh ghi đè lượt mới vừa nhận job. Nếu điều kiện thất bại, đọc lại trạng thái hiện tại. Mốc 5 phút là chính sách của nhóm, không phải bảo đảm thời gian của AWS. Không có GET thì không tự chuyển; không yêu cầu scheduler trong phạm vi này.
- Lambda chỉ ghi READY/FAILED khi status vẫn PROCESSING và cả `processingStartedAt` lẫn `attemptId` khớp lần đã nhận. Khi đã FAILED do timeout, kết quả muộn không được công bố hoặc áp dụng; output đã ghi dở có thể còn trong bucket riêng tư, không tự xóa. Người vận hành kiểm tra log theo jobId.
- `PENDING` không tự đổi FAILED chỉ vì chờ quá 5 phút: S3/Lambda có thể giao event trễ và upload có thể chưa xác nhận. Sau 30 giây, giao diện hiện đang xử lý và cho kiểm tra lại. Với `UPLOAD_UNCERTAIN`, tiếp tục quy tắc retry cùng file/key ở mục 2.1; không tạo job mới cho đến khi kết quả upload được xác nhận. Với upload đã xác nhận nhưng chưa có event sau 5 phút, admin có thể kiểm tra log và chủ động tạo lượt tải mới với key mới; job cũ vẫn không tự áp dụng ảnh.
- Khi `FAILED`, admin có thể chủ động tải lại bằng key mới. Cần kiểm thử timeout, hai GET đồng thời, READY cạnh tranh timeout, event đến lại và upload chưa rõ kết quả. Việc kiểm tra/thực thi thuộc BE-02/03, IMG-03 và AWS-04; các mốc chưa được đo thực tế.

Đề xuất bổ sung awsPrimaryImage vào ProductDtos.Summary, ProductDtos.Detail và AdminDtos.ProductView. Giá trị null khi chưa có ảnh AWS đang dùng. Khi có, trả jobId, thumbnailUrl, detailUrl và appliedAt. Danh sách và ô nhỏ dùng thumbnail, ảnh chính dùng detail. Với sản phẩm INACTIVE từng áp dụng ảnh, AdminDtos.ProductView vẫn trả jobId và appliedAt, để thumbnailUrl/detailUrl là null và dùng jobId để xem preview có xác thực. Các trường Cloudinary tiếp tục phục vụ dữ liệu hiện hành.

### 3.2 Phục hồi trên môi trường dev (BE-06)

- Lỗi dữ liệu như `INVALID_IMAGE` kết thúc ở `FAILED`. Với job treo ở `PROCESSING` hoặc `FAILED` do lỗi thực thi, người vận hành xác nhận lượt cũ đã kết thúc, sửa nguyên nhân rồi dùng [công cụ IMG-06](../../img01/recover_job.py) để mở lại có điều kiện về `PENDING`. Phát lại sự kiện gốc từ `requestPayload` giữ nguyên `jobId`. Không mở lại `READY`, không ghi đè ảnh gốc và không thêm API chạy lại.
- [Mẫu GET trước và sau phục hồi](mock/aws-image-recovery.json) mô tả một job từ `PROCESSING` qua `FAILED` với `PROCESSING_TIMEOUT`, sau đó `PENDING → PROCESSING → READY`. Mẫu ảnh hỏng `api.failed` trong [mock chung](mock/aws-image-jobs.json) là ca độc lập.
- GET trả 200 cho cả bốn trạng thái. Chỉ `FAILED` có `error` khác null. Khi phục hồi thành công, Lambda xóa lỗi hiện hành. `attemptId`, `errorHistory` và `recoveryCount` chỉ lưu nội bộ. Trước `READY`, `outputs` là null kể cả khi S3 đã có một phần ảnh, preview và Apply trả 409 `JOB_NOT_READY`. Ảnh đã áp dụng giữ nguyên đến khi admin Apply thành công.
- GET và preview vẫn yêu cầu ADMIN. Thiếu xác thực trả 401, thiếu quyền trả 403, job không thuộc sản phẩm trả 404.

## 4. Lỗi HTTP và JSON mẫu

Envelope theo ApiError gồm timestamp, status, code, message, path và fieldErrors nếu có. details là trường tùy chọn của lỗi admin, gồm jobId và statusUrl khi job đã xác nhận tồn tại và thuộc đúng sản phẩm. FE rẽ nhánh theo code.

| HTTP | Code | details |
|---|---|---|
| 400 | INVALID_REQUEST, FILE_TOO_LARGE | — |
| 401 / 403 | UNAUTHORIZED / FORBIDDEN | — |
| 404 | NOT_FOUND | — |
| 409 | IDEMPOTENCY_KEY_CONFLICT, PRODUCT_NOT_ACTIVE, IMAGE_VERSION_CONFLICT | — |
| 409 | JOB_NOT_READY | Tùy chọn |
| 415 | UNSUPPORTED_FORMAT | — |
| 502 | UPLOAD_FAILED | Có nếu đã xác nhận job |
| 503 | UPLOAD_UNCERTAIN | Có |
| 503 | SERVICE_UNAVAILABLE | — |
| 503 | OUTPUT_UNAVAILABLE | Tùy chọn |

GET job FAILED vẫn trả 200 với error.code. Các mã gồm INVALID_IMAGE, UNSUPPORTED_FORMAT, FILE_TOO_LARGE, IMAGE_TOO_LARGE, UPLOAD_FAILED, PROCESSING_FAILED, PROCESSING_TIMEOUT và OUTPUT_WRITE_FAILED. [Mock JSON](mock/aws-image-jobs.json) minh họa upload, bốn trạng thái, ảnh đã áp dụng, preview, retry và các lỗi.

## 5. Bàn giao triển khai

- TV2 đã xác nhận bucket/bảng và thử role Lambda; quyền và kết nối backend trên Render vẫn thuộc AWS-01/BE-02.
- TV1, TV3 và TV4 dùng thông số và hành vi đã chốt ở mục 2.0 và 3.1. Kiểm thử Spring Boot, AWS, migration, watermark và giao diện thuộc các task triển khai; cập nhật hợp đồng nếu kết quả thực tế yêu cầu thay đổi.
