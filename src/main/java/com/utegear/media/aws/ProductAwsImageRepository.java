package com.utegear.media.aws;

import com.utegear.entity.Product;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ProductAwsImageRepository extends JpaRepository<ProductAwsImage, Long> {
    @Query("""
            select image from ProductAwsImage image, Product p
            where p.id = image.productId and p.status = com.utegear.entity.ProductStatus.ACTIVE
              and image.productId = :productId and image.jobId = :jobId
            """)
    Optional<ProductAwsImage> published(@Param("productId") long productId, @Param("jobId") UUID jobId);

    default Map<Long, ProductAwsImage> forProducts(List<Product> products) {
        return findAllById(products.stream().map(Product::getId).toList()).stream()
                .collect(Collectors.toMap(ProductAwsImage::getProductId, Function.identity()));
    }
}
