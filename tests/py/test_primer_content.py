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


class DigitPositionTest(unittest.TestCase):
    """桁位置の数え方を左基準に統一し、本文の桁位置が実際の 2進数と合っていることを守る。"""

    def test_no_mixed_digit_counting(self):
        # 「左から N 桁目」を使う章では、「左から」を伴わない「N 桁目」（右から数えと混在しうる見出し）を禁止。
        for path in chapter_files():
            html = path.read_text(encoding="utf-8")
            if "左から" not in html:
                continue
            with self.subTest(chapter=path.name):
                bare = [m.group(0) for m in re.finditer(r"(?<![から] )[0-9] 桁目", html)]
                self.assertEqual(bare, [], "「左から」なしの N 桁目が混在")

    def test_ch2_and_example_position(self):
        html = (PRIMER / "ch2_logic.html").read_text(encoding="utf-8")
        a, b = "1100", "0100"
        res = format(int(a, 2) & int(b, 2), "04b")
        pos = res.index("1") + 1  # 左から数えた位置
        sentence = next(s for s in html.split("。") if f"<code>{a}</code> に <code>{b}</code> を AND" in s)
        self.assertIn(f"左から {pos} 桁目だけが残ります", sentence)

    def test_column_headers_are_left_based(self):
        for name in ("ch1_radix.html", "ch2_logic.html"):
            html = (PRIMER / name).read_text(encoding="utf-8")
            with self.subTest(chapter=name):
                self.assertIn('<th scope="col">左端</th><th scope="col">左から 2 桁目</th>'
                              '<th scope="col">左から 3 桁目</th>', html)


class Ch5WordingTest(unittest.TestCase):
    """第 5 章の不正確・曖昧な言い回しを直したことの回帰ガード。"""

    def setUp(self):
        self.html = (PRIMER / "ch5_calc_patterns.html").read_text(encoding="utf-8")

    def test_draftマーカーを維持している(self):
        self.assertTrue(self.html.startswith("<!-- draft -->" + chr(10)))

    def test_待ち行列の安定条件を正確に書く(self):
        self.assertNotIn("いずれ消え", self.html)
        self.assertIn("行列が安定して、長くなり続けることはありません", self.html)

    def test_問3の構成が一意に分かる(self):
        self.assertNotIn("B を 2 台並列にしたものを、直列につなぎます", self.html)
        self.assertIn("装置 B を 2 台並列につないだ部分", self.html)
        self.assertIn("装置 A と直列につなぎます", self.html)

    def test_漢字表記を使う(self):
        self.assertNotIn("ふえ", self.html)


if __name__ == "__main__":
    unittest.main()
