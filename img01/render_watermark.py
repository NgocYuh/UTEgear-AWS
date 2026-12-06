"""Rasterize the shapes/colors of static/favicon.svg with Pillow."""

from pathlib import Path

from PIL import Image, ImageDraw


SIZE = 512
SCALE = SIZE // 64
OUT = Path(__file__).parent / "watermark.png"


def cubic(start, control1, control2, end, steps=24):
    for step in range(1, steps + 1):
        t = step / steps
        u = 1 - t
        yield (u**3 * start[0] + 3 * u**2 * t * control1[0] + 3 * u * t**2 * control2[0] + t**3 * end[0],
               u**3 * start[1] + 3 * u**2 * t * control1[1] + 3 * u * t**2 * control2[1] + t**3 * end[1])


def scaled(points):
    return [(round(x * SCALE), round(y * SCALE)) for x, y in points]


def main():
    image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    mask = Image.new("L", image.size)
    draw_mask = ImageDraw.Draw(mask)
    draw_mask.rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), radius=18 * SCALE, fill=255)
    for y in range(SIZE):
        t = y / (SIZE - 1)
        color = (round(8 * (1 - t) + 5 * t), round(43 * (1 - t) + 26 * t), round(102 * (1 - t) + 63 * t), 255)
        ImageDraw.Draw(image).line((0, y, SIZE, y), fill=color)
    image.putalpha(mask)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((2 * SCALE, 2 * SCALE, 62 * SCALE, 62 * SCALE), radius=16 * SCALE,
                           outline=(231, 33, 35, 153), width=2 * SCALE)

    # Controller body: same cubic control points as favicon.svg, translated by (12, 16).
    points = [(6, 10)]
    segments = [((6, 4), (12, 2), (20, 2)), ((28, 2), (34, 4), (34, 10)),
                ((34, 18), (30, 28), (26, 28)), ((24, 28), (22, 25), (20, 25)),
                ((18, 25), (16, 28), (14, 28)), ((10, 28), (6, 18), (6, 10))]
    for controls in segments:
        points.extend(cubic(points[-1], *controls))
    draw.polygon(scaled([(x + 12, y + 16) for x, y in points]), fill="#f03351")
    dpad = [(12, 8), (14, 8), (14, 6), (16, 6), (16, 8), (18, 8),
            (18, 10), (16, 10), (16, 12), (14, 12), (14, 10), (12, 10)]
    draw.polygon(scaled([(x + 12, y + 16) for x, y in dpad]), fill="white")
    for x, y in ((26, 7), (29, 9.5), (23, 9.5), (26, 12)):
        px, py = (x + 12) * SCALE, (y + 16) * SCALE
        radius = 1.5 * SCALE
        draw.ellipse((px - radius, py - radius, px + radius, py + radius), fill="white")
    image.save(OUT)


if __name__ == "__main__":
    main()
