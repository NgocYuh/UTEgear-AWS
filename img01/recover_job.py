"""IMG-06: Controlled dev recovery helper for stalled PROCESSING or execution-FAILED jobs."""

from __future__ import annotations

import argparse
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote_plus

from lambda_handler import INPUT_ERROR_CODES, _job_from_key


class RecoveryError(ValueError):
    """Raised when a job is ineligible for recovery or the SQS payload is invalid."""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _validate_uuid4(job_id: str) -> str:
    try:
        parsed = uuid.UUID(job_id)
    except ValueError as exc:
        raise RecoveryError(f"jobId không hợp lệ: {job_id}") from exc
    if parsed.version != 4 or str(parsed) != job_id:
        raise RecoveryError(f"jobId phải là UUID v4 chữ thường: {job_id}")
    return job_id


def extract_s3_event_from_sqs_record(sqs_record: str | dict, expected_job_id: str | None = None) -> dict:
    """Extract original S3 requestPayload from a Lambda On-failure SQS invocation record.

    Never pass the outer SQS envelope directly to lambda_handler.
    """
    data = json.loads(sqs_record) if isinstance(sqs_record, str) else sqs_record
    if not isinstance(data, dict):
        raise RecoveryError("Bản ghi SQS phải là JSON object.")

    # Handle SQS receive-message wrapper if operator pastes the Message object containing Body.
    if "Body" in data and "requestPayload" not in data:
        body = data["Body"]
        data = json.loads(body) if isinstance(body, str) else body

    if not isinstance(data, dict) or "requestPayload" not in data:
        raise RecoveryError("Thiếu requestPayload trong bản ghi SQS On-failure; không gửi envelope SQS thô vào Lambda.")

    payload = data["requestPayload"]
    records = payload.get("Records") if isinstance(payload, dict) else None
    if not isinstance(records, list) or not records:
        raise RecoveryError("requestPayload không chứa Records sự kiện S3.")

    first = records[0]
    if not isinstance(first, dict) or not first.get("eventName", "").startswith("ObjectCreated:"):
        raise RecoveryError("requestPayload không phải sự kiện S3 ObjectCreated.")

    key = unquote_plus(first.get("s3", {}).get("object", {}).get("key", ""))
    job_id = _job_from_key(key)
    if job_id is None:
        raise RecoveryError(f"Object key trong requestPayload không khớp jobs/{{jobId}}/original: {key}")
    if expected_job_id is not None and job_id != expected_job_id:
        raise RecoveryError(f"jobId trong requestPayload ({job_id}) không khớp ({expected_job_id}).")
    return payload


def recover_job(
    table,
    job_id: str,
    reason: str,
    operator: str,
    s3=None,
    input_bucket: str | None = None,
) -> dict:
    """Conditionally reset a dev job stuck in PROCESSING or execution-FAILED back to PENDING.

    Never reopens READY jobs, never reopens permanent input-error jobs (e.g. INVALID_IMAGE),
    and never overwrites the original S3 input object or PostgreSQL applied image.
    """
    _validate_uuid4(job_id)
    if not reason or not reason.strip():
        raise RecoveryError("Phải ghi rõ lý do phục hồi.")
    if not operator or not operator.strip():
        raise RecoveryError("Phải ghi rõ người thực hiện thao tác dev.")

    item = table.get_item(Key={"jobId": job_id}, ConsistentRead=True).get("Item")
    if not item:
        raise RecoveryError(f"Không tìm thấy job {job_id} trong DynamoDB.")

    status = item.get("status")
    if status == "READY":
        raise RecoveryError(f"Không được mở lại job đã READY ({job_id}).")
    if status == "PENDING":
        raise RecoveryError(f"Job {job_id} đang ở trạng thái PENDING.")
    if status not in ("PROCESSING", "FAILED"):
        raise RecoveryError(f"Trạng thái job không hỗ trợ phục hồi: {status}")

    current_error = item.get("error")
    if status == "FAILED":
        code = (current_error or {}).get("code")
        if code in INPUT_ERROR_CODES:
            raise RecoveryError(f"Job {job_id} lỗi dữ liệu ảnh ({code}); cần tải ảnh mới thay vì chạy lại.")

    input_key = item.get("inputKey")
    if not input_key or _job_from_key(input_key) != job_id:
        raise RecoveryError(f"inputKey không hợp lệ cho job {job_id}: {input_key}")

    if s3 is not None:
        if not input_bucket:
            raise RecoveryError("Cần tên bucket input khi kiểm tra S3.")
        try:
            s3.head_object(Bucket=input_bucket, Key=input_key)
        except Exception as exc:
            raise RecoveryError(f"Không tìm thấy ảnh gốc {input_key} trong bucket {input_bucket}.") from exc

    now = _now()
    recovery_id = str(uuid.uuid4())
    history = list(item.get("errorHistory") or [])
    history.append({
        "at": now,
        "operator": operator.strip(),
        "reason": reason.strip(),
        "previousStatus": status,
        "previousAttemptId": item.get("attemptId"),
        "previousStartedAt": item.get("processingStartedAt"),
        "previousError": current_error,
        "recoveryId": recovery_id,
    })
    recovery_count = int(item.get("recoveryCount") or 0) + 1

    try:
        table.update_item(
            Key={"jobId": job_id},
            ConditionExpression="attribute_exists(jobId) AND #status = :expectedStatus AND updatedAt = :expectedUpdated",
            UpdateExpression=(
                "SET #status = :pending, updatedAt = :now, errorHistory = :history, "
                "recoveryCount = :count, lastRecoveryId = :recoveryId "
                "REMOVE processingStartedAt, attemptId, outputs, outputKeys, #error"
            ),
            ExpressionAttributeNames={"#status": "status", "#error": "error"},
            ExpressionAttributeValues={
                ":expectedStatus": status,
                ":expectedUpdated": item.get("updatedAt"),
                ":pending": "PENDING",
                ":now": now,
                ":history": history,
                ":count": recovery_count,
                ":recoveryId": recovery_id,
            },
        )
    except table.meta.client.exceptions.ConditionalCheckFailedException as exc:
        raise RecoveryError(f"Trạng thái job {job_id} đã thay đổi trong lúc phục hồi; hãy đọc lại.") from exc

    return {
        "jobId": job_id,
        "status": "PENDING",
        "previousStatus": status,
        "recoveryId": recovery_id,
        "recoveryCount": recovery_count,
        "inputKey": input_key,
    }


def main():
    parser = argparse.ArgumentParser(description="Phục hồi có điều kiện job AWS dev và trích requestPayload từ SQS.")
    parser.add_argument("--table", required=True, help="Tên bảng DynamoDB image jobs")
    parser.add_argument("--job-id", required=True, help="UUID v4 của job cần phục hồi")
    parser.add_argument("--reason", required=True, help="Lý do mở lại job sau khi đã sửa nguyên nhân")
    parser.add_argument("--operator", required=True, help="Tên người thực hiện thao tác dev")
    parser.add_argument("--input-bucket", help="Bucket S3 input để xác minh ảnh gốc còn tồn tại")
    parser.add_argument("--sqs-record-file", type=Path, help="File JSON chứa bản ghi SQS On-failure")
    parser.add_argument("--payload-out", type=Path, help="Đường dẫn xuất requestPayload S3 để invoke lại")
    args = parser.parse_args()

    payload = None
    if args.sqs_record_file:
        payload = extract_s3_event_from_sqs_record(args.sqs_record_file.read_text(encoding="utf-8"), args.job_id)

    import boto3
    session = boto3.Session()
    table = session.resource("dynamodb").Table(args.table)
    s3 = session.client("s3") if args.input_bucket else None
    result = recover_job(table, args.job_id, args.reason, args.operator, s3=s3, input_bucket=args.input_bucket)
    if payload is not None and args.payload_out is not None:
        args.payload_out.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        result["payloadOut"] = str(args.payload_out)
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
