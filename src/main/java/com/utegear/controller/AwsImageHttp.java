package com.utegear.controller;

import com.utegear.exception.ApiException;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

final class AwsImageHttp {
    private AwsImageHttp() {}

    static ResponseEntity<byte[]> jpeg(byte[] bytes) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.IMAGE_JPEG).body(bytes);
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
}
