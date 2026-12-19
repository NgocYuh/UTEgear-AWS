package com.utegear.media.aws;

import com.utegear.exception.ApiException;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.ConditionalCheckFailedException;
import software.amazon.awssdk.services.dynamodb.model.ReturnValue;
import software.amazon.awssdk.services.s3.S3Client;

final class AwsImageReadStore {
    private static final Logger log = LoggerFactory.getLogger(AwsImageReadStore.class);
    private static final Duration TIMEOUT = Duration.ofMinutes(5);
    private final DynamoDbClient dynamo;
    private final S3Client s3;
    private final String table;
    private final String bucket;

    AwsImageReadStore(DynamoDbClient dynamo, S3Client s3, String table, String bucket) {
        if (bucket.isBlank()) {
            throw new IllegalStateException("Missing AWS image output bucket");
        }
        this.dynamo = dynamo;
        this.s3 = s3;
        this.table = table;
        this.bucket = bucket;
    }

    Map<String, AttributeValue> job(long productId, UUID id, boolean checkTimeout) {
        var key = Map.of("jobId", AttributeValue.fromS(id.toString()));
        try {
            var item = read(key, productId);
            if (checkTimeout && "PROCESSING".equals(item.get("status").s())) {
                var started = item.get("processingStartedAt");
                Instant now = Instant.now();
                if (started != null && Instant.parse(started.s()).plus(TIMEOUT).isBefore(now)) {
                    var values = new HashMap<String, AttributeValue>();
                    values.put(":processing", AttributeValue.fromS("PROCESSING"));
                    values.put(":started", started);
                    values.put(":product", item.get("productId"));
                    values.put(":failed", AttributeValue.fromS("FAILED"));
                    values.put(":now", AttributeValue.fromS(now.toString()));
                    values.put(":error", AttributeValue.fromM(Map.of(
                            "code", AttributeValue.fromS("PROCESSING_TIMEOUT"),
                            "message", AttributeValue.fromS("Xử lý ảnh quá thời gian cho phép."))));
                    // A legacy snapshot must never expire a newly claimed attempt.
                    var attempt = item.get("attemptId");
                    if (attempt != null) {
                        values.put(":attempt", attempt);
                    }
                    try {
                        return dynamo.updateItem(r -> r.tableName(table).key(key)
                                .conditionExpression("#status = :processing AND processingStartedAt = :started"
                                        + " AND productId = :product AND "
                                        + (attempt == null ? "attribute_not_exists(attemptId)" : "attemptId = :attempt"))
                                .updateExpression("SET #status = :failed, #error = :error, updatedAt = :now")
                                .expressionAttributeNames(Map.of("#status", "status", "#error", "error"))
                                .expressionAttributeValues(values)
                                .returnValues(ReturnValue.ALL_NEW)).attributes();
                    } catch (ConditionalCheckFailedException changed) {
                        return read(key, productId);
                    }
                }
            }
            return item;
        } catch (SdkException | java.time.DateTimeException e) {
            log.warn("Cannot read image job {} ({})", id, e.getClass().getSimpleName());
            throw unavailable();
        }
    }

    private Map<String, AttributeValue> read(Map<String, AttributeValue> key, long productId) {
        var item = dynamo.getItem(r -> r.tableName(table).key(key).consistentRead(true)).item();
        if (!AttributeValue.fromN(Long.toString(productId)).equals(item.get("productId"))) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy tác vụ ảnh.");
        }
        return item;
    }

    static String outputKey(UUID id, String variant) {
        if (!"thumbnail".equals(variant) && !"detail".equals(variant)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy loại ảnh.");
        }
        return "jobs/" + id + "/" + variant + ".jpg";
    }

    byte[] jpeg(String key) {
        try {
            var object = s3.getObjectAsBytes(r -> r.bucket(bucket).key(key));
            byte[] bytes = object.asByteArray();
            if (!"image/jpeg".equals(object.response().contentType()) || bytes.length == 0) {
                throw outputUnavailable();
            }
            return bytes;
        } catch (SdkException e) {
            log.warn("Cannot read image output {} ({})", key, e.getClass().getSimpleName());
            throw outputUnavailable();
        }
    }

    static ApiException outputUnavailable() {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "OUTPUT_UNAVAILABLE", "Không đọc được ảnh đầu ra.");
    }

    static ApiException unavailable() {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "SERVICE_UNAVAILABLE", "Chưa thể tra cứu tác vụ ảnh.");
    }
}
