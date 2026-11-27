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

    def test_new_registered(self):
        for k in ("base_add", "cpu_mips", "storage_count", "raid_capacity"):
            self.assertIn(k, CHECKS)

    def test_base_add(self):
        # 3A + 1F = 58 + 31 = 89 = 0x59
        a = {"text_a": "3A", "text_b": "1F", "base": 16}
        self.assertEqual(2, CHECKS["base_add"](q(a, ["49", "5A", "59", "4F"])))
        # 2進: 1011 + 0110 = 10001
        a = {"text_a": "1011", "text_b": "0110", "base": 2}
        self.assertEqual(0, CHECKS["base_add"](q(a, ["10001", "10000", "1111", "11001"])))
        with self.assertRaises(ValueError):
            CHECKS["base_add"](q(a, ["1", "2", "3", "4"]))

    def test_cpu_mips(self):
        a = {"clock_mhz": 2000, "cpi": 4}  # 500 MIPS
        self.assertEqual(1, CHECKS["cpu_mips"](q(a, ["250MIPS", "500MIPS", "2,000MIPS", "8,000MIPS"])))
        with self.assertRaises(ValueError):
            CHECKS["cpu_mips"](q({"clock_mhz": 2000, "cpi": 0}, ["1", "2", "3", "4"]))

    def test_storage_count(self):
        a = {"total": 16000, "each": 3}  # 5333.33 -> 5333（切り捨て）
        self.assertEqual(2, CHECKS["storage_count"](q(a, ["5,334枚", "5,000枚", "5,333枚", "4,800枚"])))

    def test_raid_capacity(self):
        self.assertEqual(1, CHECKS["raid_capacity"](q({"level": 5, "disks": 4, "size": 2}, ["8TB", "6TB", "4TB", "2TB"])))
        self.assertEqual(3, CHECKS["raid_capacity"](q({"level": 1, "disks": 2, "size": 2}, ["4TB", "6TB", "1TB", "2TB"])))
        self.assertEqual(0, CHECKS["raid_capacity"](q({"level": 0, "disks": 3, "size": 2}, ["6TB", "4TB", "2TB", "8TB"])))
        with self.assertRaises(ValueError):
            CHECKS["raid_capacity"](q({"level": 7, "disks": 3, "size": 2}, ["1", "2", "3", "4"]))


if __name__ == "__main__":
    unittest.main()
