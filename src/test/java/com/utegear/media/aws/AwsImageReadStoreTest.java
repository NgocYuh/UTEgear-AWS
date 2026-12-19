package com.utegear.media.aws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static software.amazon.awssdk.services.dynamodb.model.AttributeValue.fromS;

import com.utegear.exception.ApiException;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.ConditionalCheckFailedException;
import software.amazon.awssdk.services.dynamodb.model.GetItemRequest;
import software.amazon.awssdk.services.dynamodb.model.GetItemResponse;
import software.amazon.awssdk.services.dynamodb.model.UpdateItemRequest;
import software.amazon.awssdk.services.dynamodb.model.UpdateItemResponse;
import software.amazon.awssdk.services.s3.S3Client;

class AwsImageReadStoreTest {
    private final UUID id = UUID.randomUUID();
    private final DynamoDbClient dynamo = mock(DynamoDbClient.class);
    private final AwsImageReadStore store = new AwsImageReadStore(dynamo, mock(S3Client.class), "jobs", "out");
    private final AttributeValue started = fromS(Instant.now().minusSeconds(301).toString());

    private Map<String, AttributeValue> item(String status) {
        return Map.of("productId", AttributeValue.fromN("102"), "status", fromS(status), "processingStartedAt", started);
    }

    @Test
    void concurrentTimeoutReadsObserveOneConditionalTransition() throws Exception {
        var initial = item("PROCESSING");
        var state = new AtomicReference<>(initial);
        var bothRead = new CyclicBarrier(2);
        when(dynamo.getItem(ArgumentMatchers.<Consumer<GetItemRequest.Builder>>any())).thenAnswer(call -> {
            var request = GetItemRequest.builder();
            call.<Consumer<GetItemRequest.Builder>>getArgument(0).accept(request);
            assertThat(request.build().consistentRead()).isTrue();
            var snapshot = state.get();
            if (snapshot == initial) {
                bothRead.await(5, TimeUnit.SECONDS);
            }
            return GetItemResponse.builder().item(snapshot).build();
        });
        when(dynamo.updateItem(ArgumentMatchers.<Consumer<UpdateItemRequest.Builder>>any())).thenAnswer(call -> {
            var builder = UpdateItemRequest.builder();
            call.<Consumer<UpdateItemRequest.Builder>>getArgument(0).accept(builder);
            var request = builder.build();
            assertThat(request.conditionExpression()).contains("#status = :processing", "processingStartedAt = :started");
            var values = request.expressionAttributeValues();
            assertThat(request.conditionExpression()).contains("attribute_not_exists(attemptId)");
            assertThat(values).doesNotContainKey(":attempt");
            assertThat(values.get(":started")).isEqualTo(started);
            assertThat(values.get(":error").m().get("code").s()).isEqualTo("PROCESSING_TIMEOUT");
            if (!state.compareAndSet(initial, item("FAILED"))) {
                throw ConditionalCheckFailedException.builder().build();
            }
            return UpdateItemResponse.builder().attributes(state.get()).build();
        });
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> store.job(102, id, true));
            var second = pool.submit(() -> store.job(102, id, true));
            assertThat(first.get()).isEqualTo(item("FAILED"));
            assertThat(second.get()).isEqualTo(item("FAILED"));
        }
    }

    @Test
    void staleTimeoutCannotExpireNewAttemptWithIdenticalStartTime() {
        var old = new java.util.HashMap<>(item("PROCESSING"));
        old.put("attemptId", fromS(UUID.randomUUID().toString()));
        var recovered = new java.util.HashMap<>(old);
        recovered.put("attemptId", fromS(UUID.randomUUID().toString()));
        when(dynamo.getItem(ArgumentMatchers.<Consumer<GetItemRequest.Builder>>any()))
                .thenReturn(GetItemResponse.builder().item(old).build())
                .thenReturn(GetItemResponse.builder().item(recovered).build());
        when(dynamo.updateItem(ArgumentMatchers.<Consumer<UpdateItemRequest.Builder>>any())).thenAnswer(call -> {
            var builder = UpdateItemRequest.builder();
            call.<Consumer<UpdateItemRequest.Builder>>getArgument(0).accept(builder);
            var request = builder.build();
            assertThat(request.conditionExpression()).contains("AND attemptId = :attempt");
            assertThat(request.expressionAttributeValues()).containsEntry(":attempt", old.get("attemptId"));
            throw ConditionalCheckFailedException.builder().build();
        });
        assertThat(store.job(102, id, true)).isEqualTo(recovered);
        verify(dynamo).updateItem(ArgumentMatchers.<Consumer<UpdateItemRequest.Builder>>any());
    }

    @Test
    void lambdaCanWinAgainstTimeout() {
        when(dynamo.getItem(ArgumentMatchers.<Consumer<GetItemRequest.Builder>>any()))
                .thenReturn(GetItemResponse.builder().item(item("PROCESSING")).build())
                .thenReturn(GetItemResponse.builder().item(item("READY")).build());
        when(dynamo.updateItem(ArgumentMatchers.<Consumer<UpdateItemRequest.Builder>>any()))
                .thenThrow(ConditionalCheckFailedException.builder().build());
        assertThat(store.job(102, id, true)).isEqualTo(item("READY"));
    }

    @Test
    void neverExpiresPendingFreshProcessingPreviewOrOtherProducts() {
        var fresh = Map.of("productId", AttributeValue.fromN("102"), "status", fromS("PROCESSING"),
                "processingStartedAt", fromS(Instant.now().toString()));
        when(dynamo.getItem(ArgumentMatchers.<Consumer<GetItemRequest.Builder>>any()))
                .thenReturn(GetItemResponse.builder().item(item("PENDING")).build())
                .thenReturn(GetItemResponse.builder().item(fresh).build())
                .thenReturn(GetItemResponse.builder().item(item("PROCESSING")).build());
        assertThat(store.job(102, id, true)).isEqualTo(item("PENDING"));
        assertThat(store.job(102, id, true)).isEqualTo(fresh);
        assertThat(store.job(102, id, false)).isEqualTo(item("PROCESSING"));
        assertThatThrownBy(() -> store.job(103, id, true)).isInstanceOfSatisfying(ApiException.class,
                e -> assertThat(e.getCode()).isEqualTo("NOT_FOUND"));
        verify(dynamo, never()).updateItem(ArgumentMatchers.<Consumer<UpdateItemRequest.Builder>>any());
    }
}
