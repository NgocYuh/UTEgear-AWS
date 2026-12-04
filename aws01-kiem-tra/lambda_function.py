"""Temporary AWS-01 permissions check; creates one output object and test job."""

import uuid

import boto3

INPUT_BUCKET = "utegear-aws-input-huy-20261205"
OUTPUT_BUCKET = "utegear-aws-output-huy-20261205"
TABLE = "utegear-image-jobs"


def lambda_handler(event, context):
    test_id = str(uuid.uuid4())
    output_key = f"aws01-test/{test_id}.txt"
    job_id = f"aws01-test-{test_id}"
    s3 = boto3.client("s3")
    dynamodb = boto3.client("dynamodb")

    response = s3.get_object(Bucket=INPUT_BUCKET, Key="aws01-test.txt")
    content = response["Body"].read()
    s3.put_object(Bucket=OUTPUT_BUCKET, Key=output_key, Body=content)
    dynamodb.update_item(
        TableName=TABLE,
        Key={"jobId": {"S": job_id}},
        UpdateExpression="SET #status = :status",
        ExpressionAttributeNames={"#status": "status"},
        ExpressionAttributeValues={":status": {"S": "AWS01_TEST"}},
    )
    item = dynamodb.get_item(
        TableName=TABLE, Key={"jobId": {"S": job_id}}, ConsistentRead=True
    )
    return {
        "result": "OK",
        "output_key": output_key,
        "test_job_id": job_id,
        "status": item["Item"]["status"]["S"],
    }
