package com.utegear.media.aws;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Entity
@Table(name = "product_aws_image")
public class ProductAwsImage {
    @Id
    @Column(name = "product_id")
    private Long productId;
    @Column(name = "job_id", nullable = false, unique = true)
    private UUID jobId;
    @Column(name = "thumbnail_key", nullable = false)
    private String thumbnailKey;
    @Column(name = "detail_key", nullable = false)
    private String detailKey;
    @Column(name = "applied_at", nullable = false)
    private Instant appliedAt;
    @Column(name = "image_version", nullable = false)
    private long imageVersion;

    protected ProductAwsImage() {}

    ProductAwsImage(long productId) {
        this.productId = productId;
    }

    void apply(UUID id, Instant now) {
        jobId = id;
        thumbnailKey = "jobs/" + id + "/thumbnail.jpg";
        detailKey = "jobs/" + id + "/detail.jpg";
        appliedAt = now.truncatedTo(ChronoUnit.MICROS);
        imageVersion++;
    }

    public Long getProductId() { return productId; }
    public UUID getJobId() { return jobId; }
    public String getThumbnailKey() { return thumbnailKey; }
    public String getDetailKey() { return detailKey; }
    public Instant getAppliedAt() { return appliedAt; }
    public long getImageVersion() { return imageVersion; }
}
