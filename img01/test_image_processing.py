import unittest
from io import BytesIO
from pathlib import Path

from PIL import Image

from image_processing import make_variants
from input_validation import ValidatedImage, validate_image


SAMPLES = Path(__file__).parent / "samples"


class ImageProcessingTest(unittest.TestCase):
    def variants_for(self, sample):
        validated = validate_image((SAMPLES / sample).read_bytes())
        try:
            return make_variants(validated)
        finally:
            validated.image.close()

    def test_resize_keeps_ratio_and_does_not_upscale(self):
        for sample, size in (("landscape.jpg", (320, 180)),
                             ("portrait.png", (180, 320)),
                             ("small.jpg", (80, 60)),
                             ("exif-rotated.jpg", (80, 120))):
            with self.subTest(sample=sample):
                outputs = self.variants_for(sample)
                self.assertEqual(size, (outputs["thumbnail"].width, outputs["thumbnail"].height))
                self.assertEqual("image/jpeg", outputs["detail"].content_type)
                with Image.open(BytesIO(outputs["detail"].body)) as detail:
                    self.assertEqual("JPEG", detail.format)
                    self.assertLessEqual(max(detail.size), 1200)

    def test_watermark_only_on_detail_and_alpha_becomes_white(self):
        outputs = self.variants_for("transparent.png")
        thumbnail = Image.open(BytesIO(outputs["thumbnail"].body)).convert("RGB")
        detail = Image.open(BytesIO(outputs["detail"].body)).convert("RGB")
        self.assertEqual((255, 255, 255), thumbnail.getpixel((119, 0)))
        self.assertNotEqual(thumbnail.getpixel((105, 75)), detail.getpixel((105, 75)))
        self.assertEqual(thumbnail.size, detail.size)
        thumbnail.close()
        detail.close()

    def test_large_image_is_limited_to_320_and_1200(self):
        source = Image.new("RGB", (1600, 1200), "white")
        try:
            outputs = make_variants(ValidatedImage(source, "image/jpeg", 1600, 1200))
        finally:
            source.close()
        self.assertEqual((320, 240), (outputs["thumbnail"].width, outputs["thumbnail"].height))
        self.assertEqual((1200, 900), (outputs["detail"].width, outputs["detail"].height))


if __name__ == "__main__":
    unittest.main()
