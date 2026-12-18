package com.utegear.media.aws;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class AwsImageClientStartupTest {
    @Test
    void createsRealDynamoDbAndS3ClientsWithoutSendingRequests() {
        var configuration = new AwsImageUploadConfiguration();
        try (var dynamo = configuration.imageJobDynamoDb("us-east-1");
             var s3 = configuration.imageUploadS3("us-east-1")) {
            assertThat(dynamo.serviceName()).isEqualTo("dynamodb");
            assertThat(s3.serviceName()).isEqualTo("s3");
        }
    }
}
