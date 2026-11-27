import json
import unittest
from collections import Counter
from pathlib import Path

from build.schema import validate_questions

ROOT = Path(__file__).resolve().parent.parent.parent


class TestSeedQuestions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.qs = json.loads((ROOT / "data" / "questions" / "seed.json").read_text(encoding="utf-8"))
        terms = json.loads((ROOT / "data" / "terms.json").read_text(encoding="utf-8"))
        cls.term_ids = {t["id"] for t in terms}

    def test_valid(self):
        self.assertEqual([], validate_questions(self.qs, self.term_ids))

    def test_count_and_ids(self):
        self.assertEqual(30, len(self.qs))
        ids = [q["id"] for q in self.qs]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual([f"q{i:03d}" for i in range(1, 31)], ids)

    def test_domain_distribution(self):
        c = Counter(q["domain"] for q in self.qs)
        self.assertEqual({"strategy": 10, "management": 6, "technology": 14}, dict(c))

    def test_中分類と平易な言い換え(self):
        by_id = {q["id"]: q for q in self.qs}
        self.assertEqual(by_id["q019"]["category"], "システム構成要素")
        q014 = by_id["q014"]["q"] + by_id["q014"]["explanation"]
        self.assertRegex(q014, r"SLA（[^）]*取り決め[^）]*）")
        q027 = by_id["q027"]["explanation"]
        self.assertRegex(q027, r"復号（[^）]*元[^）]*戻す[^）]*）")

    def test_review_statusは有効な値(self):
        self.assertLessEqual({q["review_status"] for q in self.qs}, {"draft", "reviewed"})

    def test_calc_and_figure(self):
        self.assertGreaterEqual(sum(1 for q in self.qs if q.get("calc_id")), 6)
        self.assertGreaterEqual(sum(1 for q in self.qs if q.get("figure")), 1)

    def test_answer_positions_spread(self):
        c = Counter(q["answer"] for q in self.qs)
        for pos in range(4):
            self.assertLessEqual(c[pos], 10, f"正解位置 {pos} が偏っている: {dict(c)}")
            self.assertGreaterEqual(c[pos], 1)

    def test_no_duplicate_text(self):
        texts = [q["q"] for q in self.qs]
        self.assertEqual(len(texts), len(set(texts)))

    def test_choices_unique_within_question(self):
        for q in self.qs:
            self.assertEqual(4, len(set(q["choices"])), q["id"])


if __name__ == "__main__":
    unittest.main()
