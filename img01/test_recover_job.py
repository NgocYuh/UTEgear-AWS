import json
import unittest
import uuid
from pathlib import Path

from lambda_handler import _transition, process_record
from recover_job import RecoveryError, extract_s3_event_from_sqs_record, recover_job
from test_lambda_handler import FakeS3, FakeTable, INPUT, OUTPUT, SAMPLES


class RecoverJobTest(unittest.TestCase):
    def setUp(self):
        self.job_id = str(uuid.uuid4())
        self.key = f"jobs/{self.job_id}/original"
        self.s3_event = {
            "Records": [{
                "eventName": "ObjectCreated:Put",
                "s3": {"bucket": {"name": INPUT}, "object": {"key": self.key}},
            }]
        }
        self.s3 = FakeS3(self.key, (SAMPLES / "landscape.jpg").read_bytes())

    def test_extract_request_payload_from_sqs_invocation_record(self):
        sqs_record = {
            "version": "1.0",
            "requestContext": {"condition": "RetriesExhausted"},
            "requestPayload": self.s3_event,
            "responseContext": {"statusCode": 200, "functionError": "Unhandled"},
        }
        extracted = extract_s3_event_from_sqs_record(json.dumps(sqs_record), self.job_id)
        self.assertEqual(self.s3_event, extracted)

        with self.assertRaises(RecoveryError):
            extract_s3_event_from_sqs_record({"Records": [{"eventSource": "aws:sqs", "body": "{}"}]})

    def test_recover_stalled_processing_then_replay_reaches_ready_without_error(self):
        old_attempt = str(uuid.uuid4())
        old_started = "2026-12-19T01:00:00Z"
        table = FakeTable({
            "jobId": self.job_id,
            "status": "FAILED",
            "inputKey": self.key,
            "attemptId": old_attempt,
            "processingStartedAt": old_started,
            "updatedAt": "2026-12-19T01:05:01Z",
            "error": {"code": "PROCESSING_TIMEOUT", "message": "Xử lý ảnh quá thời gian cho phép."},
            "input": {"contentType": "image/jpeg", "sizeBytes": 8884},
        }, self.s3)

        recovered = recover_job(table, self.job_id, "Timeout tạm thời, đã tăng kiểm tra", "minh", s3=self.s3, input_bucket=INPUT)
        self.assertEqual("PENDING", recovered["status"])
        self.assertEqual(1, recovered["recoveryCount"])
        self.assertEqual("PENDING", table.item["status"])
        self.assertNotIn("error", table.item)
        self.assertNotIn("attemptId", table.item)
        self.assertEqual(1, len(table.item["errorHistory"]))
        self.assertEqual("PROCESSING_TIMEOUT", table.item["errorHistory"][0]["previousError"]["code"])

        # Replay requestPayload after recovery.
        result = process_record(self.s3_event["Records"][0], self.s3, table, INPUT, OUTPUT)
        self.assertEqual("READY", result["result"])
        self.assertEqual("READY", table.item["status"])
        self.assertNotIn("error", table.item)
        self.assertNotEqual(old_attempt, table.item["attemptId"])

        # Delayed stale attempt with old attemptId is rejected even if job was still PROCESSING or READY.
        self.assertFalse(_transition(
            table, self.job_id, old_started, old_attempt, "READY",
            {":input": {}, ":outputs": {}, ":keys": table.item["outputKeys"]},
        ))

    def test_refuses_ready_and_permanent_input_errors(self):
        ready_table = FakeTable({"jobId": self.job_id, "status": "READY", "inputKey": self.key, "updatedAt": "2026-12-19T01:00:00Z"})
        with self.assertRaises(RecoveryError):
            recover_job(ready_table, self.job_id, "retry", "huy")

        invalid_table = FakeTable({
            "jobId": self.job_id, "status": "FAILED", "inputKey": self.key,
            "updatedAt": "2026-12-19T01:00:00Z", "error": {"code": "INVALID_IMAGE", "message": "Hỏng"},
        })
        with self.assertRaises(RecoveryError):
            recover_job(invalid_table, self.job_id, "retry", "huy")


if __name__ == "__main__":
    unittest.main()
