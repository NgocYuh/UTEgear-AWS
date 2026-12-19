"""IMG-04: Measure resize, watermark output sizes, byte reduction and local runtime."""

from __future__ import annotations

import json
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IMG01_DIR = Path(__file__).resolve().parent
if str(IMG01_DIR) not in sys.path:
    sys.path.insert(0, str(IMG01_DIR))

from image_processing import make_variants
from input_validation import validate_image


SAMPLE_PATHS = [
    ROOT / "img01" / "samples" / "landscape.jpg",
    ROOT / "img01" / "samples" / "portrait.png",
    ROOT / "img01" / "samples" / "small.jpg",
    ROOT / "img01" / "samples" / "transparent.png",
    ROOT / "img01" / "samples" / "exif-rotated.jpg",
    ROOT / "src" / "main" / "resources" / "static" / "images" / "banners" / "home-compact-hero.png",
    ROOT / "src" / "main" / "resources" / "static" / "images" / "banners" / "home-compact-mouse.png",
    ROOT / "src" / "main" / "resources" / "static" / "images" / "banners" / "home-compact-headset.png",
    ROOT / "src" / "main" / "resources" / "static" / "images" / "banners" / "home-flash-sale.jpg",
    ROOT / "src" / "main" / "resources" / "static" / "images" / "banners" / "home-main.jpg",
]


def measure_one(path: Path) -> dict:
    data = path.read_bytes()
    source_bytes = len(data)
    start = time.perf_counter()
    validated = validate_image(data)
    try:
        oriented_width, oriented_height = validated.image.size
        variants = make_variants(validated)
    finally:
        validated.image.close()
    elapsed_ms = (time.perf_counter() - start) * 1000.0

    thumb = variants["thumbnail"]
    detail = variants["detail"]
    thumb_reduction = (source_bytes - thumb.size_bytes) / source_bytes * 100.0
    detail_reduction = (source_bytes - detail.size_bytes) / source_bytes * 100.0
    return {
        "file": path.relative_to(ROOT).as_posix(),
        "contentType": validated.content_type,
        "sourceWidth": validated.source_width,
        "sourceHeight": validated.source_height,
        "orientedWidth": oriented_width,
        "orientedHeight": oriented_height,
        "sourceBytes": source_bytes,
        "thumbnail": {
            "width": thumb.width,
            "height": thumb.height,
            "bytes": thumb.size_bytes,
            "reductionPct": round(thumb_reduction, 2),
        },
        "detail": {
            "width": detail.width,
            "height": detail.height,
            "bytes": detail.size_bytes,
            "reductionPct": round(detail_reduction, 2),
        },
        "localProcessingMs": round(elapsed_ms, 2),
    }


def run_benchmark(paths: list[Path] | None = None) -> dict:
    targets = paths or SAMPLE_PATHS
    # Warm up Pillow/watermark decoding once before timing the 10 samples.
    warm_data = targets[0].read_bytes()
    warm = validate_image(warm_data)
    try:
        make_variants(warm)
    finally:
        warm.image.close()

    rows = [measure_one(path) for path in targets]
    times = [row["localProcessingMs"] for row in rows]
    total_source = sum(row["sourceBytes"] for row in rows)
    total_thumb = sum(row["thumbnail"]["bytes"] for row in rows)
    total_detail = sum(row["detail"]["bytes"] for row in rows)
    large_rows = [row for row in rows if max(row["orientedWidth"], row["orientedHeight"]) > 320]
    large_source = sum(row["sourceBytes"] for row in large_rows)
    large_thumb = sum(row["thumbnail"]["bytes"] for row in large_rows)

    return {
        "sampleCount": len(rows),
        "environment": "local-python-pillow (khong do mang S3/DynamoDB that)",
        "summary": {
            "totalSourceBytes": total_source,
            "totalThumbnailBytes": total_thumb,
            "totalDetailBytes": total_detail,
            "aggregateThumbnailReductionPct": round((total_source - total_thumb) / total_source * 100.0, 2),
            "medianThumbnailReductionPct": round(statistics.median(r["thumbnail"]["reductionPct"] for r in rows), 2),
            "largeSampleCount": len(large_rows),
            "largeAggregateThumbnailReductionPct": round((large_source - large_thumb) / large_source * 100.0, 2) if large_source else 0.0,
            "medianLocalProcessingMs": round(statistics.median(times), 2),
            "minLocalProcessingMs": round(min(times), 2),
            "maxLocalProcessingMs": round(max(times), 2),
        },
        "samples": rows,
    }


def main():
    report = run_benchmark()
    out_path = ROOT / "reports" / "image" / "img04-measurement-results.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Measured {report['sampleCount']} images -> {out_path.relative_to(ROOT).as_posix()}")
    print(json.dumps(report["summary"], indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
