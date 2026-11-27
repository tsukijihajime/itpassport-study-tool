import copy
import unittest

from build import schema
from tools import calc_checks


def good_term(i="t1", **kw):
    d = {"id": i, "name": "用語", "name_en": "term", "domain": "technology",
         "category": "基礎理論", "importance": "◎", "desc": "説明", "plain": "平易",
         "related": [], "review_status": "reviewed"}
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

    def test_figure_bypass_examples_rejected(self):
        bad = [
            '<svg></svg><iframe srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;">',
            '<svg><a href="java&#115;cript:alert(1)"><text>x</text></a></svg>',
            '<svg><a href="java	script:alert(1)"><text>x</text></a></svg>',
            '<svg><a><animate attributeName="href" to="javascript&colon;alert(1)"/></a></svg>',
            '<svg><object data="data:text/html,x"></object></svg>',
            '<svg><style>@import url(https://example.com/a.css)</style></svg>',
            '<svg><image href="https://example.com/a.png"/></svg>',
            '<svg><SCRIPT>x</SCRIPT></svg>',
            '<svg><rect ONCLICK="x()"/></svg>',
            '<svg>< script>x</script></svg>',
            '<svg></svg><div>',
            '<svg></svg>余分な文字',
            '<!DOCTYPE svg><svg></svg>',
            '<svg><!DOCTYPE x [<!ENTITY a "b">]></svg>',
            '<svg><?xml-stylesheet href="a"?></svg>',
            '<svg><rect fill="url(https://example.com/x)"/></svg>',
            '<svg><rect fill="data:x"/></svg>',
            '<svg xmlns="http://example.com/other"></svg>',
            '<svg><rect style="fill:red"/></svg>',
            '<svg><use href="#a"/></svg>',
            '<svg><rect',
        ]
        for f in bad:
            errs = schema.validate_questions([good_q("qB", figure=f, figure_alt="図")], self.ids)
            self.assertTrue(any("qB" in e and "figure" in e for e in errs), f)

    def test_figure_allowed_examples(self):
        ok = [
            "<svg viewBox='0 0 10 10' xmlns='http://www.w3.org/2000/svg'><g fill='none' stroke='currentColor'><path d='M0 0H5'/><rect x='1' y='1' width='3' height='3'/></g><text x='1' y='2'>A</text></svg>",
            '<svg><defs><marker id="m" orient="auto"><path d="M0 0L1 1"/></marker></defs><line x1="0" y1="0" x2="5" y2="5" marker-end="url(#m)"/></svg>',
        ]
        for f in ok:
            errs = schema.validate_questions([good_q(figure=f, figure_alt="図")], self.ids)
            self.assertEqual([], errs, f)

    def test_seed_figure_passes(self):
        import json
        from pathlib import Path
        qs = json.loads((Path(__file__).resolve().parents[2] / "data" / "questions" / "seed.json").read_text(encoding="utf-8"))
        figs = [q for q in qs if q.get("figure")]
        self.assertTrue(figs)
        for q in figs:
            self.assertEqual([], schema.validate_questions([dict(q, terms=[])], self.ids))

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

    def test_review_status_required(self):
        t = good_term()
        del t["review_status"]
        errs = schema.validate_terms([t])
        self.assertTrue(any("review_status" in e for e in errs), errs)

    def test_bad_review_status(self):
        for v in ("done", "", None, "Reviewed"):
            errs = schema.validate_terms([good_term(review_status=v)])
            self.assertTrue(any("review_status" in e and "t1" in e for e in errs), (v, errs))

    def test_aliases_optional_list_of_strings(self):
        self.assertEqual([], schema.validate_terms([good_term(aliases=["別名", "Alias"])]))
        self.assertEqual([], schema.validate_terms([good_term(aliases=[])]))
        for bad in ("別名", ["ok", ""], ["ok", 1], [None], {"a": 1}, ["  "]):
            errs = schema.validate_terms([good_term(aliases=bad)])
            self.assertTrue(any("aliases" in e and "t1" in e for e in errs), (bad, errs))

    def test_review_status_draft_ok(self):
        self.assertEqual([], schema.validate_terms([good_term(review_status="draft")]))


class TestDomains(unittest.TestCase):
    def test_domains(self):
        self.assertEqual(
            {"strategy": "ストラテジ系", "management": "マネジメント系", "technology": "テクノロジ系"},
            schema.DOMAINS)


if __name__ == "__main__":
    unittest.main()
