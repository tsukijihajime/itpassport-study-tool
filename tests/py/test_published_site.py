"""公開ビルド（--include-unreviewed なし）の出力を検査する。リポジトリ直下の生成物ではなく一時ディレクトリに作る。"""
import json
import re
import shutil
import tempfile
import unittest
from pathlib import Path

from build import build as B
from build.loader import load_questions
from build.render import embed_json
from tests.py.test_past import EXAM as PAST_EXAM, FOOTER_PAST, REF as REF_SAMPLE, pq, write_json
from tests.py.test_past import make_root as make_past_root

REPO = Path(__file__).resolve().parents[2]
IPA_PAST = "https://www3.jitec.ipa.go.jp/JitesCbt/html/openinfo/questions.html"
ALLOWED_ORIGINS = {"https://www3.jitec.ipa.go.jp", "https://www.ipa.go.jp"}


def build_into(tmp, include_unreviewed=False):
    """data/ と src/ を一時ディレクトリにコピーしてビルドし、出力先ディレクトリを返す
    （公開ビルドはルート、未レビュー込みは _preview/）。"""
    root = Path(tmp)
    shutil.copytree(REPO / "data", root / "data")
    shutil.copytree(REPO / "src", root / "src")
    rc = B.build_site(root, include_unreviewed=include_unreviewed)
    assert rc == 0, "ビルド失敗"
    return root / "_preview" if include_unreviewed else root


def seed_questions():
    """data/questions/*.json の全問題（種問題と追加バッチを合わせたもの）。"""
    out = []
    for p in sorted((REPO / "data" / "questions").glob("*.json")):
        out.extend(json.loads(p.read_text(encoding="utf-8")))
    return out


def past_questions():
    """data/past/*.json（出題資料 *-reference.json を除く）の過去問。"""
    out = []
    past = REPO / "data" / "past"
    if past.is_dir():
        for p in sorted(past.glob("*.json")):
            if not p.name.endswith("-reference.json"):
                out.extend(json.loads(p.read_text(encoding="utf-8")))
    return out


def draft_questions():
    """下書き扱いの問題（review_status が reviewed でないもの）。"""
    return [q for q in seed_questions() if q.get("review_status") != "reviewed"]


def all_terms():
    return json.loads((REPO / "data" / "terms.json").read_text(encoding="utf-8"))


def reviewed_terms():
    return [t for t in all_terms() if t.get("review_status") == "reviewed"]


def term_hits(text, t):
    """text に用語 t の説明（desc）・やさしい言い換え（plain）が現れるかを {項目名} で返す。
    生テキストと、埋め込み JSON と同じ変換（embed_json）の両方で調べる。"""
    hits = set()
    for field in ("desc", "plain"):
        v = t[field]
        if v in text or embed_json(v)[1:-1] in text:
            hits.add(field)
    return hits


def html_files(root):
    return sorted(root.glob("*.html"))


_DATA_RE = re.compile(r'<script id="itp-data" type="application/json">(.*?)</script>', re.S)


def embedded_questions(text):
    """ページに埋め込まれた JSON から問題 dict のリストを取り出す（HTML エスケープに依存しない）。"""
    m = _DATA_RE.search(text)
    if not m:
        return []
    data = json.loads(m.group(1))
    return data.get("questions", []) if isinstance(data, dict) else []


def question_hits(text, q):
    """text に問題 q の id・問題文・選択肢・解説のどれが現れるかを {項目名} で返す。
    埋め込みデータ（パース結果）と生テキスト（embed_json と同じ変換）の両方で調べる。"""
    hits = set()
    for e in embedded_questions(text):
        if e.get("id") == q["id"]:
            hits.add("id")
        if e.get("q") == q["q"]:
            hits.add("stem")
        if e.get("choices") == q["choices"]:
            hits.add("choices")
        if e.get("explanation") == q["explanation"]:
            hits.add("explanation")
    raw = lambda v: embed_json(v)[1:-1]
    if raw(q["q"]) in text or q["q"] in text:
        hits.add("stem")
    if raw(q["explanation"]) in text or q["explanation"] in text:
        hits.add("explanation")
    if embed_json(q["choices"]) in text:
        hits.add("choices")
    return hits


ALL_FIELDS = {"id", "stem", "choices", "explanation"}


def expected_primer_absent():
    _total, chapters = B._primer_chapters(REPO, False)
    return not chapters


def expected_mock_absent():
    questions = load_questions(REPO, False)
    ctx = {"questions": questions, "exam_spec": B._load_exam_spec(REPO)}
    return not B._mock_available(ctx)


class PublishedSiteTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        cls.root = build_into(cls.tmp)
        cls.pages = {p.name: p.read_text(encoding="utf-8") for p in html_files(cls.root)}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, True)

    def test_全ページに免責文言がある(self):
        self.assertTrue(self.pages)
        for name, text in self.pages.items():
            for w in ("非公式", "IPA", "Ver.6.5"):
                self.assertIn(w, text, f"{name} に {w} がない")

    def test_トップにIPA公式過去問へのリンクがある(self):
        index = self.pages["index.html"]
        self.assertIn(f'href="{IPA_PAST}"', index)
        self.assertIn("仕上げは IPA 公式の過去問で", index)

    def test_未公開ページはデータが条件を満たさないときだけ存在しない(self):
        self.assertEqual("primer.html" not in self.pages, expected_primer_absent())
        self.assertEqual("mock.html" not in self.pages, expected_mock_absent())
        n_terms = len(reviewed_terms())
        self.assertEqual("glossary.html" in self.pages, n_terms >= 1)
        self.assertEqual("quiz.html" in self.pages, n_terms >= 4)
        n_questions = len(load_questions(REPO, False))
        self.assertEqual("practice.html" in self.pages, n_questions >= 1)
        self.assertEqual("review.html" in self.pages, n_questions >= 1)

    def test_公開ビルドに下書き用語が含まれない(self):
        for t in all_terms():
            if t.get("review_status") == "reviewed":
                continue
            for name, text in self.pages.items():
                self.assertEqual(term_hits(text, t), set(), f"{name} に {t['id']} が含まれる")

    def test_公開ビルドに下書き問題が含まれない(self):
        for q in draft_questions():
            for name, text in self.pages.items():
                self.assertEqual(question_hits(text, q), set(), f"{name} に {q['id']} が含まれる")

    def test_トップのカードは生成有無に合わせてリンクか準備中になる(self):
        index = self.pages["index.html"]
        main = index.split("<main", 1)[1]
        card_files = [c[0] for c in B._CARDS]
        for filename in card_files:
            if filename in self.pages:
                self.assertIn(f'<a href="{filename}">', main)
            else:
                self.assertNotIn(f'href="{filename}"', index)
        soon = len(re.findall(r'class="card card-soon"', index))
        self.assertEqual(soon, sum(f not in self.pages for f in card_files))

    def test_外部リソースを参照しない(self):
        for name, text in self.pages.items():
            for m in re.finditer(r'\bsrc="([^"]*)"', text):
                self.assertNotRegex(m.group(1), r'^(?:[a-z]+:)?//|^[a-z]+:', f"{name}: src={m.group(1)}")
            for m in re.finditer(r'<link\b[^>]*\bhref="([^"]*)"', text):
                self.assertNotRegex(m.group(1), r'^(?:[a-z]+:)?//|^[a-z]+:', f"{name}: link href={m.group(1)}")
        origins = set()
        for text in self.pages.values():
            # 埋め込み SVG の名前空間 URI（xmlns）は識別子で、通信は発生しないので除く
            text = re.sub(r'http://www\.w3\.org/(?:2000/svg|1999/xlink)', '', text)
            for m in re.finditer(r'https?://[^/"\'\s<>]+', text):
                origins.add(m.group(0))
        self.assertLessEqual(origins, ALLOWED_ORIGINS)

    def test_相対リンクが実在ファイルに解決する(self):
        for name, text in self.pages.items():
            for m in re.finditer(r'\b(?:href|src)="([^"]*)"', text):
                url = m.group(1)
                if re.match(r'^(?:[a-z]+:|//)', url) or url.startswith("#") or not url:
                    continue
                path = re.split(r'[#?]', url, maxsplit=1)[0]
                self.assertTrue((self.root / path).is_file(), f"{name}: {url} が存在しない")

    def test_ナビのリンクは生成済みページを指す(self):
        for name, text in self.pages.items():
            nav = re.search(r'<nav\b.*?</nav>', text, re.S)
            self.assertIsNotNone(nav, f"{name} にナビがない")
            links = re.findall(r'href="([^"]*)"', nav.group(0))
            self.assertTrue(links)
            for href in links:
                self.assertIn(href.split("#")[0], self.pages, f"{name}: ナビ {href}")

    def test_用語集フラグメントリンクは公開される用語idを指す(self):
        term_ids = {t["id"] for t in reviewed_terms()}
        for name, text in self.pages.items():
            for m in re.finditer(r'glossary\.html#(t\d+)', text):
                self.assertIn(m.group(1), term_ids, f"{name}: {m.group(0)}")


def small_spec_root(tmp):
    """seed 全問を含めると模擬試験の条件を満たす最小の exam_spec で、未レビュー込みビルドする。"""
    root = Path(tmp)
    shutil.copytree(REPO / "data", root / "data")
    shutil.copytree(REPO / "src", root / "src")
    counts = {}
    for q in seed_questions():
        counts[q["domain"]] = counts.get(q["domain"], 0) + 1
    spec = {"verified": False, "totalQuestions": sum(counts.values()), "minutes": 10,
            "domains": counts, "poolTargetMultiplier": 1}
    (root / "data" / "exam_spec.json").write_text(json.dumps(spec), encoding="utf-8")
    assert B.build_site(root, include_unreviewed=True) == 0
    return root / "_preview"


class UnreviewedGuardTest(unittest.TestCase):
    """公開ビルド側の検査（question_hits）が、未レビュー込みビルドでは実際に陽性になることを示す。"""

    def _tmp(self):
        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp, True)
        return tmp

    def test_未レビュー込みビルドでは同じ検査が全項目で陽性になる(self):
        root = build_into(self._tmp(), include_unreviewed=True)
        self.assertTrue(seed_questions())
        for page in ("practice.html", "review.html"):
            text = (root / page).read_text(encoding="utf-8")
            for q in seed_questions():
                self.assertEqual(question_hits(text, q), ALL_FIELDS, f"{page} {q['id']}")

    def test_模擬試験でも同じ検査が陽性になる(self):
        root = small_spec_root(self._tmp())
        self.assertTrue((root / "mock.html").exists())
        text = (root / "mock.html").read_text(encoding="utf-8")
        for q in seed_questions():
            self.assertEqual(question_hits(text, q), ALL_FIELDS, f"mock {q['id']}")
        index = (root / "index.html").read_text(encoding="utf-8")
        self.assertIn('<a href="mock.html">', index)
        self.assertIn('<a href="primer.html">', index)
        self.assertNotIn("card-soon", index)

    def test_未レビュー込みビルドでは用語の検査が陽性になる(self):
        root = build_into(self._tmp(), include_unreviewed=True)
        for page in ("glossary.html", "quiz.html"):
            text = (root / page).read_text(encoding="utf-8")
            for t in all_terms():
                self.assertEqual(term_hits(text, t), {"desc", "plain"}, f"{page} {t['id']}")

    def _copy(self):
        root = Path(self._tmp())
        shutil.copytree(REPO / "data", root / "data")
        shutil.copytree(REPO / "src", root / "src")
        return root

    def _set_terms(self, root, reviewed_ids):
        path = root / "data" / "terms.json"
        terms = all_terms()
        for t in terms:
            t["review_status"] = "reviewed" if t["id"] in reviewed_ids else "draft"
        path.write_text(json.dumps(terms, ensure_ascii=False), encoding="utf-8")
        return terms

    def test_reviewedにした用語だけが公開ビルドに出る_1語ずつ(self):
        root = self._copy()
        for chosen in all_terms():
            terms = self._set_terms(root, {chosen["id"]})
            self.assertEqual(B.build_site(root), 0)
            pages = {p.name: p.read_text(encoding="utf-8") for p in html_files(root)}
            self.assertIn("glossary.html", pages, chosen["id"])
            self.assertNotIn("quiz.html", pages, chosen["id"])  # 4 語未満
            self.assertEqual(term_hits(pages["glossary.html"], chosen), {"desc", "plain"}, chosen["id"])
            for t in terms:
                if t["id"] == chosen["id"]:
                    continue
                for name, text in pages.items():
                    self.assertEqual(term_hits(text, t), set(), f"{chosen['id']} 公開時 {name} に {t['id']}")

    def test_reviewedの用語が4語以上なら用語クイズにもそれだけが出る(self):
        root = self._copy()
        chosen = {"t001", "t002", "t021", "t023"}
        terms = self._set_terms(root, chosen)
        self.assertEqual(B.build_site(root), 0)
        for page in ("glossary.html", "quiz.html"):
            text = (root / page).read_text(encoding="utf-8")
            for t in terms:
                expected = {"desc", "plain"} if t["id"] in chosen else set()
                self.assertEqual(term_hits(text, t), expected, f"{page} {t['id']}")

    def test_reviewedにした問題だけが公開ビルドに出る(self):
        tmp = self._tmp()
        root = Path(tmp)
        shutil.copytree(REPO / "data", root / "data")
        shutil.copytree(REPO / "src", root / "src")
        make_all_draft(root)  # リポジトリ本体の review 状態に依存しないよう、まず全て draft にする
        path = root / "data" / "questions" / "seed.json"
        questions = json.loads(path.read_text(encoding="utf-8"))
        chosen = questions[0]
        chosen["review_status"] = "reviewed"
        path.write_text(json.dumps(questions, ensure_ascii=False), encoding="utf-8")
        self.assertEqual(B.build_site(root), 0)
        others = [q for q in seed_questions() if q["id"] != chosen["id"]]
        self.assertGreater(len(others), 50)  # 他の問題（追加バッチを含む）が全て draft として対象になっている
        for page in ("practice.html", "review.html"):
            text = (root / page).read_text(encoding="utf-8")
            self.assertEqual(question_hits(text, chosen), ALL_FIELDS, page)
            for q in others:
                self.assertEqual(question_hits(text, q), set(), f"{page} {q['id']}")


def make_all_draft(root):
    """一時コピー内の用語・問題を draft にし、入門の各章に draft マーカーを付ける。
    リポジトリ本体の review 状態に関係なく「draft は公開ビルドに漏れない」を検査するための入力。"""
    root = Path(root)
    past_files = [p for p in sorted((root / "data" / "past").glob("*.json")) if not p.name.endswith("-reference.json")]         if (root / "data" / "past").is_dir() else []
    targets = [root / "data" / "terms.json"] + sorted((root / "data" / "questions").glob("*.json")) + past_files
    for path in targets:
        text = path.read_text(encoding="utf-8").replace('"review_status": "reviewed"', '"review_status": "draft"')
        path.write_text(text, encoding="utf-8", newline="\n")
    for ch in sorted((root / "data" / "primer").glob("ch*.html")):
        text = ch.read_text(encoding="utf-8")
        if not text.startswith("<!-- draft -->"):
            ch.write_text("<!-- draft -->\n" + text, encoding="utf-8", newline="\n")


class AllDraftLeakTest(unittest.TestCase):
    """データが全て draft のとき、公開ビルドはトップだけになり、draft の中身が一切出ない。
    （リポジトリ本体のデータが reviewed になっても、この検査が空振りしないための固定入力。）"""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        root = Path(cls.tmp)
        shutil.copytree(REPO / "data", root / "data")
        shutil.copytree(REPO / "src", root / "src")
        make_all_draft(root)
        assert B.build_site(root, include_unreviewed=False) == 0
        cls.root = root
        cls.pages = {p.name: p.read_text(encoding="utf-8") for p in html_files(root)}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, True)

    def test_生成されるのはトップだけ(self):
        self.assertEqual({"index.html"}, set(self.pages))

    def test_トップのカードは全て準備中でリンクがない(self):
        main = self.pages["index.html"].split("<main", 1)[1]
        for card in B._CARDS:
            self.assertNotIn(f'href="{card[0]}"', main)
        self.assertIn("card-soon", main)

    def test_どのページにもdraftの問題と用語が出ない(self):
        self.assertTrue(seed_questions() and all_terms())
        for name, text in self.pages.items():
            for q in seed_questions() + past_questions():
                self.assertEqual(question_hits(text, q), set(), f"{name} {q['id']}")
            for t in all_terms():
                self.assertEqual(term_hits(text, t), set(), f"{name} {t['id']}")

    def test_assetsに問題文のデータが入らない(self):
        files = [p for p in (self.root / "assets").rglob("*") if p.is_file()]
        self.assertTrue(files)
        for p in files:
            text = p.read_text(encoding="utf-8")
            for q in seed_questions():
                self.assertNotIn(q["q"], text, f"{p.name} {q['id']}")


class PastExamPublishedTest(unittest.TestCase):
    """過去問（data/past）を公開ビルドに含めるときと、含めないとき（draft のみ）の出力。"""

    def _tmp(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        return d

    def _root(self, past, ref=REF_SAMPLE, all_draft=False):
        root = make_past_root(self._tmp(), past, ref)
        if all_draft:
            make_all_draft(root)
        self.assertEqual(B.build_site(root), 0)
        return root

    def _pages(self, root):
        return {p.name: p.read_text(encoding="utf-8") for p in html_files(root)}

    def test_全てdraftなら過去問の中身が一切漏れない(self):
        past = [pq(1, status="draft"), pq(2, status="draft", source_note="図を描き直しています", needs_reference=True)]
        root = self._root(past, all_draft=True)
        pages = self._pages(root)
        self.assertEqual({"index.html"}, set(pages))
        text = pages["index.html"]
        for w in (FOOTER_PAST, "reference.html", "公開問題", "見本問題 1", "擬似言語の記述形式", "描き直しています"):
            self.assertNotIn(w, text)
        self.assertIn("過去問題そのものは掲載していません", text)
        for p in (root / "assets").rglob("*"):
            if p.is_file():
                body = p.read_text(encoding="utf-8")
                self.assertNotIn("見本問題 1", body, p.name)
        self.assertFalse((root / "reference.html").exists())

    def test_含まれるとき_出典_リンク_フッターが公開ページに出る(self):
        past = [pq(1), pq(2, source_note="図を描き直しています", needs_reference=True)]
        root = self._root(past)
        pages = self._pages(root)
        self.assertIn("reference.html", pages)
        for name in ("practice.html", "review.html"):
            by = {q["id"]: q for q in embedded_questions(pages[name])}
            self.assertEqual(past[1]["source"], by[past[1]["id"]]["source"])
            self.assertEqual("図を描き直しています", by[past[1]["id"]]["source_note"])
            self.assertTrue(by[past[1]["id"]]["needs_reference"])
        for name, text in pages.items():
            self.assertIn(FOOTER_PAST, text, name)
            self.assertIn("非公式", text, name)
        index = pages["index.html"]
        self.assertIn("令和8年度 公開問題", index)
        self.assertIn(f'href="{IPA_PAST}"', index)
        self.assertIn('href="https://www.ipa.go.jp/shiken/mondai-kaiotu/index.html"', index)

    def test_含まれるとき_外部参照はIPAの2ドメインだけで相対リンクは実在する(self):
        root = self._root([pq(1), pq(2, needs_reference=True)])
        pages = self._pages(root)
        origins = set()
        for name, text in pages.items():
            text = re.sub(r"http://www\.w3\.org/(?:2000/svg|1999/xlink)", "", text)
            for m in re.finditer(r"https?://[^/\"'\s<>]+", text):
                origins.add(m.group(0))
            for m in re.finditer(r'\b(?:href|src)="([^"]*)"', text):
                url = m.group(1)
                if re.match(r"^(?:[a-z]+:|//)", url) or url.startswith("#") or not url:
                    continue
                self.assertTrue((root / re.split(r"[#?]", url, maxsplit=1)[0]).is_file(), f"{name}: {url}")
        self.assertLessEqual(origins, ALLOWED_ORIGINS)

    def test_出題資料ページは共通レイアウトでナビに出ない(self):
        root = self._root([pq(1)])
        text = (root / "reference.html").read_text(encoding="utf-8")
        self.assertIn('class="site-header"', text)
        self.assertIn('class="site-footer"', text)
        self.assertEqual(1, text.count("<h1>"))
        for name, t in self._pages(root).items():
            nav = re.search(r"<nav\b.*?</nav>", t, re.S).group(0)
            self.assertNotIn("reference.html", nav, name)

    def test_過去問を含めても自作問題のみの既存ページ構成は保たれる(self):
        base = self._root(None)
        with_past = self._root([pq(1)])
        self.assertLessEqual(set(self._pages(base)), set(self._pages(with_past)))


def _generated(root):
    """root 直下の生成物: PAGES の *.html と assets/css, assets/js 配下のファイル（相対パス → バイト列）。"""
    out = {}
    for p in B.PAGES:
        f = root / p.filename
        if f.is_file():
            out[p.filename] = f.read_bytes()
    for sub in ("css", "js"):
        d = root / "assets" / sub
        if d.is_dir():
            for f in sorted(d.iterdir()):
                if f.is_file():
                    out[f"assets/{sub}/{f.name}"] = f.read_bytes()
    return out


class CommittedOutputTest(unittest.TestCase):
    """リポジトリ直下にコミットされた生成物が、いまのデータと src から作る公開ビルドと一致することを確かめる。"""

    def test_ルートの生成物は公開ビルドとバイト一致する(self):
        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp, True)
        fresh = _generated(build_into(tmp))
        committed = _generated(REPO)
        hint = "python -m build.build を実行して生成物を更新してください"
        self.assertEqual(sorted(committed), sorted(fresh), f"生成物のファイル構成が違う。{hint}")
        for name in fresh:
            self.assertTrue(committed[name] == fresh[name], f"{name} が公開ビルドと一致しない。{hint}")


if __name__ == "__main__":
    unittest.main()
