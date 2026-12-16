package com.utegear.media.aws;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.ConditionalCheckFailedException;
import software.amazon.awssdk.services.dynamodb.model.Put;
import software.amazon.awssdk.services.dynamodb.model.ReturnValue;
import software.amazon.awssdk.services.dynamodb.model.TransactWriteItem;
import software.amazon.awssdk.services.s3.S3Client;

final class AwsImageUploadStore {

    static final String REGISTERED = "REGISTERED";
    static final String CONFIRMED = "CONFIRMED";
    static final String REJECTED = "REJECTED";
    private static final String PENDING = "PENDING";
    private static final String FINGERPRINT = "file-sha256";
    private static final String PENDING_UPLOAD = "#status = :pending AND uploadState = :registered";

    private final DynamoDbClient dynamoDb;
    private final S3Client s3;
    private final String table;
    private final String bucket;

    AwsImageUploadStore(DynamoDbClient dynamoDb, S3Client s3, String table, String bucket) {
        this.dynamoDb = dynamoDb;
        this.s3 = s3;
        this.table = table;
        this.bucket = bucket;
    }

    Optional<Registration> findRegistration(long productId, String idempotencyKey) {
        return read(registrationKey(productId, idempotencyKey))
                .map(item -> new Registration(item.get("registeredJobId").s(), item.get("fileSha256").s()));
    }

    Optional<Job> findJob(String jobId) {
        return read(jobId).map(AwsImageUploadStore::toJob);
    }

    void register(long productId, String idempotencyKey, String jobId, String fingerprint,
            String contentType, long bytes, Instant now) {
        AttributeValue missing = AttributeValue.fromNul(true);
        Map<String, AttributeValue> registration = Map.of(
                "jobId", s(registrationKey(productId, idempotencyKey)),
                "registeredJobId", s(jobId),
                "fileSha256", s(fingerprint));
        Map<String, AttributeValue> job = Map.ofEntries(
                Map.entry("jobId", s(jobId)),
                Map.entry("productId", n(productId)),
                Map.entry("inputKey", s("jobs/" + jobId + "/original")),
                Map.entry("status", s(PENDING)),
                Map.entry("uploadState", s(REGISTERED)),
                Map.entry("unresolvedPuts", n(0)),
                Map.entry("createdAt", s(now.toString())),
                Map.entry("updatedAt", s(now.toString())),
                Map.entry("input", AttributeValue.fromM(Map.of(
                        "contentType", s(contentType), "sizeBytes", n(bytes),
                        "width", missing, "height", missing))),
                Map.entry("outputs", missing),
                Map.entry("outputKeys", missing),
                Map.entry("error", missing));
        dynamoDb.transactWriteItems(request -> request.clientRequestToken(jobId)
                .transactItems(create(registration), create(job)));
    }

    Optional<Job> beginPut(String jobId) {
        return update(jobId, PENDING_UPLOAD, "ADD unresolvedPuts :one",
                Map.of("#status", "status"), Map.of(
                        ":pending", s(PENDING), ":registered", s(REGISTERED), ":one", n(1)));
    }

    Optional<Job> recordDefiniteRejection(String jobId) {
        return update(jobId, PENDING_UPLOAD + " AND unresolvedPuts > :zero",
                "ADD unresolvedPuts :minusOne", Map.of("#status", "status"), Map.of(
                        ":pending", s(PENDING), ":registered", s(REGISTERED), ":zero", n(0), ":minusOne", n(-1)));
    }

    Optional<Job> rejectIfNoUnresolvedPut(String jobId, Instant now) {
        return update(jobId, PENDING_UPLOAD + " AND unresolvedPuts = :zero",
                "SET #status = :failed, uploadState = :rejected, #error = :error, updatedAt = :now",
                Map.of("#status", "status", "#error", "error"), Map.of(
                        ":pending", s(PENDING), ":registered", s(REGISTERED), ":zero", n(0),
                        ":failed", s("FAILED"), ":rejected", s(REJECTED), ":now", s(now.toString()),
                        ":error", AttributeValue.fromM(Map.of(
                                "code", s("UPLOAD_FAILED"), "message", s("Không thể tải ảnh lên S3.")))));
    }

    Optional<Job> confirm(String jobId) {
        return update(jobId, "uploadState = :registered", "SET uploadState = :confirmed",
                Map.of(), Map.of(":registered", s(REGISTERED), ":confirmed", s(CONFIRMED)));
    }

    void put(Job job, byte[] bytes, String contentType, String fingerprint, String checksum) {
        s3.putObject(request -> request.bucket(bucket).key(job.inputKey()).contentType(contentType)
                .metadata(Map.of(FINGERPRINT, fingerprint)).checksumSHA256(checksum).ifNoneMatch("*"),
                RequestBody.fromBytes(bytes));
    }

    boolean matchesObject(Job job, long bytes, String fingerprint) {
        var object = s3.headObject(request -> request.bucket(bucket).key(job.inputKey()));
        return Long.valueOf(bytes).equals(object.contentLength())
                && fingerprint.equals(object.metadata().get(FINGERPRINT));
    }

    private Optional<Map<String, AttributeValue>> read(String key) {
        var response = dynamoDb.getItem(request -> request.tableName(table).key(key(key)).consistentRead(true));
        return response.hasItem() ? Optional.of(response.item()) : Optional.empty();
    }

    private TransactWriteItem create(Map<String, AttributeValue> item) {
        return TransactWriteItem.builder().put(Put.builder().tableName(table).item(item)
                .conditionExpression("attribute_not_exists(jobId)").build()).build();
    }

    private Optional<Job> update(String jobId, String condition, String expression,
            Map<String, String> names, Map<String, AttributeValue> values) {
        try {
            var response = dynamoDb.updateItem(request -> {
                request.tableName(table).key(key(jobId)).conditionExpression(condition)
                        .updateExpression(expression).expressionAttributeValues(values).returnValues(ReturnValue.ALL_NEW);
                if (!names.isEmpty()) {
                    request.expressionAttributeNames(names);
                }
            });
            return Optional.of(toJob(response.attributes()));
        } catch (ConditionalCheckFailedException e) {
            return Optional.empty();
        }
    }

    private static Job toJob(Map<String, AttributeValue> item) {
        return new Job(item.get("jobId").s(), Long.parseLong(item.get("productId").n()),
                item.get("inputKey").s(), item.get("status").s(), item.get("uploadState").s(),
                item.get("input").m().get("contentType").s());
    }

    private static String registrationKey(long productId, String idempotencyKey) {
        return "upload#" + productId + "#" + idempotencyKey;
    }

    private static Map<String, AttributeValue> key(String id) {
        return Map.of("jobId", s(id));
    }

    private static AttributeValue s(String value) {
        return AttributeValue.fromS(value);
    }

    private static AttributeValue n(long value) {
        return AttributeValue.fromN(Long.toString(value));
    }

    record Registration(String jobId, String fingerprint) {}

    record Job(String id, long productId, String inputKey, String status, String uploadState, String contentType) {
        boolean received() {
            return CONFIRMED.equals(uploadState) || (!PENDING.equals(status) && !rejected());
        }

        boolean rejected() {
            return REJECTED.equals(uploadState);
        }
    }
}
