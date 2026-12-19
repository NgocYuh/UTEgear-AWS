"""Render clearly labeled visual evidence from the AWS-05 API snapshot."""

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "aws" / "aws-05"
DATA = json.loads((OUT / "evidence-live.json").read_text(encoding="utf-8"))
CHECKS = DATA["configuration"]["checks"]
ACCEPTANCE = DATA["acceptance"]["checks"]


def find(checks, kind):
    return next(item for item in checks if item["kind"] == kind)


def font(size, bold=False):
    path = Path("C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf")
    if path.exists():
        return ImageFont.truetype(str(path), size)
    return ImageFont.truetype("DejaVuSans.ttf", size)


NAVY = "#0B1736"
INK = "#162443"
MUTED = "#56647C"
BLUE = "#DCEBFF"
GREEN = "#DFF6E8"
RED = "#FFE5E6"
WHITE = "#FFFFFF"
BG = "#F3F6FC"


def canvas(title, subtitle, width=1800, height=1000):
    image = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, width, 145), fill=NAVY)
    draw.text((70, 30), title, font=font(43, True), fill=WHITE)
    draw.text((72, 91), subtitle, font=font(22), fill="#C7D8F7")
    return image, draw


def box(draw, rect, title, lines, fill=WHITE, title_color=INK):
    draw.rounded_rectangle(rect, radius=24, fill=fill, outline="#C9D5E8", width=2)
    x1, y1, _, _ = rect
    draw.text((x1 + 24, y1 + 20), title, font=font(27, True), fill=title_color)
    y = y1 + 72
    for line in lines:
        draw.text((x1 + 24, y), line, font=font(22), fill=MUTED)
        y += 36


def arrow(draw, start, end, label=None):
    draw.line((start, end), fill="#377DCE", width=6)
    x1, y1 = start
    x2, y2 = end
    if x2 > x1:
        tip = [(x2, y2), (x2 - 17, y2 - 10), (x2 - 17, y2 + 10)]
    else:
        tip = [(x2, y2), (x2 - 10, y2 - 17), (x2 + 10, y2 - 17)]
    draw.polygon(tip, fill="#377DCE")
    if label:
        draw.text(((x1 + x2) / 2 - 60, (y1 + y2) / 2 - 34), label,
                  font=font(18, True), fill="#275B9C")


def footer(draw, text, y=945):
    draw.line((70, y - 18, 1730, y - 18), fill="#C9D5E8", width=2)
    draw.text((70, y), text, font=font(19), fill=MUTED)


def architecture():
    fn = find(CHECKS, "function")
    notif = find(CHECKS, "notification")
    table = find(CHECKS, "table")
    logs = find(CHECKS, "logs")["groups"][0]
    image, draw = canvas("UTEGear AWS - hạ tầng đã chạy",
                         "Sơ đồ từ AWS API đã che định danh, ngày 06/12/2026 | ap-southeast-2")
    box(draw, (65, 240, 390, 440), "Job thử", ["DynamoDB: PENDING", "Upload ảnh gốc", "S3 ObjectCreated"], BLUE)
    box(draw, (505, 240, 1055, 440), "S3 input - riêng tư",
        [notif["bucket"], "Key: jobs/{jobId}/original", "Filter: jobs/ + /original"], BLUE)
    box(draw, (1170, 240, 1735, 440), "Lambda xử lý ảnh",
        [fn["name"], f"Python 3.12 | {fn['memoryMB']} MB | {fn['timeoutSeconds']} giây",
         "EXIF, resize, watermark"], GREEN)
    box(draw, (65, 620, 590, 850), "S3 output - riêng tư",
        [fn["variables"]["OUTPUT_BUCKET"], "thumbnail.jpg + detail.jpg", "Không trigger Lambda này"], BLUE)
    box(draw, (665, 620, 1190, 850), "DynamoDB job",
        [table["name"], "Khóa: jobId (String)", "READY / FAILED + mã lỗi"], GREEN)
    box(draw, (1265, 620, 1735, 850), "CloudWatch Logs",
        [logs["name"], f"Giữ {logs['retentionDays']} ngày", "Tìm theo jobId"], WHITE)
    arrow(draw, (390, 340), (505, 340))
    arrow(draw, (1055, 340), (1170, 340), "Trigger")
    arrow(draw, (1440, 440), (360, 620), "PUT")
    arrow(draw, (1440, 440), (930, 620), "Update")
    arrow(draw, (1465, 440), (1495, 620), "Log")
    role = find(CHECKS, "role")
    footer(draw, "IAM: " + role["name"] + ". Spring Boot/Render chưa nằm trong luồng AWS đã nghiệm thu.")
    image.save(OUT / "so-do-ha-tang.png")


def iam_evidence():
    role = find(CHECKS, "role")
    inline = DATA["configuration"]["inlinePolicy"]["document"]["Statement"]
    invoke = find(CHECKS, "invokePolicy")["statements"][0]
    image, draw = canvas("Minh chứng IAM - AWS API",
                         "Bản công khai đã che định danh | IAM GetRole/GetRolePolicy, Lambda GetPolicy")
    box(draw, (70, 190, 1730, 365), "Execution role: " + role["name"],
        ["Trust principal: " + role["trust"]["Statement"][0]["Principal"]["Service"],
         "Managed: AWSLambdaBasicExecutionRole"], BLUE)
    for i, statement in enumerate(inline):
        y = 390 + i * 135
        actions = statement["Action"]
        if isinstance(actions, list):
            actions = ", ".join(actions)
        box(draw, (70, y, 1730, y + 120), statement["Sid"],
            [actions + " | " + statement["Resource"]], WHITE)
    source = invoke["Condition"]["ArnLike"]["AWS:SourceArn"]
    account = invoke["Condition"]["StringEquals"]["AWS:SourceAccount"]
    box(draw, (70, 805, 1730, 915), "Lambda resource policy - quyền S3 gọi function",
        ["Principal: s3.amazonaws.com | SourceArn: " + source + " | SourceAccount: " + account], GREEN)
    footer(draw, "Nguồn: docs/aws/aws-05/evidence-live.json | Thời điểm: " + DATA["configuration"]["observedAtUtc"], 951)
    image.save(OUT / "minh-chung-iam.png")


def trigger_evidence():
    notif = find(CHECKS, "notification")["lambda"][0]
    ready = next(c for c in ACCEPTANCE if c["kind"] == "job" and c["status"] == "READY")
    failed = next(c for c in ACCEPTANCE if c["kind"] == "job" and c["status"] == "FAILED")
    objects = [c for c in ACCEPTANCE if c["kind"] == "s3object"]
    image, draw = canvas("Minh chứng trigger và kết quả - AWS API",
                         "Bản công khai đã che định danh | S3, Lambda, DynamoDB, CloudWatch")
    box(draw, (70, 190, 1730, 390), "S3 ObjectCreated -> Lambda",
        ["Bucket: " + find(CHECKS, "notification")["bucket"],
         "Event: " + notif["Events"][0] + " | Prefix: jobs/ | Suffix: /original",
         "Function: " + find(CHECKS, "function")["name"]], BLUE)
    box(draw, (70, 420, 1730, 615), "Ca JPEG hợp lệ: " + ready["status"],
        ["jobId: " + ready["jobId"],
         "S3 output: " + ", ".join(f"{o['key'].split('/')[-1]} {o['bytes']} B" for o in objects),
         "CloudWatch: result=READY"], GREEN)
    box(draw, (70, 645, 1730, 840), "Ca ảnh hỏng: " + failed["status"],
        ["jobId: " + failed["jobId"],
         "error.code: " + failed["errorCode"] + " | S3 output: 0 object",
         "CloudWatch: result=FAILED, code=INVALID_IMAGE"], RED)
    footer(draw, "Nguồn: docs/aws/aws-05/evidence-live.json | Thời điểm: " + DATA["acceptance"]["observedAtUtc"], 925)
    image.save(OUT / "minh-chung-trigger.png")


def main():
    OUT.mkdir(exist_ok=True)
    architecture()
    iam_evidence()
    trigger_evidence()
    print("Rendered AWS-05 diagram and evidence PNGs")


if __name__ == "__main__":
    main()
