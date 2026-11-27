import io
import json
import shutil
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

from build import build as B

REPO = Path(__file__).resolve().parents[2]


def make_term(i, status="reviewed", **kw):
    t = {"id": f"t{i:03d}", "name": f"用語{i}", "name_en": f"Term{i}", "domain": "technology",
         "category": "c", "importance": "◎", "desc": f"説明文{i}", "plain": "p", "related": [],
         "review_status": status}
    t.update(kw)
    return t


def make_root(tmp, terms=None):
    root = Path(tmp)
    (root / "data" / "questions").mkdir(parents=True)
    (root / "src" / "css").mkdir(parents=True)
    (root / "src" / "templates").mkdir(parents=True)
    for name in ("base.html", "index.html", "primer.html", "glossary.html", "quiz.html", "practice.html", "mock.html", "review.html"):
        shutil.copy(REPO / "src" / "templates" / name, root / "src" / "templates" / name)
    shutil.copy(REPO / "src" / "css" / "style.css", root / "src" / "css" / "style.css")
    (root / "data" / "primer").mkdir(parents=True)
    (root / "data" / "primer" / "ch1_x.html").write_text(
        '<section><h2 id="ch1">第1章 ダミー</h2></section>', encoding="utf-8")
    if terms is not None:
        (root / "data" / "terms.json").write_text(
            json.dumps(terms, ensure_ascii=False), encoding="utf-8")
    return root


class BuildSiteTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def test_データなしでもindexを生成する(self):
        root = make_root(self.tmp)
        self.assertEqual(B.build_site(root), 0)
        html = (root / "index.html").read_text(encoding="utf-8")
        self.assertIn("<title>", html)
        self.assertIn('<html lang="ja">', html)
        self.assertIn('name="viewport"', html)
        for w in ("非公式", "IPA", "Ver.6.5"):
            self.assertIn(w, html)
        self.assertIn('id="progress-summary"', html)
        self.assertIn('href="assets/css/style.css"', html)
        self.assertTrue((root / "assets" / "css" / "style.css").exists())

    def test_共通スクリプトとバナーを読み込みhomeはindexのみ(self):
        root = make_root(self.tmp)
        self.assertEqual(B.build_site(root), 0)
        html = (root / "index.html").read_text(encoding="utf-8")
        self.assertIn('id="storage-warning"', html)
        for js in ("storage.js", "progress.js", "common.js", "home.js"):
            self.assertIn(f'src="assets/js/{js}"', html)
        self.assertLess(html.index("storage.js"), html.index("home.js"))

    def test_jsをコピーする(self):
        root = make_root(self.tmp)
        (root / "src" / "js").mkdir()
        (root / "src" / "js" / "a.js").write_text("//a", encoding="utf-8")
        self.assertEqual(B.build_site(root), 0)
        self.assertTrue((root / "assets" / "js" / "a.js").exists())

    def test_不正データは1を返しファイルを書かない(self):
        root = make_root(self.tmp, terms=[{"id": "bad"}])
        err = io.StringIO()
        with redirect_stderr(err):
            self.assertEqual(B.build_site(root), 1)
        self.assertFalse((root / "index.html").exists())
        self.assertFalse((root / "assets").exists())
        self.assertTrue(err.getvalue())

    def test_navは生成されたページのみ(self):
        root = make_root(self.tmp)
        B.build_site(root)
        html = (root / "index.html").read_text(encoding="utf-8")
        self.assertIn("トップ", html)
        self.assertNotIn("用語集", html.split("<main")[0])

    def test_用語があれば用語集ページを生成しnavに出す(self):
        term = {"id": "t001", "name": "CPU", "name_en": "CPU", "domain": "technology",
                "category": "c", "importance": "◎", "desc": "d", "plain": "p", "related": [],
                "review_status": "reviewed"}
        root = make_root(self.tmp, terms=[term])
        self.assertEqual(B.build_site(root), 0)
        page = (root / "glossary.html").read_text(encoding="utf-8")
        self.assertIn('id="itp-data"', page)
        self.assertIn('src="assets/js/glossary.js"', page)
        nav = (root / "index.html").read_text(encoding="utf-8").split("<main")[0]
        self.assertIn("用語集", nav)

    def test_用語が4語以上あれば用語クイズを生成しnavに用語集の後で出す(self):
        root = make_root(self.tmp, terms=[make_term(i) for i in range(1, 5)])
        self.assertEqual(B.build_site(root), 0)
        page = (root / "quiz.html").read_text(encoding="utf-8")
        self.assertIn('id="itp-data"', page)
        self.assertLess(page.index("assets/js/quizcore.js"), page.index("assets/js/termquiz.js"))
        nav = (root / "index.html").read_text(encoding="utf-8").split("<main")[0]
        self.assertIn("用語クイズ", nav)
        self.assertLess(nav.index("用語集"), nav.index("用語クイズ"))

    def test_問題が0件なら問題演習も復習も生成せずnavに出さずカードは準備中(self):
        root = make_root(self.tmp)
        self.assertEqual(B.build_site(root), 0)
        self.assertFalse((root / "practice.html").exists())
        self.assertFalse((root / "review.html").exists())
        index = (root / "index.html").read_text(encoding="utf-8")
        nav = index.split("<main")[0]
        self.assertNotIn("問題演習", nav)
        self.assertNotIn("復習", nav)
        self.assertNotIn('href="practice.html"', index)
        self.assertIn('<h2>演習 <span class="soon">準備中</span></h2>', index)

    def test_生成済みの問題演習と復習は問題が0件になると削除される(self):
        q = {"id": "q1", "domain": "technology", "category": "c", "q": "問題文",
             "choices": ["a", "b", "c", "d"], "answer": 1, "explanation": "e",
             "wrong_notes": ["x", "", "y", "z"], "terms": [], "difficulty": 1,
             "review_status": "reviewed", "created": "2026-11-27"}
        root = make_root(self.tmp)
        path = root / "data" / "questions" / "s.json"
        path.write_text(json.dumps([q], ensure_ascii=False), encoding="utf-8")
        self.assertEqual(B.build_site(root), 0)
        self.assertTrue((root / "practice.html").exists())
        self.assertTrue((root / "review.html").exists())
        self.assertIn('<a href="practice.html">', (root / "index.html").read_text(encoding="utf-8"))
        q["review_status"] = "draft"
        path.write_text(json.dumps([q], ensure_ascii=False), encoding="utf-8")
        self.assertEqual(B.build_site(root), 0)
        self.assertFalse((root / "practice.html").exists())
        self.assertFalse((root / "review.html").exists())

    def test_入門カードの説明は入門講座の内容に合う(self):
        root = make_root(self.tmp)
        self.assertEqual(B.build_site(root), 0)
        index = (root / "index.html").read_text(encoding="utf-8")
        self.assertIn("ITの計算の基礎（進数・論理演算・割合・単位）を、ゼロから学びます。", index)
        self.assertNotIn("3分野を確認します", index)

    def test_問題があれば演習UIと問題と関連用語名を埋め込む(self):
        term = {"id": "t001", "name": "CPU", "name_en": "CPU", "domain": "technology",
                "category": "c", "importance": "◎", "desc": "d", "plain": "p", "related": [],
                "review_status": "reviewed"}
        other = dict(term, id="t002", name="使われない用語")
        q = {"id": "q1", "domain": "technology", "category": "c", "q": "問題文",
             "choices": ["a", "b", "c", "d"], "answer": 1, "explanation": "e",
             "wrong_notes": ["x", "", "y", "z"], "terms": ["t001"], "difficulty": 1,
             "review_status": "draft", "created": "2026-11-27"}
        root = make_root(self.tmp, terms=[term, other])
        (root / "data" / "questions" / "s.json").write_text(json.dumps([q], ensure_ascii=False), encoding="utf-8")
        self.assertEqual(B.build_site(root), 0)  # draft は公開ビルドで除外
        self.assertFalse((root / "practice.html").exists())
        self.assertEqual(B.build_site(root, include_unreviewed=True), 0)
        page = (root / "_preview" / "practice.html").read_text(encoding="utf-8")
        self.assertIn('id="practice-app"', page)
        self.assertIn("assets/js/practice.js", page)
        self.assertLess(page.index("assets/js/qview.js"), page.index("assets/js/practice.js"))
        self.assertIn("問題文", page)
        self.assertIn("CPU", page)
        self.assertNotIn("使われない用語", page)
        nav = (root / "_preview" / "index.html").read_text(encoding="utf-8").split("<main")[0]
        self.assertLess(nav.index("用語集"), nav.index("問題演習"))

    def test_復習ページは問題があればqviewからreviewの順に読み込む(self):
        q = {"id": "q1", "domain": "technology", "category": "c", "q": "問題文",
             "choices": ["a", "b", "c", "d"], "answer": 1, "explanation": "e",
             "wrong_notes": ["x", "", "y", "z"], "terms": [], "difficulty": 1,
             "review_status": "draft", "created": "2026-11-27"}
        root = make_root(self.tmp)
        (root / "data" / "questions" / "s.json").write_text(json.dumps([q], ensure_ascii=False), encoding="utf-8")
        self.assertEqual(B.build_site(root, include_unreviewed=True), 0)
        page = (root / "_preview" / "review.html").read_text(encoding="utf-8")
        self.assertIn('id="review-app"', page)
        self.assertIn('id="itp-data"', page)
        self.assertLess(page.index("assets/js/qview.js"), page.index("assets/js/review.js"))
        nav = (root / "_preview" / "index.html").read_text(encoding="utf-8").split("<main")[0]
        self.assertLess(nav.index("問題演習"), nav.index("復習"))
        self.assertEqual(B.build_site(root), 0)  # 公開ビルドでは draft の問題しかないので生成しない
        self.assertFalse((root / "review.html").exists())

    def test_プレビューは_previewに出力しルートの公開物を上書きしない(self):
        root = make_root(self.tmp)
        self.assertEqual(B.build_site(root), 0)
        published = (root / "index.html").read_bytes()
        (root / "index.html").write_bytes(published + b"<!-- marker -->")
        self.assertEqual(B.build_site(root, include_unreviewed=True), 0)
        self.assertEqual((root / "index.html").read_bytes(), published + b"<!-- marker -->")
        self.assertTrue((root / "_preview" / "index.html").is_file())
        self.assertTrue((root / "_preview" / "assets" / "css" / "style.css").is_file())
        self.assertFalse((root / "_preview" / "_preview").exists())

    def test_公開ビルドは_previewに触れない(self):
        root = make_root(self.tmp)
        self.assertEqual(B.build_site(root, include_unreviewed=True), 0)
        keep = root / "_preview" / "keep.html"
        keep.write_text("x", encoding="utf-8")
        self.assertEqual(B.build_site(root), 0)
        self.assertTrue(keep.exists())
        self.assertTrue((root / "_preview" / "index.html").exists())

    def test_古い出力の削除は出力先ごとに行う(self):
        root = make_root(self.tmp)
        js = root / "src" / "js"
        js.mkdir()
        (js / "a.js").write_text("//a", encoding="utf-8")
        (js / "b.js").write_text("//b", encoding="utf-8")
        self.assertEqual(B.build_site(root), 0)
        self.assertEqual(B.build_site(root, include_unreviewed=True), 0)
        (js / "b.js").unlink()
        self.assertEqual(B.build_site(root, include_unreviewed=True), 0)
        self.assertFalse((root / "_preview" / "assets" / "js" / "b.js").exists())
        self.assertTrue((root / "assets" / "js" / "b.js").exists())

    def test_out_dirを指定すればそこへ出力する(self):
        root = make_root(self.tmp)
        out = root / "elsewhere"
        self.assertEqual(B.build_site(root, include_unreviewed=True, out_dir=out), 0)
        self.assertTrue((out / "index.html").is_file())
        self.assertTrue((out / "assets" / "css" / "style.css").is_file())
        self.assertFalse((root / "_preview").exists())
        self.assertFalse((root / "index.html").exists())

    def test_mainはプレビュー後に開く場所を表示する(self):
        root = make_root(self.tmp)
        out = io.StringIO()
        with redirect_stdout(out):
            self.assertEqual(B.main(["--include-unreviewed"], root=root), 0)
        self.assertIn("プレビュー: _preview/index.html を開いてください", out.getvalue())
        self.assertTrue((root / "_preview" / "index.html").is_file())
        out = io.StringIO()
        with redirect_stdout(out):
            self.assertEqual(B.main([], root=root), 0)
        self.assertNotIn("プレビュー", out.getvalue())

    def test_用語が3語以下なら用語クイズは生成せず用語集は生成する(self):
        root = make_root(self.tmp, terms=[make_term(i) for i in range(1, 4)])
        self.assertEqual(B.build_site(root), 0)
        self.assertTrue((root / "glossary.html").exists())
        self.assertFalse((root / "quiz.html").exists())
        nav = (root / "index.html").read_text(encoding="utf-8").split("<main")[0]
        self.assertNotIn("用語クイズ", nav)

    def test_draftの用語は公開ビルドに出ずプレビューには出る(self):
        terms = [make_term(1), make_term(2, "draft"), make_term(3, "draft"), make_term(4, "draft")]
        root = make_root(self.tmp, terms=terms)
        self.assertEqual(B.build_site(root), 0)
        page = (root / "glossary.html").read_text(encoding="utf-8")
        self.assertIn("説明文1", page)
        for i in (2, 3, 4):
            self.assertNotIn(f"説明文{i}", page)
        self.assertFalse((root / "quiz.html").exists())  # reviewed は 1 語だけ
        self.assertEqual(B.build_site(root, include_unreviewed=True), 0)
        preview = root / "_preview"
        for i in (1, 2, 3, 4):
            self.assertIn(f"説明文{i}", (preview / "glossary.html").read_text(encoding="utf-8"))
        self.assertTrue((preview / "quiz.html").exists())

    def test_用語が全てdraftなら用語集も用語クイズも生成しない(self):
        root = make_root(self.tmp, terms=[make_term(i, "draft") for i in range(1, 5)])
        self.assertEqual(B.build_site(root), 0)
        self.assertFalse((root / "glossary.html").exists())
        self.assertFalse((root / "quiz.html").exists())

    def test_用語のreview_statusが不正ならビルド失敗(self):
        root = make_root(self.tmp, terms=[make_term(1, "done")])
        err = io.StringIO()
        with redirect_stderr(err):
            self.assertEqual(B.build_site(root), 1)
        self.assertIn("review_status", err.getvalue())

    def test_問題が公開されない用語を指しても失敗せずリンク用データに入れない(self):
        terms = [make_term(1), make_term(2, "draft", related=["t001"]),
                 make_term(3, related=["t002"])]
        q = {"id": "q1", "domain": "technology", "category": "c", "q": "問題文",
             "choices": ["a", "b", "c", "d"], "answer": 1, "explanation": "e",
             "wrong_notes": ["x", "", "y", "z"], "terms": ["t001", "t002"], "difficulty": 1,
             "review_status": "reviewed", "created": "2026-11-27"}
        root = make_root(self.tmp, terms=terms)
        (root / "data" / "questions" / "s.json").write_text(json.dumps([q], ensure_ascii=False), encoding="utf-8")
        self.assertEqual(B.build_site(root), 0)
        for page in ("practice.html", "review.html"):
            text = (root / page).read_text(encoding="utf-8")
            data = json.loads(text.split('<script id="itp-data" type="application/json">')[1].split("</script>")[0])
            self.assertEqual([t["id"] for t in data["terms"]], ["t001"], page)
        self.assertNotIn("用語2", (root / "glossary.html").read_text(encoding="utf-8"))

    def test_問題の関連用語が全用語に無ければ検証エラー(self):
        q = {"id": "q1", "domain": "technology", "category": "c", "q": "問題文",
             "choices": ["a", "b", "c", "d"], "answer": 1, "explanation": "e",
             "wrong_notes": ["x", "", "y", "z"], "terms": ["t999"], "difficulty": 1,
             "review_status": "reviewed", "created": "2026-11-27"}
        root = make_root(self.tmp, terms=[make_term(1)])
        (root / "data" / "questions" / "s.json").write_text(json.dumps([q], ensure_ascii=False), encoding="utf-8")
        err = io.StringIO()
        with redirect_stderr(err):
            self.assertEqual(B.build_site(root), 1)
        self.assertIn("t999", err.getvalue())

    def test_用語がなければ用語クイズは生成しない(self):
        root = make_root(self.tmp)
        self.assertEqual(B.build_site(root), 0)
        self.assertFalse((root / "quiz.html").exists())

    def test_is_availableで非表示ページはnavにもファイルにも出ない(self):
        root = make_root(self.tmp)
        (root / "src" / "templates" / "extra.html").write_text("<p>x</p>", encoding="utf-8")
        page = B.Page("extra.html", "追加", "extra.html", lambda ctx: {},
                      is_available=lambda ctx: False)
        old = list(B.PAGES)
        B.PAGES.append(page)
        self.addCleanup(lambda: B.PAGES.__setitem__(slice(None), old))
        self.assertEqual(B.build_site(root), 0)
        self.assertFalse((root / "extra.html").exists())
        self.assertNotIn("追加", (root / "index.html").read_text(encoding="utf-8"))
        page.is_available = lambda ctx: True
        self.assertEqual(B.build_site(root), 0)
        self.assertTrue((root / "extra.html").exists())
        self.assertIn("追加", (root / "index.html").read_text(encoding="utf-8"))


def chapter(n, title, draft=False):
    head = "<!-- draft -->" + chr(10) if draft else ""
    return f'{head}<section><h2 id="ch{n}">第{n}章 {title}</h2><p>本文{n}</p></section>' + chr(10)


class PrimerBuildTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.root = make_root(self.tmp)
        self.pdir = self.root / "data" / "primer"
        for f in self.pdir.glob("*.html"):
            f.unlink()

    def write(self, name, text):
        (self.pdir / name).write_text(text, encoding="utf-8")

    def primer(self):
        return (self.root / "primer.html").read_text(encoding="utf-8")

    def test_2章が章番号順に目次付きで出る(self):
        self.write("ch2_b.html", chapter(2, "第二"))
        self.write("ch1_a.html", chapter(1, "第一"))
        self.assertEqual(B.build_site(self.root), 0)
        html = self.primer()
        self.assertLess(html.index("第1章 第一"), html.index("第2章 第二"))
        self.assertIn('href="#ch1"', html)
        self.assertIn('href="#ch2"', html)
        # 目次は本文より前
        self.assertLess(html.index('href="#ch2"'), html.index("本文1"))
        self.assertIn('assets/js/radix.js', html)
        self.assertIn('assets/js/primer.js', html)
        self.assertLess(html.index("radix.js"), html.index("primer.js"))

    def test_章ファイル0件はビルド失敗で何も書かない(self):
        err = io.StringIO()
        with redirect_stderr(err):
            self.assertEqual(B.build_site(self.root), 1)
        self.assertIn("入門", err.getvalue())
        self.assertFalse((self.root / "index.html").exists())
        self.assertFalse((self.root / "assets").exists())

    def test_全章draftの公開ビルドはprimerもnavも出ない(self):
        self.write("ch1_a.html", chapter(1, "第一", draft=True))
        self.assertEqual(B.build_site(self.root), 0)
        self.assertFalse((self.root / "primer.html").exists())
        self.assertNotIn("入門", (self.root / "index.html").read_text(encoding="utf-8").split("<main")[0])

    def test_draft章はinclude_unreviewedで含まれ公開では除外される(self):
        self.write("ch1_a.html", chapter(1, "第一"))
        self.write("ch2_b.html", chapter(2, "第二", draft=True))
        self.assertEqual(B.build_site(self.root), 0)
        self.assertIn("第1章 第一", self.primer())
        self.assertNotIn("第2章 第二", self.primer())
        self.assertEqual(B.build_site(self.root, include_unreviewed=True), 0)
        preview = self.root / "_preview"
        self.assertIn("第2章 第二", (preview / "primer.html").read_text(encoding="utf-8"))
        self.assertIn("入門", (preview / "index.html").read_text(encoding="utf-8").split("<main")[0])
        self.assertNotIn("第2章 第二", self.primer())  # 公開物は上書きされない

    def test_navの順序はトップ_入門(self):
        self.write("ch1_a.html", chapter(1, "第一"))
        B.build_site(self.root)
        nav = (self.root / "index.html").read_text(encoding="utf-8").split("<main")[0]
        self.assertLess(nav.index("トップ"), nav.index("入門"))

    def test_draft含む後の公開ビルドでprimerが消える(self):
        self.write("ch1_a.html", chapter(1, "第一"))
        self.assertEqual(B.build_site(self.root), 0)
        self.assertTrue((self.root / "primer.html").exists())
        self.write("ch1_a.html", chapter(1, "第一", draft=True))
        self.assertEqual(B.build_site(self.root), 0)
        self.assertFalse((self.root / "primer.html").exists())

    def test_srcから消えたjsとcssはassetsからも消える(self):
        self.write("ch1_a.html", chapter(1, "第一"))
        js = self.root / "src" / "js"
        js.mkdir()
        (js / "a.js").write_text("//a", encoding="utf-8")
        (js / "b.js").write_text("//b", encoding="utf-8")
        self.assertEqual(B.build_site(self.root), 0)
        self.assertTrue((self.root / "assets" / "js" / "b.js").exists())
        (js / "b.js").unlink()
        (self.root / "assets" / "css" / "old.css").write_text("x", encoding="utf-8")
        self.assertEqual(B.build_site(self.root), 0)
        self.assertFalse((self.root / "assets" / "js" / "b.js").exists())
        self.assertTrue((self.root / "assets" / "js" / "a.js").exists())
        self.assertFalse((self.root / "assets" / "css" / "old.css").exists())
        self.assertTrue((self.root / "assets" / "css" / "style.css").exists())

    def test_検証失敗時は何も消さない(self):
        self.write("ch1_a.html", chapter(1, "第一"))
        self.assertEqual(B.build_site(self.root), 0)
        (self.root / "data" / "terms.json").write_text('[{"id":"bad"}]', encoding="utf-8")
        with redirect_stderr(io.StringIO()):
            self.assertEqual(B.build_site(self.root), 1)
        self.assertTrue((self.root / "primer.html").exists())
        self.assertTrue((self.root / "assets" / "css" / "style.css").exists())

    def test_draftマーカーの表記ゆれもdraftと判定し公開から除外する(self):
        body = '<section><h2 id="ch1">第1章 第一</h2><p>本文1</p></section>' + chr(10)
        variants = {
            "BOM": "﻿<!-- draft -->" + chr(10) + body,
            "先頭空行": chr(10) + "  " + chr(10) + "<!-- draft -->" + chr(10) + body,
            "大文字": "<!-- DRAFT -->" + chr(10) + body,
            "空白なし": "<!--draft-->" + chr(10) + body,
            "改行なし": "<!-- draft -->" + body,
        }
        for label, text in variants.items():
            with self.subTest(label):
                for f in self.pdir.glob("*.html"):
                    f.unlink()
                (self.pdir / "ch1_a.html").write_bytes(text.encode("utf-8"))
                self.assertEqual(B.build_site(self.root), 0)
                self.assertFalse((self.root / "primer.html").exists(), label)
                self.assertEqual(B.build_site(self.root, include_unreviewed=True), 0)
                preview = (self.root / "_preview" / "primer.html").read_text(encoding="utf-8")
                self.assertIn("第1章 第一", preview, label)
                self.assertNotIn("﻿", preview, label)

    def test_先頭以外にdraftコメントがあればビルド失敗(self):
        body = '<section><h2 id="ch1">第1章 第一</h2></section>' + chr(10)
        for label, text in {
            "2行目": "<section>" + chr(10) + "<!-- draft -->" + chr(10) + body,
            "先頭行の途中": '<p>x</p><!-- draft -->' + chr(10) + body,
            "注記付き": "<!-- draft: 要確認 -->" + chr(10) + body,
        }.items():
            with self.subTest(label):
                (self.pdir / "ch1_a.html").write_text(text, encoding="utf-8")
                err = io.StringIO()
                with redirect_stderr(err):
                    self.assertEqual(B.build_site(self.root), 1)
                self.assertIn("ch1_a.html", err.getvalue())
                self.assertIn("draft", err.getvalue())
                self.assertFalse((self.root / "index.html").exists())

    def _fails_at(self, text, line):
        for f in self.pdir.glob("*.html"):
            f.unlink()
        (self.pdir / "ch1_a.html").write_text(text, encoding="utf-8")
        for include in (False, True):
            err = io.StringIO()
            with redirect_stderr(err):
                self.assertEqual(B.build_site(self.root, include_unreviewed=include), 1)
            msg = err.getvalue()
            self.assertIn("ch1_a.html", msg)
            self.assertIn(f"{line} 行目", msg)
            self.assertIn("draft", msg)
        self.assertFalse((self.root / "primer.html").exists())

    def test_章の途中や6行目以降のdraftコメントもビルド失敗(self):
        nl = chr(10)
        head = '<section><h2 id="ch1">第1章 第一</h2>' + nl
        filler = "".join(f"<p>本文{i}</p>" + nl for i in range(2, 9))  # 2〜8 行目
        cases = {
            "9行目": (head + filler + "<!-- draft -->" + nl + "</section>" + nl, 9),
            "章の途中": (head + "<p>前半</p>" + nl + "<p>途中<!-- draft --></p>" + nl + filler + "</section>", 3),
            "大文字": (head + filler + "<!-- DRAFT -->" + nl, 9),
            "空白なし": (head + filler + "<!--draft-->" + nl, 9),
            "複数行コメント": (head + filler + "<!--" + nl + "  TODO: 図を差し替える" + nl + "  まだ Draft -->" + nl, 9),
            "閉じていないコメント": (head + filler + "<!-- draft のまま" + nl + "</section>" + nl, 9),
        }
        for label, (text, line) in cases.items():
            with self.subTest(label):
                self._fails_at(text, line)

    def test_先頭の有効マーカーに加えて本文中にもdraftコメントがあればビルド失敗(self):
        nl = chr(10)
        text = "<!-- draft -->" + nl + '<section><h2 id="ch1">第1章 第一</h2>' + nl + "<p>a</p>" + nl + "<!-- draft -->" + nl
        self._fails_at(text, 4)

    def test_draftコメント以外のdraftの語は誤検知しない(self):
        nl = chr(10)
        text = ("<!-- 第1章 -->" + nl + '<section><h2 id="ch1">第1章 第一</h2>' + nl +
                "<p>draft（下書き）という単語</p>" + nl +
                '<p class="draft-note">注記</p>' + nl +
                "<!-- 図の説明 -->" + nl +
                "<pre><code>&lt;!-- draft --&gt; と書くと下書き</code></pre>" + nl +
                "<p>DRAFT</p><!-- 補足 -->" + nl + "</section>" + nl)
        self.write("ch1_a.html", text)
        self.assertEqual(B.build_site(self.root), 0)
        self.assertIn("draft（下書き）という単語", self.primer())

    def test_章に見出しidがなければ失敗(self):
        self.write("ch1_a.html", "<section><p>見出しなし</p></section>")
        err = io.StringIO()
        with redirect_stderr(err):
            self.assertEqual(B.build_site(self.root), 1)
        self.assertTrue(err.getvalue())


def mock_question(i, domain):
    return {"id": f"{domain[:2]}{i}", "domain": domain, "category": "c", "q": f"問題{domain}{i}",
            "choices": ["a", "b", "c", "d"], "answer": 0, "explanation": "e",
            "wrong_notes": ["", "x", "y", "z"], "terms": ["t001"], "difficulty": 1,
            "review_status": "reviewed", "created": "2026-11-27"}


class MockBuildTest(unittest.TestCase):
    SPEC = {"verified": False, "totalQuestions": 3, "minutes": 5,
            "domains": {"strategy": 2, "technology": 1}, "poolTargetMultiplier": 3}

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        term = {"id": "t001", "name": "CPU", "name_en": "CPU", "domain": "technology",
                "category": "c", "importance": "◎", "desc": "d", "plain": "p", "related": [],
                "review_status": "reviewed"}
        self.root = make_root(self.tmp, terms=[term])
        (self.root / "data" / "exam_spec.json").write_text(
            json.dumps(self.SPEC, ensure_ascii=False), encoding="utf-8")

    def put(self, counts):
        qs = [mock_question(i, d) for d, n in counts.items() for i in range(n)]
        (self.root / "data" / "questions" / "s.json").write_text(
            json.dumps(qs, ensure_ascii=False), encoding="utf-8")

    def nav(self):
        return (self.root / "index.html").read_text(encoding="utf-8").split("<main")[0]

    def test_プール不足ならmockを生成せずnavにも出さない(self):
        self.put({"strategy": 1, "technology": 5})
        self.assertEqual(B.build_site(self.root), 0)
        self.assertFalse((self.root / "mock.html").exists())
        self.assertNotIn("模擬試験", self.nav())

    def test_exam_specがなければmockは生成しない(self):
        self.put({"strategy": 2, "technology": 1})
        (self.root / "data" / "exam_spec.json").unlink()
        self.assertEqual(B.build_site(self.root), 0)
        self.assertFalse((self.root / "mock.html").exists())

    def test_プール十分ならmockを生成しnavで問題演習の後に出す(self):
        self.put({"strategy": 2, "technology": 1})
        self.assertEqual(B.build_site(self.root), 0)
        page = (self.root / "mock.html").read_text(encoding="utf-8")
        self.assertIn('id="mock-app"', page)
        self.assertIn("問題strategy0", page)
        self.assertIn("CPU", page)
        self.assertIn('"minutes":5', page.replace(" ", ""))
        self.assertLess(page.index("common.js"), page.index("exam.js"))
        self.assertLess(page.index("storage.js"), page.index("exam.js"))
        nav = self.nav()
        self.assertLess(nav.index("問題演習"), nav.index("模擬試験"))

    def test_mockは図の表示部品qviewをexamより前に読み込む(self):
        self.put({"strategy": 2, "technology": 1})
        self.assertEqual(B.build_site(self.root), 0)
        page = (self.root / "mock.html").read_text(encoding="utf-8")
        self.assertIn('<script src="assets/js/qview.js"></script>', page)
        self.assertLess(page.index("assets/js/qview.js"), page.index("assets/js/exam.js"))

    def test_exam_specのminutesがNaNやInfinityならmockを生成しない(self):
        self.put({"strategy": 2, "technology": 1})
        for raw in ("NaN", "Infinity", "-Infinity"):
            with self.subTest(raw):
                text = json.dumps(self.SPEC, ensure_ascii=False).replace('"minutes": 5', '"minutes": ' + raw)
                self.assertIn(raw, text)
                (self.root / "data" / "exam_spec.json").write_text(text, encoding="utf-8")
                self.assertEqual(B.build_site(self.root), 0)
                self.assertFalse((self.root / "mock.html").exists())

    def test_生成済みmockはプール不足になると削除される(self):
        self.put({"strategy": 2, "technology": 1})
        B.build_site(self.root)
        self.assertTrue((self.root / "mock.html").exists())
        self.put({"strategy": 2})
        self.assertEqual(B.build_site(self.root), 0)
        self.assertFalse((self.root / "mock.html").exists())
        self.assertNotIn("模擬試験", self.nav())


class MockAvailableTest(unittest.TestCase):
    """_mock_available: 分野別必要数・時間・総数が正しく、プールが足りるときだけ True。"""

    def ctx(self, spec, counts=None):
        counts = counts if counts is not None else {"strategy": 5, "management": 5, "technology": 5}
        qs = [{"domain": d} for d, n in counts.items() for _ in range(n)]
        return {"exam_spec": spec, "questions": qs}

    def spec(self, **kw):
        s = {"verified": False, "totalQuestions": 3, "minutes": 5,
             "domains": {"strategy": 1, "management": 1, "technology": 1}}
        s.update(kw)
        return s

    def test_正しいspecとプールならTrue(self):
        self.assertTrue(B._mock_available(self.ctx(self.spec())))

    def test_必要数が0の分野があればFalse(self):
        spec = self.spec(totalQuestions=2, domains={"strategy": 1, "management": 0, "technology": 1})
        self.assertFalse(B._mock_available(self.ctx(spec)))

    def test_全分野0ならFalse(self):
        spec = self.spec(totalQuestions=0, domains={"strategy": 0, "management": 0, "technology": 0})
        self.assertFalse(B._mock_available(self.ctx(spec)))

    def test_必要数がboolや整数以外ならFalse(self):
        for bad in (True, 1.0, "1", None, -1):
            spec = self.spec(domains={"strategy": bad, "management": 1, "technology": 1})
            self.assertFalse(B._mock_available(self.ctx(spec)), repr(bad))

    def test_知らない分野があればFalse(self):
        spec = self.spec(totalQuestions=4, domains={"strategy": 1, "management": 1, "technology": 1, "other": 1})
        self.assertFalse(B._mock_available(self.ctx(spec, {"strategy": 5, "management": 5, "technology": 5, "other": 5})))

    def test_minutesが0以下や数値以外ならFalse(self):
        for bad in (0, -10, True, "120", None):
            self.assertFalse(B._mock_available(self.ctx(self.spec(minutes=bad))), repr(bad))

    def test_minutes_totalQuestions_必要数がNaNやInfinityならFalse(self):
        for bad in (float("nan"), float("inf"), float("-inf")):
            self.assertFalse(B._mock_available(self.ctx(self.spec(minutes=bad))), f"minutes={bad}")
            self.assertFalse(B._mock_available(self.ctx(self.spec(totalQuestions=bad))), f"totalQuestions={bad}")
            spec = self.spec(domains={"strategy": bad, "management": 1, "technology": 1})
            self.assertFalse(B._mock_available(self.ctx(spec)), f"domains={bad}")

    def test_小数のminutesは有限なら許す(self):
        self.assertTrue(B._mock_available(self.ctx(self.spec(minutes=2.5))))

    def test_totalQuestionsが分野合計と一致しなければFalse(self):
        for bad in (4, 2, True, "3", None):
            self.assertFalse(B._mock_available(self.ctx(self.spec(totalQuestions=bad))), repr(bad))

    def test_プール不足ならFalse(self):
        self.assertFalse(B._mock_available(self.ctx(self.spec(), {"strategy": 1, "management": 1})))

    def test_specなし_domainsが空ならFalse(self):
        self.assertFalse(B._mock_available(self.ctx(None)))
        self.assertFalse(B._mock_available(self.ctx(self.spec(totalQuestions=0, domains={}))))


if __name__ == "__main__":
    unittest.main()
