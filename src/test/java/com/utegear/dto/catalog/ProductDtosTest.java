package com.utegear.dto.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.utegear.dto.admin.AdminDtos;
import com.utegear.entity.Category;
import com.utegear.entity.Product;
import com.utegear.entity.ProductImage;
import com.utegear.entity.ProductStatus;
import com.utegear.entity.ProductVariant;
import com.utegear.media.aws.ProductAwsImage;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class ProductDtosTest {

    @Test
    void aggregatesProductStockFromActiveVariants() {
        Category category = new Category("Chuột", "chuot", null, 1);
        Product product = new Product(
                "Chuột UTEGear", "chuot-utegear", category, null,
                BigDecimal.valueOf(500_000), null);
        ProductVariant defaultVariant = new ProductVariant(
                "MOUSE-BLACK", Map.of("color", "black"), true, BigDecimal.ZERO);
        ProductVariant whiteVariant = new ProductVariant(
                "MOUSE-WHITE", Map.of("color", "white"), false, BigDecimal.valueOf(20_000));
        ReflectionTestUtils.setField(defaultVariant, "id", 11L);
        ReflectionTestUtils.setField(whiteVariant, "id", 12L);
        product.addVariant(defaultVariant);
        product.addVariant(whiteVariant);

        ProductDtos.Summary result = ProductDtos.Summary.from(
                product, Map.of(11L, 3L, 12L, 5L), null);

        assertThat(result.awsPrimaryImage()).isNull();
        assertThat(result.totalStock()).isEqualTo(8);
        assertThat(result.inStock()).isTrue();
        assertThat(result.variants()).extracting(ProductDtos.Variant::totalStock)
                .containsExactly(3L, 5L);
    }

    @Test
    void exposesAppliedImageInAllViewsAndPreservesCloudinary() {
        Product product = productWithCloudinaryImage();
        ProductAwsImage image = appliedImage();
        String base = "/api/products/102/aws-images/" + image.getJobId();
        var expected = new ProductDtos.AwsPrimaryImage(image.getJobId(),
                base + "/thumbnail", base + "/detail", image.getAppliedAt());

        var summary = ProductDtos.Summary.from(product, Map.of(), image);
        var detail = ProductDtos.Detail.from(product, Map.of(), image);
        var admin = AdminDtos.ProductView.from(product, 0, image);

        assertThat(summary.awsPrimaryImage()).isEqualTo(expected);
        assertThat(detail.awsPrimaryImage()).isEqualTo(expected);
        assertThat(admin.awsPrimaryImage()).isEqualTo(expected);
        assertThat(summary.primaryImage().secureUrl()).isEqualTo("https://example.org/old.jpg");
        assertThat(detail.images()).containsExactly(summary.primaryImage());
        assertThat(admin.images().getFirst().secureUrl()).isEqualTo(summary.primaryImage().secureUrl());
    }

    @Test
    void inactiveAdminViewRetainsJobForPreviewWithoutPublicUrls() {
        Product product = productWithCloudinaryImage();
        ProductAwsImage image = appliedImage();
        product.changeStatus(ProductStatus.INACTIVE);
        assertThat(AdminDtos.ProductView.from(product, 0, image).awsPrimaryImage())
                .isEqualTo(new ProductDtos.AwsPrimaryImage(image.getJobId(), null, null, image.getAppliedAt()));
        product.changeStatus(ProductStatus.DELETED);
        assertThat(AdminDtos.ProductView.from(product, 0, image).awsPrimaryImage()).isNull();
    }

    private Product productWithCloudinaryImage() {
        Product product = new Product("Mouse", "mouse", new Category("Mouse", "mouse", null, 1),
                null, BigDecimal.valueOf(500_000), null);
        ReflectionTestUtils.setField(product, "id", 102L);
        ProductVariant variant = new ProductVariant("MOUSE", Map.of(), true, BigDecimal.ZERO);
        ReflectionTestUtils.setField(variant, "id", 11L);
        product.addVariant(variant);
        product.addImage(new ProductImage("https://example.org/old.jpg", "old", "Mouse", 0, true));
        return product;
    }

    private ProductAwsImage appliedImage() {
        ProductAwsImage image = mock(ProductAwsImage.class);
        when(image.getProductId()).thenReturn(102L);
        when(image.getJobId()).thenReturn(UUID.randomUUID());
        when(image.getAppliedAt()).thenReturn(Instant.parse("2026-12-06T10:30:00Z"));
        return image;
    }
}
