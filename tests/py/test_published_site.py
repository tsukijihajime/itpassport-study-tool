"""公開ビルド（--include-unreviewed なし）の出力を検査する。リポジトリ直下の生成物ではなく一時ディレクトリに作る。"""
import json
import re
import shutil
import tempfile
import unittest
from pathlib import Path

from build import build as B

REPO = Path(__file__).resolve().parents[2]
IPA_PAST = "https://www3.jitec.ipa.go.jp/JitesCbt/html/openinfo/questions.html"
ALLOWED_ORIGINS = {"https://www3.jitec.ipa.go.jp", "https://www.ipa.go.jp"}


def build_into(tmp, include_unreviewed=False):
    root = Path(tmp)
    shutil.copytree(REPO / "data", root / "data")
    shutil.copytree(REPO / "src", root / "src")
    rc = B.build_site(root, include_unreviewed=include_unreviewed)
    assert rc == 0, "ビルド失敗"
    return root


def seed_questions():
    return json.loads((REPO / "data" / "questions" / "seed.json").read_text(encoding="utf-8"))


def html_files(root):
    return sorted(root.glob("*.html"))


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

    def test_公開ビルドに下書き問題と未公開ページがない(self):
        self.assertNotIn("primer.html", self.pages)
        self.assertNotIn("mock.html", self.pages)
        for q in seed_questions():
            for name, text in self.pages.items():
                self.assertIsNone(re.search(rf'(?<![0-9A-Za-z_]){q["id"]}(?![0-9A-Za-z_])', text),
                                  f"{name} に {q['id']} が含まれる")
                self.assertNotIn(q["q"], text, f"{name} に {q['id']} の問題文が含まれる")
                self.assertNotIn(json.dumps(q["q"], ensure_ascii=False)[1:-1], text)

    def test_外部リソースを参照しない(self):
        for name, text in self.pages.items():
            for m in re.finditer(r'\bsrc="([^"]*)"', text):
                self.assertNotRegex(m.group(1), r'^(?:[a-z]+:)?//|^[a-z]+:', f"{name}: src={m.group(1)}")
            for m in re.finditer(r'<link\b[^>]*\bhref="([^"]*)"', text):
                self.assertNotRegex(m.group(1), r'^(?:[a-z]+:)?//|^[a-z]+:', f"{name}: link href={m.group(1)}")
        origins = set()
        for text in self.pages.values():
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

    def test_用語集フラグメントリンクは実在する用語idを指す(self):
        term_ids = {t["id"] for t in json.loads((REPO / "data" / "terms.json").read_text(encoding="utf-8"))}
        for name, text in self.pages.items():
            for m in re.finditer(r'glossary\.html#(t\d+)', text):
                self.assertIn(m.group(1), term_ids, f"{name}: {m.group(0)}")


class UnreviewedGuardTest(unittest.TestCase):
    def test_未レビュー込みビルドでは下書き問題idが現れる(self):
        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp, True)
        root = build_into(tmp, include_unreviewed=True)
        text = (root / "practice.html").read_text(encoding="utf-8")
        for q in seed_questions():
            self.assertIn(f'"id":"{q["id"]}"', text.replace(" ", ""))


if __name__ == "__main__":
    unittest.main()
