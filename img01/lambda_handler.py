"""IMG-03 & IMG-06: S3 event to private JPEG outputs, attemptId lock and execution error handling."""

import os
import uuid
from datetime import datetime, timezone
from urllib.parse import unquote_plus

from image_processing import make_variants
from input_validation import MAX_FILE_BYTES, ImageInputError, validate_image


INPUT_ERROR_CODES = frozenset({"INVALID_IMAGE", "UNSUPPORTED_FORMAT", "IMAGE_TOO_LARGE", "FILE_TOO_LARGE"})
EXECUTION_ERROR_CODES = frozenset({"PROCESSING_FAILED", "OUTPUT_WRITE_FAILED", "PROCESSING_TIMEOUT"})


class ExecutionFailureError(RuntimeError):
    """Raised on transient/runtime failures so Lambda retries and routes to SQS On-failure."""

    def __init__(self, code: str, message: str, job_id: str | None = None):
        self.code = code
        self.job_id = job_id
        super().__init__(message)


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


def _transition(table, job_id, started, attempt_id, status, values):
    names = {"#status": "status", "#error": "error"}
    attributes = {":processing": "PROCESSING", ":started": started, ":attempt": attempt_id,
                  ":status": status, ":updated": _now(), **values}
    if status == "READY":
        names["#input"] = "input"
        update_expr = ("SET #status = :status, updatedAt = :updated, #input = :input, "
                       "outputs = :outputs, outputKeys = :keys REMOVE #error")
    else:
        update_expr = "SET #status = :status, updatedAt = :updated, #error = :error"
    try:
        table.update_item(
            Key={"jobId": job_id},
            ConditionExpression=("attribute_exists(jobId) AND #status = :processing "
                                 "AND processingStartedAt = :started AND attemptId = :attempt"),
            UpdateExpression=update_expr,
            ExpressionAttributeNames=names,
            ExpressionAttributeValues=attributes,
        )
        return True
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        return False  # Another writer reached a terminal state or recovered the job with a new attemptId.


def _fail(table, job_id, started, attempt_id, code, message):
    return _transition(table, job_id, started, attempt_id, "FAILED", {
        ":error": {"code": code, "message": message},
    })


def _try_fail(table, job_id, started, attempt_id, code, message):
    try:
        _fail(table, job_id, started, attempt_id, code, message)
    except Exception:
        pass


def _failure_result(table, job_id, started, attempt_id, code, message):
    if _fail(table, job_id, started, attempt_id, code, message):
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
    if not item or item.get("inputKey") != key:
        return {"result": "SKIPPED", "jobId": job_id, "reason": "JOB_NOT_PENDING"}

    status = item.get("status")
    if status != "PENDING":
        if status == "READY":
            return {"result": "SKIPPED", "jobId": job_id, "reason": "JOB_ALREADY_READY"}
        if status == "PROCESSING":
            # Never swallow an unresolved PROCESSING job with SKIPPED so async retries reach SQS On-failure.
            raise ExecutionFailureError(
                "PROCESSING_UNRESOLVED",
                f"Job {job_id} vẫn đang PROCESSING từ lượt xử lý trước ({item.get('attemptId')})",
                job_id=job_id,
            )
        if status == "FAILED":
            error_code = (item.get("error") or {}).get("code")
            if error_code in EXECUTION_ERROR_CODES:
                raise ExecutionFailureError(
                    error_code,
                    f"Job {job_id} đang ở trạng thái lỗi thực thi {error_code}",
                    job_id=job_id,
                )
            return {"result": "SKIPPED", "jobId": job_id, "reason": "JOB_TERMINAL_INPUT_ERROR"}
        return {"result": "SKIPPED", "jobId": job_id, "reason": "JOB_NOT_PENDING"}

    started = _now()
    attempt_id = str(uuid.uuid4())
    try:
        table.update_item(
            Key={"jobId": job_id},
            ConditionExpression="attribute_exists(jobId) AND #status = :pending AND inputKey = :key",
            UpdateExpression=("SET #status = :processing, processingStartedAt = :started, "
                              "attemptId = :attempt, updatedAt = :started"),
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={":pending": "PENDING", ":processing": "PROCESSING",
                                       ":key": key, ":started": started, ":attempt": attempt_id},
        )
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        # Another concurrent invocation claimed PENDING; re-check whether it already reached terminal state.
        latest = table.get_item(Key={"jobId": job_id}, ConsistentRead=True).get("Item") or {}
        if latest.get("status") == "READY":
            return {"result": "SKIPPED", "jobId": job_id, "reason": "JOB_ALREADY_READY"}
        if latest.get("status") == "PROCESSING":
            raise ExecutionFailureError(
                "PROCESSING_UNRESOLVED",
                f"Job {job_id} đã được claim ở lượt xử lý khác ({latest.get('attemptId')})",
                job_id=job_id,
            )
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
        return _failure_result(table, job_id, started, attempt_id, exc.code, str(exc))
    except Exception as exc:
        _try_fail(table, job_id, started, attempt_id, "PROCESSING_FAILED", "Không thể xử lý ảnh")
        raise ExecutionFailureError("PROCESSING_FAILED", "Không thể xử lý ảnh", job_id=job_id) from exc

    keys = {name: f"jobs/{job_id}/{name}.jpg" for name in ("thumbnail", "detail")}
    try:
        for name in ("thumbnail", "detail"):
            s3.put_object(Bucket=output_bucket, Key=keys[name], Body=variants[name].body,
                          ContentType="image/jpeg")
    except Exception as exc:
        _try_fail(table, job_id, started, attempt_id, "OUTPUT_WRITE_FAILED", "Không thể lưu đủ ảnh đầu ra")
        raise ExecutionFailureError("OUTPUT_WRITE_FAILED", "Không thể lưu đủ ảnh đầu ra", job_id=job_id) from exc

    outputs = {name: {"contentType": "image/jpeg", "width": variant.width,
                      "height": variant.height, "sizeBytes": variant.size_bytes}
               for name, variant in variants.items()}
    input_data = dict(item.get("input") or {})
    input_data.update({"contentType": validated.content_type, "sizeBytes": len(data),
                       "width": display_size[0], "height": display_size[1]})
    if not _transition(table, job_id, started, attempt_id, "READY", {
        ":input": input_data, ":outputs": outputs, ":keys": keys,
    }):
        return {"result": "SKIPPED", "jobId": job_id, "reason": "STATUS_CHANGED"}
    return {"result": "READY", "jobId": job_id, "attemptId": attempt_id, "outputKeys": keys}


def lambda_handler(event, context):
    import boto3

    input_bucket = os.environ["INPUT_BUCKET"]
    output_bucket = os.environ["OUTPUT_BUCKET"]
    table_name = os.environ["JOBS_TABLE"]
    session = boto3.Session()
    s3 = session.client("s3")
    table = session.resource("dynamodb").Table(table_name)
    results = []
    for record in event.get("Records", []):
        try:
            result = process_record(record, s3, table, input_bucket, output_bucket)
        except ExecutionFailureError as exc:
            print({"jobId": exc.job_id, "result": "EXECUTION_ERROR", "code": exc.code})
            raise
        results.append(result)
    for result in results:
        print({key: result[key] for key in ("jobId", "result", "code", "reason", "attemptId") if key in result})
    return {"results": results}
