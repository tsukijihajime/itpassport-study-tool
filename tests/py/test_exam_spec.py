import json
import unittest
from pathlib import Path

SPEC_PATH = Path(__file__).resolve().parents[2] / "data" / "exam_spec.json"


def load_spec():
    with SPEC_PATH.open(encoding="utf-8") as f:
        return json.load(f)


class ExamSpecTest(unittest.TestCase):
    def test_domain_counts_sum_to_total(self):
        spec = load_spec()
        self.assertEqual(sum(spec["domains"].values()), spec["totalQuestions"])

    def test_pool_target_is_three_times(self):
        spec = load_spec()
        self.assertEqual(spec["totalQuestions"] * spec["poolTargetMultiplier"], 300)
