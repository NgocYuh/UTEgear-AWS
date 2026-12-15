package com.utegear.media.aws;

import static com.utegear.media.aws.AwsImageUploadServiceTest.CHECKSUM;
import static com.utegear.media.aws.AwsImageUploadServiceTest.FINGERPRINT;
import static com.utegear.media.aws.AwsImageUploadServiceTest.JOB_ID;
import static com.utegear.media.aws.AwsImageUploadServiceTest.KEY;
import static com.utegear.media.aws.AwsImageUploadServiceTest.PENDING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;

import java.time.Instant;
import java.util.Map;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Captor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.ConditionalCheckFailedException;
import software.amazon.awssdk.services.dynamodb.model.TransactWriteItemsRequest;
import software.amazon.awssdk.services.dynamodb.model.UpdateItemRequest;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

@ExtendWith(MockitoExtension.class)
class AwsImageUploadStoreTest {

    private static final Instant NOW = Instant.parse("2026-12-10T02:00:00Z");

    @Mock private DynamoDbClient dynamo;
    @Mock private S3Client s3;
    @Captor private ArgumentCaptor<Consumer<TransactWriteItemsRequest.Builder>> transaction;
    @Captor private ArgumentCaptor<Consumer<UpdateItemRequest.Builder>> update;
    @Captor private ArgumentCaptor<Consumer<PutObjectRequest.Builder>> putObject;
    private AwsImageUploadStore store;

    @BeforeEach
    void setUp() {
        store = new AwsImageUploadStore(dynamo, s3, "image-jobs", "test-input");
    }

    @Test
    void registersBothItemsInOneConditionalTransactionWithLambdaCompatibleKeys() {
        store.register(102, KEY, JOB_ID, FINGERPRINT, "image/png", 3, NOW);

        verify(dynamo).transactWriteItems(transaction.capture());
        var builder = TransactWriteItemsRequest.builder();
        transaction.getValue().accept(builder);
        var items = builder.build().transactItems();

        assertThat(items).hasSize(2).allSatisfy(write -> {
            assertThat(write.put().conditionExpression()).isEqualTo("attribute_not_exists(jobId)");
            assertThat(write.put().tableName()).isEqualTo("image-jobs");
        });
        var registration = items.getFirst().put().item();
        assertThat(registration.get("jobId").s()).isEqualTo("upload#102#" + KEY);
        assertThat(registration.get("registeredJobId").s()).isEqualTo(JOB_ID);
        assertThat(registration.get("fileSha256").s()).isEqualTo(FINGERPRINT);
        var job = items.getLast().put().item();
        assertThat(job.get("status").s()).isEqualTo("PENDING");
        assertThat(job.get("jobId").s()).isEqualTo(JOB_ID);
        assertThat(job.get("productId").n()).isEqualTo("102");
        assertThat(job.get("inputKey").s()).isEqualTo(PENDING.inputKey());
        assertThat(job.get("input").m().get("sizeBytes").n()).isEqualTo("3");
    }

    @Test
    void putsOriginalInPrivateBucketWithCreateOnlyConditionAndChecksum() {
        store.put(PENDING, new byte[] {'a', 'b', 'c'}, "image/png", FINGERPRINT, CHECKSUM);

        verify(s3).putObject(putObject.capture(), any(RequestBody.class));
        var builder = PutObjectRequest.builder();
        putObject.getValue().accept(builder);
        var request = builder.build();

        assertThat(request.bucket()).isEqualTo("test-input");
        assertThat(request.key()).isEqualTo(PENDING.inputKey());
        assertThat(request.ifNoneMatch()).isEqualTo("*");
        assertThat(request.checksumSHA256()).isEqualTo(CHECKSUM);
        assertThat(request.metadata()).isEqualTo(Map.of("file-sha256", FINGERPRINT));
        assertThat(request.acl()).isNull();
    }

    @Test
    void rejectionRequiresPendingRegistrationAndZeroUnresolvedPuts() {
        doThrow(ConditionalCheckFailedException.builder().build()).when(dynamo).updateItem(update.capture());

        assertThat(store.rejectIfNoUnresolvedPut(JOB_ID, NOW)).isEmpty();
        var builder = UpdateItemRequest.builder();
        update.getValue().accept(builder);
        var request = builder.build();

        assertThat(request.conditionExpression()).isEqualTo(
                "#status = :pending AND uploadState = :registered AND unresolvedPuts = :zero");
        assertThat(request.expressionAttributeValues().get(":error").m().get("code").s())
                .isEqualTo("UPLOAD_FAILED");
    }
}
