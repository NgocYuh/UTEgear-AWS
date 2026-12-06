"""IMG-03: S3 event to private JPEG outputs and conditional DynamoDB status."""

import os
import uuid
from datetime import datetime, timezone
from urllib.parse import unquote_plus

from image_processing import make_variants
from input_validation import MAX_FILE_BYTES, ImageInputError, validate_image


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _job_from_key(key: str) -> str | None:
    parts = key.split("/")
    if len(parts) != 3 or parts[0] != "jobs" or parts[2] != "original":
        return None
    try:
        parsed = uuid.UUID(parts[1])
    except ValueError:
        return None
    return parts[1] if parsed.version == 4 and str(parsed) == parts[1] else None


def _transition(table, job_id, started, status, values):
    names = {"#status": "status"}
    attributes = {":processing": "PROCESSING", ":started": started,
                  ":status": status, ":updated": _now(), **values}
    updates = "#status = :status, updatedAt = :updated"
    if status == "READY":
        updates += ", #input = :input, outputs = :outputs, outputKeys = :keys"
        names["#input"] = "input"
    else:
        updates += ", #error = :error"
        names["#error"] = "error"
    try:
        table.update_item(
            Key={"jobId": job_id},
            ConditionExpression="attribute_exists(jobId) AND #status = :processing AND processingStartedAt = :started",
            UpdateExpression="SET " + updates,
            ExpressionAttributeNames=names,
            ExpressionAttributeValues=attributes,
        )
        return True
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        return False  # Another writer reached a terminal state, e.g. backend timeout.


def _fail(table, job_id, started, code, message):
    return _transition(table, job_id, started, "FAILED", {
        ":error": {"code": code, "message": message},
    })


def _failure_result(table, job_id, started, code, message):
    if _fail(table, job_id, started, code, message):
        return {"result": "FAILED", "jobId": job_id, "code": code}
    return {"result": "SKIPPED", "jobId": job_id, "reason": "STATUS_CHANGED"}


def process_record(record, s3, table, input_bucket: str, output_bucket: str):
    """Process one S3 ObjectCreated event; injected clients keep this testable."""
    if not record.get("eventName", "").startswith("ObjectCreated:"):
        return {"result": "SKIPPED", "reason": "NOT_OBJECT_CREATED"}
    source = record.get("s3", {})
    bucket = source.get("bucket", {}).get("name")
    key = unquote_plus(source.get("object", {}).get("key", ""))
    job_id = _job_from_key(key)
    if bucket != input_bucket or job_id is None:
        return {"result": "SKIPPED", "reason": "UNEXPECTED_OBJECT"}

    item = table.get_item(Key={"jobId": job_id}, ConsistentRead=True).get("Item")
    if not item or item.get("status") != "PENDING" or item.get("inputKey") != key:
        return {"result": "SKIPPED", "jobId": job_id, "reason": "JOB_NOT_PENDING"}

    started = _now()
    try:
        table.update_item(
            Key={"jobId": job_id},
            ConditionExpression="attribute_exists(jobId) AND #status = :pending AND inputKey = :key",
            UpdateExpression="SET #status = :processing, processingStartedAt = :started, updatedAt = :started",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={":pending": "PENDING", ":processing": "PROCESSING",
                                       ":key": key, ":started": started},
        )
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        return {"result": "SKIPPED", "jobId": job_id, "reason": "ALREADY_CLAIMED"}

    try:
        response = s3.get_object(Bucket=input_bucket, Key=key)
        stream = response["Body"]
        try:
            data = stream.read(MAX_FILE_BYTES + 1)
        finally:
            stream.close()
        validated = validate_image(data, response.get("ContentType"))
        try:
            variants = make_variants(validated)
            display_size = validated.image.size
        finally:
            validated.image.close()
    except ImageInputError as exc:
        return _failure_result(table, job_id, started, exc.code, str(exc))
    except Exception:
        return _failure_result(table, job_id, started, "PROCESSING_FAILED", "Không thể xử lý ảnh")

    keys = {name: f"jobs/{job_id}/{name}.jpg" for name in ("thumbnail", "detail")}
    try:
        for name in ("thumbnail", "detail"):
            s3.put_object(Bucket=output_bucket, Key=keys[name], Body=variants[name].body,
                          ContentType="image/jpeg")
    except Exception:
        return _failure_result(table, job_id, started, "OUTPUT_WRITE_FAILED", "Không thể lưu đủ ảnh đầu ra")

    outputs = {name: {"contentType": "image/jpeg", "width": variant.width,
                      "height": variant.height, "sizeBytes": variant.size_bytes}
               for name, variant in variants.items()}
    input_data = dict(item.get("input") or {})
    input_data.update({"contentType": validated.content_type, "sizeBytes": len(data),
                       "width": display_size[0], "height": display_size[1]})
    if not _transition(table, job_id, started, "READY", {
        ":input": input_data, ":outputs": outputs, ":keys": keys,
    }):
        return {"result": "SKIPPED", "jobId": job_id, "reason": "STATUS_CHANGED"}
    return {"result": "READY", "jobId": job_id, "outputKeys": keys}


def lambda_handler(event, context):
    import boto3

    input_bucket = os.environ["INPUT_BUCKET"]
    output_bucket = os.environ["OUTPUT_BUCKET"]
    table_name = os.environ["JOBS_TABLE"]
    session = boto3.Session()
    s3 = session.client("s3")
    table = session.resource("dynamodb").Table(table_name)
    results = [process_record(record, s3, table, input_bucket, output_bucket)
               for record in event.get("Records", [])]
    for result in results:
        print({key: result[key] for key in ("jobId", "result", "code", "reason") if key in result})
    return {"results": results}
