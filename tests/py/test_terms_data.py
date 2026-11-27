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

    def test_200語で分野は70_40_90(self):
        self.assertEqual(len(self.terms), 200)
        self.assertEqual(Counter(t["domain"] for t in self.terms),
                         {"strategy": 70, "management": 40, "technology": 90})

    def test_idは連番で名前は重複しない(self):
        self.assertEqual([t["id"] for t in self.terms], [f"t{i:03d}" for i in range(1, 201)])
        names = [t["name"] for t in self.terms]
        self.assertEqual(len(names), len(set(names)))

    def test_名前_英語名_別名は用語どうしで衝突しない(self):
        import re
        owner = {}
        for t in self.terms:
            for label in [t["name"], t.get("name_en", "")] + t.get("aliases", []):
                if not label:
                    continue
                key = re.sub(r"[\s・\-ー]", "", label).lower()
                prev = owner.setdefault(key, t["id"])
                self.assertEqual(prev, t["id"], f"{label!r} が {prev} と {t['id']} で衝突")

    def test_relatedは存在するidで自己参照なし(self):
        ids = {t["id"] for t in self.terms}
        for t in self.terms:
            self.assertTrue(1 <= len(t["related"]) <= 3, t["id"])
            self.assertNotIn(t["id"], t["related"])
            self.assertLessEqual(set(t["related"]), ids)

    def test_全語が重要度と文面を持つ(self):
        for t in self.terms:
            self.assertIn(t["importance"], ("◎", "○", "△"), t["id"])
            for f in ("name", "category", "plain", "desc"):
                self.assertTrue(t[f].strip(), (t["id"], f))
            self.assertTrue(t["plain"].endswith("。"), t["id"])
            self.assertEqual(t["plain"].count("。"), 1, (t["id"], "plain は 1 文"))
        # 重要度が全て同じ（暫定の一律付与）になっていない
        self.assertGreater(len({t["importance"] for t in self.terms}), 1)

    def test_descは用語名を伏せても成り立つ書き出し(self):
        import re
        for t in self.terms:
            self.assertFalse(re.match(r"^.{0,30}の略で", t["desc"]), (t["id"], t["name"]))
            self.assertGreaterEqual(t["desc"].count("。"), 2, (t["id"], "desc は 2 文以上"))

    def test_全語がreview_statusを持つ(self):
        for t in self.terms:
            self.assertIn(t.get("review_status"), ("draft", "reviewed"), t["id"])

    def test_desc中の略称やフルスペルはaliasesに入っている(self):
        by_id = {t["id"]: t for t in self.terms}
        expected = {
            "t006": "重要業績評価指標", "t010": "法令遵守", "t012": "作業分解構成図",
            "t016": "サービスレベルアグリーメント", "t021": "中央処理装置",
            "t022": "メインメモリ", "t023": "オペレーティングシステム",
            "t019": "ウォータフォールモデル",
        }
        for tid, alias in expected.items():
            self.assertIn(alias, by_id[tid].get("aliases", []), tid)

    def test_KPIの説明はKGIとの違いを述べる(self):
        kpi = next(t for t in self.terms if t["id"] == "t006")
        self.assertEqual(kpi["name"], "KPI")
        self.assertIn("KGI", kpi["desc"])
        self.assertIn("途中", kpi["desc"])
