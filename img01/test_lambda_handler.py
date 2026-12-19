import json
import unittest
import uuid
import zlib
from io import BytesIO
from pathlib import Path

from lambda_handler import ExecutionFailureError, process_record


SAMPLES = Path(__file__).parent / "samples"
INPUT = "input-test"
OUTPUT = "output-test"


class ConditionalFailed(Exception):
    pass


class FakeTable:
    def __init__(self, item, s3=None):
        self.item = item
        self.s3 = s3
        self.timeout_before_ready = False
        self.meta = type("Meta", (), {"client": type("Client", (), {
            "exceptions": type("Exceptions", (), {"ConditionalCheckFailedException": ConditionalFailed})
        })()})()

    def get_item(self, **kwargs):
        return {"Item": json.loads(json.dumps(self.item))} if self.item else {}

    def update_item(self, **kwargs):
        values = kwargs["ExpressionAttributeValues"]
        cond = kwargs.get("ConditionExpression", "")

        if ":pending" in values and "updatedAt = :expectedUpdated" in cond:
            if (not self.item or self.item["status"] != values[":expectedStatus"]
                    or self.item.get("updatedAt") != values[":expectedUpdated"]):
                raise ConditionalFailed()
            self.item.update(
                status="PENDING",
                updatedAt=values[":now"],
                errorHistory=values[":history"],
                recoveryCount=values[":count"],
                lastRecoveryId=values[":recoveryId"],
            )
            for removed in ("processingStartedAt", "attemptId", "outputs", "outputKeys", "error"):
                self.item.pop(removed, None)
            return

        if ":pending" in values:
            if not self.item or self.item["status"] != "PENDING" or self.item["inputKey"] != values[":key"]:
                raise ConditionalFailed()
            self.item.update(
                status="PROCESSING",
                processingStartedAt=values[":started"],
                attemptId=values[":attempt"],
                updatedAt=values[":started"],
            )
            return

        if self.timeout_before_ready and values[":status"] == "READY":
            self.item["status"] = "FAILED"
            self.item["error"] = {"code": "PROCESSING_TIMEOUT", "message": "timeout"}
            raise ConditionalFailed()

        if (not self.item
                or self.item.get("status") != "PROCESSING"
                or self.item.get("processingStartedAt") != values[":started"]
                or self.item.get("attemptId") != values[":attempt"]):
            raise ConditionalFailed()

        if values[":status"] == "READY":
            assert all((OUTPUT, key) in self.s3.objects for key in values[":keys"].values())
            self.item.update(
                status="READY",
                updatedAt=values[":updated"],
                input=values[":input"],
                outputs=values[":outputs"],
                outputKeys=values[":keys"],
            )
            self.item.pop("error", None)
        else:
            self.item.update(status="FAILED", updatedAt=values[":updated"], error=values[":error"])


class FakeS3:
    def __init__(self, key, body, mime="image/jpeg"):
        self.objects = {(INPUT, key): body}
        self.mime = mime
        self.fail_on_get = False
        self.fail_on_put = None

    def get_object(self, Bucket, Key):
        if self.fail_on_get:
            raise OSError("simulated S3 read failure")
        return {"Body": BytesIO(self.objects[(Bucket, Key)]), "ContentType": self.mime}

    def put_object(self, Bucket, Key, Body, ContentType):
        if self.fail_on_put and Key.endswith(self.fail_on_put):
            raise OSError("simulated S3 failure")
        self.objects[(Bucket, Key)] = Body

    def head_object(self, Bucket, Key):
        if (Bucket, Key) not in self.objects:
            raise KeyError(Key)
        return {"ContentLength": len(self.objects[(Bucket, Key)])}


class LambdaFlowTest(unittest.TestCase):
    def setUp(self):
        self.job_id = str(uuid.uuid4())
        self.key = f"jobs/{self.job_id}/original"
        self.record = {"eventName": "ObjectCreated:Put", "s3": {
            "bucket": {"name": INPUT}, "object": {"key": self.key}}}
        self.s3 = FakeS3(self.key, (SAMPLES / "landscape.jpg").read_bytes())
        self.table = FakeTable({"jobId": self.job_id, "status": "PENDING", "inputKey": self.key,
                                "input": {"contentType": "image/jpeg", "sizeBytes": 8884}}, self.s3)

    def process(self):
        return process_record(self.record, self.s3, self.table, INPUT, OUTPUT)

    def test_two_outputs_exist_before_ready_and_duplicate_is_ignored(self):
        result = self.process()
        self.assertEqual("READY", result["result"])
        self.assertEqual("READY", self.table.item["status"])
        self.assertNotIn("error", self.table.item)
        self.assertEqual((320, 180), (self.table.item["outputs"]["thumbnail"]["width"],
                                      self.table.item["outputs"]["thumbnail"]["height"]))
        expected_keys = dict(self.table.item["outputKeys"])
        expected_outputs = dict(self.table.item["outputs"])

        duplicate = self.process()
        self.assertEqual("SKIPPED", duplicate["result"])
        self.assertEqual("JOB_ALREADY_READY", duplicate["reason"])
        self.assertEqual("READY", self.table.item["status"])
        self.assertEqual(expected_keys, self.table.item["outputKeys"])
        self.assertEqual(expected_outputs, self.table.item["outputs"])
        self.assertEqual(3, len(self.s3.objects))

    def test_broken_image_sets_failed_normally_and_duplicate_is_skipped(self):
        self.s3.objects[(INPUT, self.key)] = (SAMPLES / "broken.jpg").read_bytes()
        result = self.process()
        self.assertEqual("FAILED", result["result"])
        self.assertEqual("INVALID_IMAGE", result["code"])
        self.assertEqual("FAILED", self.table.item["status"])
        self.assertEqual("INVALID_IMAGE", self.table.item["error"]["code"])
        self.assertEqual(1, len(self.s3.objects))

        duplicate = self.process()
        self.assertEqual("SKIPPED", duplicate["result"])
        self.assertEqual("JOB_TERMINAL_INPUT_ERROR", duplicate["reason"])

    def test_apng_and_oversized_pixels_set_failed_with_contract_codes(self):
        self.s3.objects[(INPUT, self.key)] = (SAMPLES / "animated.png").read_bytes()
        self.s3.mime = "image/png"
        apng_result = self.process()
        self.assertEqual("UNSUPPORTED_FORMAT", apng_result["code"])
        self.assertEqual("FAILED", self.table.item["status"])
        self.assertEqual(1, len(self.s3.objects))

        png = bytearray((SAMPLES / "portrait.png").read_bytes())
        png[16:24] = (5001).to_bytes(4, "big") + (5000).to_bytes(4, "big")
        png[29:33] = zlib.crc32(png[12:29]).to_bytes(4, "big")
        big_job_id = str(uuid.uuid4())
        big_key = f"jobs/{big_job_id}/original"
        self.record["s3"]["object"]["key"] = big_key
        self.s3.objects[(INPUT, big_key)] = bytes(png)
        self.table = FakeTable({"jobId": big_job_id, "status": "PENDING", "inputKey": big_key,
                                "input": {"contentType": "image/png", "sizeBytes": len(png)}}, self.s3)
        pixel_result = self.process()
        self.assertEqual("IMAGE_TOO_LARGE", pixel_result["code"])
        self.assertEqual("FAILED", self.table.item["status"])
        self.assertNotIn("outputKeys", self.table.item)

    def test_execution_failures_raise_for_retry_and_sqs_destination(self):
        self.s3.fail_on_get = True
        with self.assertRaises(ExecutionFailureError) as get_err:
            self.process()
        self.assertEqual("PROCESSING_FAILED", get_err.exception.code)
        self.assertEqual("FAILED", self.table.item["status"])
        self.assertEqual("PROCESSING_FAILED", self.table.item["error"]["code"])

        # Async retry encountering execution FAILED must also raise instead of returning SKIPPED.
        with self.assertRaises(ExecutionFailureError) as retry_err:
            self.process()
        self.assertEqual("PROCESSING_FAILED", retry_err.exception.code)

    def test_second_output_failure_never_sets_ready_and_raises_execution_error(self):
        self.s3.fail_on_put = "detail.jpg"
        with self.assertRaises(ExecutionFailureError) as exc:
            self.process()
        self.assertEqual("OUTPUT_WRITE_FAILED", exc.exception.code)
        self.assertEqual("FAILED", self.table.item["status"])
        self.assertEqual("OUTPUT_WRITE_FAILED", self.table.item["error"]["code"])
        self.assertNotIn("outputKeys", self.table.item)

    def test_retry_on_stuck_processing_job_raises_instead_of_skipping(self):
        self.table.item.update(
            status="PROCESSING",
            processingStartedAt="2026-12-19T01:00:00Z",
            attemptId=str(uuid.uuid4()),
        )
        with self.assertRaises(ExecutionFailureError) as exc:
            self.process()
        self.assertEqual("PROCESSING_UNRESOLVED", exc.exception.code)
        self.assertEqual("PROCESSING", self.table.item["status"])

    def test_backend_timeout_wins_ready_race(self):
        self.table.timeout_before_ready = True
        self.assertEqual("STATUS_CHANGED", self.process()["reason"])
        self.assertEqual("FAILED", self.table.item["status"])
        self.assertNotIn("outputs", self.table.item)

    def test_stale_attempt_cannot_write_ready_after_recovery_claims_new_attempt(self):
        from lambda_handler import _transition

        self.table.item.update(
            status="PROCESSING",
            processingStartedAt="2026-12-19T01:00:00Z",
            attemptId="old-attempt-id",
            updatedAt="2026-12-19T01:00:00Z",
        )
        # Simulate recovery + new attempt claiming the job before the stale attempt finishes.
        self.table.item.update(
            status="PROCESSING",
            processingStartedAt="2026-12-19T01:06:00Z",
            attemptId="new-attempt-id",
        )
        self.s3.objects[(OUTPUT, f"jobs/{self.job_id}/thumbnail.jpg")] = b"t"
        self.s3.objects[(OUTPUT, f"jobs/{self.job_id}/detail.jpg")] = b"d"
        wrote = _transition(
            self.table,
            self.job_id,
            "2026-12-19T01:00:00Z",
            "old-attempt-id",
            "READY",
            {":input": {}, ":outputs": {}, ":keys": {
                "thumbnail": f"jobs/{self.job_id}/thumbnail.jpg",
                "detail": f"jobs/{self.job_id}/detail.jpg",
            }},
        )
        self.assertFalse(wrote)
        self.assertEqual("PROCESSING", self.table.item["status"])
        self.assertEqual("new-attempt-id", self.table.item["attemptId"])

    def test_missing_job_and_other_bucket_are_ignored(self):
        self.table.item = None
        self.assertEqual("JOB_NOT_PENDING", self.process()["reason"])
        self.record["s3"]["bucket"]["name"] = "other"
        self.assertEqual("UNEXPECTED_OBJECT", self.process()["reason"])
        sqs_envelope = {"eventSource": "aws:sqs", "body": "{}"}
        self.assertEqual("NOT_OBJECT_CREATED", process_record(sqs_envelope, self.s3, self.table, INPUT, OUTPUT)["reason"])

    def test_lambda_handler_propagates_execution_error_and_returns_on_input_error(self):
        import os
        import sys
        import types
        from unittest.mock import patch
        import lambda_handler as lh

        fake_boto3 = types.SimpleNamespace(
            Session=lambda: types.SimpleNamespace(
                client=lambda name: self.s3,
                resource=lambda name: types.SimpleNamespace(Table=lambda tbl: self.table),
            )
        )
        env = {"INPUT_BUCKET": INPUT, "OUTPUT_BUCKET": OUTPUT, "JOBS_TABLE": "jobs"}
        with patch.dict(os.environ, env), patch.dict(sys.modules, {"boto3": fake_boto3}):
            # Input error returns normally without triggering Lambda retry/SQS.
            self.s3.objects[(INPUT, self.key)] = (SAMPLES / "broken.jpg").read_bytes()
            resp = lh.lambda_handler({"Records": [self.record]}, None)
            self.assertEqual("FAILED", resp["results"][0]["result"])

            # Execution error propagates out of lambda_handler so AWS Lambda retries/routes to SQS.
            exec_job = str(uuid.uuid4())
            exec_key = f"jobs/{exec_job}/original"
            self.table = FakeTable({"jobId": exec_job, "status": "PENDING", "inputKey": exec_key}, self.s3)
            self.s3.fail_on_get = True
            with self.assertRaises(ExecutionFailureError):
                lh.lambda_handler({"Records": [{
                    "eventName": "ObjectCreated:Put",
                    "s3": {"bucket": {"name": INPUT}, "object": {"key": exec_key}},
                }]}, None)


if __name__ == "__main__":
    unittest.main()
