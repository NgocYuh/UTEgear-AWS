package com.utegear.media.aws;

import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.web.servlet.MultipartProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import software.amazon.awssdk.core.client.config.ClientOverrideConfiguration;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.retries.StandardRetryStrategy;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.s3.S3Client;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "utegear.aws.image.upload.enabled", havingValue = "true")
class AwsImageUploadConfiguration {

    @Bean
    DynamoDbClient imageJobDynamoDb(@Value("${UTEGEAR_AWS_IMAGE_UPLOAD_REGION}") String region) {
        return DynamoDbClient.builder().region(Region.of(region)).overrideConfiguration(requestOptions()).build();
    }

    @Bean
    S3Client imageUploadS3(@Value("${UTEGEAR_AWS_IMAGE_UPLOAD_REGION}") String region) {
        return S3Client.builder().region(Region.of(region)).overrideConfiguration(requestOptions()).build();
    }

    @Bean
    AwsImageReadStore awsImageReadStore(
            DynamoDbClient dynamoDb, S3Client s3,
            @Value("${UTEGEAR_AWS_IMAGE_UPLOAD_TABLE}") String table,
            @Value("${UTEGEAR_AWS_IMAGE_UPLOAD_BUCKET}") String input,
            @Value("${UTEGEAR_AWS_IMAGE_OUTPUT_BUCKET}") String output) {
        if (input.equals(output)) {
            throw new IllegalStateException("AWS image input and output buckets must be distinct");
        }
        return new AwsImageReadStore(dynamoDb, s3, table, output);
    }

    @Bean
    AwsImageUploadStore awsImageUploadStore(
            DynamoDbClient dynamoDb,
            S3Client s3,
            MultipartProperties multipart,
            @Value("${UTEGEAR_AWS_IMAGE_UPLOAD_TABLE}") String table,
            @Value("${UTEGEAR_AWS_IMAGE_UPLOAD_BUCKET}") String bucket) {
        if (!multipart.getEnabled()
                || !allows(multipart.getMaxFileSize().toBytes(), AwsImageUploadService.MAX_FILE_BYTES)
                || !allows(multipart.getMaxRequestSize().toBytes(), 5L * 1024 * 1024)) {
            throw new IllegalStateException("AWS image upload requires 4 MiB per file and 5 MiB per multipart request");
        }
        if (table.isBlank() || bucket.isBlank()) {
            throw new IllegalStateException("AWS image upload requires a DynamoDB table and an S3 input bucket");
        }
        return new AwsImageUploadStore(dynamoDb, s3, table, bucket);
    }

    private static boolean allows(long configured, long required) {
        return configured < 0 || configured >= required;
    }

    private static ClientOverrideConfiguration requestOptions() {
        // A hidden retry would make a final S3 rejection or DynamoDB counter update ambiguous.
        return ClientOverrideConfiguration.builder()
                .retryStrategy(StandardRetryStrategy.builder().maxAttempts(1).build())
                .apiCallTimeout(Duration.ofSeconds(6))
                .build();
    }
}
