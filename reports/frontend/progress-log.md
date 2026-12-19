# Nhật ký tiến độ Frontend — AWS UTEGear

Phụ trách theo kế hoạch: TV4 (Hương). [Tiến độ chung](../../docs/planning/Tien-do-AWS-UTEGear.md). [Lịch sử môn Web](../archive/web-course/frontend-progress-log.md).

## FE-04: Kiểm thử toàn luồng tại trình duyệt

- Phụ trách: TV4 (Hương). Ngày cập nhật: 19/12/2026. Trạng thái nghiệm thu chức năng: **Hoàn thành**; báo cáo đã merge qua PR #25 tại `a14ad09`.
- Đã kiểm tra form admin bằng Chromium thật, Spring Boot/BE-06 thật, H2 tách biệt và S3/Lambda/DynamoDB/SQS thật: T01 hợp lệ, T02 ảnh hỏng/giới hạn, T03 Apply/storefront/fallback, T04 Guest/CUSTOMER; 1440/768/390 px, không lỗi JavaScript chưa bắt.
- Render chỉ đọc public API/ảnh AWS và ảnh Cloudinary cũ, đều đạt; không upload/Apply hoặc thay Supabase. Không ghi kết quả dev thành kết quả mutation trên Render.
- [Biên bản](fe04-fe06-acceptance-2026-12-19.md), [JSON kiểm tra](fe04-fe06-acceptance-2026-12-19.json). Bằng chứng gốc cục bộ trong `.build/fe06-browser-accepted/` và `.build/fe06-render-evidence/`.

## FE-05: Điều phối demo và bàn giao phần giao diện

- Phụ trách: TV4 (Hương). Ngày cập nhật: 19/12/2026. Trạng thái: **DONE / Hoàn thành**. Tài liệu gốc đã merge tại `4eb7d77`; bản bỏ clip và đồng bộ v1.4 đã merge [PR #25](https://github.com/NgocYuh/UTEgear-AWS/pull/25) tại `a14ad09` ngày 19/12/2026.
- Theo quyết định Huy ngày 19/12/2026: **bỏ đầu việc quay clip**. Đồng bộ kế hoạch Word v1.4, checklist, bảng tiến độ và tài liệu bàn giao.
- Kịch bản vẫn 6 phút, đúng vai Sơn/Huy/Minh/Hương, đủ ảnh hợp lệ, sự kiện lặp, lỗi thực thi và chạy lại; chuẩn bị trước SQS sau retry. Bộ dự phòng dùng ảnh chụp/log/JSON đã che, không cần video.
- [Tài liệu bàn giao](../../docs/frontend/aws-image-demo-and-handoff.md), [đối soát](fe04-fe06-acceptance-2026-12-19.md). Word giữ nguyên cấu trúc và định dạng; chưa render vì thiếu phụ thuộc công cụ.

## FE-06: Giao diện lỗi và kết quả sau chạy lại dev

- Phụ trách: TV4 (Hương). Ngày cập nhật: 19/12/2026. Trạng thái: **DONE / Hoàn thành**. Nghiệm thu dev đạt; branch `task/fe-06-recovery-ui` đã merge [PR #25](https://github.com/NgocYuh/UTEgear-AWS/pull/25) tại `a14ad09` ngày 19/12/2026. Deployment môi trường demo cuối được theo dõi riêng.
- Sửa thông báo lỗi thực thi để hướng dẫn Kiểm tra lại sau phục hồi; không bắt upload mới. Xóa Blob preview cũ khi cùng job chuyển lại PENDING/PROCESSING/FAILED.
- Test theo mock contract BE-06 xác nhận chuyển FAILED → PENDING → PROCESSING → READY cùng job, không tự upload/Apply; thu hồi preview cũ. Toàn bộ frontend 96/96 đạt. Maven clean verify đạt: 342 test, 0 failure/error, 4 bỏ qua vì thiếu Docker; Java 26 cục bộ dùng cờ tương thích Byte Buddy, không đổi CI Java 21.
- Browser thật với backend và AWS thật xác nhận lỗi ảnh, lỗi thực thi vào SQS sau retry, recovery có điều kiện bằng IMG-06, cùng jobId về READY sau Kiểm tra lại; xóa lỗi cũ, preview mới, chỉ đổi ảnh sau Apply, Apply lặp giữ version.
- Đã kiểm tra Guest/CUSTOMER với context riêng, dọn tài nguyên AWS dev tạm và giữ nguyên processor/queue hiện có. Không thêm frontend recovery endpoint.
- [Biên bản và bước thủ công](fe04-fe06-acceptance-2026-12-19.md), [minh chứng JSON](fe04-fe06-acceptance-2026-12-19.json).

## FE-03: Hiển thị thumbnail và ảnh chi tiết có watermark trên storefront

- Trạng thái hiện tại: **DONE / Hoàn thành**, đối soát 19/12/2026. PR #18 đã merge tại `f63c8e9`; FE-04/06 đã kiểm chứng catalog thumbnail/detail trên dev AWS thật và đọc ảnh AWS/Cloudinary thực tế trên Render. [Minh chứng](fe04-fe06-acceptance-2026-12-19.json). Các mốc dưới đây là lịch sử trước nghiệm thu bổ sung.
- Branch: `feat/fe-03-aws-storefront-images` (kế thừa `feat/fe-02-aws-image-live`).
- Phụ trách theo kế hoạch AWS: TV4 (Hương).
- Ngày cập nhật: 2026-12-18.
- Phạm vi: `src/main/resources/templates/fragments/product-card.html`, `src/main/resources/templates/product-detail.html`, `src/main/resources/static/js/main.js`, `src/main/resources/static/js/components/autocomplete.js`, `src/main/resources/static/js/domain/views.js`, `tests/frontend/aws-storefront-images.test.mjs`.
- Đã làm:
  - Cập nhật thẻ sản phẩm `fragments/product-card.html` (áp dụng chung cho trang chủ, `/products`, `/search`, chi tiết chi nhánh): ưu tiên hiển thị `p.awsPrimaryImage.thumbnailUrl` (bản ≤ 320 px), fallback về `p.primaryImage.secureUrl` (Cloudinary) và `/images/placeholder.svg`.
  - Cập nhật trang chi tiết `product-detail.html`:
    - Ảnh chính `#mainProductImage` ưu tiên `product.awsPrimaryImage.detailUrl` (bản ≤ 1.200 px có watermark UTEGear), fallback về Cloudinary khi sản phẩm chưa áp dụng ảnh AWS.
    - Thanh ô ảnh nhỏ `.product-detail-thumbnails` bổ sung ô đầu tiên cho ảnh AWS dùng `thumbnailUrl` làm ảnh nhỏ và `data-gallery-url` trỏ tới `detailUrl`, giữ nguyên danh sách ảnh Cloudinary phía sau.
  - Đồng bộ ưu tiên `awsPrimaryImage` kèm fallback Cloudinary tại Quick View (`main.js`), gợi ý tìm kiếm (`autocomplete.js`), giỏ hàng và danh sách yêu thích (`views.js`).
- Kiểm thử:
  - `node --check` trên `main.js`, `autocomplete.js`, `views.js`: `PASS`.
  - `node --test tests/frontend/*.test.mjs`: **94/94 PASS** (gồm 5 test mới trong `tests/frontend/aws-storefront-images.test.mjs` cho thẻ sản phẩm, trang chi tiết, Quick View, autocomplete, wishlist và fallback Cloudinary).
- Vướng mắc hoặc phần còn thiếu:
  - Đã bổ sung minh chứng FE-04/06 ngày 19/12; xem trạng thái hiện tại đầu mục.
- Bước tiếp theo:
  - Chuẩn bị bộ tài liệu điều phối demo & bàn giao (`FE-05`), sau đó chạy kiểm thử trình duyệt (`FE-04`) khi Render bật cấu hình AWS thật.

- Đối soát 18/12/2026: [PR #18](https://github.com/NgocYuh/UTEgear-AWS/pull/18), merge `f63c8e9`; bộ frontend hiện hành 94/94 đạt. Giữ IN REVIEW vì còn thiếu nghiệm thu FE-04 với ảnh AWS thật. [Biên bản](../reviews/progress-review-2026-12-18.md).

- Kiểm tra thủ công 18/12/2026: Ảnh người dùng gửi xác nhận trang chi tiết local hiển thị detail AWS có watermark và thumbnail mới cạnh ảnh cũ. API public được đọc lại, hai JPEG trả 200. Chưa xác nhận toàn bộ vị trí hiển thị/Render; giữ IN REVIEW. [Biên bản local](../backend/aws-local-manual-check-2026-12-18.md).

## FE-02: Nối upload, xem trước và Áp dụng ảnh với API thật

- Trạng thái hiện tại: **Chờ kiểm tra / IN REVIEW** cho luồng admin Render trên bản deploy cuối. Mã đã merge tại `a33b0c5`; form upload, preview và Apply đã đạt trên dev H2 + AWS thật trong FE-04/06. Huy xác nhận Render đã cấu hình và upload hoạt động; không còn chờ cấp môi trường. [Minh chứng](fe04-fe06-acceptance-2026-12-19.json), [bàn giao cuối](../../docs/release/release-handoff-2026-12-19.md). Các mốc bên dưới giữ lại lịch sử.
- Branch: `feat/fe-02-aws-image-live` (kế thừa `codex/be-04-aws-apply` và `feat/fe-01-aws-image-ui`).
- Phụ trách theo kế hoạch AWS: TV4 (Hương).
- Ngày cập nhật: 2026-12-18.
- Đối soát tích hợp ngày 18/12/2026: ghép FE-02 `885d90d` với main `06336be` bằng merge commit `a33b0c5`, không phát sinh xung đột nội dung. Người dùng cho phép push trực tiếp main sau khi kiểm tra đạt.
- Kiểm tra bản tích hợp: `node --test tests/frontend/aws-image-jobs.test.mjs` đạt 11/11; Maven `clean verify` đạt BUILD SUCCESS, 339 tests, 0 failures/errors, 4 skipped. Chạy với cache Maven người dùng và `-DargLine=-Dnet.bytebuddy.experimental=true` do máy dùng Java 26. Chưa nghiệm thu trình duyệt với AWS thật trên Render; giữ trạng thái chờ kiểm tra phần này.
- Phạm vi: `src/main/resources/templates/admin/products/list.html`, `src/main/resources/static/js/domain/aws-image-jobs.js`, `tests/frontend/aws-image-jobs.test.mjs`.
- Đã làm:
  - Chuyển khung quản lý ảnh AWS trong `/admin/products` sang chế độ thật (`data-aws-mode="live"`), ẩn bộ chọn kịch bản mock mặc định và cập nhật nhãn chế độ `AWS S3 • Lambda • DynamoDB`.
  - Bổ sung cơ chế tự làm mới JWT (`POST /api/auth/refresh`) khi gọi `fetchPreviewBlob` gặp HTTP 401 (đồng bộ hành vi với `UTEGear.API.request`), và xóa phiên nếu refresh thất bại.
  - Bổ sung xử lý mất phản hồi mạng khi `POST` upload (`!error.status`): bật nút **Thử lại cùng mã yêu cầu** giữ nguyên `Idempotency-Key` theo hợp đồng BE-01 mục 2.1.
  - Bổ sung nút **Xem ảnh AWS đang áp dụng** (`[data-aws-inspect-applied]`) và thông báo trạng thái rõ cho sản phẩm `INACTIVE` từng áp dụng ảnh (nơi public URL là `null`, admin vẫn kiểm tra được preview có xác thực theo `jobId` trong khi nút Áp dụng bị khóa).
  - Sau khi `POST .../apply` thành công, đồng bộ trực tiếp `product.awsPrimaryImage` và phát sự kiện `utegear:aws-image-applied`.
- Kiểm thử:
  - `node --check src/main/resources/static/js/domain/aws-image-jobs.js`: `PASS`.
  - `node --test tests/frontend/aws-image-jobs.test.mjs`: **11/11 PASS** (gồm 2 ca live mới cho toàn luồng BE-02–04, refresh JWT 401, retry khi mất phản hồi mạng và kiểm tra preview sản phẩm `INACTIVE`).
- Vướng mắc hoặc phần còn thiếu:
  - Môi trường đã được Huy xác nhận cấu hình; còn chốt luồng admin trên bản Render sau merge/deploy cuối, không dùng kết quả dev để tự đóng.
- Bước tiếp theo:
  - Triển khai `FE-03` (hiển thị thumbnail và ảnh chi tiết có watermark trên storefront) và kiểm thử trình duyệt ở `FE-04`.

- Đối soát 18/12/2026 tại main `f63c8e9`: 11/11 ca AWS image jobs trong bộ 94/94 frontend đạt; giữ IN REVIEW cho phần nghiệm thu live Render/AWS. [Biên bản](../reviews/progress-review-2026-12-18.md).

## FE-01: Dựng form upload và trạng thái ảnh AWS bằng mock

- Trạng thái: `DONE` cho phạm vi giao diện mock FE-01.
- Branch: `feat/fe-01-aws-image-ui`.
- Phụ trách theo kế hoạch AWS: TV4 (Hương).
- Ngày cập nhật: 2026-12-18.
- Ngày hoàn tất được xác nhận: 2026-12-18.
- Pull Request: https://github.com/NgocYuh/UTEgear-AWS/pull/8
- Merge commit: `1416efaf541b76e5faccbb03ebfd46683a276e23`.
- Đối soát: test mock trong bộ frontend chạy lại 94/94 đạt; có nhật ký kiểm tra trình duyệt local dưới đây. [Biên bản kiểm tra](../reviews/progress-review-2026-12-18.md). Luồng thật và FE-04 chưa được nghiệm thu ở đây.
- Phạm vi: `src/main/resources/templates/admin/products/list.html`, `src/main/resources/static/js/domain/aws-image-jobs.js`, `src/main/resources/static/js/domain/media-manager.js`, `src/main/resources/static/js/mock/aws-image-jobs.json`, `tests/frontend/aws-image-jobs.test.mjs`.
- Đã làm:
  - Bổ sung khu vực **Ảnh đại diện xử lý tự động qua AWS (Thumbnail & Watermark)** trong `#product-media` tại `/admin/products`, giữ nguyên 100% form và hành vi quản lý ảnh Cloudinary cũ.
  - Phục vụ bản sao tĩnh `/js/mock/aws-image-jobs.json` khớp từng byte với hợp đồng `docs/api/mock/aws-image-jobs.json` (BE-01 v1.3).
  - Xây dựng module `UTEGear.AwsImageJobs` tách lớp `mock` (dùng cho `FE-01`) và `live` (sẵn sàng cho `FE-02`):
    - Kiểm tra tệp phía client: chỉ chấp nhận `image/jpeg` và `image/png`, dung lượng 1 byte đến đúng ngưỡng 4 MiB (`4.194.304` byte).
    - Sinh `Idempotency-Key` UUID v4 chữ thường cho mỗi lượt tải chủ động; giữ nguyên key khi retry `503 SERVICE_UNAVAILABLE` và chặn conflict `409 IDEMPOTENCY_KEY_CONFLICT`.
    - Hiển thị đủ 4 trạng thái `PENDING`, `PROCESSING`, `READY`, `FAILED` cùng mã lỗi chi tiết (`INVALID_IMAGE`, `PROCESSING_TIMEOUT`, `UPLOAD_FAILED`...).
    - Polling mỗi 2 giây trong tối đa 30 giây, tự dừng khi `READY`/`FAILED`; hết 30 giây hiển thị "Đang xử lý" và mở nút **Kiểm tra lại** (không tự tạo lượt tải mới). Xử lý `503 UPLOAD_UNCERTAIN` tự tra cứu theo `details.jobId`.
    - Hiển thị khung xem trước 2 ảnh (Thumbnail ≤ 320 px, Detail ≤ 1.200 px có watermark) bằng Blob Object URL và gọi `URL.revokeObjectURL` khi đổi sản phẩm, đặt lại hoặc đăng xuất.
    - Nút **Áp dụng ảnh** gửi `expectedImageVersion`, xử lý áp dụng lặp, `409 IMAGE_VERSION_CONFLICT` và khóa nút khi sản phẩm `INACTIVE`.
  - Gắn sự kiện `utegear:media-product-change` trong `media-manager.js` để hủy polling và xóa trạng thái cũ ngay khi admin đổi sản phẩm hoặc đăng xuất.
- Kiểm thử:
  - `git diff --check`: `PASS`.
  - `node --check src/main/resources/static/js/domain/aws-image-jobs.js` và `media-manager.js`: `PASS`.
  - `node --test tests/frontend/*.test.mjs`: **87/87 PASS** (78 test hồi quy cũ + 9 test mới trong `tests/frontend/aws-image-jobs.test.mjs`).
  - `.\mvnw.cmd -B --no-transfer-progress clean verify -Dnet.bytebuddy.experimental=true`: **BUILD SUCCESS** (309 tests run, 0 failures, 0 errors, 4 skipped Docker/PostgreSQL local).
  - Kiểm thử trực quan trên trình duyệt (H2 local `http://localhost:8080/admin/products#product-media`): đăng nhập Admin, chọn sản phẩm `QA Multi`, tải ảnh mẫu chạy qua `PENDING → PROCESSING → READY`, hiển thị đủ thumbnail 320×240, detail 1200×900 có watermark và nút Áp dụng ảnh, không có lỗi console.
- Vướng mắc hoặc phần còn thiếu:
  - Chưa nối API thật `BE-02`–`BE-04` (thuộc phạm vi `FE-02`).
- Bước tiếp theo:
  - FE-01 đã đủ tiêu chí; nghiệm thu live API và trình duyệt tiếp tục tại FE-02/03/04.
