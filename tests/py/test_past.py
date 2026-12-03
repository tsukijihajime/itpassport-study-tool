"""過去問（IPA 公開問題）の取り込み: スキーマ・ローダー・ビルド。見本データは一時ディレクトリにだけ作る。"""
import contextlib
import copy
import io
import json
import re
import shutil
import tempfile
import unittest
from pathlib import Path

from build import build as B
from build import loader
from build.schema import validate_questions, validate_reference

REPO = Path(__file__).resolve().parents[2]
EXAM = "2026r08"
LABEL = "令和8年度 公開問題"
FOOTER_PAST = "過去問題は、独立行政法人情報処理推進機構（IPA）が公表しているものを"


def pq(no, domain="strategy", exam=EXAM, status="reviewed", **kw):
    q = {"id": f"p{exam}-{no:03d}", "domain": domain, "category": "見本", "q": f"見本問題 {no}",
         "choices": ["あ", "い", "う", "え"], "answer": 1, "explanation": f"見本の解説 {no}",
         "wrong_notes": ["あは違う", "", "うは違う", "えは違う"], "terms": ["t001"], "difficulty": 2,
         "review_status": status, "created": "2026-12-01",
         "exam": exam, "exam_label": LABEL, "no": no,
         "source": f"出典：令和8年度 ITパスポート試験 公開問題 問{no}"}
    q.update(kw)
    return q


REF = {"exam": EXAM, "title": "出題資料（擬似言語・表計算ソフトの説明）",
       "sections": [{"heading": "擬似言語の記述形式", "html": "<p>a &lt; b かつ c &gt; d、A &amp; B</p>"
                     "<table><thead><tr><th colspan=\"2\">見出し</th></tr></thead>"
                     "<tbody><tr><td>x</td><td rowspan=\"2\">y</td></tr><tr><td>z</td></tr></tbody></table>"},
                    {"heading": "表計算ソフト", "html": "<ul><li><code>SUM</code></li></ul>"}]}


def write_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8", newline="\n")


def make_root(tmp, past=None, ref=None, spec=None):
    root = Path(tmp)
    shutil.copytree(REPO / "data", root / "data")
    shutil.copytree(REPO / "src", root / "src")
    # リポジトリ本体の data/past（実データ）は持ち込まず、見本だけで検査する
    shutil.rmtree(root / "data" / "past", ignore_errors=True)
    if past is not None:
        write_json(root / "data" / "past" / f"{EXAM}.json", past)
    if ref is not None:
        write_json(root / "data" / "past" / f"{EXAM}-reference.json", ref)
    if spec is not None:
        write_json(root / "data" / "exam_spec.json", spec)
    return root


def small_spec(n=3):
    return {"verified": True, "totalQuestions": n, "minutes": 10,
            "domains": {"strategy": 1, "management": 1, "technology": n - 2}, "poolTargetMultiplier": 1}


def page(root, name):
    return (root / name).read_text(encoding="utf-8")


def embedded(text):
    m = re.search(r'<script id="itp-data" type="application/json">(.*?)</script>', text, re.S)
    return json.loads(m.group(1))


class SchemaTest(unittest.TestCase):
    TERMS = {"t001"}

    def errs(self, q, own=()):
        return validate_questions(list(own) + [q], self.TERMS, past=[q])

    def test_正しい過去問は通る(self):
        self.assertEqual([], self.errs(pq(3)))
        self.assertEqual([], self.errs(pq(3, source_note="表を描き直しています", needs_reference=True)))

    def test_追加フィールドが無いとエラー(self):
        for f in ("exam", "exam_label", "no", "source"):
            q = pq(3)
            del q[f]
            self.assertTrue(any(f in e for e in self.errs(q)), f)

    def test_空文字や型違いはエラー(self):
        for f in ("exam", "exam_label", "source"):
            for bad in ("", "  ", 5, None):
                self.assertTrue(self.errs(pq(3, **{f: bad})), f"{f}={bad!r}")
        for bad in (0, -1, "3", 3.0, True, None):
            q = pq(3)
            q["no"] = bad
            self.assertTrue(self.errs(q), f"no={bad!r}")

    def test_idは_p回_3桁で_examとnoと整合する(self):
        for bad_id in ("q003", "p2026r08-3", "p2026r08-0003", "2026r08-003", "p2026r08_003"):
            self.assertTrue(self.errs(pq(3, id=bad_id)), bad_id)
        self.assertTrue(self.errs(pq(3, id="p2026r08-004")))
        self.assertTrue(self.errs(pq(3, id="p2025r01-003")))

    def test_source_noteとneeds_referenceの型(self):
        self.assertTrue(self.errs(pq(3, source_note=5)))
        self.assertTrue(self.errs(pq(3, needs_reference="yes")))
        self.assertTrue(self.errs(pq(3, needs_reference=1)))

    def test_自作問題と過去問をまたいだid重複はエラー(self):
        own = [pq(3)]
        past = [pq(3)]
        errs = validate_questions(own + past, self.TERMS, past=past)
        self.assertTrue(any("重複" in e for e in errs))

    def test_過去問のtermsも存在検査される(self):
        self.assertTrue(any("t999" in e for e in self.errs(pq(3, terms=["t999"]))))

    def test_既存フィールドの検証も過去問に効く(self):
        self.assertTrue(self.errs(pq(3, answer=9)))


class ReferenceSchemaTest(unittest.TestCase):
    def html(self, h):
        return validate_reference({"exam": EXAM, "title": "t", "sections": [{"heading": "h", "html": h}]})

    def test_見本は通り_lt_gt_ampの実体参照も通る(self):
        self.assertEqual([], validate_reference(REF))

    def test_構造エラー(self):
        self.assertTrue(validate_reference({"exam": "", "title": "t", "sections": [{"heading": "h", "html": "<p>a</p>"}]}))
        self.assertTrue(validate_reference({"exam": EXAM, "title": "", "sections": [{"heading": "h", "html": "<p>a</p>"}]}))
        self.assertTrue(validate_reference({"exam": EXAM, "title": "t", "sections": []}))
        self.assertTrue(validate_reference({"exam": EXAM, "title": "t", "sections": [{"heading": "", "html": "<p>a</p>"}]}))
        self.assertTrue(validate_reference({"exam": EXAM, "title": "t", "sections": [{"heading": "h"}]}))
        self.assertTrue(validate_reference([]))

    def test_許可外のタグ_属性は拒否(self):
        bad = ["<script>1</script>", "<style>p{}</style>", "<p onclick=\"x\">a</p>", "<a href=\"x\">a</a>",
               "<p style=\"x\">a</p>", "<p class=\"x\">a</p>", "<p id=\"x\">a</p>", "<img src=\"x\">",
               "<td colspan=\"x\">a</td>", "<p>a</p><!-- c -->", "<div>a</div>", "<p>a</p></p>", "<p>a"]
        for h in bad:
            self.assertTrue(self.html(h), h)

    def test_許可外の実体参照と数値参照は拒否(self):
        for h in ("<p>&#x3c;script</p>", "<p>&#60;</p>", "<p>&nbsp;</p>", "<p>&quot;</p>", "<p>a & b</p>",
                  "<p>&amp</p>", "<p>&LT;</p>"):
            self.assertTrue(self.html(h), h)

    def test_生の山括弧は本文に置けない(self):
        self.assertTrue(self.html("<p>a < b</p>"))

    def test_許可タグはすべて通る(self):
        ok = ("<p>a<br>b<strong>c</strong><em>d</em>x<sup>2</sup><sub>1</sub><code>e</code></p>"
              "<ol><li>1</li></ol><ul><li>2</li></ul>")
        self.assertEqual([], self.html(ok))


class LoaderPastTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.addCleanup(self.tmp.cleanup)

    def ids(self, **kw):
        return [q["id"] for q in loader.load_past(self.root, **kw)]

    def test_data_pastが無い_空でも空リスト(self):
        self.assertEqual([], self.ids())
        (self.root / "data" / "past").mkdir(parents=True)
        self.assertEqual([], self.ids())
        self.assertEqual([], loader.load_past_references(self.root))

    def test_reference_ファイルは問題として読まない(self):
        write_json(self.root / "data" / "past" / f"{EXAM}.json", [pq(1)])
        write_json(self.root / "data" / "past" / f"{EXAM}-reference.json", REF)
        self.assertEqual([f"p{EXAM}-001"], self.ids())
        refs = loader.load_past_references(self.root)
        self.assertEqual([EXAM], [r["exam"] for r in refs])

    def test_draftは既定で除外_フラグで含む(self):
        write_json(self.root / "data" / "past" / f"{EXAM}.json", [pq(1), pq(2, status="draft")])
        self.assertEqual([f"p{EXAM}-001"], self.ids())
        self.assertEqual([f"p{EXAM}-001", f"p{EXAM}-002"], self.ids(include_unreviewed=True))

    def test_回の降順_noの昇順(self):
        write_json(self.root / "data" / "past" / "2025r01.json", [pq(2, exam="2025r01"), pq(1, exam="2025r01")])
        write_json(self.root / "data" / "past" / f"{EXAM}.json", [pq(10), pq(2)])
        self.assertEqual(["p2026r08-002", "p2026r08-010", "p2025r01-001", "p2025r01-002"], self.ids())


class BuildPastTest(unittest.TestCase):
    def tmp(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        return d

    def build_fails(self, root):
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            rc = B.build_site(root)
        self.assertIn("エラー", err.getvalue())
        return rc

    def build(self, root, **kw):
        self.assertEqual(0, B.build_site(root, **kw))
        return root

    def test_含まれるとき_practice_reviewに過去問が入る(self):
        root = self.build(make_root(self.tmp(), [pq(1), pq(2, needs_reference=True)], REF))
        for name in ("practice.html", "review.html"):
            qs = embedded(page(root, name))["questions"]
            ids = {q["id"] for q in qs}
            self.assertLessEqual({f"p{EXAM}-001", f"p{EXAM}-002"}, ids)
            self.assertTrue(any(not q.get("exam") for q in qs), "自作問題も残る")
        practice = embedded(page(root, "practice.html"))
        by = {q["id"]: q for q in practice["questions"]}
        self.assertTrue(by[f"p{EXAM}-002"]["needs_reference"])
        self.assertIn('id="practice-origin"', page(root, "practice.html"))

    def test_含まれないとき_出題元の選択は出ない(self):
        root = self.build(make_root(self.tmp()))
        self.assertNotIn("practice-origin", page(root, "practice.html"))

    def test_過去問だけでもpracticeとreviewが生成される(self):
        root = make_root(self.tmp(), [pq(1)])
        for f in (root / "data" / "questions").glob("*.json"):
            f.write_text(f.read_text(encoding="utf-8").replace('"review_status": "reviewed"', '"review_status": "draft"'),
                         encoding="utf-8")
        self.build(root)
        self.assertTrue((root / "practice.html").exists())
        self.assertEqual([f"p{EXAM}-001"], [q["id"] for q in embedded(page(root, "practice.html"))["questions"]])

    def test_mockは自作のみのquestionsとpastを分けて持つ(self):
        past = [pq(1, "strategy"), pq(2, "management"), pq(3, "technology")]
        root = self.build(make_root(self.tmp(), past, spec=small_spec()))
        data = embedded(page(root, "mock.html"))
        self.assertTrue(all(not q.get("exam") for q in data["questions"]))
        self.assertEqual([f"p{EXAM}-00{i}" for i in (1, 2, 3)], [q["id"] for q in data["past"]])
        self.assertIn('id="mock-mode"', page(root, "mock.html"))
        self.assertIn("t001", {t["id"] for t in data["terms"]})

    def test_mockは過去問のある回が必要数を満たすだけでも生成される(self):
        past = [pq(1, "strategy"), pq(2, "management"), pq(3, "technology")]
        root = make_root(self.tmp(), past, spec=small_spec())
        for f in (root / "data" / "questions").glob("*.json"):
            f.write_text(f.read_text(encoding="utf-8").replace('"review_status": "reviewed"', '"review_status": "draft"'),
                         encoding="utf-8")
        self.build(root)
        data = embedded(page(root, "mock.html"))
        self.assertEqual([], data["questions"])
        self.assertEqual(3, len(data["past"]))

    def test_回が必要数に満たなければ過去問だけでmockは作らない(self):
        past = [pq(1, "strategy"), pq(2, "management")]
        root = make_root(self.tmp(), past, spec=small_spec())
        for f in (root / "data" / "questions").glob("*.json"):
            f.write_text(f.read_text(encoding="utf-8").replace('"review_status": "reviewed"', '"review_status": "draft"'),
                         encoding="utf-8")
        self.build(root)
        self.assertFalse((root / "mock.html").exists())

    def test_自作が足りるmockでも不完全な回はpastに入れない(self):
        root = self.build(make_root(self.tmp(), [pq(1)], spec=small_spec()))
        data = embedded(page(root, "mock.html"))
        self.assertNotIn("past", data)
        self.assertNotIn("mock-mode", page(root, "mock.html"))

    def test_reference_htmlは過去問と出題資料があるときだけ_ナビには出ない(self):
        root = self.build(make_root(self.tmp(), [pq(1)], REF))
        text = page(root, "reference.html")
        self.assertIn("擬似言語の記述形式", text)
        self.assertIn("a &lt; b かつ c &gt; d", text)
        self.assertIn("<table>", text)
        self.assertIn("出典：令和8年度 ITパスポート試験 公開問題 末尾の資料", text)
        for name in ("index.html", "practice.html", "reference.html"):
            nav = re.search(r"<nav\b.*?</nav>", page(root, name), re.S).group(0)
            self.assertNotIn("reference.html", nav)
        self.assertIn("assets/css/style.css", text)

    def test_出題資料だけで過去問が無ければreference_htmlは作らない(self):
        root = self.build(make_root(self.tmp(), None, REF))
        self.assertFalse((root / "reference.html").exists())
        root2 = self.build(make_root(self.tmp(), [pq(1, status="draft")], REF))
        self.assertFalse((root2 / "reference.html").exists())

    def test_過去問があっても出題資料が無ければreference_htmlは作らない(self):
        root = self.build(make_root(self.tmp(), [pq(1)]))
        self.assertFalse((root / "reference.html").exists())

    def test_data_pastを消して再ビルドするとreference_htmlも消える(self):
        root = self.build(make_root(self.tmp(), [pq(1)], REF))
        self.assertTrue((root / "reference.html").exists())
        shutil.rmtree(root / "data" / "past")
        self.build(root)
        self.assertFalse((root / "reference.html").exists())

    def test_不正な出題資料はビルド失敗(self):
        bad = copy.deepcopy(REF)
        bad["sections"][0]["html"] = "<script>alert(1)</script>"
        root = make_root(self.tmp(), [pq(1)], bad)
        self.assertEqual(1, self.build_fails(root))

    def test_不正な過去問はビルド失敗(self):
        root = make_root(self.tmp(), [pq(1, id="p2026r08-009")])
        self.assertEqual(1, self.build_fails(root))

    def test_indexの文言とフッター(self):
        root = self.build(make_root(self.tmp(), [pq(1)], REF))
        index = page(root, "index.html")
        self.assertIn(LABEL, index)
        self.assertIn("問題演習と模擬試験で解けます", index)
        self.assertNotIn("過去問題そのものは掲載していません", index)
        self.assertIn("https://www3.jitec.ipa.go.jp/JitesCbt/html/openinfo/questions.html", index)
        self.assertIn("https://www.ipa.go.jp/shiken/mondai-kaiotu/index.html", index)
        for p in root.glob("*.html"):
            text = p.read_text(encoding="utf-8")
            self.assertIn(FOOTER_PAST, text, p.name)
            self.assertLess(text.index("内容に誤りがある可能性があります。"), text.index(FOOTER_PAST))

    def test_含まれないとき過去問の痕跡が無く_data_pastが無い場合とバイト一致(self):
        base = self.build(make_root(self.tmp()))
        cases = {
            "空の data/past": lambda r: (r / "data" / "past").mkdir(),
            "draft のみ": lambda r: (write_json(r / "data" / "past" / f"{EXAM}.json", [pq(1, status="draft")]),
                                  write_json(r / "data" / "past" / f"{EXAM}-reference.json", REF)),
            "出題資料のみ": lambda r: write_json(r / "data" / "past" / f"{EXAM}-reference.json", REF),
        }
        for label, setup in cases.items():
            root = make_root(self.tmp())
            setup(root)
            self.build(root)
            self.assertFalse((root / "reference.html").exists(), label)
            for p in sorted(base.glob("*.html")):
                self.assertEqual(p.read_bytes(), (root / p.name).read_bytes(), f"{label}: {p.name}")
            self.assertEqual({p.name for p in base.glob("*.html")}, {p.name for p in root.glob("*.html")}, label)
        index = page(base, "index.html")
        self.assertIn("過去問題そのものは掲載していません", index)
        for p in base.glob("*.html"):
            text = p.read_text(encoding="utf-8")
            for w in (FOOTER_PAST, "reference.html", "practice-origin", "mock-mode", "公開問題"):
                self.assertNotIn(w, text, f"{p.name}: {w}")

    def test_previewでは_draftの過去問も含まれる(self):
        root = make_root(self.tmp(), [pq(1, status="draft")], REF)
        self.assertEqual(0, B.build_site(root, include_unreviewed=True))
        out = root / "_preview"
        self.assertTrue((out / "reference.html").exists())
        ids = {q["id"] for q in embedded(page(out, "practice.html"))["questions"]}
        self.assertIn(f"p{EXAM}-001", ids)


if __name__ == "__main__":
    unittest.main()
