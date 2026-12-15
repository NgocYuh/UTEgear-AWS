package com.utegear.media.aws;

import static com.utegear.media.aws.AwsImageReadStore.outputKey;

import com.utegear.dto.catalog.ProductDtos.AwsPrimaryImage;
import com.utegear.entity.ProductStatus;
import com.utegear.exception.ApiException;
import com.utegear.repository.ProductRepository;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class AwsImageApplyService {
    private final ProductRepository products;
    private final ProductAwsImageRepository images;
    private final AwsImageQueryService queries;
    private final TransactionTemplate transaction;

    public AwsImageApplyService(ProductRepository products, ProductAwsImageRepository images,
            AwsImageQueryService queries, PlatformTransactionManager manager) {
        this.products = products;
        this.images = images;
        this.queries = queries;
        this.transaction = new TransactionTemplate(manager);
    }

    public Applied apply(long productId, UUID jobId, long expectedVersion) {
        // A retry of the current image must also succeed during an AWS outage.
        Applied replay = transaction.execute(tx -> {
            var image = lockCurrent(productId);
            return jobId.equals(image.getJobId()) ? Applied.from(image) : null;
        });
        if (replay != null) {
            return replay;
        }

        // Keep network calls outside the database transaction. Check both files before publishing.
        var outputs = queries.ready(productId, jobId);
        queries.verifiedJpeg(outputKey(jobId, "thumbnail"), outputs.thumbnail());
        queries.verifiedJpeg(outputKey(jobId, "detail"), outputs.detail());

        return transaction.execute(tx -> {
            var image = lockCurrent(productId);
            if (jobId.equals(image.getJobId())) {
                return Applied.from(image);
            }
            if (expectedVersion != image.getImageVersion()) {
                throw new ApiException(HttpStatus.CONFLICT, "IMAGE_VERSION_CONFLICT",
                        "Ảnh đã thay đổi. Hãy tải lại trước khi xác nhận.");
            }
            image.apply(jobId, Instant.now());
            return Applied.from(images.saveAndFlush(image));
        });
    }

    private ProductAwsImage lockCurrent(long productId) {
        // The product row also serializes two first writes when there is no image row yet.
        var product = products.lockForImageChange(productId)
                .filter(p -> p.getStatus() != ProductStatus.DELETED)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy sản phẩm."));
        if (product.getStatus() != ProductStatus.ACTIVE) {
            throw new ApiException(HttpStatus.CONFLICT, "PRODUCT_NOT_ACTIVE", "Sản phẩm chưa hoạt động.");
        }
        return images.findById(productId).orElseGet(() -> new ProductAwsImage(productId));
    }

    public record Applied(long productId, UUID jobId, String status, boolean isApplied, long imageVersion,
            Instant appliedAt, String thumbnailUrl, String detailUrl) {
        static Applied from(ProductAwsImage image) {
            var urls = AwsPrimaryImage.from(image, ProductStatus.ACTIVE);
            return new Applied(image.getProductId(), image.getJobId(), "READY", true, image.getImageVersion(),
                    image.getAppliedAt(), urls.thumbnailUrl(), urls.detailUrl());
        }
    }
}
