package com.utegear.media.aws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.utegear.entity.Product;
import com.utegear.entity.ProductStatus;
import com.utegear.exception.ApiException;
import com.utegear.media.aws.AwsImageUploadService.JobUploadException;
import com.utegear.media.aws.AwsImageUploadStore.Job;
import com.utegear.media.aws.AwsImageUploadStore.Registration;
import com.utegear.repository.ProductRepository;
import java.math.BigDecimal;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import software.amazon.awssdk.awscore.exception.AwsErrorDetails;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.services.s3.model.S3Exception;

@ExtendWith(MockitoExtension.class)
class AwsImageUploadServiceTest {

    static final String KEY = "f5b11f53-11d2-48af-8db0-b44da0bf31b4";
    static final String JOB_ID = "9d1a0ca5-383e-42ad-8d6f-2dc75145ae01";
    static final String FINGERPRINT = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    static final String CHECKSUM = "ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=";
    static final Job PENDING = job("PENDING", "REGISTERED");
    private static final byte[] IMAGE_BYTES = {'a', 'b', 'c'};
    private static final MockMultipartFile IMAGE = new MockMultipartFile("file", "test.png", "image/png", IMAGE_BYTES);

    @Mock private ProductRepository products;
    @Mock private AwsImageUploadStore store;
    private AwsImageUploadService service;

    @BeforeEach
    void setUp() {
        service = new AwsImageUploadService(products, Optional.of(store));
    }

    @Test
    void createsOnePendingJobBeforePuttingInputAndReturnsLatestStatus() {
        product(ProductStatus.INACTIVE);
        when(store.findJob(anyString())).thenAnswer(call -> {
            String id = call.getArgument(0);
            assertThat(id).matches("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}");
            return Optional.of(new Job(id, 102, "jobs/" + id + "/original", "PENDING", "REGISTERED", "image/png"));
        });
        when(store.beginPut(anyString())).thenAnswer(call -> {
            String id = call.getArgument(0);
            return Optional.of(new Job(id, 102, "jobs/" + id + "/original", "PENDING", "REGISTERED", "image/png"));
        });
        when(store.confirm(anyString())).thenAnswer(call -> {
            String id = call.getArgument(0);
            return Optional.of(new Job(id, 102, "jobs/" + id + "/original", "PROCESSING", "CONFIRMED", "image/png"));
        });

        var response = service.upload(102, KEY, IMAGE);

        assertThat(response.status()).isEqualTo("PROCESSING");
        assertThat(response.statusUrl()).endsWith("/" + response.jobId());
        var order = inOrder(store);
        order.verify(store).register(eq(102L), eq(KEY), eq(response.jobId()), eq(FINGERPRINT),
                eq("image/png"), eq(3L), any());
        order.verify(store).beginPut(response.jobId());
        order.verify(store).put(any(Job.class), eq(IMAGE_BYTES), eq("image/png"), eq(FINGERPRINT), eq(CHECKSUM));
        order.verify(store).confirm(response.jobId());
    }

    @Test
    void sameKeyAndFileReplaysTerminalProcessingFailureWithoutPuttingAgain() {
        existing(job("FAILED", "REGISTERED"));

        assertThat(service.upload(102, KEY, IMAGE).status()).isEqualTo("FAILED");

        verify(store, never()).beginPut(anyString());
    }

    @Test
    void sameKeyWithDifferentBytesConflictsBeforeStorageWrite() {
        product(ProductStatus.ACTIVE);
        when(store.findRegistration(102, KEY)).thenReturn(Optional.of(new Registration(JOB_ID, "different")));

        assertThatThrownBy(() -> service.upload(102, KEY, IMAGE)).isInstanceOfSatisfying(
                ApiException.class, error -> assertThat(error.getCode()).isEqualTo("IDEMPOTENCY_KEY_CONFLICT"));

        verify(store, never()).beginPut(anyString());
    }

    @Test
    void recoversRegistrationWhenTransactionReplyWasLost() {
        product(ProductStatus.ACTIVE);
        when(store.findRegistration(102, KEY)).thenReturn(Optional.empty())
                .thenReturn(Optional.of(new Registration(JOB_ID, FINGERPRINT)));
        doThrow(SdkClientException.create("timeout")).when(store)
                .register(eq(102L), eq(KEY), anyString(), anyString(), anyString(), anyLong(), any());
        when(store.findJob(JOB_ID)).thenReturn(Optional.of(job("READY", "CONFIRMED")));

        assertThat(service.upload(102, KEY, IMAGE).jobId()).isEqualTo(JOB_ID);
        verify(store, never()).beginPut(anyString());
    }

    @Test
    void unconfirmedRegistrationDoesNotExposeJobDetails() {
        product(ProductStatus.ACTIVE);
        doThrow(SdkClientException.create("timeout")).when(store)
                .register(eq(102L), eq(KEY), anyString(), anyString(), anyString(), anyLong(), any());

        assertThatThrownBy(() -> service.upload(102, KEY, IMAGE))
                .isNotInstanceOf(JobUploadException.class)
                .isInstanceOfSatisfying(ApiException.class,
                        error -> assertThat(error.getCode()).isEqualTo("SERVICE_UNAVAILABLE"));

        verify(store, never()).beginPut(anyString());
    }

    @Test
    void verifiesAnExistingObjectAfterConditionalPutConflict() {
        pendingPut();
        doThrow(s3(412, "PreconditionFailed")).when(store)
                .put(eq(PENDING), any(), anyString(), anyString(), anyString());
        when(store.matchesObject(PENDING, 3, FINGERPRINT)).thenReturn(true);
        when(store.confirm(JOB_ID)).thenReturn(Optional.of(job("READY", "CONFIRMED")));

        assertThat(service.upload(102, KEY, IMAGE).status()).isEqualTo("READY");
    }

    @Test
    void returnsJobDetailsWhenPutAndHeadDoNotConfirmUpload() {
        pendingPut();
        doThrow(SdkClientException.create("timeout")).when(store)
                .put(eq(PENDING), any(), anyString(), anyString(), anyString());
        when(store.matchesObject(PENDING, 3, FINGERPRINT)).thenThrow(s3(403, "AccessDenied"));

        assertThatThrownBy(() -> service.upload(102, KEY, IMAGE)).isInstanceOfSatisfying(JobUploadException.class,
                error -> {
                    assertThat(error.getCode()).isEqualTo("UPLOAD_UNCERTAIN");
                    assertThat(error.jobId()).isEqualTo(JOB_ID);
                });

        verify(store, never()).recordDefiniteRejection(JOB_ID);
    }

    @Test
    void recordsDefiniteRejectionAndReplaysItWithoutUploadingAgain() {
        pendingPut();
        Job rejected = job("FAILED", "REJECTED");
        doThrow(s3(403, "AccessDenied")).when(store)
                .put(eq(PENDING), any(), anyString(), anyString(), anyString());
        when(store.recordDefiniteRejection(JOB_ID)).thenReturn(Optional.of(PENDING));
        when(store.rejectIfNoUnresolvedPut(eq(JOB_ID), any())).thenReturn(Optional.of(rejected));

        assertThatThrownBy(() -> service.upload(102, KEY, IMAGE)).isInstanceOfSatisfying(JobUploadException.class,
                error -> assertThat(error.getCode()).isEqualTo("UPLOAD_FAILED"));

        when(store.findJob(JOB_ID)).thenReturn(Optional.of(rejected));
        assertThatThrownBy(() -> service.upload(102, KEY, IMAGE)).isInstanceOfSatisfying(JobUploadException.class,
                error -> assertThat(error.getCode()).isEqualTo("UPLOAD_FAILED"));
        verify(store).beginPut(JOB_ID);
    }

    @Test
    void competingPutPreventsDefiniteRejectionFromFailingTheJob() {
        pendingPut();
        doThrow(s3(403, "AccessDenied")).when(store)
                .put(eq(PENDING), any(), anyString(), anyString(), anyString());
        when(store.recordDefiniteRejection(JOB_ID)).thenReturn(Optional.of(PENDING));
        when(store.findJob(JOB_ID)).thenReturn(Optional.of(PENDING), Optional.of(job("PROCESSING", "REGISTERED")));

        assertThat(service.upload(102, KEY, IMAGE).status()).isEqualTo("PROCESSING");
    }

    @Test
    void deletedProductReturns404BeforeAccessingAws() {
        product(ProductStatus.DELETED);

        assertThatThrownBy(() -> service.upload(102, KEY, IMAGE)).isInstanceOfSatisfying(ApiException.class,
                error -> assertThat(error.getCode()).isEqualTo("NOT_FOUND"));

        verifyNoInteractions(store);
    }

    private void pendingPut() {
        existing(PENDING);
        when(store.beginPut(JOB_ID)).thenReturn(Optional.of(PENDING));
    }

    private void existing(Job job) {
        product(ProductStatus.ACTIVE);
        when(store.findRegistration(102, KEY)).thenReturn(Optional.of(new Registration(JOB_ID, FINGERPRINT)));
        when(store.findJob(JOB_ID)).thenReturn(Optional.of(job));
    }

    private void product(ProductStatus status) {
        var product = new Product("Sample", "sample", null, null, BigDecimal.TEN, null);
        product.changeStatus(status);
        when(products.findById(102L)).thenReturn(Optional.of(product));
    }

    private static Job job(String status, String state) {
        return new Job(JOB_ID, 102, "jobs/" + JOB_ID + "/original", status, state, "image/png");
    }

    private static S3Exception s3(int status, String code) {
        return (S3Exception) S3Exception.builder().statusCode(status)
                .awsErrorDetails(AwsErrorDetails.builder().errorCode(code).build()).build();
    }
}
