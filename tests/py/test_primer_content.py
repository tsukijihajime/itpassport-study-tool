"""入門講座 data/primer/ch*.html の形の回帰ガード（内容の正否は test_primer_math.py と作者レビューで見る）。"""
import re
import unittest
from html import unescape
from pathlib import Path

PRIMER = Path(__file__).resolve().parents[2] / "data" / "primer"
EXPECTED = ["ch1_radix.html", "ch2_logic.html", "ch3_probability.html",
            "ch4_units.html", "ch5_calc_patterns.html"]

# ですます調と見なす文末。末尾の閉じ括弧・記号・空白は無視して判定する。
POLITE_END = re.compile(r"(です|ます|ません|でしょう|ましょう|ください)$")
TRAILING = re.compile(r"[\s）)」』】\]]+$")
MIN_POLITE_RATIO = 0.6


def chapter_files():
    return sorted(PRIMER.glob("ch*.html"))


def body_sentences(html):
    """表・コード・スクリプトを除いた本文を「。」で割り、空でない文を返す。"""
    html = re.sub(r"<(table|script|style|pre|code)\b.*?</\1>", " ", html, flags=re.S | re.I)
    html = re.sub(r"<!--.*?-->", " ", html, flags=re.S)
    text = unescape(re.sub(r"<[^>]+>", " ", html))
    parts = [re.sub(r"\s+", " ", p).strip() for p in text.split("。")]
    # 最後の要素は「。」の後ろの残り（文になっていない）なので、空でなければ文として数える
    return [p for p in parts if p]


class PrimerContentTest(unittest.TestCase):
    def test_expected_chapter_files_exist(self):
        self.assertEqual([p.name for p in chapter_files()], EXPECTED)

    def test_each_chapter_shape(self):
        for path in chapter_files():
            with self.subTest(chapter=path.name):
                html = path.read_text(encoding="utf-8")
                self.assertGreaterEqual(len(re.findall(r"<h2\b", html)), 1)
                self.assertGreaterEqual(len(re.findall(r"<details\b", html)), 3)
                self.assertEqual(html.count("\r"), 0, "LF のみ")

    def test_each_chapter_is_polite_style(self):
        for path in chapter_files():
            with self.subTest(chapter=path.name):
                sents = body_sentences(path.read_text(encoding="utf-8"))
                self.assertGreater(len(sents), 0)
                ok = [s for s in sents if POLITE_END.search(TRAILING.sub("", s))]
                ratio = len(ok) / len(sents)
                bad = [s for s in sents if s not in ok][:5]
                self.assertGreaterEqual(
                    ratio, MIN_POLITE_RATIO,
                    f"ですます調の文が {ratio:.0%}（{len(ok)}/{len(sents)}）。例外: {bad}")


if __name__ == "__main__":
    unittest.main()
