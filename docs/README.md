# Tài liệu UTEGear-AWS

Trang bắt đầu cho nhóm. Mã nguồn chạy ứng dụng giữ nguyên ở `src/` và `img01/`; tài liệu kế hoạch, triển khai và minh chứng được gom trong thư mục này hoặc `reports/`.

| Cần tìm | Mở tại đây |
|---|---|
| Kế hoạch hiện hành và tiến độ | [planning/](planning/README.md) |
| Cài đặt AWS, IAM, trigger, vận hành và minh chứng | [aws/](aws/README.md) |
| Bàn giao merge/deploy cuối | [Bàn giao release](release/release-handoff-2026-12-19.md) |
| Demo 6 phút và bàn giao giao diện | [Kịch bản chung](frontend/aws-image-demo-and-handoff.md) |
| Hợp đồng API ảnh và recovery | [API AWS image jobs](api/aws-image-jobs-contract.md) |
| Nhật ký hiện hành và kết quả từng nhóm | [reports/](../reports/README.md) |
| Số liệu ảnh và hướng dẫn của Minh | [Kết quả IMG-04](../reports/image/img04-measurement-results.json), [bàn giao IMG-05](../reports/image/img05-handover-and-demo.md) |
| Tài liệu cũ, phương án đã bỏ | [archive/](archive/README.md) |

## Quy ước

- Kế hoạch hiện hành là v1.4; tiến độ chỉ có một bảng chính trong `planning/`.
- Đường dẫn trong các lệnh chạy được tính từ **gốc repository**, trừ khi tài liệu ghi rõ thư mục khác.
- Minh chứng cloud đã che định danh được giữ cạnh tài liệu AWS; log và credential đầy đủ chỉ lưu cục bộ, không chuyển vào tài liệu công khai.
- Nhật ký backend/frontend hiện hành chỉ chứa task AWS. Ghi nhận của môn Web được giữ nguyên ở [khu lưu trữ báo cáo](../reports/archive/web-course).
- Bản sao làm việc và bằng chứng riêng tư nằm trong `.build/` cục bộ; không phải tài liệu cần bàn giao qua Git.
