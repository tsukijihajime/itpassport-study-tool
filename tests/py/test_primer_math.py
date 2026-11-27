"""入門講座の見出し数値例を Python で再計算し、HTML に書いた結果と一致するか確かめる（学習者向けの算術ミス防止）。"""
import itertools
import unittest
from fractions import Fraction as F
from math import comb, perm
from pathlib import Path

PRIMER = Path(__file__).resolve().parents[2] / "data" / "primer"


def text(name):
    return (PRIMER / name).read_text(encoding="utf-8")


def fmt(n):
    return f"{n:,}"


class Ch2LogicMath(unittest.TestCase):
    def test_bit_ops(self):
        html = text("ch2_logic.html")
        cases = [
            (0b10, 0b11, 2, "10", "11", "01"),
            (0b1100, 0b1010, 4, "1000", "1110", "0110"),
        ]
        for a, b, w, and_, or_, xor in cases:
            self.assertEqual(format(a & b, f"0{w}b"), and_)
            self.assertEqual(format(a | b, f"0{w}b"), or_)
            self.assertEqual(format(a ^ b, f"0{w}b"), xor)
            for s in (and_, or_, xor):
                self.assertIn(f"<code>{s}</code>", html)
        self.assertEqual((0b1100 & 0b1010, 0b1100 | 0b1010, 0b1100 ^ 0b1010), (8, 14, 6))
        self.assertIn("10進数の 8）", html)
        self.assertIn("10進数の 14）", html)
        self.assertIn("10進数の 6）", html)
        self.assertEqual(0b1100 & 0b0100, 0b0100)

    def test_mini_questions(self):
        html = text("ch2_logic.html")
        self.assertEqual(format(0b1011 & 0b0110, "04b"), "0010")
        self.assertEqual(format(0b1010 ^ 0b0110, "04b"), "1100")
        self.assertIn("<strong>0010</strong>", html)
        self.assertIn("<strong>1100</strong>", html)
        a, b = 1, 0
        self.assertEqual((a & b, a | b, a ^ b, 1 - b), (0, 1, 1, 1))
        self.assertIn("A AND B = 0、A OR B = 1、A XOR B = 1、NOT B = 1", html)


class Ch3ProbabilityMath(unittest.TestCase):
    def test_percent_and_discount(self):
        html = text("ch3_probability.html")
        self.assertEqual(F(12, 50), F(24, 100))
        self.assertEqual(F(2000) * F(8, 10), 1600)
        self.assertEqual(F(1600) * F(11, 10), 1760)
        self.assertEqual(F(2000) * F(11, 10), 2200)
        self.assertEqual(F(2200) * F(8, 10), 1760)
        self.assertEqual((2000 - 500) * F(11, 10), 1650)
        self.assertEqual(2000 * F(11, 10) - 500, 1700)
        self.assertEqual(F(1000) * F(12, 10), 1200)
        self.assertEqual(F(1200) * F(8, 10), 960)
        for s in ("1,600", "1,760 円", "2,200", "1,650 円", "1,700 円", "= 1,200 円", "960 円"):
            self.assertIn(s, html)

    def test_average(self):
        html = text("ch3_probability.html")
        self.assertEqual(sum([60, 70, 80, 90]), 300)
        self.assertEqual(F(300, 4), 75)
        self.assertEqual(60 * F(3, 10) + 80 * F(7, 10), 74)
        self.assertEqual(F(60 + 80, 2), 70)
        for s in ("= 300", "<strong>75</strong>", "<strong>74</strong>", "= 70"):
            self.assertIn(s, html)

    def test_probability(self):
        html = text("ch3_probability.html")
        dice = list(itertools.product(range(1, 7), repeat=2))
        self.assertEqual(len(dice), 36)
        sum7 = [d for d in dice if sum(d) == 7]
        self.assertEqual(len(sum7), 6)
        self.assertEqual(F(len(sum7), 36), F(1, 6))
        sum5 = [d for d in dice if sum(d) == 5]
        self.assertEqual(len(sum5), 4)
        self.assertEqual(F(len(sum5), 36), F(1, 9))
        self.assertEqual(F(1, 6) + F(1, 6), F(1, 3))
        self.assertEqual(F(1, 6) * F(1, 6), F(1, 36))
        self.assertEqual(F(3, 6), F(1, 2))
        for s in ("6 ÷ 36 = 1/6", "2/6 = 1/3", "1/36", "4 ÷ 36 = 1/9", "<strong>1/9</strong>"):
            self.assertIn(s, html)

    def test_perm_comb(self):
        html = text("ch3_probability.html")
        self.assertEqual((perm(3, 2), comb(3, 2)), (6, 3))
        self.assertEqual((perm(5, 3), comb(5, 3)), (60, 10))
        self.assertEqual((perm(4, 2), comb(4, 2)), (12, 6))
        self.assertEqual(len(list(itertools.combinations("ABCD", 2))), 6)
        self.assertEqual(len(list(itertools.permutations("ABC", 2))), 6)
        for s in ("6 通り", "3 通り", "60 通り", "<strong>10</strong> 通り",
                  "(a) 6 通り、(b) 12 通り", "4 × 3 = 12 通り"):
            self.assertIn(s, html)

    def test_mini_discount(self):
        html = text("ch3_probability.html")
        self.assertEqual(F(3000) * F(7, 10), 2100)
        self.assertEqual(F(2100) * F(11, 10), 2310)
        self.assertIn("2,310 円", html)
        self.assertIn("2,100 円", html)


class Ch4UnitsMath(unittest.TestCase):
    def test_image_capacity(self):
        html = text("ch4_units.html")
        pixels = 1000 * 800
        bits = pixels * 24
        self.assertEqual((pixels, bits, bits // 8), (800_000, 19_200_000, 2_400_000))
        self.assertEqual(F(bits // 8, 1000 * 1000), F("2.4"))
        self.assertEqual(2 ** 24, 16_777_216)
        self.assertEqual(2 ** 8, 256)
        for s in ("800,000 ピクセル", "19,200,000 ビット", "2,400,000 バイト",
                  "2,400 KB", "<strong>2.4 MB</strong>", "16,777,216 色", "256 色"):
            self.assertIn(s, html)

    def test_transfer_time(self):
        html = text("ch4_units.html")
        mbit = F("2.4") * 8
        self.assertEqual(mbit, F("19.2"))
        self.assertEqual(mbit / 8, F("2.4"))
        self.assertEqual(F("2.4") / 8, F("0.3"))
        self.assertEqual(8 * F("0.8"), F("6.4"))
        self.assertEqual(mbit / F("6.4"), 3)
        for s in ("19.2 Mbit", "<strong>2.4 秒</strong>", "0.3 秒", "6.4 Mbps", "<strong>3 秒</strong>"):
            self.assertIn(s, html)

    def test_mini_questions(self):
        html = text("ch4_units.html")
        self.assertEqual((3 * 1000, 3 * 1000 * 1000, 3 * 1000 * 1000 * 8), (3000, 3_000_000, 24_000_000))
        px = 640 * 480
        self.assertEqual((px, px * 8, px * 8 // 8), (307_200, 2_457_600, 307_200))
        self.assertEqual((50 * 8, F(50 * 8, 20)), (400, 20))
        for s in ("3,000 KB、3,000,000 バイト、24,000,000 ビット", "307,200 バイト",
                  "2,457,600 ビット", "400 Mbit", "<strong>20 秒</strong>"):
            self.assertIn(s, html)
        self.assertEqual(F(50, 20), F("2.5"))
        self.assertIn("2.5 秒", html)

    def test_prefix_relations(self):
        self.assertEqual(10 ** 6 // 10 ** 3, 1000)  # 1 us = 1,000 ns
        self.assertIn("1,000 ns", text("ch4_units.html"))


class Ch5CalcPatternsMath(unittest.TestCase):
    def test_availability(self):
        html = text("ch5_calc_patterns.html")
        self.assertEqual(F(90, 90 + 10), F("0.9"))
        a, b = F("0.9"), F("0.8")
        self.assertEqual(a * b, F("0.72"))
        self.assertEqual(1 - (1 - a) * (1 - b), F("0.98"))
        self.assertEqual((1 - a, 1 - b, (1 - a) * (1 - b)), (F("0.1"), F("0.2"), F("0.02")))
        for s in ("90 + 10 = 100", "<strong>0.9</strong>", "<strong>0.72</strong>",
                  "<strong>0.98</strong>", "0.1 × 0.2 = 0.02", "1 − 0.02"):
            self.assertIn(s, html)

    def test_mini_questions(self):
        html = text("ch5_calc_patterns.html")
        self.assertEqual(F(200, 250), F("0.8"))
        a, b = F("0.95"), F("0.9")
        self.assertEqual(a * b, F("0.855"))
        self.assertEqual(1 - (1 - a) * (1 - b), F("0.995"))
        self.assertEqual((1 - a) * (1 - b), F("0.005"))
        par = 1 - (1 - F("0.8")) ** 2
        self.assertEqual(par, F("0.96"))
        self.assertEqual(F("0.9") * par, F("0.864"))
        for s in ("200 + 50 = 250", "200 ÷ 250 = 0.8", "(a) 0.855、(b) 0.995",
                  "0.05 × 0.1 = 0.005", "0.2 × 0.2 = 0.04", "0.9 × 0.96 = 0.864", "<strong>0.864</strong>"):
            self.assertIn(s, html)


if __name__ == "__main__":
    unittest.main()
