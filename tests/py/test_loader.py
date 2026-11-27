import json
import tempfile
import unittest
from pathlib import Path

from build import loader


def q(i, status):
    return {"id": i, "review_status": status}


class TestLoader(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        d = self.root / "data" / "questions"
        d.mkdir(parents=True)
        (d / "b.json").write_text(json.dumps([q("q3", "reviewed"), q("q1", "draft")]), encoding="utf-8")
        (d / "a.json").write_text(json.dumps([q("q2", "reviewed")]), encoding="utf-8")
        (self.root / "data" / "terms.json").write_text(
            json.dumps([{"id": "t2", "review_status": "reviewed"}, {"id": "t1", "review_status": "reviewed"},
                        {"id": "t3", "review_status": "draft"}]), encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def test_unreviewed_excluded_by_default(self):
        ids = [x["id"] for x in loader.load_questions(self.root)]
        self.assertNotIn("q1", ids)

    def test_unreviewed_included_when_flag(self):
        ids = [x["id"] for x in loader.load_questions(self.root, include_unreviewed=True)]
        self.assertIn("q1", ids)

    def test_questions_sorted_by_id(self):
        ids = [x["id"] for x in loader.load_questions(self.root, include_unreviewed=True)]
        self.assertEqual(["q1", "q2", "q3"], ids)

    def test_terms_loaded_sorted(self):
        self.assertEqual(["t1", "t2"], [t["id"] for t in loader.load_terms(self.root)])

    def test_unreviewed_terms_excluded_by_default(self):
        self.assertNotIn("t3", [t["id"] for t in loader.load_terms(self.root)])

    def test_unreviewed_terms_included_when_flag(self):
        self.assertEqual(["t1", "t2", "t3"],
                         [t["id"] for t in loader.load_terms(self.root, include_unreviewed=True)])


if __name__ == "__main__":
    unittest.main()
