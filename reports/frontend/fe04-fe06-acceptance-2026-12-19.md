# FE-04, FE-05 và FE-06 — Đối soát ngày 19/12/2026

Phụ trách theo kế hoạch: TV4 (Hương). Thực hiện kiểm tra theo yêu cầu Huy. Nguồn backend/IMG: main `1dc475b`, đã có BE-06 (PR #24), IMG-06 (PR #22) và AWS-07 (PR #23). Kết quả có cấu trúc tại [fe04-fe06-acceptance-2026-12-19.json](fe04-fe06-acceptance-2026-12-19.json).

## Môi trường và ranh giới

- Dev toàn luồng: Chromium thật → giao diện hiện hành → Spring Boot/BE-06 thật → S3/Lambda/DynamoDB/SQS thật. Database website dùng **H2 in-memory tách biệt**, tài khoản và sản phẩm QA chỉ tồn tại trong tiến trình test. Không chặn hoặc giả lập response API, không dùng mock để thay nghiệm thu cloud.
- AWS dùng lại phạm vi năm tài nguyên tạm Huy đã duyệt: hai bucket private, bảng DynamoDB, Lambda và IAM role giới hạn tài nguyên test; queue lỗi là queue AWS-06. Không đổi processor website hoặc nâng Free Plan. Dọn tài nguyên sau khi lưu bằng chứng.
- Render: chỉ đọc public API/ảnh/trang chi tiết và sản phẩm Cloudinary. Không đăng nhập admin, upload hoặc Apply trên Render; không thay dữ liệu Supabase cũ. Việc đã đạt trên dev không được ghi thành đã chạy thao tác admin trên Render.
- Toàn bộ thông tin nhạy cảm, token, tên tài nguyên và jobId thật chỉ có trong thư mục `.build/` cục bộ; JSON công khai không chứa chúng. Ảnh chụp của bài test dùng sản phẩm QA tổng hợp.

## FE-04 — Các ca cần đối chiếu

| Ca | Kiểm tra | Môi trường |
|---|---|---|
| T01 | Chọn file qua form admin → 202 → polling READY → hai preview có kích thước đúng → Apply → API public và storefront dùng ảnh AWS | Dev H2 + AWS thật |
| T02 | GIF và file quá 4 MiB bị chặn trước POST; JPEG hỏng được upload thật rồi FAILED/INVALID_IMAGE; Apply/preview bị ẩn; ảnh đang áp dụng giữ nguyên | Dev H2 + AWS thật |
| T03 | Danh sách dùng thumbnail, chi tiết dùng detail; sản phẩm legacy giữ fallback; Apply lặp giữ version; form Cloudinary hiện có được giữ nguyên | Dev H2 + AWS thật; đọc ảnh Cloudinary thật trên Render |
| T04 | Guest bị chặn đọc API admin và truy cập trang admin; CUSTOMER nhận 403 và giữ phiên; job chưa áp dụng trả 404 ở public image | Dev H2 + backend thật |
| Bổ sung | Kiểm tra panel 1440/768/390 px và không có lỗi JavaScript chưa bắt | Chromium thật |

Không nghiệm thu thao tác ghi/xóa asset Cloudinary bên ngoài trong lượt này; phạm vi FE-04 của kế hoạch là luồng ảnh AWS và fallback Cloudinary. Trên Render đã kiểm tra API sản phẩm 200, thumbnail/detail AWS trả ảnh 200, detail hiển thị trên trình duyệt và ảnh Cloudinary cũ vẫn tải được.

## FE-05 — Phạm vi mới đã chốt

Theo yêu cầu Huy ngày 19/12, bỏ đầu việc quay clip. Đã đồng bộ yêu cầu trong kế hoạch Word v1.4, tài liệu điều phối và bảng tiến độ. Thay bằng ảnh chụp, JSON và log đã che thông tin nhạy cảm.

[Tài liệu bàn giao](../../docs/frontend/aws-image-demo-and-handoff.md) giữ tổng thời lượng **6 phút** và phân vai Sơn/Huy/Minh/Hương. Ba ca chính: ảnh hợp lệ; phát lại sự kiện READY; lỗi thực thi đã có SQS rồi chạy lại cùng jobId. Chuẩn bị trước ca lỗi thực thi và chờ hết retry trước giờ demo, không bỏ qua điều kiện an toàn để rút ngắn demo. AWS-07 đã nghiệm thu trên dev; nếu môi trường bảo vệ chưa có SQS được nghiệm thu, dùng ảnh hỏng và nói rõ phần SQS đang triển khai.

Word chỉ sửa ba đoạn liên quan minh chứng clip/video, giữ nguyên các phần XML còn lại. Chưa kiểm tra bố cục bằng render vì môi trường thiếu bộ phụ thuộc renderer; không coi kiểm tra cấu trúc là kiểm tra hiển thị.

## FE-06 — Hành vi đã sửa và ca phục hồi

- Lỗi thực thi PROCESSING_TIMEOUT/PROCESSING_FAILED/OUTPUT_WRITE_FAILED hướng dẫn liên hệ người vận hành và **Kiểm tra lại** sau phục hồi, không bắt người dùng tạo lượt upload mới.
- Khi GET cùng job trở về PENDING/PROCESSING/FAILED, giao diện thu hồi Blob URL và ẩn preview của lượt trước. Khi READY sau phục hồi, lỗi cũ được xóa và hai preview được tải mới.
- Kiểm tra thực tế: gây RuntimeError sau claim trên Lambda dev; UI FAILED/PROCESSING_FAILED và giữ ảnh đã áp dụng. SQS nhận bản ghi sau retry. Huy chờ hết cửa sổ async dev, sửa nguyên nhân và dùng `recover_job.py` của IMG-06 mở lại có điều kiện cùng jobId. Giao diện Kiểm tra lại thấy PENDING, không còn lỗi/preview cũ và chưa được Apply. Phát lại requestPayload gốc → Kiểm tra lại thấy READY cùng jobId, hai preview hiện lại; số POST upload không tăng.
- Kết quả phục hồi không tự Apply. Chỉ khi người quản trị bấm Apply thì ảnh public mới đổi; bấm lại không tăng version. Không thêm endpoint/nút frontend phục hồi SQS. Huy/Minh được phân công vận hành dev thực hiện thao tác đó.
- Ca runtime thực tế lượt này là RuntimeError, không gọi nó là timeout Lambda. Ca timeout runtime thật đã có trong [AWS-07](../../docs/aws/aws-06-07/nghiem-thu-aws07.md). PROCESSING_TIMEOUT và tình huống preview cũ được kiểm tra thêm bằng contract BE-06 trong test frontend.

## Cách Hương kiểm tra thủ công

1. Trên **môi trường dev**, đăng nhập ADMIN, vào `/admin/products#product-media`, chọn sản phẩm thử và ghi ảnh đang áp dụng.
2. Chọn `img01/samples/broken.jpg`, tải lên. Chờ FAILED/INVALID_IMAGE, xác nhận không có nút Apply và ảnh đang áp dụng không đổi.
3. Với job lỗi thực thi do Huy/Minh tạo trên dev, ghi jobId và lý do lỗi. Để nguyên tab; không bấm Tạo lượt tải mới.
4. Huy/Minh sửa nguyên nhân và mở lại job sau khi retry cũ đã hết. Bấm Kiểm tra lại: vẫn cùng jobId, trạng thái PENDING/PROCESSING, lỗi cũ được xóa, preview/Apply còn ẩn.
5. Sau khi phát lại thành công, bấm Kiểm tra lại: READY, hai preview mới, Apply được bật. Ảnh đang áp dụng vẫn giữ nguyên cho tới khi xác nhận Apply.
6. Apply, kiểm tra danh sách/chi tiết rồi Apply lặp; kiểm tra Guest/CUSTOMER bằng phiên riêng. Chụp màn hình và lưu JSON đã che định danh, không chụp JWT/Authorization.

## Chạy lại bộ kiểm thử

`node --test` với danh sách `tests/frontend/*.test.mjs` là kiểm thử frontend cục bộ. Trên Windows Node 20, truyền danh sách file thực tế thay vì để glob trong chuỗi lệnh.

Browser acceptance dùng `tests/frontend/run-aws-recovery-checks.mjs`, Chrome/CDP cục bộ, profile AWS tạm và manifest bộ dev do Huy chuẩn bị. Launcher bắt buộc xác nhận `QA_AWS_CONFIRMED=1`, kiểm tra prefix tài nguyên dev, tạo H2 riêng, sinh credential chỉ trong môi trường tiến trình và dọn seed/hash sau khi dừng. `QA_RECOVERY_OPERATOR` trỏ tới công cụ điều phối dev cục bộ của Huy; không trỏ vào script của môi trường production. Quy trình recovery gốc đã có ở `img01/recover_job.py` và tài liệu AWS-07.

`aws-render-smoke.mjs` chỉ GET dữ liệu trên Render; không dùng kết quả đó thay cho ca admin toàn luồng. Harness có tuỳ chọn browser context riêng để Guest/CUSTOMER không dùng chung localStorage với ADMIN.
