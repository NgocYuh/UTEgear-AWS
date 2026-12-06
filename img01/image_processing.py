"""IMG-02: produce a thumbnail and a watermarked detail JPEG."""

from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

from PIL import Image

from input_validation import ValidatedImage


WATERMARK = Path(__file__).parent / "watermark.png"


@dataclass(frozen=True)
class OutputImage:
    body: bytes
    width: int
    height: int
    content_type: str = "image/jpeg"

    @property
    def size_bytes(self):
        return len(self.body)


def _white_background(source: Image.Image) -> Image.Image:
    rgba = source.convert("RGBA")
    background = Image.new("RGB", rgba.size, "white")
    background.paste(rgba, mask=rgba.getchannel("A"))
    rgba.close()
    return background


def _encode(source: Image.Image) -> OutputImage:
    buffer = BytesIO()
    source.save(buffer, format="JPEG", quality=85, optimize=True)
    return OutputImage(buffer.getvalue(), *source.size)


def make_variants(validated: ValidatedImage, watermark_path: Path = WATERMARK) -> dict[str, OutputImage]:
    """Resize without upscaling; watermark only the detail variant."""
    outputs = {}
    for variant, longest_edge in (("thumbnail", 320), ("detail", 1200)):
        resized = validated.image.copy()
        resized.thumbnail((longest_edge, longest_edge), Image.Resampling.LANCZOS)
        image = _white_background(resized)
        resized.close()
        if variant == "detail":
            with Image.open(watermark_path) as asset:
                mark = asset.convert("RGBA")
            width = max(1, round(image.width * 0.20))
            height = max(1, round(mark.height * width / mark.width))
            mark = mark.resize((width, height), Image.Resampling.LANCZOS)
            opacity = mark.getchannel("A").point(lambda value: round(value * 0.75))
            mark.putalpha(opacity)
            margin = round(min(image.size) * 0.03)
            image.paste(mark, (max(0, image.width - mark.width - margin),
                               max(0, image.height - mark.height - margin)), mark)
            mark.close()
        outputs[variant] = _encode(image)
        image.close()
    return outputs
