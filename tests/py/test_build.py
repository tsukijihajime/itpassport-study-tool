import io
import json
import shutil
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path

from build import build as B

REPO = Path(__file__).resolve().parents[2]


def make_root(tmp, terms=None):
    root = Path(tmp)
    (root / "data" / "questions").mkdir(parents=True)
    (root / "src" / "css").mkdir(parents=True)
    (root / "src" / "templates").mkdir(parents=True)
    for name in ("base.html", "index.html"):
        shutil.copy(REPO / "src" / "templates" / name, root / "src" / "templates" / name)
    shutil.copy(REPO / "src" / "css" / "style.css", root / "src" / "css" / "style.css")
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
        for js in ("storage.js", "progress.js", "home.js"):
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


if __name__ == "__main__":
    unittest.main()
