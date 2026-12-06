import unittest
import uuid
from io import BytesIO
from pathlib import Path

from lambda_handler import process_record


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
        return {"Item": self.item.copy()} if self.item else {}

    def update_item(self, **kwargs):
        values = kwargs["ExpressionAttributeValues"]
        if ":pending" in values:
            if not self.item or self.item["status"] != "PENDING" or self.item["inputKey"] != values[":key"]:
                raise ConditionalFailed()
            self.item.update(status="PROCESSING", processingStartedAt=values[":started"])
            return
        if self.timeout_before_ready and values[":status"] == "READY":
            self.item["status"] = "FAILED"
            raise ConditionalFailed()
        if self.item["status"] != "PROCESSING" or self.item["processingStartedAt"] != values[":started"]:
            raise ConditionalFailed()
        if values[":status"] == "READY":
            assert all((OUTPUT, key) in self.s3.objects for key in values[":keys"].values())
            self.item.update(status="READY", input=values[":input"], outputs=values[":outputs"],
                             outputKeys=values[":keys"])
        else:
            self.item.update(status="FAILED", error=values[":error"])


class FakeS3:
    def __init__(self, key, body, mime="image/jpeg"):
        self.objects = {(INPUT, key): body}
        self.mime = mime
        self.fail_on_put = None

    def get_object(self, Bucket, Key):
        return {"Body": BytesIO(self.objects[(Bucket, Key)]), "ContentType": self.mime}

    def put_object(self, Bucket, Key, Body, ContentType):
        if self.fail_on_put and Key.endswith(self.fail_on_put):
            raise OSError("simulated S3 failure")
        self.objects[(Bucket, Key)] = Body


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
        self.assertEqual((320, 180), (self.table.item["outputs"]["thumbnail"]["width"],
                                      self.table.item["outputs"]["thumbnail"]["height"]))
        self.assertEqual("SKIPPED", self.process()["result"])
        self.assertEqual(3, len(self.s3.objects))

    def test_broken_image_sets_failed_with_code(self):
        self.s3.objects[(INPUT, self.key)] = (SAMPLES / "broken.jpg").read_bytes()
        self.assertEqual("INVALID_IMAGE", self.process()["code"])
        self.assertEqual("FAILED", self.table.item["status"])
        self.assertEqual("INVALID_IMAGE", self.table.item["error"]["code"])
        self.assertEqual(1, len(self.s3.objects))

    def test_second_output_failure_never_sets_ready(self):
        self.s3.fail_on_put = "detail.jpg"
        self.assertEqual("OUTPUT_WRITE_FAILED", self.process()["code"])
        self.assertEqual("FAILED", self.table.item["status"])
        self.assertNotIn("outputKeys", self.table.item)

    def test_backend_timeout_wins_ready_race(self):
        self.table.timeout_before_ready = True
        self.assertEqual("STATUS_CHANGED", self.process()["reason"])
        self.assertEqual("FAILED", self.table.item["status"])
        self.assertNotIn("outputs", self.table.item)

    def test_missing_job_and_other_bucket_are_ignored(self):
        self.table.item = None
        self.assertEqual("JOB_NOT_PENDING", self.process()["reason"])
        self.record["s3"]["bucket"]["name"] = "other"
        self.assertEqual("UNEXPECTED_OBJECT", self.process()["reason"])


if __name__ == "__main__":
    unittest.main()
