"""AWS-07 dev-only timeout injection; never use this handler on the website processor."""
import os
import time

import lambda_handler as implementation

original_make_variants = implementation.make_variants


def make_variants(image):
    # IMG-06 has already claimed PROCESSING before it invokes make_variants.
    if os.environ.get("AWS07_TIMEOUT") == "true":
        print("AWS07_TIMEOUT_AFTER_CLAIM", flush=True)
        time.sleep(20)
    return original_make_variants(image)


implementation.make_variants = make_variants


def lambda_handler(event, context):
    return implementation.lambda_handler(event, context)
