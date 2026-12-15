package com.utegear.media.aws;

import com.utegear.entity.ProductStatus;
import com.utegear.exception.ApiException;
import com.utegear.media.aws.AwsImageUploadStore.Job;
import com.utegear.media.aws.AwsImageUploadStore.Registration;
import com.utegear.repository.ProductRepository;
import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.services.s3.model.S3Exception;

@Service
public class AwsImageUploadService {

    static final long MAX_FILE_BYTES = 4L * 1024 * 1024;
    private static final Logger log = LoggerFactory.getLogger(AwsImageUploadService.class);
    private static final Pattern REQUEST_KEY = Pattern.compile(
            "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",
            Pattern.CASE_INSENSITIVE);
    private static final Set<String> DEFINITE_S3_ERRORS = Set.of(
            "AccessDenied", "NoSuchBucket", "InvalidBucketName", "InvalidRequest", "InvalidArgument",
            "BadDigest", "EntityTooLarge", "SignatureDoesNotMatch", "InvalidAccessKeyId", "ExpiredToken");

    private final ProductRepository products;
    private final Optional<AwsImageUploadStore> store;

    public AwsImageUploadService(ProductRepository products, Optional<AwsImageUploadStore> store) {
        this.products = products;
        this.store = store;
    }

    public AcceptedUpload upload(long productId, String key, MultipartFile file) {
        if (productId <= 0 || key == null || !REQUEST_KEY.matcher(key).matches() || file == null || file.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
                    "Cần sản phẩm hợp lệ, Idempotency-Key UUID v4 và tệp ảnh.");
        }
        if (file.getSize() > MAX_FILE_BYTES) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "FILE_TOO_LARGE", "Ảnh vượt quá 4 MiB.");
        }
        String contentType = file.getContentType();
        if (!"image/jpeg".equalsIgnoreCase(contentType) && !"image/png".equalsIgnoreCase(contentType)) {
            throw new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_FORMAT",
                    "Chỉ hỗ trợ ảnh JPEG và PNG.");
        }
        products.findById(productId).filter(product -> product.getStatus() != ProductStatus.DELETED)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy sản phẩm."));
        var storage = store.orElseThrow(AwsImageUploadService::unavailable);
        byte[] bytes = readFile(file);
        byte[] sha256 = digest(bytes);
        String fingerprint = HexFormat.of().formatHex(sha256);
        Job job = register(storage, productId, key.toLowerCase(Locale.ROOT), fingerprint,
                contentType.toLowerCase(Locale.ROOT), bytes.length);
        if (job.received() || job.rejected()) {
            return outcome(job);
        }
        return uploadRegistered(storage, job, bytes, fingerprint, Base64.getEncoder().encodeToString(sha256));
    }

    private Job register(AwsImageUploadStore storage, long productId, String key, String fingerprint,
            String contentType, long length) {
        try {
            Optional<Registration> existing = storage.findRegistration(productId, key);
            Registration registration = existing.orElseGet(
                    () -> createRegistration(storage, productId, key, fingerprint, contentType, length));
            if (!fingerprint.equals(registration.fingerprint())) {
                throw new ApiException(HttpStatus.CONFLICT, "IDEMPOTENCY_KEY_CONFLICT",
                        "Mã yêu cầu này đã được dùng cho một tệp khác.");
            }
            return storage.findJob(registration.jobId()).filter(job -> job.productId() == productId)
                    .orElseThrow(AwsImageUploadService::unavailable);
        } catch (SdkException error) {
            log.warn("AWS image job registration unavailable for product {} ({})",
                    productId, error.getClass().getSimpleName());
            throw unavailable();
        }
    }

    private Registration createRegistration(AwsImageUploadStore storage, long productId, String key,
            String fingerprint, String contentType, long length) {
        String jobId = UUID.randomUUID().toString();
        try {
            storage.register(productId, key, jobId, fingerprint, contentType, length, Instant.now());
            return new Registration(jobId, fingerprint);
        } catch (SdkException error) {
            // The transaction may have succeeded or a concurrent request may have registered the same key.
            return storage.findRegistration(productId, key).orElseThrow(AwsImageUploadService::unavailable);
        }
    }

    private AcceptedUpload uploadRegistered(AwsImageUploadStore storage, Job job, byte[] bytes,
            String fingerprint, String checksum) {
        try {
            Optional<Job> attempt = storage.beginPut(job.id());
            if (attempt.isEmpty()) {
                return outcome(storage.findJob(job.id()).orElse(job));
            }
            Job reserved = attempt.get();
            try {
                storage.put(reserved, bytes, reserved.contentType(), fingerprint, checksum);
            } catch (SdkException error) {
                return recoverPut(storage, reserved, bytes.length, fingerprint, error);
            }
            return confirmed(storage, reserved);
        } catch (SdkException error) {
            log.warn("AWS image upload state unavailable for job {} ({})",
                    job.id(), error.getClass().getSimpleName());
            throw uncertain(job);
        }
    }

    private AcceptedUpload recoverPut(AwsImageUploadStore storage, Job job, int length,
            String fingerprint, SdkException error) {
        log.warn("AWS image input PUT did not confirm job {} ({})", job.id(), error.getClass().getSimpleName());
        if (isDefiniteRejection(error)) {
            // Uncertain or crashed attempts keep their reservation, preventing an unsafe FAILED transition.
            Optional<Job> recorded = storage.recordDefiniteRejection(job.id());
            if (recorded.isPresent()) {
                Optional<Job> rejected = storage.rejectIfNoUnresolvedPut(job.id(), Instant.now());
                if (rejected.isPresent()) {
                    return outcome(rejected.get());
                }
            }
        } else if (matchesObject(storage, job, length, fingerprint)) {
            return confirmed(storage, job);
        }
        return outcome(storage.findJob(job.id()).orElse(job));
    }

    private boolean matchesObject(AwsImageUploadStore storage, Job job, long bytes, String fingerprint) {
        try {
            return storage.matchesObject(job, bytes, fingerprint);
        } catch (SdkException error) {
            log.debug("Unable to verify S3 input for job {} ({})", job.id(), error.getClass().getSimpleName());
            return false;
        }
    }

    private AcceptedUpload confirmed(AwsImageUploadStore storage, Job job) {
        try {
            return accepted(storage.confirm(job.id()).orElseGet(() -> storage.findJob(job.id()).orElse(job)));
        } catch (SdkException error) {
            // S3 has confirmed the object. A later retry can verify it again with a create-only PUT and HEAD.
            log.warn("Unable to persist upload confirmation for job {} ({})",
                    job.id(), error.getClass().getSimpleName());
            return accepted(job);
        }
    }

    private static boolean isDefiniteRejection(SdkException error) {
        return error instanceof S3Exception s3 && s3.statusCode() >= 400 && s3.statusCode() < 500
                && s3.awsErrorDetails() != null && s3.awsErrorDetails().errorCode() != null
                && DEFINITE_S3_ERRORS.contains(s3.awsErrorDetails().errorCode());
    }

    private static AcceptedUpload outcome(Job job) {
        if (job.rejected()) {
            throw new JobUploadException(HttpStatus.BAD_GATEWAY, "UPLOAD_FAILED", "Không thể tải ảnh lên S3.", job);
        }
        if (!job.received()) {
            throw uncertain(job);
        }
        return accepted(job);
    }

    private static AcceptedUpload accepted(Job job) {
        return new AcceptedUpload(job.productId(), job.id(), job.status(), statusUrl(job));
    }

    private static JobUploadException uncertain(Job job) {
        return new JobUploadException(HttpStatus.SERVICE_UNAVAILABLE, "UPLOAD_UNCERTAIN",
                "Chưa xác nhận S3 đã nhận ảnh. Hãy kiểm tra tác vụ hoặc thử lại cùng tệp và mã yêu cầu.", job);
    }

    private static ApiException unavailable() {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "SERVICE_UNAVAILABLE",
                "Chưa thể xác nhận tác vụ. Hãy thử lại cùng tệp và mã yêu cầu.");
    }

    private static String statusUrl(Job job) {
        return "/api/admin/products/" + job.productId() + "/aws-image-jobs/" + job.id();
    }

    private static byte[] readFile(MultipartFile file) {
        try {
            return file.getBytes();
        } catch (IOException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Không thể đọc tệp ảnh.");
        }
    }

    private static byte[] digest(byte[] bytes) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(bytes);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    public record AcceptedUpload(long productId, String jobId, String status, String statusUrl) {}

    public static final class JobUploadException extends ApiException {
        private final String jobId;
        private final String statusUrl;

        private JobUploadException(HttpStatus status, String code, String message, Job job) {
            super(status, code, message);
            this.jobId = job.id();
            this.statusUrl = AwsImageUploadService.statusUrl(job);
        }

        public String jobId() {
            return jobId;
        }

        public String statusUrl() {
            return statusUrl;
        }
    }
}
