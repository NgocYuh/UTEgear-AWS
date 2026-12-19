# Hướng dẫn dùng agent cho đồ án AWS UTEGear

Tài liệu này dùng cùng kế hoạch đồ án đề tài 19 v1.3 và quy định trong AGENTS.md của checkout UTEGear đang làm việc. Quyết định ngày 05/12/2026: dùng DynamoDB cho trạng thái tác vụ theo kế hoạch gốc; PostgreSQL tiếp tục lưu dữ liệu UTEGear và ảnh đã áp dụng. Phương án PostgreSQL cho trạng thái tác vụ chỉ còn là lịch sử. Người phụ trách từng phần chịu trách nhiệm đọc, kiểm thử và giải thích mọi thay đổi trước khi đưa vào bài nộp.

## Phạm vi và cách làm việc

- Đọc `AGENTS.md` tại checkout đang làm việc, hợp đồng API và các file liên quan đến task. Xác định nhánh và môi trường thử trước khi sửa.
- Ghi rõ Task ID, phạm vi, file dự kiến sửa và tiêu chí nghiệm thu. Nếu thay đổi hợp đồng API hoặc kiến trúc đã chốt, cập nhật tài liệu để nhóm review trước khi triển khai.
- Chia phần backend và frontend thành task, nhánh ngắn và PR riêng theo quy ước repo. Backend chốt hợp đồng và JSON mẫu để frontend kiểm thử bằng mock. Cập nhật nhật ký tiến độ tương ứng theo quy ước repo.
- Dùng nhánh làm việc và môi trường thử. Chỉ triển khai hoặc sửa tài nguyên AWS, Render hay PostgreSQL thật khi người phụ trách đã giao rõ tài khoản, môi trường và phạm vi. Việc dọn tài nguyên hoặc dữ liệu dùng chung cần được người sở hữu xác nhận.
- Để tác giả task tự giải thích luồng và tự thực hiện một thay đổi nhỏ. Dùng agent để đọc code, giải thích, gợi ý thiết kế, hỗ trợ bản nháp và kiểm thử. Chỉ đưa mã do agent hỗ trợ vào bài nộp sau khi nhóm đã đọc, hiểu và có thể sửa trực tiếp.

## Cập nhật sau mỗi task

- Sau khi hoàn thành phần thực hiện, cập nhật ngay đúng mã task trong `docs/planning/Tien-do-AWS-UTEGear.md`. Ghi người làm, ngày, trạng thái, kết quả và link minh chứng. Nếu còn chờ review, merge hoặc kiểm tra lại, ghi **Chờ kiểm tra**. Khi đạt tiêu chí nghiệm thu, chuyển sang **Hoàn thành**.
- Nếu đang bị chặn hoặc bàn giao cho người khác, ghi lý do hoặc người phụ trách mới trên cùng dòng. Khi làm trong repo, ghi chi tiết vào nhật ký vai trò theo AGENTS.md và dẫn link từ bảng chung.
- Khi bàn giao, nêu dòng tiến độ đã cập nhật. Nếu checkout chưa có file tiến độ chung, trả về nội dung chính xác của dòng cần cập nhật để người phụ trách ghi ngay.

## Ràng buộc triển khai

- Luồng AWS áp dụng cho ảnh mới của sản phẩm demo. Giữ hợp đồng Cloudinary đang dùng trong luồng quản lý ảnh cũ và import sản phẩm.
- Dùng migration Flyway mới cho thay đổi schema. Giữ đăng nhập và role ADMIN cho API upload, xem trước, theo dõi tác vụ và áp dụng ảnh. Kiểm tra tác vụ thuộc đúng sản phẩm.
- Buckets S3 ở chế độ riêng tư. Giới hạn quyền theo vai trò và tài nguyên. Để secret trong cấu hình môi trường được nhóm quản lý. Khi gửi log hoặc ảnh chụp, che token, thông tin tài khoản và URL có chữ ký.
- Lambda chỉ xử lý ảnh từ bucket đầu vào. Dùng jobId xuyên suốt, key đầu ra xác định theo job và chỉ ghi READY trong DynamoDB khi cả hai ảnh đã lưu. Xử lý lỗi ảnh hỏng rõ ràng và bảo vệ các trạng thái cuối khỏi sự kiện đến lại.
- Khi ảnh chưa sẵn sàng hoặc xử lý lỗi, trang công khai tiếp tục dùng ảnh đang hiển thị. Chỉ phục vụ ảnh AWS qua route công khai sau khi backend xác nhận ảnh đã được áp dụng.
- Kiểm thử theo phạm vi thay đổi. Trước khi push mã Java, chạy `./mvnw -B clean verify` theo quy ước repo. Ghi đúng lệnh, kết quả, ca chưa chạy và lý do. Chỉ ghi số đo và tỷ lệ hoàn thành từ minh chứng thực tế.

## Mẫu giao việc có thể sao chép

```text
Task ID và người phụ trách:
Mục tiêu và phạm vi tệp:
Môi trường được phép thao tác:
Tài liệu cần đọc: AGENTS.md, kế hoạch đồ án và hợp đồng API liên quan.
Đầu vào và kết quả mong đợi:
Tiêu chí nghiệm thu và ca kiểm thử cần chạy:

Hãy đọc luồng hiện tại, kiểm tra giả định và tóm tắt cách triển khai.
Khi bàn giao, liệt kê file/hàm đã sửa, lệnh kiểm thử, kết quả thực tế
và dòng đã cập nhật trong Tien-do-AWS-UTEGear.md.
Giải thích đường đi của dữ liệu và đề xuất một bài sửa nhỏ để người
phụ trách tự thực hiện khi luyện vấn đáp.
```

Ví dụ bài tự kiểm tra. Người phụ trách Lambda đổi thumbnail từ 320 px sang 400 px và cập nhật kỳ vọng của test. Người phụ trách backend giải thích cách xác nhận job thuộc đúng sản phẩm trước khi áp dụng.
