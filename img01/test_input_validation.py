import unittest
import zlib
from pathlib import Path

from PIL import Image

from input_validation import MAX_FILE_BYTES, ImageInputError, validate_image


SAMPLES = Path(__file__).parent / "samples"


class ImageInputValidationTest(unittest.TestCase):
    def validate_sample(self, name, mime=None):
        return validate_image((SAMPLES / name).read_bytes(), mime)

    def expect_code(self, code, data, mime=None):
        with self.assertRaises(ImageInputError) as raised:
            validate_image(data, mime)
        self.assertEqual(code, raised.exception.code)

    def test_landscape_portrait_and_small(self):
        for name, dimensions in (
            ("landscape.jpg", (640, 360)),
            ("portrait.png", (360, 640)),
            ("small.jpg", (80, 60)),
        ):
            with self.subTest(name=name):
                validated = self.validate_sample(name)
                self.assertEqual(dimensions, validated.image.size)
                validated.image.close()

    def test_transparency_and_exif_orientation(self):
        transparent = self.validate_sample("transparent.png", "image/png")
        self.assertEqual("RGBA", transparent.image.mode)
        transparent.image.close()
        rotated = self.validate_sample("exif-rotated.jpg", "image/jpeg")
        self.assertEqual((120, 80), (rotated.source_width, rotated.source_height))
        self.assertEqual((80, 120), rotated.image.size)
        rotated.image.close()

    def test_corrupt_empty_and_unsupported(self):
        self.expect_code("INVALID_IMAGE", b"")
        self.expect_code("INVALID_IMAGE", (SAMPLES / "broken.jpg").read_bytes())
        self.expect_code("UNSUPPORTED_FORMAT", (SAMPLES / "animated.png").read_bytes())
        self.expect_code("UNSUPPORTED_FORMAT", (SAMPLES / "landscape.jpg").read_bytes(), "image/png")
        gif = Image.new("RGB", (1, 1))
        from io import BytesIO
        stream = BytesIO()
        gif.save(stream, format="GIF")
        self.expect_code("UNSUPPORTED_FORMAT", stream.getvalue())

    def test_byte_boundary(self):
        jpeg = (SAMPLES / "small.jpg").read_bytes()
        at_limit = jpeg + b"\0" * (MAX_FILE_BYTES - len(jpeg))
        validated = validate_image(at_limit)
        validated.image.close()
        self.expect_code("FILE_TOO_LARGE", at_limit + b"\0")

    def test_pixel_limit_rejected_before_full_decode(self):
        png = bytearray((SAMPLES / "portrait.png").read_bytes())
        png[16:24] = (5001).to_bytes(4, "big") + (5000).to_bytes(4, "big")
        png[29:33] = zlib.crc32(png[12:29]).to_bytes(4, "big")
        self.expect_code("IMAGE_TOO_LARGE", bytes(png))


if __name__ == "__main__":
    unittest.main()
