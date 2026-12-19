# Kiểm tra lại AWS-01 đến AWS-05 ngày 18/12/2026

Lượt kiểm tra chỉ đọc AWS thật, Region `ap-southeast-2`, đúng tài khoản đồ án; không deploy hoặc thay đổi cấu hình. Chi tiết đầy đủ giữ ngoài Git tại `.build/backend-handoff/audit-aws01-05.private.json`; bản công khai không chứa ARN hoặc tên tài nguyên thật.

**Kết luận: chưa hoàn thành hết AWS-01–05. AWS-01 vẫn Đang làm vì thiếu phần Render thử. Chưa thực hiện push theo điều kiện “xong hết thì push”.**

| Task | Điều đã đối chiếu | Kết luận |
|---|---|---|
| AWS-01 | Hai bucket bật đủ Block Public Access; DynamoDB ACTIVE, khóa jobId. Policy backend thực tế khớp bản giới hạn đã duyệt và là policy duy nhất gắn vào role local. Biên bản role local trước đó đã xác minh transaction hai item, đọc ảnh, DeleteItem bị từ chối và dọn dữ liệu thử. | Đang làm. Chưa có danh tính ứng dụng cho Render, chưa gắn/bàn giao biến và credential vào dịch vụ thử, chưa thử kết nối từ Render. Role local không thay thế danh tính này. |
| AWS-02 | Lambda Active/LastUpdateStatus Successful; Python 3.12, 512 MB, 60 giây, handler đúng. Env trỏ đúng input/output/table. SHA-256 code đang chạy khớp ZIP đã đóng gói. Trigger ObjectCreated có prefix jobs/ và suffix /original; output không có trigger. Quyền invoke giới hạn đúng bucket input và account. | Hoàn thành theo phạm vi đóng gói/trigger S3. |
| AWS-03 | Role Lambda có AWSLambdaBasicExecutionRole; log group retention 7 ngày. Tìm được log READY theo jobId của lần thử local gọi AWS thật trong ngày. Quy trình dựng, tra log và dọn tài nguyên có trong aws02-04/van-hanh.md. | Hoàn thành theo phạm vi log/vận hành luồng Lambda. |
| AWS-04 | Đọc lại hai job nghiệm thu lịch sử: ca hợp lệ READY, đúng hai output; ca ảnh hỏng FAILED/INVALID_IMAGE, không có output. Code triển khai vẫn khớp ZIP đã nghiệm thu. Có biên bản và ảnh/log đã lưu; ca hợp lệ mới trong ngày cũng có log READY. | Hoàn thành nghiệm thu AWS độc lập. Lượt này đọc lại kết quả, không giả nhận đã tạo/chạy mới ca ảnh hỏng; không bao gồm Render hoặc T05/T06/T07 mới. |
| AWS-05 | Có ba PNG minh chứng, snapshot API và kịch bản demo. Thành phần, filter, runtime, IAM invoke, key job và retention mô tả trong bộ bằng chứng khớp các kiểm tra ở trên. Tài liệu ghi rõ hình dựng từ API, không phải ảnh chụp Console. Role backend bổ sung được ghi riêng trong bàn giao AWS-01. | Hoàn thành bộ minh chứng luồng AWS độc lập; chưa phải sơ đồ một dịch vụ Render đã nghiệm thu. |

## Điều kiện còn thiếu để đóng AWS-01

1. Xác nhận dịch vụ Render thử riêng và quyền truy cập cấu hình dịch vụ.
2. Cấu hình danh tính AWS cho dịch vụ đó, chỉ gắn policy Spring Boot giới hạn đã chuẩn bị; role local hiện chỉ trust role quản trị để thử trên máy.
3. Gắn biến môi trường và credential qua cấu hình bí mật, bàn giao cho nhóm. Không đưa profile đăng nhập cá nhân hoặc application-local.properties lên Render.
4. Revision triển khai cần có bản sửa HTTP runtime. Bổ sung đối chiếu ngày 19/12: bản sửa đã vào main qua PR #19, merge `896124c`; dùng revision này hoặc mới hơn có fix để deploy.
5. Kiểm tra từ chính Render: tạo/đọc job và object tương ứng, kết nối bằng quyền giới hạn, lưu minh chứng đã che bí mật. Sơn phối hợp xác nhận API; Huy chịu trách nhiệm phần môi trường/quyền/bàn giao.

Xem [bàn giao AWS-01](../aws01-kiem-tra/springboot-render-handoff.md) và [biên bản role hạn chế](../aws01-kiem-tra/springboot-scoped-check.json). AWS-06/07 của v1.4 là phần phát sinh riêng, vẫn Chưa làm; không tính chúng vào việc đóng AWS-01–05.
