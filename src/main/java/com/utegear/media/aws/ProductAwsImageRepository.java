package com.utegear.media.aws;

import com.utegear.entity.Product;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProductAwsImageRepository extends JpaRepository<ProductAwsImage, Long> {
    default Map<Long, ProductAwsImage> forProducts(List<Product> products) {
        return findAllById(products.stream().map(Product::getId).toList()).stream()
                .collect(Collectors.toMap(ProductAwsImage::getProductId, Function.identity()));
    }
}
