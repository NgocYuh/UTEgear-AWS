package com.utegear.controller;

import com.utegear.media.aws.AwsImageQueryService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ProductAwsImageController {
    private final AwsImageQueryService queries;

    public ProductAwsImageController(AwsImageQueryService queries) {
        this.queries = queries;
    }

    @GetMapping("/api/products/{productId}/aws-images/{jobId}/{variant}")
    public ResponseEntity<byte[]> published(
            @PathVariable String productId, @PathVariable String jobId, @PathVariable String variant) {
        return AwsImageHttp.jpeg(queries.published(AwsImageHttp.parseProductId(productId),
                AwsImageHttp.parseJobId(jobId), variant));
    }
}
