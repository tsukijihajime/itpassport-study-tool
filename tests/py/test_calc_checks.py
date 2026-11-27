import unittest

from tools.calc_checks import CHECKS


def q(args, choices):
    return {"calc_args": args, "choices": choices}


class TestCalcChecks(unittest.TestCase):
    def test_registered(self):
        for k in ("base_convert", "availability_series_parallel", "availability_mtbf",
                  "file_size", "break_even"):
            self.assertIn(k, CHECKS)

    def test_series_parallel(self):
        # 0.9 直列 (0.8 並列 0.8) = 0.9 * (1 - 0.2*0.2) = 0.864
        a = {"expr": ["series", 0.9, ["parallel", 0.8, 0.8]]}
        self.assertEqual(2, CHECKS["availability_series_parallel"](q(a, ["0.72", "0.96", "0.864", "0.576"])))
        # 並列のみ: 1 - 0.5*0.5 = 0.75
        a = {"expr": ["parallel", 0.5, 0.5]}
        self.assertEqual(0, CHECKS["availability_series_parallel"](q(a, ["0.75", "0.25", "0.5", "1.0"])))

    def test_series_parallel_no_match(self):
        a = {"expr": ["series", 0.5, 0.5]}
        with self.assertRaises(ValueError):
            CHECKS["availability_series_parallel"](q(a, ["0.1", "0.2", "0.3", "0.4"]))

    def test_mtbf_percent(self):
        a = {"mtbf": 570, "mttr": 30}  # 570/600 = 95%
        self.assertEqual(0, CHECKS["availability_mtbf"](q(a, ["95%", "5%", "94.7%", "98%"])))

    def test_file_size(self):
        a = {"width": 800, "height": 600, "bits_per_pixel": 24, "divisor": 1000000}  # 1.44 MB
        self.assertEqual(1, CHECKS["file_size"](q(a, ["11.52MB", "1.44MB", "0.48MB", "0.18MB"])))

    def test_break_even_with_comma(self):
        a = {"price": 1000, "variable_cost": 600, "fixed_cost": 800000}  # 2000 個
        self.assertEqual(3, CHECKS["break_even"](q(a, ["1,333個", "800個", "4,000個", "2,000個"])))


if __name__ == "__main__":
    unittest.main()
