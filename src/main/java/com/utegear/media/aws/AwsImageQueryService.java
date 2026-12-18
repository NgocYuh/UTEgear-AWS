package com.utegear.media.aws;

import static com.utegear.media.aws.AwsImageReadStore.outputKey;
import static com.utegear.media.aws.AwsImageReadStore.outputUnavailable;

import com.utegear.entity.ProductStatus;
import com.utegear.exception.ApiException;
import com.utegear.repository.ProductRepository;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;

@Service
public class AwsImageQueryService {
    private final ProductRepository products;
    private final ProductAwsImageRepository images;
    private final Optional<AwsImageReadStore> store;

    public AwsImageQueryService(ProductRepository products, ProductAwsImageRepository images,
            Optional<AwsImageReadStore> store) {
        this.products = products;
        this.images = images;
        this.store = store;
    }

    public JobStatus status(long productId, UUID id) {
        requireProduct(productId);
        var item = storage().job(productId, id, true);
        var current = images.findById(productId);
        String status = item.get("status").s();
        var input = item.get("input").m();
        var error = item.getOrDefault("error", AttributeValue.fromNul(true)).m();
        return new JobStatus(productId, id, status, Instant.parse(item.get("createdAt").s()),
                Instant.parse(item.get("updatedAt").s()),
                new Input(input.get("contentType").s(), number(input, "sizeBytes"),
                        number(input, "width"), number(input, "height")),
                "READY".equals(status) ? outputs(productId, id, item) : null,
                "FAILED".equals(status) ? new Failure(error.get("code").s(), error.get("message").s()) : null,
                current.map(image -> id.equals(image.getJobId())).orElse(false),
                current.map(ProductAwsImage::getImageVersion).orElse(0L));
    }

    public byte[] preview(long productId, UUID id, String variant) {
        String key = outputKey(id, variant);
        requireProduct(productId);
        Outputs outputs = ready(productId, id);
        return verifiedJpeg(key, "thumbnail".equals(variant) ? outputs.thumbnail() : outputs.detail());
    }

    public byte[] published(long productId, UUID id, String variant) {
        String key = outputKey(id, variant);
        images.published(productId, id)
                .filter(image -> key.equals("thumbnail".equals(variant)
                        ? image.getThumbnailKey() : image.getDetailKey()))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy ảnh."));
        return store.orElseThrow(AwsImageReadStore::outputUnavailable).jpeg(key);
    }

    ProductStatus requireProduct(long productId) {
        return products.findById(productId).map(product -> product.getStatus())
                .filter(status -> status != ProductStatus.DELETED)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy sản phẩm."));
    }

    Outputs ready(long productId, UUID id) {
        var item = storage().job(productId, id, false);
        if (!"READY".equals(item.get("status").s())) {
            throw new ApiException(HttpStatus.CONFLICT, "JOB_NOT_READY", "Ảnh chưa sẵn sàng.");
        }
        return outputs(productId, id, item);
    }

    byte[] verifiedJpeg(String key, Output output) {
        byte[] bytes = storage().jpeg(key);
        if (bytes.length != output.sizeBytes()) {
            throw outputUnavailable();
        }
        return bytes;
    }

    private AwsImageReadStore storage() {
        return store.orElseThrow(AwsImageReadStore::unavailable);
    }

    private static Outputs outputs(long productId, UUID id, Map<String, AttributeValue> item) {
        String preview = "/api/admin/products/" + productId + "/aws-image-jobs/" + id + "/preview/";
        return new Outputs(output(id, item, "thumbnail", preview), output(id, item, "detail", preview));
    }

    private static Output output(UUID id, Map<String, AttributeValue> item, String variant, String preview) {
        var keys = item.get("outputKeys");
        var outputs = item.get("outputs");
        if (keys == null || outputs == null || !AttributeValue.fromS(outputKey(id, variant)).equals(keys.m().get(variant))
                || !outputs.m().containsKey(variant)) {
            throw outputUnavailable();
        }
        var metadata = outputs.m().get(variant).m();
        Long width = number(metadata, "width");
        Long height = number(metadata, "height");
        Long size = number(metadata, "sizeBytes");
        if (!AttributeValue.fromS("image/jpeg").equals(metadata.get("contentType"))
                || width == null || height == null || size == null || width <= 0 || height <= 0 || size <= 0) {
            throw outputUnavailable();
        }
        return new Output("image/jpeg", width, height, size, preview + variant);
    }

    private static Long number(Map<String, AttributeValue> item, String field) {
        var value = item.get(field);
        return value == null || value.n() == null ? null : Long.valueOf(value.n());
    }

    public record JobStatus(long productId, UUID jobId, String status, Instant createdAt, Instant updatedAt,
            Input input, Outputs outputs, Failure error, boolean isApplied, long imageVersion) {}
    public record Input(String contentType, Long sizeBytes, Long width, Long height) {}
    public record Failure(String code, String message) {}
    public record Output(String contentType, long width, long height, long sizeBytes, String previewUrl) {}
    public record Outputs(Output thumbnail, Output detail) {}
}
