package com.utegear.controller;

import static com.utegear.controller.AwsImageHttp.jpeg;
import static com.utegear.controller.AwsImageHttp.parseJobId;
import static com.utegear.controller.AwsImageHttp.parseProductId;

import com.fasterxml.jackson.databind.JsonNode;
import com.utegear.exception.ApiException;
import com.utegear.media.aws.AwsImageApplyService;
import com.utegear.media.aws.AwsImageQueryService;
import com.utegear.media.aws.AwsImageUploadService;
import com.utegear.media.aws.AwsImageUploadService.AcceptedUpload;
import com.utegear.media.aws.AwsImageUploadService.JobUploadException;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.time.Instant;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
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
    private final AwsImageApplyService applications;

    public AdminAwsImageJobController(AwsImageUploadService uploads, AwsImageQueryService queries,
            AwsImageApplyService applications) {
        this.uploads = uploads;
        this.queries = queries;
        this.applications = applications;
    }

    @PostMapping("/{jobId}/apply")
    public AwsImageApplyService.Applied apply(@PathVariable String productId, @PathVariable String jobId,
            @RequestBody JsonNode body) {
        var version = body.path("expectedImageVersion");
        if (!version.isIntegralNumber() || !version.canConvertToLong() || version.longValue() < 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "Phiên bản ảnh không hợp lệ.");
        }
        return applications.apply(parseProductId(productId), parseJobId(jobId), version.longValue());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<UploadError> invalidJson(HttpServletRequest request) {
        return ResponseEntity.badRequest().body(new UploadError(Instant.now(), 400, "INVALID_REQUEST",
                "Cần JSON chứa expectedImageVersion.", request.getRequestURI(), null));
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

    private record UploadError(Instant timestamp, int status, String code, String message, String path,
            Map<String, String> details) {}
}
