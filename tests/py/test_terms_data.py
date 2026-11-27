"""コミット済み data/terms.json の形の回帰ガード（内容の正否は作者レビューで見る）。"""
import json
import unittest
from collections import Counter
from pathlib import Path

from build.schema import validate_terms

TERMS = Path(__file__).resolve().parents[2] / "data" / "terms.json"


class TermsDataTest(unittest.TestCase):
    def setUp(self):
        self.terms = json.loads(TERMS.read_text(encoding="utf-8"))

    def test_スキーマ検証を通る(self):
        self.assertEqual(validate_terms(self.terms), [])

    def test_30語で各分野10語(self):
        self.assertEqual(len(self.terms), 30)
        self.assertEqual(Counter(t["domain"] for t in self.terms),
                         {"strategy": 10, "management": 10, "technology": 10})

    def test_idは連番で名前は重複しない(self):
        self.assertEqual([t["id"] for t in self.terms], [f"t{i:03d}" for i in range(1, 31)])
        names = [t["name"] for t in self.terms]
        self.assertEqual(len(names), len(set(names)))

    def test_relatedは存在するidで自己参照なし(self):
        ids = {t["id"] for t in self.terms}
        for t in self.terms:
            self.assertTrue(1 <= len(t["related"]) <= 3, t["id"])
            self.assertNotIn(t["id"], t["related"])
            self.assertLessEqual(set(t["related"]), ids)

    def test_全語が暫定の重要度と文面を持つ(self):
        for t in self.terms:
            self.assertEqual(t["importance"], "◎", t["id"])
            for f in ("name", "category", "plain", "desc"):
                self.assertTrue(t[f].strip(), (t["id"], f))
            self.assertTrue(t["plain"].endswith("。"), t["id"])

    def test_全語がreview_statusを持ち現状はdraft(self):
        for t in self.terms:
            self.assertIn(t.get("review_status"), ("draft", "reviewed"), t["id"])
        self.assertEqual({t["review_status"] for t in self.terms}, {"draft"})

    def test_KPIの説明はKGIとの違いを述べる(self):
        kpi = next(t for t in self.terms if t["id"] == "t006")
        self.assertEqual(kpi["name"], "KPI")
        self.assertIn("KGI", kpi["desc"])
        self.assertIn("途中", kpi["desc"])
