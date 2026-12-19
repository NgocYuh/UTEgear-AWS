# Nhật ký AWS

## AWS-06 — SQS On-failure destination

- Phụ trách: Huy (TV2). Ngày: 19/12/2026. Trạng thái: **Hoàn thành**.
- Đã cấu hình destination thật cho Lambda processor tại Sydney, queue Standard mã hóa SSE-SQS giữ 7 ngày và quyền SendMessage giới hạn đúng queue. Không nâng Free Plan.
- Nghiệm thu hạ tầng: Lambda dev riêng nhận async Event 202, lỗi RuntimeError sau lần gọi đầu và một retry; nhận SQS `RetriesExhausted`, `approximateInvokeCount=2`, payload gốc đúng. Processor giữ 2 retry / age 3600 giây; probe dùng 1 retry / age 300 giây.
- Đã đối chiếu lại cấu hình processor, queue và IAM qua API. Probe/message/log thử đã dọn sau khi lưu bằng chứng riêng tư. Không sửa code processor hay dữ liệu sản phẩm.
- [Kết quả đã che định danh](../../aws06-07/ket-qua-kiem-tra.json), [thiết lập Console và vận hành](../../aws06-07/van-hanh-va-phuc-hoi.md).

## AWS-07 — Nghiệm thu phục hồi job dev

- Phụ trách: Huy (TV2). Ngày: 19/12/2026. Trạng thái: **Hoàn thành**.
- Đối chiếu IMG-06 đã merge PR #22 trên main `5ed739c`; 22/22 test ảnh đạt. Môi trường dev tách biệt được người dùng phê duyệt: hai bucket private, bảng DynamoDB, Lambda và role giới hạn tài nguyên test.
- Đã mô phỏng timeout runtime sau claim PROCESSING, nhận invocation record SQS RetriesExhausted sau hai lượt gọi. Đợi hết cửa sổ retry/age dev, sửa nguyên nhân, trích requestPayload và dùng recover_job của Minh để mở lại có điều kiện cùng jobId.
- Kết quả READY, attemptId mới, recoveryCount=1, không còn error, đúng hai JPEG. Đối chiếu kích thước/watermark với ảnh tham chiếu; phát lại READY giữ nguyên item/hai output, recovery READY bị từ chối.
- Đã lưu bằng chứng và dọn tài nguyên test tạm, giữ queue/destination processor. Không sửa processor website hoặc Supabase; không nâng Free Plan. BE-06/FE-06 còn riêng.
- [Biên bản và quy trình](../../aws06-07/nghiem-thu-aws07.md), [minh chứng đã che định danh](../../aws06-07/ket-qua-aws07.json).
