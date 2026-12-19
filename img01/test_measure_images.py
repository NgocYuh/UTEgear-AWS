import unittest

from measure_images import SAMPLE_PATHS, run_benchmark


class MeasureImagesTest(unittest.TestCase):
    def test_benchmark_measures_ten_samples_with_expected_formula(self):
        self.assertEqual(10, len(SAMPLE_PATHS))
        report = run_benchmark(SAMPLE_PATHS)
        self.assertEqual(10, report["sampleCount"])
        for row in report["samples"]:
            expected_pct = round(
                (row["sourceBytes"] - row["thumbnail"]["bytes"]) / row["sourceBytes"] * 100.0,
                2,
            )
            self.assertEqual(expected_pct, row["thumbnail"]["reductionPct"])
            self.assertLessEqual(max(row["thumbnail"]["width"], row["thumbnail"]["height"]), 320)
            self.assertLessEqual(max(row["detail"]["width"], row["detail"]["height"]), 1200)
            self.assertGreater(row["localProcessingMs"], 0.0)


if __name__ == "__main__":
    unittest.main()
