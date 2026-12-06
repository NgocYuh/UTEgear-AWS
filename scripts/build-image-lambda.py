"""Build a Lambda Python 3.12 x86_64 zip from Linux wheels downloaded by pip."""

from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parents[1]
WHEELS = ROOT / ".build" / "aws02" / "wheels"
OUTPUT = ROOT / ".build" / "aws02" / "utegear-image-processor.zip"
SOURCE = ROOT / "img01"


def main():
    wheels = sorted(WHEELS.glob("*.whl"))
    expected = {"pillow", "boto3", "botocore", "jmespath", "s3transfer", "python_dateutil", "six", "urllib3"}
    found = {wheel.name.split("-")[0].lower() for wheel in wheels}
    if found != expected:
        raise RuntimeError(f"Wheel set mismatch: missing={expected - found}, extra={found - expected}")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(OUTPUT, "w", ZIP_DEFLATED, compresslevel=6) as output:
        for wheel in wheels:
            with ZipFile(wheel) as source:
                for name in source.namelist():
                    if name.endswith("/") or ".dist-info/" in name:
                        continue
                    output.writestr(name, source.read(name))
        for name in ("input_validation.py", "image_processing.py", "lambda_handler.py", "watermark.png"):
            output.write(SOURCE / name, name)
    print(f"Built {OUTPUT.name}: {OUTPUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
