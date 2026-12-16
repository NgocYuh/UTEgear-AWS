package com.utegear.media.aws;

import static com.utegear.media.aws.AwsImageUploadServiceTest.FINGERPRINT;
import static com.utegear.media.aws.AwsImageUploadServiceTest.JOB_ID;
import static com.utegear.media.aws.AwsImageUploadServiceTest.KEY;
import static com.utegear.media.aws.AwsImageUploadServiceTest.PENDING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.utegear.entity.Product;
import com.utegear.entity.Role;
import com.utegear.entity.User;
import com.utegear.media.aws.AwsImageUploadStore.Job;
import com.utegear.media.aws.AwsImageUploadStore.Registration;
import com.utegear.repository.ProductRepository;
import com.utegear.repository.UserRepository;
import com.utegear.security.CustomUserDetails;
import com.utegear.security.JwtService;
import com.utegear.service.TokenBlacklistService;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;
import software.amazon.awssdk.core.exception.SdkClientException;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class AwsImageUploadHttpTest {

    private static final String ROUTE = "/api/admin/products/102/aws-image-jobs";
    private static final String BOUNDARY = "utegear-be02-test";
    private static final byte[] SMALL_IMAGE = {'a', 'b', 'c'};

    @LocalServerPort private int port;
    @Autowired private ObjectMapper json;
    @Autowired private JwtService jwtService;
    @MockBean private UserRepository users;
    @MockBean private ProductRepository products;
    @MockBean private TokenBlacklistService blacklist;
    @MockBean private AwsImageUploadStore store;

    @Test
    void usesAdminSecurityRuleForUpload() throws Exception {
        var anonymous = send(null, KEY, "image/png", SMALL_IMAGE);
        var customer = send(token(Role.CUSTOMER), KEY, "image/png", SMALL_IMAGE);

        assertError(anonymous, 401, "UNAUTHORIZED");
        assertError(customer, 403, "FORBIDDEN");
        verifyNoInteractions(store);
    }

    @Test
    void acceptsExactlyFourMiBThroughTheRealMultipartParserAndSetsLocation() throws Exception {
        String admin = token(Role.ADMIN);
        byte[] bytes = new byte[(int) AwsImageUploadService.MAX_FILE_BYTES];
        String sha256 = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        productExists();
        when(store.findRegistration(102, KEY)).thenReturn(Optional.of(new Registration(JOB_ID, sha256)));
        when(store.findJob(JOB_ID)).thenReturn(Optional.of(PENDING));
        when(store.beginPut(JOB_ID)).thenReturn(Optional.of(PENDING));
        when(store.confirm(JOB_ID)).thenReturn(Optional.of(
                new Job(JOB_ID, 102, PENDING.inputKey(), "PENDING", "CONFIRMED", "image/png")));

        var response = send(admin, KEY, "image/png", bytes);

        assertThat(response.statusCode()).isEqualTo(202);
        var body = json.readTree(response.body());
        assertThat(body.path("productId").asLong()).isEqualTo(102);
        assertThat(body.path("jobId").asText()).isEqualTo(JOB_ID);
        assertThat(body.path("status").asText()).isEqualTo("PENDING");
        assertThat(response.headers().firstValue("Location")).contains(ROUTE + "/" + JOB_ID);
        assertThat(body.path("statusUrl").asText()).isEqualTo(ROUTE + "/" + JOB_ID);
    }

    @Test
    void rejectsOverLimitMissingKeyAndUnsupportedMimeBeforeCallingAws() throws Exception {
        String admin = token(Role.ADMIN);

        assertError(send(admin, KEY, "image/png", new byte[(int) AwsImageUploadService.MAX_FILE_BYTES + 1]),
                400, "FILE_TOO_LARGE");
        assertError(send(admin, null, "image/png", SMALL_IMAGE), 400, "INVALID_REQUEST");
        assertError(send(admin, KEY, "image/png", new byte[0]), 400, "INVALID_REQUEST");
        assertError(send(admin, KEY, "image/webp", SMALL_IMAGE), 415, "UNSUPPORTED_FORMAT");
        verifyNoInteractions(store);
    }

    @Test
    void exposesStatusUrlOnlyForConfirmedRegistration() throws Exception {
        String admin = token(Role.ADMIN);
        productExists();
        when(store.findRegistration(102, KEY)).thenThrow(SdkClientException.create("private AWS diagnostics"));

        var unregistered = send(admin, KEY, "image/png", SMALL_IMAGE);
        assertError(unregistered, 503, "SERVICE_UNAVAILABLE");
        assertThat(json.readTree(unregistered.body()).has("details")).isFalse();
        assertThat(unregistered.body()).doesNotContain("private AWS diagnostics");

        doReturn(Optional.of(new Registration(JOB_ID, FINGERPRINT))).when(store).findRegistration(102, KEY);
        when(store.findJob(JOB_ID)).thenReturn(Optional.of(PENDING));
        when(store.beginPut(JOB_ID)).thenThrow(SdkClientException.create("timeout"));

        var registered = send(admin, KEY, "image/png", SMALL_IMAGE);
        assertError(registered, 503, "UPLOAD_UNCERTAIN");
        var details = json.readTree(registered.body()).path("details");
        assertThat(details.path("jobId").asText()).isEqualTo(JOB_ID);
        assertThat(details.path("statusUrl").asText()).isEqualTo(ROUTE + "/" + JOB_ID);
    }

    private void productExists() {
        when(products.findById(102L)).thenReturn(Optional.of(
                new Product("Sample", "sample", null, null, BigDecimal.TEN, null)));
    }

    private String token(String role) {
        var user = new User("Test " + role, role + "@example.test", null, "test");
        user.getRoles().add(new Role(role));
        ReflectionTestUtils.setField(user, "id", 1L);
        when(users.findByEmailIgnoreCase(user.getEmail())).thenReturn(Optional.of(user));
        return jwtService.generateToken(new CustomUserDetails(user));
    }

    private HttpResponse<String> send(String token, String key, String contentType, byte[] bytes) throws Exception {
        var body = BodyPublishers.concat(
                BodyPublishers.ofString("--" + BOUNDARY + "\r\n"
                        + "Content-Disposition: form-data; name=\"file\"; filename=\"test.png\"\r\n"
                        + "Content-Type: " + contentType + "\r\n\r\n"),
                BodyPublishers.ofByteArray(bytes), BodyPublishers.ofString("\r\n--" + BOUNDARY + "--\r\n"));
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + ROUTE))
                .timeout(Duration.ofSeconds(15)).header("Content-Type", "multipart/form-data; boundary=" + BOUNDARY)
                .POST(body);
        if (token != null) {
            request.header("Authorization", "Bearer " + token);
        }
        if (key != null) {
            request.header("Idempotency-Key", key);
        }
        try (var client = HttpClient.newHttpClient()) {
            return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
        }
    }

    private void assertError(HttpResponse<String> response, int status, String code) throws Exception {
        assertThat(response.statusCode()).as(response.body()).isEqualTo(status);
        assertThat(json.readTree(response.body()).path("code").asText()).isEqualTo(code);
    }
}
