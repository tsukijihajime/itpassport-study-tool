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

    def test_verified_with_official_source(self):
        spec = load_spec()
        self.assertTrue(spec["verified"])
        self.assertIn("Ver.5.6", spec["source"])

    def test_scored_questions_match_official_breakdown(self):
        """IPA 試験要綱 Ver.5.6: 100 問のうち採点対象は 92 問（32 / 18 / 42）。"""
        scored = load_spec()["scored"]
        self.assertEqual(scored["officialQuestions"], 100)
        self.assertEqual(scored["total"], 92)
        self.assertEqual(scored["domains"], {"strategy": 32, "management": 18, "technology": 42})
        self.assertEqual(sum(scored["domains"].values()), scored["total"])

    def test_pass_criteria_match_official(self):
        pass_ = load_spec()["pass"]
        self.assertEqual(pass_, {"scale": 1000, "total": 600, "perDomain": 300})

    def test_domain_split_is_close_to_scored_ratio(self):
        """分野別 35/20/45 は公式の数字ではなく、採点対象の比（32/18/42）からの近似。各分野 ±1 問以内。"""
        spec = load_spec()
        self.assertTrue(spec["domainsNote"])
        for d, n in spec["domains"].items():
            exact = spec["totalQuestions"] * spec["scored"]["domains"][d] / spec["scored"]["total"]
            self.assertLessEqual(abs(n - exact), 1.0, d)

