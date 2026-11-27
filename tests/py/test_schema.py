import copy
import unittest

from build import schema
from tools import calc_checks


def good_term(i="t1", **kw):
    d = {"id": i, "name": "用語", "name_en": "term", "domain": "technology",
         "category": "基礎理論", "importance": "◎", "desc": "説明", "plain": "平易",
         "related": []}
    d.update(kw)
    return d


def good_q(i="q1", **kw):
    d = {"id": i, "domain": "technology", "category": "基礎理論", "q": "問題文",
         "choices": ["a", "b", "c", "d"], "answer": 1, "explanation": "解説",
         "wrong_notes": ["x", "", "y", "z"], "terms": ["t1"], "difficulty": 2,
         "review_status": "reviewed", "created": "2026-11-27"}
    d.update(kw)
    return d


class TestQuestions(unittest.TestCase):
    ids = {"t1"}

    def test_valid(self):
        self.assertEqual([], schema.validate_questions([good_q()], self.ids))

    def _bad(self, qs):
        self.assertGreaterEqual(len(schema.validate_questions(qs, self.ids)), 1)

    def test_answer_out_of_range(self):
        self._bad([good_q(answer=4)])

    def test_choices_len(self):
        self._bad([good_q(choices=["a", "b", "c"])])

    def test_bad_domain(self):
        self._bad([good_q(domain="x")])

    def test_duplicate_id(self):
        self._bad([good_q("q1"), good_q("q1")])

    def test_unknown_term(self):
        self._bad([good_q(terms=["nope"])])

    def test_bad_review_status(self):
        self._bad([good_q(review_status="done")])

    def test_wrong_note_at_answer(self):
        self._bad([good_q(wrong_notes=["x", "oops", "y", "z"])])

    def test_error_names_id_and_field(self):
        errs = schema.validate_questions([good_q("qZ", answer=9)], self.ids)
        self.assertTrue(any("qZ" in e and "answer" in e for e in errs))

    def test_calc_ok(self):
        q = good_q(calc_id="base_convert", choices=["5", "10", "15", "20"], answer=1,
                   calc_args={"text": "1010", "from": 2, "to": 10})
        self.assertEqual([], schema.validate_questions([q], self.ids))

    def test_calc_mismatch_is_error(self):
        q = good_q(calc_id="base_convert", choices=["5", "10", "15", "20"], answer=0,
                   wrong_notes=["", "x", "y", "z"],
                   calc_args={"text": "1010", "from": 2, "to": 10})
        errs = schema.validate_questions([q], self.ids)
        self.assertTrue(any("calc" in e for e in errs))

    def test_calc_unknown_id(self):
        self._bad([good_q(calc_id="zzz")])

    def test_figure_ok(self):
        q = good_q(figure='<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>', figure_alt="四角形の図")
        self.assertEqual([], schema.validate_questions([q], self.ids))

    def test_figure_must_start_with_svg(self):
        errs = schema.validate_questions([good_q("qF", figure="<div></div>", figure_alt="図")], self.ids)
        self.assertTrue(any("qF" in e and "figure" in e for e in errs))

    def test_figure_forbidden_content(self):
        bad = [
            '<svg><script>alert(1)</script></svg>',
            '<svg onload="x()"></svg>',
            '<svg><rect onclick = "x()"/></svg>',
            '<svg><a href="javascript:x()"></a></svg>',
            '<svg><foreignObject></foreignObject></svg>',
            '<svg><SCRIPT>x</SCRIPT></svg>',
        ]
        for f in bad:
            errs = schema.validate_questions([good_q(figure=f, figure_alt="図")], self.ids)
            self.assertTrue(any("figure" in e for e in errs), f)

    def test_figure_requires_alt(self):
        for alt in (None, "", "  ", 3):
            kw = {"figure": "<svg></svg>"}
            if alt is not None:
                kw["figure_alt"] = alt
            errs = schema.validate_questions([good_q(**kw)], self.ids)
            self.assertTrue(any("figure_alt" in e for e in errs), repr(alt))


class TestTerms(unittest.TestCase):
    def test_valid(self):
        self.assertEqual([], schema.validate_terms([good_term()]))

    def test_bad_importance(self):
        self.assertGreaterEqual(len(schema.validate_terms([good_term(importance="?")])), 1)

    def test_bad_related(self):
        self.assertGreaterEqual(len(schema.validate_terms([good_term(related=["nope"])])), 1)

    def test_duplicate_id(self):
        self.assertGreaterEqual(len(schema.validate_terms([good_term(), good_term()])), 1)


class TestDomains(unittest.TestCase):
    def test_domains(self):
        self.assertEqual(
            {"strategy": "ストラテジ系", "management": "マネジメント系", "technology": "テクノロジ系"},
            schema.DOMAINS)


if __name__ == "__main__":
    unittest.main()
