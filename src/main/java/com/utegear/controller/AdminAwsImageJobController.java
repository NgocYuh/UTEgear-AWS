package com.utegear.controller;

import com.utegear.exception.ApiException;
import com.utegear.media.aws.AwsImageUploadService;
import com.utegear.media.aws.AwsImageUploadService.AcceptedUpload;
import com.utegear.media.aws.AwsImageUploadService.JobUploadException;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.time.Instant;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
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

    public AdminAwsImageJobController(AwsImageUploadService uploads) {
        this.uploads = uploads;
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

    private static long parseProductId(String productId) {
        try {
            return Long.parseUnsignedLong(productId);
        } catch (NumberFormatException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Mã sản phẩm không hợp lệ.");
        }
    }

    private record UploadError(Instant timestamp, int status, String code, String message, String path,
            Map<String, String> details) {}
}
