package com.utegear.controller;

import com.utegear.exception.ApiException;
import com.utegear.media.aws.AwsImageQueryService;
import com.utegear.media.aws.AwsImageUploadService;
import com.utegear.media.aws.AwsImageUploadService.AcceptedUpload;
import com.utegear.media.aws.AwsImageUploadService.JobUploadException;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/admin/products/{productId}/aws-image-jobs")
public class AdminAwsImageJobController {

    private final AwsImageUploadService uploads;
    private final AwsImageQueryService queries;

    public AdminAwsImageJobController(AwsImageUploadService uploads, AwsImageQueryService queries) {
        this.uploads = uploads;
        this.queries = queries;
    }

    @GetMapping("/{jobId}")
    public ResponseEntity<AwsImageQueryService.JobStatus> status(
            @PathVariable String productId, @PathVariable String jobId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(queries.status(parseProductId(productId), parseJobId(jobId)));
    }

    @GetMapping("/{jobId}/preview/{variant}")
    public ResponseEntity<byte[]> preview(
            @PathVariable String productId, @PathVariable String jobId, @PathVariable String variant) {
        return jpeg(queries.preview(parseProductId(productId), parseJobId(jobId), variant));
    }

    static ResponseEntity<byte[]> jpeg(byte[] bytes) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_JPEG).body(bytes);
    }

    @PostMapping
    public ResponseEntity<AcceptedUpload> upload(
            @PathVariable String productId,
            @RequestHeader(value = "Idempotency-Key", required = false) String key,
            @RequestPart(value = "file", required = false) MultipartFile file) {
        AcceptedUpload accepted = uploads.upload(parseProductId(productId), key, file);
        return ResponseEntity.accepted().location(URI.create(accepted.statusUrl())).body(accepted);
    }

    @ExceptionHandler(JobUploadException.class)
    ResponseEntity<UploadError> uploadError(JobUploadException error, HttpServletRequest request) {
        return ResponseEntity.status(error.getStatus()).body(new UploadError(
                Instant.now(), error.getStatus().value(), error.getCode(), error.getMessage(), request.getRequestURI(),
                Map.of("jobId", error.jobId(), "statusUrl", error.statusUrl())));
    }

    static UUID parseJobId(String jobId) {
        try {
            UUID id = UUID.fromString(jobId);
            if (id.version() == 4 && id.variant() == 2 && id.toString().equals(jobId)) {
                return id;
            }
        } catch (IllegalArgumentException ignored) {
            // All malformed IDs have the same API error.
        }
        throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Mã tác vụ không hợp lệ.");
    }

    static long parseProductId(String productId) {
        try {
            long id = Long.parseUnsignedLong(productId);
            if (id <= 0) {
                throw new NumberFormatException();
            }
            return id;
        } catch (NumberFormatException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Mã sản phẩm không hợp lệ.");
        }
    }

    private record UploadError(Instant timestamp, int status, String code, String message, String path,
            Map<String, String> details) {}
}
