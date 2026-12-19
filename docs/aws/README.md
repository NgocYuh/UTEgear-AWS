# Hạ tầng AWS và minh chứng

| Nhóm task | Nội dung |
|---|---|
| AWS-01 | [Thiết lập và bàn giao](aws-01/ban-giao-aws01.md), [Spring Boot / Render](aws-01/springboot-render-handoff.md) |
| AWS-02–04 | [Đóng gói, trigger, vận hành và nghiệm thu](aws-02-04/van-hanh.md) |
| AWS-05 | [Sơ đồ và bộ minh chứng](aws-05/so-do-va-demo.md) |
| AWS-06–07 | [SQS và phục hồi](aws-06-07/van-hanh-va-phuc-hoi.md), [biên bản AWS-07](aws-06-07/nghiem-thu-aws07.md) |

Lambda xử lý ảnh của sản phẩm nằm ở [`img01/`](../../img01/README.md), entrypoint `lambda_handler.lambda_handler`. Các file Python smoke-test/timeout trong tài liệu AWS là fixture nghiệm thu riêng, không phải handler để deploy vào processor website.

Region, tài nguyên và phiên bản môi trường phải lấy từ bản bàn giao đã xác minh; không dùng lại tài nguyên dev tạm đã dọn. Deploy Render và cập nhật code Lambda là hai thao tác riêng.

[Về mục lục](../README.md).
