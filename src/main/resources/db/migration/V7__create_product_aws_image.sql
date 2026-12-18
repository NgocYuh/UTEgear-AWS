CREATE TABLE product_aws_image (
    product_id BIGINT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
    job_id UUID NOT NULL UNIQUE,
    thumbnail_key VARCHAR(255) NOT NULL,
    detail_key VARCHAR(255) NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL,
    image_version BIGINT NOT NULL CHECK (image_version > 0),
    CHECK (thumbnail_key = 'jobs/' || job_id::text || '/thumbnail.jpg'),
    CHECK (detail_key = 'jobs/' || job_id::text || '/detail.jpg')
);
