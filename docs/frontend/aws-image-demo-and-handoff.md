# FE-04 & FE-05 — Điều phối demo, kiểm thử trình duyệt và bàn giao giao diện AWS

Phụ trách: **TV4 (Huỳnh Hương)** · Kế hoạch v1.4 · Cập nhật: **19/12/2026**.

> **Phạm vi hiện tại:** FE-05 bàn giao checklist, file/hàm, kịch bản 6 phút và tài liệu vấn đáp theo v1.4. Theo quyết định của Huy ngày 19/12/2026, không yêu cầu quay clip. Dự phòng bằng ảnh chụp, log và JSON đã che thông tin nhạy cảm. Kết quả nghiệm thu frontend được ghi riêng trong biên bản FE-04/06; không coi việc có tài liệu là bằng chứng toàn luồng đã chạy.

---

## 1. Bảng bàn giao file và hàm phần giao diện (phục vụ báo cáo Word)

| Task | File | Thành phần / Hàm chính | Hành vi đã kiểm chứng |
|---|---|---|---|
| **FE-01** | `src/main/resources/static/js/domain/aws-image-jobs.js` | `UTEGear.AwsImageJobs` (`validateFile`, `generateIdempotencyKey`, `createMockTransport`, `init`) | Form upload JPEG/PNG ≤ 4 MiB, 4 trạng thái `PENDING/PROCESSING/READY/FAILED`, polling 2s/30s, nút *Kiểm tra lại*, preview Blob URL + `revokeObjectURL`, giữ nguyên Cloudinary. |
| **FE-01** | `src/main/resources/static/js/domain/media-manager.js` | `notifyProduct` (`utegear:media-product-change`) | Hủy polling và xóa trạng thái AWS cũ ngay khi admin đổi sản phẩm hoặc đăng xuất. |
| **FE-02** | `src/main/resources/templates/admin/products/list.html` | `[data-aws-image-jobs data-aws-mode="live"]`, `[data-aws-inspect-applied]` | Chuyển giao diện admin sang chế độ live nối BE-02–04, ẩn chọn kịch bản mock mặc định. |
| **FE-02** | `src/main/resources/static/js/domain/aws-image-jobs.js` | `createLiveTransport` (`upload`, `getJob`, `fetchPreviewBlob`, `apply`) | Nối 4 API thật, tự làm mới JWT khi preview trả 401, giữ nguyên `Idempotency-Key` khi mất phản hồi mạng lúc POST, hỗ trợ xem preview có xác thực cho sản phẩm `INACTIVE`, đồng bộ `product.awsPrimaryImage` sau Apply. |
| **FE-03** | `src/main/resources/templates/fragments/product-card.html` | Fragment `productCard(p)` | Ưu tiên `p.awsPrimaryImage.thumbnailUrl` (≤ 320 px) tại trang chủ, danh sách, tìm kiếm, chi nhánh; fallback Cloudinary và `/images/placeholder.svg`. |
| **FE-03** | `src/main/resources/templates/product-detail.html` | `#mainProductImage`, `[data-aws-gallery-thumb]` | Ảnh chính ưu tiên `detailUrl` (≤ 1.200 px có watermark); ô ảnh nhỏ đầu tiên tải `thumbnailUrl` và khi bấm sẽ mở `detailUrl` có watermark qua `data-gallery-url`; giữ nguyên ảnh Cloudinary cũ. |
| **FE-03** | `src/main/resources/static/js/main.js`, `components/autocomplete.js`, `domain/views.js` | `quickView`, `Autocomplete.render`, `Views.cart`, `Views.wishlist` | Đồng bộ ưu tiên `awsPrimaryImage` kèm fallback Cloudinary ở Quick View, gợi ý tìm kiếm, giỏ hàng và yêu thích. |

---

## 2. Checklist trình duyệt trước giờ demo (TV4 kiểm tra trước 15 phút)

1. **Môi trường & tài khoản:**
   - [ ] Mở sẵn trang Render demo để đánh thức server (tránh cold start lúc bảo vệ).
   - [ ] Đăng nhập sẵn tài khoản **ADMIN** ở Tab 1 (`/admin/products#product-media`), mở sẵn mục **Thư viện ảnh sản phẩm** và chọn đúng sản phẩm demo (trạng thái `ACTIVE`, có sẵn ảnh Cloudinary ban đầu).
   - [ ] Mở sẵn Tab 2 ở trang danh sách `/products` và Tab 3 ở trang chi tiết `/products/{id}` của sản phẩm demo.
   - [ ] Mở sẵn một cửa sổ Ẩn danh (Guest/Customer) để kiểm chứng nhanh quyền truy cập (T04) nếu giảng viên hỏi.
2. **Tệp ảnh chuẩn bị trong một thư mục riêng trên máy demo:**
   - [ ] 1 ảnh sản phẩm hợp lệ JPEG hoặc PNG (> 1.200 px, dung lượng 500 KB – 2 MB) để thấy rõ tỉ lệ giảm dung lượng của thumbnail và watermark trên ảnh chi tiết.
   - [ ] 1 ảnh hỏng (`img01/samples/broken.jpg`) và tệp vượt quá 4 MiB để kiểm tra lỗi không làm mất ảnh đang hiển thị.
   - [ ] Chuẩn bị trước một job dev lỗi thực thi cùng bản ghi SQS sau retry; giữ nguyên tab admin đang theo dõi job. Không chờ toàn bộ chu kỳ retry trong 6 phút demo.
3. **DevTools sẵn sàng:**
   - [ ] Bật DevTools → tab **Network** → chọn bộ lọc **Img** và bật **Disable cache** ở Tab 2 & Tab 3 để giảng viên thấy ngay kích thước tải về (KB) giữa `/thumbnail` và `/detail`.
   - [ ] Che/đóng các tab chứa token hoặc thông tin nhạy cảm trước khi chia sẻ màn hình.
4. **Phương án dự phòng:**
   - [ ] Mở sẵn ảnh chụp và JSON/log đã che định danh của ca hợp lệ, sự kiện lặp và lỗi thực thi/phục hồi. Không cần quay hoặc bàn giao clip.

---

## 3. Kịch bản điều phối demo 6 phút và chuyển người giữa 4 thành viên

| Mốc thời gian | Người dẫn | Thao tác trực tiếp & tín hiệu chuyển người |
|---|---|---|
| **0:00 – 0:50** | **TV1 (Sơn)** | Trình bày bài toán (trước đây danh sách tải chung file 1.200 px), sơ đồ kiến trúc Render ↔ AWS, mở màn hình `/admin/products#product-media` và tải ảnh gốc hợp lệ lên để nhận `jobId` (HTTP 202). **Chuyển TV2:** đọc/copy `jobId` gửi sang khung chat hoặc hiển thị rõ trên màn hình. |
| **0:50 – 2:10** | **TV2 (Huy)** | Chia sẻ AWS Console (`ap-southeast-2`): chỉ bucket S3 input riêng tư (Block Public Access + Event Notification `jobs/` + `/original`), IAM role tối thiểu của Lambda, và tra **CloudWatch Logs** theo đúng `jobId` vừa tạo. Chỉ thêm bản ghi SQS của job dev lỗi thực thi đã chuẩn bị trước và trường `requestPayload` dùng cho chạy lại. **Chuyển TV3:** xác nhận job hợp lệ đã READY, chuyển sang hai ca nâng cao. |
| **2:10 – 3:30** | **TV3 (Minh)** | Mở **S3 output** chỉ hai file và DynamoDB READY của ca hợp lệ. Phát lại sự kiện READY: vẫn READY và đúng hai key (T05). Với job dev lỗi thực thi đã có SQS, Huy/Minh xác nhận lượt cũ đã dừng, khắc phục nguyên nhân, phục hồi có điều kiện và phát lại `requestPayload` cùng jobId theo AWS-07. **Chuyển TV4:** kiểm tra lại kết quả của cả job hợp lệ và job phục hồi. |
| **3:30 – 5:00** | **TV4 (Hương)** | 1. Quay lại Tab 1 Admin: chỉ trạng thái `READY`, 2 ảnh preview (thumbnail không watermark, detail có logo UTEGear) và phiên bản ảnh.<br>2. Bấm **Áp dụng ảnh** → xác nhận phiên bản tăng (`v1`) và thông báo thành công.<br>3. Chuyển Tab 2 (`/products`, F5): chỉ thẻ sản phẩm hiển thị ảnh mới và mở DevTools Network chỉ request `.../thumbnail` (dung lượng nhỏ).<br>4. Bấm vào sản phẩm sang Tab 3 (`/products/{id}`): chỉ ảnh chính có watermark UTEGear, bấm ô ảnh nhỏ đầu tiên xác nhận ảnh chính giữ bản detail có watermark, so sánh dung lượng `.../thumbnail` và `.../detail` trong Network.<br>5. Chuyển tab job dev phục hồi: bấm **Kiểm tra lại**, chỉ cùng jobId về READY, lỗi cũ được xóa và preview hiện lại; không tự upload hoặc tự Apply.<br>6. Chỉ nhanh một sản phẩm vẫn hiển thị ảnh Cloudinary/legacy bình thường (hồi quy). |
| **5:00 – 6:00** | **Cả nhóm** | TV4/TV1 tổng kết số liệu đo dung lượng (từ `IMG-04`), nêu hạn chế & hướng nâng cao, sẵn sàng nhận câu hỏi vấn đáp. |

---

## 4. Biểu mẫu thu thập minh chứng kiểm thử trình duyệt (`FE-04` — T01 đến T04)

Điền theo môi trường đã thực sự kiểm thử và đính kèm ảnh chụp đã che JWT/Authorization. Không ghi kết quả dev H2 thành kết quả Render. Các ca nâng cao dẫn FE-06 và AWS-07:

| Ca kiểm thử | Thao tác trên trình duyệt | Kết quả mong đợi | Trạng thái | Minh chứng |
|---|---|---|---|---|
| **T01 – Ảnh hợp lệ** | Upload JPEG/PNG hợp lệ tại `/admin/products#product-media` | HTTP 202 → polling 2s → `READY` → hiện 2 ảnh preview (thumbnail ≤ 320 px, detail ≤ 1.200 px có watermark). | Đạt trên dev H2 + AWS thật; Render chỉ đọc | [Biên bản FE-04/06](../../reports/frontend/fe04-fe06-acceptance-2026-12-19.md) |
| **T02 – Ảnh hỏng & quá giới hạn** | 1) Chọn tệp > 4 MiB hoặc WebP/GIF.<br>2) Upload `broken.jpg`. | 1) Client chặn ngay không gửi POST.<br>2) Server/Lambda trả `FAILED/INVALID_IMAGE`, nút Áp dụng ẩn, **ảnh đang hiển thị ngoài cửa hàng giữ nguyên**. | Đạt trên dev H2 + AWS thật; Render chỉ đọc | [Minh chứng](../../reports/frontend/fe04-fe06-acceptance-2026-12-19.json) |
| **T03 – Áp dụng & hồi quy Cloudinary** | Bấm *Áp dụng ảnh* → mở `/products` & `/products/{id}` → mở sản phẩm cũ & thử form Cloudinary | Danh sách tải `/thumbnail`, trang chi tiết tải `/detail` có watermark; sản phẩm cũ vẫn tải ảnh Cloudinary; form upload Cloudinary cũ hoạt động bình thường. | Đạt trên dev H2 + AWS thật; Render chỉ đọc | [Minh chứng](../../reports/frontend/fe04-fe06-acceptance-2026-12-19.json) |
| **T04 – Quyền truy cập** | Dùng trình duyệt ẩn danh (Guest/Customer) gọi thử `/api/admin/...` và mở URL `/api/products/{id}/aws-images/{jobChuaApDung}/detail` | API admin trả `401/403`; ảnh chưa áp dụng trả `404`. | Đạt trên dev H2 + AWS thật; Render chỉ đọc | [Minh chứng](../../reports/frontend/fe04-fe06-acceptance-2026-12-19.json) |

- FE-05 không có đầu việc quay clip theo yêu cầu Huy ngày 19/12/2026. Bộ dự phòng gồm ảnh chụp, JSON kết quả và log đã che thông tin nhạy cảm.
- Ca chính của v1.4: ảnh hợp lệ; sự kiện lặp READY; lỗi thực thi và chạy lại cùng jobId. AWS-07 đã nghiệm thu trên dev; trước bảo vệ phải dựng lại bộ dev nếu tài nguyên test đã được dọn. Nếu SQS của môi trường demo chưa được nghiệm thu, trình diễn ảnh hỏng và ghi rõ SQS đang triển khai. Không rút ngắn hoặc bỏ bước chờ lượt cũ kết thúc chỉ để kịp demo.

---

## 5. Chuẩn bị vấn đáp và bài sửa trực tiếp cho TV4 (Hương)

### Câu hỏi vấn đáp trọng tâm
1. **Frontend cập nhật trạng thái xử lý ảnh bất đồng bộ như thế nào?**
   - Sau `POST` nhận HTTP 202 + `jobId`, `aws-image-jobs.js` dùng `setTimeout` lặp gọi `GET /api/admin/products/{productId}/aws-image-jobs/{jobId}` (`cache: 'no-store'`) mỗi **2 giây** trong tối đa **30 giây**, tự dừng ngay khi gặp trạng thái cuối (`READY` hoặc `FAILED`). Quá 30 giây sẽ dừng polling tự động và mở nút **Kiểm tra lại** để admin chủ động kiểm tra mà không tạo lượt tải trùng.
2. **Tại sao preview trong trang Admin phải dùng `fetch` + `URL.createObjectURL` thay vì gán thẳng `<img src="/api/admin/...">`?**
   - Vì route preview yêu cầu header `Authorization: Bearer <JWT>` (role `ADMIN`), thẻ `<img>` không tự gắn Bearer token được. Frontend tải dữ liệu nhị phân bằng `fetch` có token (có hỗ trợ tự refresh JWT khi 401), tạo Blob URL tạm để hiển thị và gọi `URL.revokeObjectURL` khi đổi sản phẩm, reset hoặc đăng xuất để tránh rò rỉ bộ nhớ.
3. **Cơ chế chống ghi đè khi 2 admin cùng bấm Áp dụng ảnh hoạt động ra sao?**
   - Frontend đọc `imageVersion` từ API `GET` trạng thái và gửi kèm `expectedImageVersion` trong `POST .../apply`. Nếu người khác đã đổi ảnh trước, backend trả `409 IMAGE_VERSION_CONFLICT`; giao diện báo lỗi và yêu cầu bấm **Kiểm tra lại** để nạp phiên bản mới rồi admin mới xác nhận lại.
4. **Làm sao tránh lỗi mất ảnh của các sản phẩm cũ đang dùng Cloudinary?**
   - Mọi vị trí hiển thị (`product-card.html`, `product-detail.html`, Quick View, autocomplete, giỏ hàng, yêu thích) đều kiểm tra `awsPrimaryImage != null` trước; nếu `null` sẽ tự động fallback về `primaryImage.secureUrl` của Cloudinary và cuối cùng là `/images/placeholder.svg`.

### Gợi ý bài sửa nhỏ có thể làm trực tiếp khi giảng viên yêu cầu
- Đổi chu kỳ polling từ 2 giây sang 3 giây (`POLL_INTERVAL_MS` trong `aws-image-jobs.js`) hoặc đổi nhãn nút **Áp dụng ảnh** / thêm badge hiển thị nguồn ảnh (`AWS` vs `Cloudinary`) trên thẻ sản phẩm và chạy lại `node --test tests/frontend/*.test.mjs`.
