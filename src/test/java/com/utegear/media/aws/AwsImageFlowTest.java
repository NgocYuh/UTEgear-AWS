package com.utegear.media.aws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static software.amazon.awssdk.services.dynamodb.model.AttributeValue.fromM;
import static software.amazon.awssdk.services.dynamodb.model.AttributeValue.fromN;
import static software.amazon.awssdk.services.dynamodb.model.AttributeValue.fromS;

import com.utegear.entity.Category;
import com.utegear.entity.Product;
import com.utegear.entity.ProductStatus;
import com.utegear.entity.ProductVariant;
import com.utegear.repository.CategoryRepository;
import com.utegear.repository.ProductRepository;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import software.amazon.awssdk.core.ResponseBytes;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.AttributeValue;
import software.amazon.awssdk.services.dynamodb.model.GetItemRequest;
import software.amazon.awssdk.services.dynamodb.model.GetItemResponse;
import software.amazon.awssdk.services.dynamodb.model.TransactWriteItemsRequest;
import software.amazon.awssdk.services.dynamodb.model.UpdateItemRequest;
import software.amazon.awssdk.services.dynamodb.model.UpdateItemResponse;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectResponse;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

@SpringBootTest(properties = {"utegear.aws.image.upload.enabled=true", "UTEGEAR_AWS_IMAGE_UPLOAD_TABLE=test-jobs",
        "UTEGEAR_AWS_IMAGE_UPLOAD_REGION=us-east-1", "UTEGEAR_AWS_IMAGE_UPLOAD_BUCKET=test-input",
        "UTEGEAR_AWS_IMAGE_OUTPUT_BUCKET=test-output"})
@ActiveProfiles({"test", "aws-image-test"})
@AutoConfigureMockMvc
class AwsImageFlowTest {
    private static final byte[] JPEG = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, (byte) 0xd9};
    @Autowired MockMvc mvc;
    @Autowired ProductRepository products;
    @Autowired CategoryRepository categories;
    @Autowired ProductAwsImageRepository images;
    @MockBean DynamoDbClient dynamo;
    @MockBean S3Client s3;

    private final UUID a = UUID.randomUUID();
    private final UUID b = UUID.randomUUID();
    private final Map<UUID, Map<String, AttributeValue>> jobs = new HashMap<>();
    private long id;
    private String base;

    @BeforeEach
    void setup() {
        String slug = "mouse-" + UUID.randomUUID();
        var category = categories.saveAndFlush(new Category(slug, slug, null, 1));
        var product = new Product("Mouse", slug, category, null, BigDecimal.TEN, null);
        product.addVariant(new ProductVariant(slug, Map.of(), true, BigDecimal.ZERO));
        id = products.saveAndFlush(product).getId();
        base = "/api/admin/products/" + id + "/aws-image-jobs/";
        jobs.put(a, ready(a));
        jobs.put(b, ready(b));
        when(dynamo.getItem(ArgumentMatchers.<Consumer<GetItemRequest.Builder>>any())).thenAnswer(call -> {
            var request = GetItemRequest.builder();
            call.<Consumer<GetItemRequest.Builder>>getArgument(0).accept(request);
            var item = jobs.get(UUID.fromString(request.build().key().get("jobId").s()));
            return GetItemResponse.builder().item(item).build();
        });
        when(s3.getObjectAsBytes(ArgumentMatchers.<Consumer<GetObjectRequest.Builder>>any())).thenAnswer(call -> {
            var request = GetObjectRequest.builder();
            call.<Consumer<GetObjectRequest.Builder>>getArgument(0).accept(request);
            assertThat(request.build().bucket()).isEqualTo("test-output");
            assertThat(request.build().key()).matches("jobs/[a-f0-9-]+/(thumbnail|detail)\\.jpg");
            return ResponseBytes.fromByteArray(GetObjectResponse.builder().contentType("image/jpeg").build(), JPEG);
        });
    }

    @Test
    void followsTheSameJobFromMultipartThroughLambdaResultToPublicImage() throws Exception {
        Map<String, Map<String, AttributeValue>> table = new HashMap<>();
        doAnswer(call -> {
            var request = GetItemRequest.builder();
            call.<Consumer<GetItemRequest.Builder>>getArgument(0).accept(request);
            return GetItemResponse.builder().item(table.get(request.build().key().get("jobId").s())).build();
        }).when(dynamo).getItem(ArgumentMatchers.<Consumer<GetItemRequest.Builder>>any());
        when(dynamo.transactWriteItems(ArgumentMatchers.<Consumer<TransactWriteItemsRequest.Builder>>any()))
                .thenAnswer(call -> {
                    var request = TransactWriteItemsRequest.builder();
                    call.<Consumer<TransactWriteItemsRequest.Builder>>getArgument(0).accept(request);
                    for (var write : request.build().transactItems()) {
                        var item = write.put().item();
                        table.put(item.get("jobId").s(), new HashMap<>(item));
                    }
                    return null;
                });
        when(dynamo.updateItem(ArgumentMatchers.<Consumer<UpdateItemRequest.Builder>>any())).thenAnswer(call -> {
            var request = UpdateItemRequest.builder();
            call.<Consumer<UpdateItemRequest.Builder>>getArgument(0).accept(request);
            var item = table.get(request.build().key().get("jobId").s());
            if (request.build().expressionAttributeValues().containsKey(":confirmed")) {
                item.put("uploadState", fromS("CONFIRMED"));
            }
            return UpdateItemResponse.builder().attributes(item).build();
        });
        var key = UUID.randomUUID().toString();
        var file = new MockMultipartFile("file", "sample.jpg", "image/jpeg", JPEG);
        String upload = base.substring(0, base.length() - 1);
        var response = mvc.perform(multipart(upload).file(file).header("Idempotency-Key", key)
                .with(user("admin").roles("ADMIN"))).andExpect(status().isAccepted()).andReturn().getResponse();
        String location = response.getHeader("Location");
        assertThat(location).startsWith(base);
        UUID job = UUID.fromString(location.substring(base.length()));
        read(job).andExpect(jsonPath("$.status").value("PENDING"));
        table.get(job.toString()).putAll(ready(job));
        mvc.perform(multipart(upload).file(file).header("Idempotency-Key", key).with(user("admin").roles("ADMIN")))
                .andExpect(status().isAccepted()).andExpect(header().string("Location", location));
        verify(s3).putObject(ArgumentMatchers.<Consumer<PutObjectRequest.Builder>>any(), any(RequestBody.class));
        read(job).andExpect(jsonPath("$.status").value("READY"));
        apply(job, 0).andExpect(status().isOk());
        mvc.perform(get("/api/products/" + id + "/aws-images/" + job + "/detail"))
                .andExpect(status().isOk()).andExpect(content().bytes(JPEG));
    }

    @Test
    void readsStatusPreviewsAppliesAndReplacesWithoutReplayingStaleWrite() throws Exception {
        String publicA = "/api/products/" + id + "/aws-images/" + a + "/thumbnail";
        mvc.perform(get(publicA)).andExpect(status().isNotFound());
        read(a).andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.imageVersion").value(0)).andExpect(jsonPath("$.isApplied").value(false))
                .andExpect(jsonPath("$.outputs.detail.previewUrl").value(base + a + "/preview/detail"))
                .andExpect(jsonPath("$.outputKeys").doesNotExist());
        mvc.perform(get(base + a + "/preview/detail").with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk()).andExpect(content().bytes(JPEG))
                .andExpect(header().string("Cache-Control", "no-store"));
        var first = apply(a, 0).andExpect(status().isOk()).andExpect(jsonPath("$.imageVersion").value(1))
                .andExpect(jsonPath("$.thumbnailUrl").value(publicA)).andReturn().getResponse().getContentAsString();
        mvc.perform(get(publicA)).andExpect(status().isOk()).andExpect(content().contentType("image/jpeg"))
                .andExpect(header().string("Cache-Control", "no-store")).andExpect(content().bytes(JPEG));
        read(a).andExpect(jsonPath("$.isApplied").value(true));
        apply(a, 0).andExpect(content().json(first, true));
        apply(b, 1).andExpect(status().isOk()).andExpect(jsonPath("$.imageVersion").value(2));
        apply(a, 0).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("IMAGE_VERSION_CONFLICT"));
        read(a).andExpect(jsonPath("$.imageVersion").value(2)).andExpect(jsonPath("$.isApplied").value(false));
        mvc.perform(get(publicA)).andExpect(status().isNotFound());
        mvc.perform(get("/api/products/" + id)).andExpect(status().isOk())
                .andExpect(jsonPath("$.awsPrimaryImage.jobId").value(b.toString()));
        reset(s3, dynamo);
        apply(b, 1).andExpect(status().isOk()).andExpect(jsonPath("$.imageVersion").value(2));
        verifyNoInteractions(s3, dynamo);
    }

    @Test
    void concurrentFirstApplyOnlyPublishesOneImage() throws Exception {
        var bothVerified = new CyclicBarrier(2);
        doAnswer(call -> {
                    bothVerified.await(10, TimeUnit.SECONDS);
                    return ResponseBytes.fromByteArray(GetObjectResponse.builder().contentType("image/jpeg").build(), JPEG);
                }).when(s3).getObjectAsBytes(ArgumentMatchers.<Consumer<GetObjectRequest.Builder>>any());
        try (var pool = Executors.newFixedThreadPool(2)) {
            var left = pool.submit(() -> apply(a, 0).andReturn().getResponse().getStatus());
            var right = pool.submit(() -> apply(b, 0).andReturn().getResponse().getStatus());
            assertThat(java.util.List.of(left.get(), right.get())).containsExactlyInAnyOrder(200, 409);
        }
        assertThat(images.findById(id).orElseThrow().getImageVersion()).isEqualTo(1);
    }

    @Test
    void protectsAdminRoutesAndRejectsInvalidScopeAndBody() throws Exception {
        mvc.perform(get(base + a)).andExpect(status().isUnauthorized());
        mvc.perform(get(base + a + "/preview/detail").with(user("customer").roles("CUSTOMER")))
                .andExpect(status().isForbidden());
        mvc.perform(post(base + a + "/apply").with(user("customer").roles("CUSTOMER")))
                .andExpect(status().isForbidden());
        for (String body : new String[] {"{}", "{", "{\"expectedImageVersion\":-1}", "{\"expectedImageVersion\":1.1}"}) {
            mvc.perform(post(base + a + "/apply").with(user("admin").roles("ADMIN"))
                    .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        }
        read(UUID.randomUUID()).andExpect(status().isNotFound());
        jobs.get(a).put("productId", fromN("0"));
        read(a).andExpect(status().isNotFound());
        apply(a, 0).andExpect(status().isNotFound());
        mvc.perform(get(base + a + "/preview/original").with(user("admin").roles("ADMIN")))
                .andExpect(status().isNotFound());
        verifyNoInteractions(s3);
    }

    @Test
    void hidesInactiveOrDeletedProductsAndStillAllowsInactivePreview() throws Exception {
        apply(a, 0).andExpect(status().isOk());
        changeStatus(ProductStatus.INACTIVE);
        mvc.perform(get("/api/products/" + id + "/aws-images/" + a + "/detail")).andExpect(status().isNotFound());
        apply(a, 0).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PRODUCT_NOT_ACTIVE"));
        mvc.perform(get(base + a + "/preview/detail").with(user("admin").roles("ADMIN"))).andExpect(status().isOk());
        changeStatus(ProductStatus.DELETED);
        read(a).andExpect(status().isNotFound());
        apply(a, 0).andExpect(status().isNotFound());
    }

    @Test
    void neverPublishesPartialOrWrongOutput() throws Exception {
        jobs.get(a).put("outputKeys", jobs.get(b).get("outputKeys"));
        apply(a, 0).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("OUTPUT_UNAVAILABLE"));
        verifyNoInteractions(s3);
        doThrow(NoSuchKeyException.builder().message("private diagnostics").build())
                .when(s3).getObjectAsBytes(ArgumentMatchers.<Consumer<GetObjectRequest.Builder>>any());
        apply(b, 0).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("OUTPUT_UNAVAILABLE"));
        assertThat(images.findById(id)).isEmpty();
    }

    @Test
    void followsSameJobThroughRecoveryWithoutPublishingPartialOutputsOrStaleErrors() throws Exception {
        var item = jobs.get(a);
        item.put("status", fromS("FAILED"));
        item.put("error", fromM(Map.of("code", fromS("PROCESSING_TIMEOUT"), "message", fromS("Timeout"))));
        read(a).andExpect(status().isOk()).andExpect(jsonPath("$.error.code").value("PROCESSING_TIMEOUT"))
                .andExpect(jsonPath("$.outputs").doesNotExist());
        for (String state : java.util.List.of("PENDING", "PROCESSING")) {
            item.put("status", fromS(state));
            read(a).andExpect(status().isOk()).andExpect(jsonPath("$.status").value(state))
                    .andExpect(jsonPath("$.error").doesNotExist()).andExpect(jsonPath("$.outputs").doesNotExist());
            mvc.perform(get(base + a + "/preview/detail").with(user("admin").roles("ADMIN")))
                    .andExpect(status().isConflict());
            apply(a, 0).andExpect(status().isConflict());
        }
        verifyNoInteractions(s3);
        item.put("status", fromS("READY"));
        read(a).andExpect(status().isOk()).andExpect(jsonPath("$.jobId").value(a.toString()))
                .andExpect(jsonPath("$.error").doesNotExist()).andExpect(jsonPath("$.outputs.detail").exists())
                .andExpect(jsonPath("$.outputs.thumbnail").exists());
    }

    @Test
    void returnsPendingAndFailedAsStatusOnly() throws Exception {
        var item = jobs.get(a);
        item.put("status", fromS("PENDING"));
        item.put("input", fromM(Map.of("contentType", fromS("image/jpeg"), "sizeBytes", fromN("4"))));
        read(a).andExpect(status().isOk()).andExpect(jsonPath("$.outputs").doesNotExist());
        mvc.perform(get(base + a + "/preview/detail").with(user("admin").roles("ADMIN")))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("JOB_NOT_READY"));
        item.put("status", fromS("FAILED"));
        item.put("error", fromM(Map.of("code", fromS("INVALID_IMAGE"), "message", fromS("Invalid"))));
        read(a).andExpect(status().isOk()).andExpect(jsonPath("$.error.code").value("INVALID_IMAGE"));
        apply(a, 0).andExpect(status().isConflict());
        verifyNoInteractions(s3);
    }

    private void changeStatus(ProductStatus status) {
        var product = products.findById(id).orElseThrow();
        product.changeStatus(status);
        products.saveAndFlush(product);
    }

    private ResultActions read(UUID job) throws Exception {
        return mvc.perform(get(base + job).with(user("admin").roles("ADMIN")));
    }

    private ResultActions apply(UUID job, long version) throws Exception {
        return mvc.perform(post(base + job + "/apply").with(user("admin").roles("ADMIN"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"expectedImageVersion\":" + version + "}"));
    }

    private Map<String, AttributeValue> ready(UUID job) {
        var metadata = fromM(Map.of("contentType", fromS("image/jpeg"), "sizeBytes", fromN("4"),
                "width", fromN("120"), "height", fromN("80")));
        var time = fromS("2026-12-06T06:00:00Z");
        return new HashMap<>(Map.of("productId", fromN(Long.toString(id)), "status", fromS("READY"),
                "createdAt", time, "updatedAt", time, "input", metadata,
                "outputs", fromM(Map.of("thumbnail", metadata, "detail", metadata)),
                "outputKeys", fromM(Map.of("thumbnail", fromS("jobs/" + job + "/thumbnail.jpg"),
                        "detail", fromS("jobs/" + job + "/detail.jpg")))));
    }
}
