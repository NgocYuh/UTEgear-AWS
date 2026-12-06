"""Create deterministic, synthetic images for IMG-01; no product data needed."""

from pathlib import Path

from PIL import Image, ImageDraw


OUT = Path(__file__).parent / "samples"


def pattern(size, mode="RGB"):
    image = Image.new(mode, size, (238, 244, 250, 0) if mode == "RGBA" else (238, 244, 250))
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, size[0] // 3, size[1] // 3), fill="#1f6fa5")
    draw.ellipse((size[0] // 2, size[1] // 2, size[0] - 2, size[1] - 2), fill="#ef9349")
    return image


def main():
    OUT.mkdir(exist_ok=True)
    pattern((640, 360)).save(OUT / "landscape.jpg", quality=85)
    pattern((360, 640)).save(OUT / "portrait.png")
    pattern((80, 60)).save(OUT / "small.jpg", quality=85)
    pattern((120, 90), "RGBA").save(OUT / "transparent.png")
    exif = Image.Exif()
    exif[274] = 6  # rotation: 90 degrees clockwise
    pattern((120, 80)).save(OUT / "exif-rotated.jpg", exif=exif)
    next_frame = Image.new("RGB", (20, 20), "red")
    pattern((20, 20)).save(OUT / "animated.png", save_all=True,
                             append_images=[next_frame], duration=100, loop=0)
    (OUT / "broken.jpg").write_bytes(b"\xff\xd8truncated sample")


if __name__ == "__main__":
    main()
