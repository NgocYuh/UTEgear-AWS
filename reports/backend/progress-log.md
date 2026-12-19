# Nhật ký tiến độ Backend — AWS UTEGear

Phụ trách theo kế hoạch: TV1 (Sơn). [Tiến độ chung](../../docs/planning/Tien-do-AWS-UTEGear.md). [Lịch sử môn Web](../archive/web-course/backend-progress-log.md).

## BE-01: Hợp đồng API và dữ liệu AWS image jobs

- Trạng thái: `DONE` cho phần hợp đồng và mock đã merge.
- Phụ trách theo kế hoạch AWS: TV1 (Sơn).
- Ngày cập nhật: 2026-12-06.
- Đã làm: đề xuất hợp đồng v1.2, bổ sung khóa retry upload, phiên bản Apply, điều kiện ACTIVE và quy tắc details. [Hợp đồng](../../docs/api/aws-image-jobs-contract.md) và [mock](../../docs/api/mock/aws-image-jobs.json).
- Kiểm tra: xác thực tĩnh JSON, bốn trạng thái, khóa retry, hai tình huống 503, ca Apply lặp và Apply xung đột. Chờ review chéo. Kiểm thử runtime thuộc các task triển khai.
- Phần cần chốt khi review: mẫu cho TV4, key và mô hình dữ liệu với TV2/TV3, giới hạn upload thực tế trên Render ở BE-02.
- Đối chiếu ngày 2026-12-06: [PR #6](https://github.com/NgocYuh/UTEgear-AWS/pull/6) đã merge vào `main`, merge commit `c8a984e13f63d7494e58ed1cd250fbf53e122530`. Kiểm tra tĩnh JSON hợp lệ, đủ bốn trạng thái, upload retry giữ job, Apply lặp giữ phiên bản và thay ảnh tăng phiên bản. Chưa có xác nhận chéo về thông số ảnh, giới hạn upload, job treo và kết nối AWS từ Render; tiếp tục chờ nhóm review.
- Cập nhật v1.3 ngày 2026-12-06 theo yêu cầu Huy: chốt ảnh tĩnh JPEG/PNG, file tối đa 4 MiB, 25 triệu pixel, đầu ra JPEG 320/1.200 px và watermark; chốt timeout Lambda 60 giây, xử lý PROCESSING quá 5 phút bằng cập nhật có điều kiện khi GET và quy tắc PENDING/upload chưa rõ. Đã bổ sung ví dụ PROCESSING_TIMEOUT. Cập nhật mới chờ review/merge; kiểm thử runtime, giới hạn Render và kết nối backend AWS thuộc task triển khai.
- Đối soát ngày 2026-12-10 khi bắt đầu BE-02: bản gốc đã merge qua [PR #6](https://github.com/NgocYuh/UTEgear-AWS/pull/6) (`c8a984e`), hợp đồng và mock v1.3 đã merge qua [PR #7](https://github.com/NgocYuh/UTEgear-AWS/pull/7) (`806e805`). Ngày hoàn tất phần tài liệu trên `main`: 2026-12-06.

## BE-02: Tạo tác vụ và upload ảnh lên S3

- **Đối soát hiện tại 19/12/2026: Chờ kiểm tra / IN REVIEW cho nghiệm thu Render cuối.** Mã đã merge; luồng dev H2 + backend/AWS thật và bộ kiểm tra trước đó đã đạt. Không còn ghi chờ nhóm cấp môi trường khi Huy đã xác nhận cấu hình/upload Render hoạt động. Render chỉ được kiểm tra đọc ảnh ở lượt FE-04/06; chưa ghi nhận mutation admin trên bản deploy sau merge cuối. [Minh chứng dev](../frontend/fe04-fe06-acceptance-2026-12-19.json), [bàn giao cuối](../../docs/release/release-handoff-2026-12-19.md). Các mốc bên dưới giữ lại lịch sử trước đối soát.


- Trạng thái: `IN REVIEW` — đã triển khai và kiểm thử local trên nhánh `codex/be-02-aws-image-upload`. Chờ review và nghiệm thu Render.
- Phụ trách theo kế hoạch AWS: TV1 (Sơn).
- Ngày cập nhật: 2026-12-10.
- Phạm vi: POST multipart dành cho ADMIN, ràng buộc sản phẩm, JPEG/PNG tối đa 4 MiB, đăng ký job và idempotency bằng giao dịch DynamoDB, PUT có điều kiện vào S3 private. Phân biệt upload thất bại đã xác nhận với kết quả chưa rõ.
- Kiểm thử ngày 2026-12-10: 17 test BE-02 đạt, gồm multipart qua HTTP thật trên Tomcat local, đúng 4 MiB và vượt một byte, JWT/ADMIN, lỗi 503, replay, PUT song song và định dạng request SDK. Toàn bộ Java suite có 326 test, 0 lỗi, 4 bỏ qua do Docker/PostgreSQL. Kiểm thử local thay S3/DynamoDB bằng mock. Request vượt trần multipart chung có thể bị Tomcat đóng kết nối trước khi tới endpoint, theo cấu hình hiện hữu.
- Cấu hình thử: đặt `UTEGEAR_AWS_IMAGE_UPLOAD_ENABLED=true`, `UTEGEAR_AWS_IMAGE_UPLOAD_REGION`, `UTEGEAR_AWS_IMAGE_UPLOAD_TABLE` và `UTEGEAR_AWS_IMAGE_UPLOAD_BUCKET`. Feature mặc định tắt. AWS SDK dùng chuỗi xác thực chuẩn, gồm STS cho môi trường dùng web identity. Multipart phải cho phép ít nhất 4 MiB mỗi file và 5 MiB mỗi request. Giới hạn 4 MiB riêng được thực thi tại endpoint AWS.
- Bàn giao cho Huy: giới hạn quyền Spring Boot trên đúng bảng DynamoDB (`GetItem`, `PutItem` cho hai bản ghi giao dịch, `UpdateItem`) và prefix input S3 `jobs/*/original` (`PutObject`, `GetObject` để xác minh HEAD). Kiểm tra năng lực ghi của bảng thử đối với giao dịch hai item. Quyền Render và tên tài nguyên thật do người phụ trách môi trường thử cấp. [Quyền giao dịch DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html) · [Quyền S3 theo API](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-with-s3-policy-actions.html)
- Nghiệm thu còn thiếu: triển khai nhánh lên Render thử đã thống nhất, gửi multipart với tài khoản ADMIN, đối chiếu HTTP 202, mã job trên DynamoDB và object S3 theo mã đó. Gửi lại cùng key/tệp để xác minh không sinh job hoặc object mới. Ghi kết quả đã che định danh.
- 16/12/2026: Đã đối chiếu `origin/main` tại `806e805`. Đưa BE-02 lên nhánh riêng để review. Cần kiểm tra Render với tài nguyên thử do nhóm AWS bàn giao như trên.

- Đối soát 18/12/2026: Đã merge PR #9/#14, test local chạy lại đạt. Giữ Chờ kiểm tra: thiếu HTTP 202 từ Render thử, job DynamoDB/object S3 và retry cùng key trên AWS thật. [Biên bản kiểm tra](../reviews/progress-review-2026-12-18.md). Giữ IN REVIEW đến khi đạt nghiệm thu môi trường thử.

- Bàn giao IAM sau phê duyệt ngày 18/12/2026: policy riêng đã gắn vào role local giới hạn; assume-role, transaction hai item và GetObject qua backend local đạt. DeleteItem bị từ chối, hai item thử đã được dọn. Không tạo access key. Render vẫn chưa cấu hình; giữ IN REVIEW cho nghiệm thu Render. [Bằng chứng](../../docs/aws/aws-01/springboot-scoped-check.json), [bàn giao](../../docs/aws/aws-01/springboot-render-handoff.md).

## BE-03: Trạng thái và ảnh xem trước

- **Đối soát hiện tại 19/12/2026: Chờ kiểm tra / IN REVIEW cho nghiệm thu Render cuối.** Mã đã merge; luồng dev H2 + backend/AWS thật và bộ kiểm tra trước đó đã đạt. Không còn ghi chờ nhóm cấp môi trường khi Huy đã xác nhận cấu hình/upload Render hoạt động. Render chỉ được kiểm tra đọc ảnh ở lượt FE-04/06; chưa ghi nhận mutation admin trên bản deploy sau merge cuối. [Minh chứng dev](../frontend/fe04-fe06-acceptance-2026-12-19.json), [bàn giao cuối](../../docs/release/release-handoff-2026-12-19.md). Các mốc bên dưới giữ lại lịch sử trước đối soát.


- 16/12/2026 · `IN REVIEW` · TV1 (Sơn) · `codex/be-03-aws-image-status`. Kế thừa BE-02.
- GET trạng thái đọc nhất quán DynamoDB và đọc phiên bản ảnh hiện tại từ PostgreSQL. Migration V7 tạo bảng tham chiếu dùng chung với BE-04. Chỉ GET trạng thái xử lý PROCESSING quá 5 phút, cập nhật theo trạng thái và mốc bắt đầu, đọc lại khi có tranh chấp. Preview chỉ phục vụ hai JPEG thuộc job READY, yêu cầu ADMIN.
- Khi bật tính năng, bổ sung `UTEGEAR_AWS_IMAGE_OUTPUT_BUCKET` khác bucket input và cấp quyền đọc hai file `jobs/*/thumbnail.jpg`, `jobs/*/detail.jpg` cho Spring Boot. Chờ kiểm tra trên Render thử với quyền AWS thật.
- Kiểm thử local cho hai GET cùng lúc, Lambda hoàn thành trước timeout, PENDING, job mới và job khác sản phẩm. Kết quả chạy chung ghi tại BE-05.

- Đối soát 18/12/2026: Đã merge PR #10/#15, test trạng thái/timeout/preview local đạt. Giữ Chờ kiểm tra: cần GET trạng thái và cả hai preview từ Render với quyền AWS thật. [Biên bản kiểm tra](../reviews/progress-review-2026-12-18.md). Giữ IN REVIEW đến khi đạt nghiệm thu môi trường thử.

## BE-04: Áp dụng ảnh sản phẩm

- **Đối soát hiện tại 19/12/2026: Chờ kiểm tra / IN REVIEW cho nghiệm thu Render cuối.** Mã đã merge; luồng dev H2 + backend/AWS thật và bộ kiểm tra trước đó đã đạt. Không còn ghi chờ nhóm cấp môi trường khi Huy đã xác nhận cấu hình/upload Render hoạt động. Render chỉ được kiểm tra đọc ảnh ở lượt FE-04/06; chưa ghi nhận mutation admin trên bản deploy sau merge cuối. [Minh chứng dev](../frontend/fe04-fe06-acceptance-2026-12-19.json), [bàn giao cuối](../../docs/release/release-handoff-2026-12-19.md). Các mốc bên dưới giữ lại lịch sử trước đối soát.


- 16/12/2026 · `IN REVIEW` · TV1 (Sơn) · `codex/be-04-aws-apply`. Kế thừa BE-03.
- Kiểm tra đủ hai JPEG trước khi đổi ảnh. Khóa dòng sản phẩm khi ghi, kiểm tra ACTIVE và phiên bản, giữ nguyên mốc áp dụng khi retry cùng job. Public GET chỉ đọc ảnh hiện hành của sản phẩm ACTIVE. DTO danh mục và admin bổ sung `awsPrimaryImage`, giữ ảnh Cloudinary, truy vấn theo lô cho danh sách.
- Test DTO, service danh mục và upload đã đạt 36/36. Đối chiếu migration V7, xung đột đồng thời, API admin/public và hồi quy tại BE-05. Chờ kiểm tra tích hợp Render trước khi nghiệm thu.

- Đối soát 18/12/2026: Đã merge PR #11/#16, test áp dụng/phiên bản/public local đạt. Giữ Chờ kiểm tra: chưa nghiệm thu áp dụng, thay ảnh và quyền public trên Render. [Biên bản kiểm tra](../reviews/progress-review-2026-12-18.md). Giữ IN REVIEW đến khi đạt nghiệm thu môi trường thử.

## BE-05: Kiểm thử tích hợp và hồi quy

- **Đối soát hiện tại 19/12/2026: Chờ kiểm tra / IN REVIEW cho nghiệm thu Render cuối.** Mã đã merge; luồng dev H2 + backend/AWS thật và bộ kiểm tra trước đó đã đạt. Không còn ghi chờ nhóm cấp môi trường khi Huy đã xác nhận cấu hình/upload Render hoạt động. Render chỉ được kiểm tra đọc ảnh ở lượt FE-04/06; chưa ghi nhận mutation admin trên bản deploy sau merge cuối. [Minh chứng dev](../frontend/fe04-fe06-acceptance-2026-12-19.json), [bàn giao cuối](../../docs/release/release-handoff-2026-12-19.md). Các mốc bên dưới giữ lại lịch sử trước đối soát.


- 16/12/2026 · `IN REVIEW` · TV1 (Sơn) · `codex/be-05-aws-integration`, kế thừa BE-02 `758ef58`, BE-03 `66ef2fc` và BE-04 `3025445`. Các PR nối tiếp nhau, chờ review và nghiệm thu.
- `mvnw.cmd -B clean verify` với JDK 21 thành công. Maven ghi nhận 339 test, 335 đạt, 0 lỗi, 4 bỏ qua do thiếu Docker. Trong đó cả 27 test AWS backend đạt. Chạy riêng 13 test Python trong `img01` đều đạt.
- Đã chạy bù 4/4 ca của PostgresqlMigrationRepositoryTest trên một cụm PostgreSQL 18.6 tạm. Bản sao thử thay phần khởi tạo Testcontainers PostgreSQL 16 bằng kết nối localhost, giữ nguyên mã kiểm tra, Flyway và Hibernate validate. Cả 4 ca đạt.
- Chạy [AwsImageFlowTest](../../src/test/java/com/utegear/media/aws/AwsImageFlowTest.java) với PostgreSQL 18.6 tạm trên localhost. Flyway chạy từ V1 tới V7, Hibernate `validate` thành công, 7/7 test đạt. Để khởi động được với schema Flyway, sửa ánh xạ cũ của ReviewImage sang secure_url, dùng mốc tạo của review thay cho cột created_at không tồn tại trên review_images. Chưa nghiệm thu nghiệp vụ ghi ảnh đánh giá.
- MockMvc và JPA chạy thật, giả lập SDK S3, DynamoDB và kết quả Lambda. Đã thử upload multipart, retry giữ job, truy vấn trạng thái và preview, áp dụng lặp, A → B → gửi lại A, hai lượt ghi đầu tiên đồng thời, lỗi thiếu output, phân quyền và thu hồi ảnh công khai khi đổi ảnh hoặc ẩn sản phẩm.
- Để nghiệm thu trên Render thử cần cấu hình BE-02, bucket output của BE-03 và quyền AWS cho Spring Boot. Dùng ADMIN tải JPEG rồi tra cùng jobId qua DynamoDB và hai object S3. Đối chiếu preview, áp dụng và đọc lại từ danh mục. Thử thêm tệp hỏng để xác nhận FAILED và không thể áp dụng. Chưa triển khai môi trường ngoài hoặc thay dữ liệu thật.

- Đối soát 18/12/2026: Đã merge PR #12. Chạy lại Maven: 339 test, 0 failure/error, 4 bỏ qua vì thiếu Docker; AWS SDK dùng mock, tích hợp lượt này dùng H2. Còn nghiệm thu Render/AWS thật. [Biên bản kiểm tra](../reviews/progress-review-2026-12-18.md). Giữ IN REVIEW đến khi đạt nghiệm thu môi trường thử.

- Kiểm tra khởi động local AWS ngày 18/12/2026: cấu hình cũ đã được đặt trong file local bị Git bỏ qua; Flyway đã kiểm tra V1–V7 và áp dụng V7 lên Supabase được người dùng chọn. Khi bật AWS, client thật phát hiện thiếu TlsSocketStrategy do HTTP dependency cũ của Spring Boot. Đã khớp `httpclient5.version=5.6.4`, `httpcore5.version=5.4.3` theo AWS SDK 2.56.0; thêm AwsImageUploadConfigurationTest xây/đóng client thật mà không gọi AWS. `clean verify`: BUILD SUCCESS, 340 tests, 0 failures/errors, 4 skipped. Backend local bật AWS đã khởi động; GET sản phẩm thử trả 200. Phiên CLI, bảng và hai bucket được kiểm tra chỉ đọc; chưa có nghiệm thu POST upload/preview/apply qua backend ở bước này. Không thay trạng thái nghiệm thu Render. Log nội bộ tại `.build/be-startup/`; không lưu credential trong Git.

- Kiểm tra thủ công 18/12/2026: Bổ sung kiểm tra thủ công local AWS thật: người dùng nhận POST 202/READY, GET trạng thái, preview detail; sau Apply, API public đúng job và cả hai JPEG trả 200. Thumbnail 320×180, detail 640×360. Chưa thử đầy đủ lỗi/quyền/retry và chưa nghiệm thu Render. Giữ IN REVIEW. [Biên bản local](aws-local-manual-check-2026-12-18.md).

- Đối soát `main` tại `4eb7d77` xác nhận phần tích hợp BE-05 đã `DONE` ngày 18/12/2026 qua [PR #17](https://github.com/NgocYuh/UTEgear-AWS/pull/17), merge commit `b601137cbea668c896e6c655e9d16ab999e20c07`.

### BE-05 — Sửa lỗi khởi động AWS trên Render

- 19/12/2026 · `DONE` · `codex/be-05-aws-httpclient`. Đối soát main tại `5ed739c` xác nhận bản sửa đã merge qua [PR #19](https://github.com/NgocYuh/UTEgear-AWS/pull/19), commit `896124c`. Nghiệm thu Render của BE-02–05 vẫn chờ kiểm tra.
- JDK 21 · `mvnw.cmd -B clean verify` thành công, 336 test đạt, 4 bỏ qua, 0 lỗi.
- Tái hiện lỗi thiếu `TlsSocketStrategy` khi tạo DynamoDB client với HttpClient 5.3.1. Đồng bộ HttpClient 5.6.4 và HttpCore 5.4.3 theo AWS SDK 2.56.0.
- `AwsImageClientStartupTest` khởi tạo và đóng hai client DynamoDB và S3 thật mà không gửi yêu cầu mạng. Sau khi merge cần deploy lại trên Render thử và kiểm tra upload ADMIN với AWS thật.

### BE-06 — Trạng thái ảnh sau phục hồi

- 19/12/2026 · **DONE / Hoàn thành** · TV1 (Sơn). Đã merge [PR #24](https://github.com/NgocYuh/UTEgear-AWS/pull/24) tại `1dc475b`, mã triển khai `cd8c255`. IMG-06 đã merge PR #22. [Nghiệm thu dev cùng FE-06](../frontend/fe04-fe06-acceptance-2026-12-19.json): backend/AWS thật, cùng job FAILED → PENDING → READY, lỗi cũ được xóa, preview/Apply và quyền đúng. Không chạy lại test trong lượt đồng bộ nhật ký này.
- BE-03/05 đã giới hạn GET cho ADMIN, trả 401/403, kiểm tra productId, chỉ trả lỗi khi FAILED và chỉ công bố output khi READY. Giữ nguyên API, không thêm endpoint chạy lại.
- BE-06 bổ sung điều kiện DynamoDB so khớp attemptId khi timeout. Job cũ chỉ được cập nhật nếu vẫn thiếu attemptId. Khi điều kiện thất bại, đọc nhất quán lại job.
- Minh chứng kiểm tra local trước PR, ngày 19/12/2026: JDK 24, `mvnw.cmd -B clean verify` với Surefire argLine nạp sẵn byte-buddy-agent 1.14.19 và `-Dnet.bytebuddy.experimental=true` do sandbox chặn attach. BUILD SUCCESS, 338/342 đạt gồm 30 test ảnh AWS, 4 ca PostgresqlMigrationRepositoryTest bỏ qua do Docker không khả dụng. Không thay cấu hình Maven chung.
- Bộ kiểm tra trước PR dùng AWS SDK mock; sau đó đã có minh chứng dev AWS thật từ AWS-07/FE-06. Nghiệm thu admin trên Render của BE-02–05 vẫn tách riêng; không dùng kết quả dev để tự đóng phần đó.
- [Hợp đồng](../../docs/api/aws-image-jobs-contract.md) và [JSON mô phỏng GET trước và sau phục hồi](../../docs/api/mock/aws-image-recovery.json). AwsImageReadStoreTest kiểm tra hai lượt cùng thời điểm bắt đầu. AwsImageFlowTest kiểm tra cùng jobId, preview, Apply và lỗi cũ qua các trạng thái.
