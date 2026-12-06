"""Validate an uploaded image before the IMG-02 resize step."""

from dataclasses import dataclass
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError


MAX_FILE_BYTES = 4 * 1024 * 1024
MAX_PIXELS = 25_000_000
CONTENT_TYPES = {"JPEG": "image/jpeg", "PNG": "image/png"}


class ImageInputError(ValueError):
    def __init__(self, code: str, message: str):
        self.code = code
        super().__init__(message)


@dataclass(frozen=True)
class ValidatedImage:
    image: Image.Image
    content_type: str
    source_width: int
    source_height: int


def validate_image(data: bytes, declared_content_type: str | None = None) -> ValidatedImage:
    """Return an EXIF-oriented image, or a stable job error code.

    Call with bytes fetched from the S3 input object. The byte and pixel limits
    are checked before decoding the full image, so oversized uploads are cheap
    to reject. The caller owns the returned image and should close it.
    """
    if not isinstance(data, bytes) or not data:
        raise ImageInputError("INVALID_IMAGE", "Ảnh rỗng hoặc không đọc được")
    if len(data) > MAX_FILE_BYTES:
        raise ImageInputError("FILE_TOO_LARGE", "Ảnh vượt quá 4 MiB")

    try:
        with Image.open(BytesIO(data)) as source:
            image_format = source.format
            if image_format not in CONTENT_TYPES:
                raise ImageInputError("UNSUPPORTED_FORMAT", "Chỉ hỗ trợ JPEG và PNG tĩnh")
            if (declared_content_type is not None
                    and declared_content_type != CONTENT_TYPES[image_format]):
                raise ImageInputError("UNSUPPORTED_FORMAT", "MIME không khớp nội dung ảnh")
            width, height = source.size
            if width <= 0 or height <= 0:
                raise ImageInputError("INVALID_IMAGE", "Kích thước ảnh không hợp lệ")
            if width * height > MAX_PIXELS:
                raise ImageInputError("IMAGE_TOO_LARGE", "Ảnh vượt quá 25 triệu pixel")
            if getattr(source, "is_animated", False) or getattr(source, "n_frames", 1) > 1:
                raise ImageInputError("UNSUPPORTED_FORMAT", "Không hỗ trợ ảnh động")
            # An APNG can carry a single animation frame. Its acTL chunk is
            # sufficient to reject it even when Pillow reports one frame.
            if image_format == "PNG" and _has_apng_actl(data):
                raise ImageInputError("UNSUPPORTED_FORMAT", "Không hỗ trợ APNG")
            source.load()
            oriented = ImageOps.exif_transpose(source)
            oriented.load()
            return ValidatedImage(oriented.copy(), CONTENT_TYPES[image_format], width, height)
    except ImageInputError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, EOFError) as exc:
        raise ImageInputError("INVALID_IMAGE", "Ảnh hỏng hoặc không đọc được") from exc


def _has_apng_actl(data: bytes) -> bool:
    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
        return False
    pos = 8
    while pos + 12 <= len(data):
        length = int.from_bytes(data[pos:pos + 4], "big")
        kind = data[pos + 4:pos + 8]
        end = pos + 12 + length
        if end > len(data):
            return False  # Pillow will report the truncated image as invalid.
        if kind == b"acTL":
            return True
        if kind in (b"IDAT", b"IEND"):
            return False
        pos = end
    return False
