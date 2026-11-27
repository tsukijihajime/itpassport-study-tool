"""計算問題の検算。CHECKS[calc_id](question) -> 正解選択肢の index。

問題 dict は任意フィールド calc_args を持つ。
base_convert の契約:
  calc_args = {"text": "1010", "from": 2, "to": 10}
  text を from 進数として解釈し to 進数の文字列(英大文字)へ変換、
  choices のうち strip した値がその結果に等しい要素の index を返す。
  一致する選択肢がなければ ValueError。

数値比較系（以下 4 種）の共通ルール: 選択肢の文字列からカンマを除いた最初の数値
(例 "1,333個" -> 1333, "95%" -> 95) を取り出し、計算結果と相対/絶対誤差 1e-6 以内で
一致する選択肢の index を返す。一致なし、または複数一致は ValueError。

availability_series_parallel の契約:
  calc_args = {"expr": ["series", 0.9, ["parallel", 0.8, 0.8]]}
  expr は稼働率(数値) か ["series"|"parallel", expr, ...] の入れ子。
  series は積、parallel は 1 - Π(1 - 稼働率)。結果は 0〜1 の小数。

availability_mtbf の契約:
  calc_args = {"mtbf": 570, "mttr": 30}   稼働率 = mtbf / (mtbf + mttr) を百分率(%)で比較。

file_size の契約:
  calc_args = {"width": 800, "height": 600, "bits_per_pixel": 24, "divisor": 1000000}
  bytes = width * height * bits_per_pixel / 8、結果 = bytes / divisor（単位換算後の数値）。

break_even の契約:
  calc_args = {"price": 1000, "variable_cost": 600, "fixed_cost": 800000}
  損益分岐点の販売数量 = fixed_cost / (price - variable_cost)。price <= variable_cost は ValueError。

base_add の契約:
  calc_args = {"text_a": "3A", "text_b": "1F", "base": 16}
  2 数を base 進数として解釈して足し、base 進数の文字列(英大文字)にして、
  strip した選択肢と完全一致する index を返す。一致なしは ValueError。

cpu_mips の契約:
  calc_args = {"clock_mhz": 2000, "cpi": 4}   MIPS = clock_mhz / cpi（cpi は 1 命令あたりの平均クロック数、0 以下は ValueError）。数値比較系の共通ルール。

storage_count の契約:
  calc_args = {"total": 16000, "each": 3}   個数 = floor(total / each)（単位は呼び出し側でそろえる）。数値比較系の共通ルール。

raid_capacity の契約:
  calc_args = {"level": 5, "disks": 4, "size": 2}   使える容量 = RAID0: disks*size、RAID1: disks/2*size（disks は偶数）、
  RAID5: (disks-1)*size（disks>=3）、RAID6: (disks-2)*size（disks>=4）、RAID10: disks/2*size（disks は 4 以上の偶数）。
  それ以外の level や条件違反は ValueError。数値比較系の共通ルール。
"""
import math
import re

_DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def _to_base(n, base):
    if n == 0:
        return "0"
    out = []
    while n:
        n, r = divmod(n, base)
        out.append(_DIGITS[r])
    return "".join(reversed(out))


def base_convert(q):
    a = q["calc_args"]
    result = _to_base(int(a["text"], a["from"]), a["to"])
    for i, c in enumerate(q["choices"]):
        if str(c).strip() == result:
            return i
    raise ValueError(f"変換結果 {result} に一致する選択肢がない")


_NUM = re.compile(r"-?\d+(?:\.\d+)?")


def _match_number(q, value):
    hits = []
    for i, c in enumerate(q["choices"]):
        m = _NUM.search(str(c).replace(",", ""))
        if m and math.isclose(float(m.group()), value, rel_tol=1e-6, abs_tol=1e-6):
            hits.append(i)
    if len(hits) != 1:
        raise ValueError(f"計算結果 {value} に一致する選択肢が {len(hits)} 個ある（1 個でなければならない）")
    return hits[0]


def _avail(expr):
    if isinstance(expr, (int, float)) and not isinstance(expr, bool):
        return float(expr)
    kind, *parts = expr
    vals = [_avail(p) for p in parts]
    if kind == "series":
        out = 1.0
        for v in vals:
            out *= v
        return out
    if kind == "parallel":
        out = 1.0
        for v in vals:
            out *= (1.0 - v)
        return 1.0 - out
    raise ValueError(f"未知の構成種別 {kind!r}")


def availability_series_parallel(q):
    return _match_number(q, _avail(q["calc_args"]["expr"]))


def availability_mtbf(q):
    a = q["calc_args"]
    return _match_number(q, a["mtbf"] / (a["mtbf"] + a["mttr"]) * 100)


def file_size(q):
    a = q["calc_args"]
    return _match_number(q, a["width"] * a["height"] * a["bits_per_pixel"] / 8 / a["divisor"])


def break_even(q):
    a = q["calc_args"]
    margin = a["price"] - a["variable_cost"]
    if margin <= 0:
        raise ValueError("単価が変動費以下では損益分岐点が定まらない")
    return _match_number(q, a["fixed_cost"] / margin)


def base_add(q):
    a = q["calc_args"]
    base = a["base"]
    result = _to_base(int(a["text_a"], base) + int(a["text_b"], base), base)
    for i, c in enumerate(q["choices"]):
        if str(c).strip() == result:
            return i
    raise ValueError(f"加算結果 {result} に一致する選択肢がない")


def cpu_mips(q):
    a = q["calc_args"]
    if a["cpi"] <= 0:
        raise ValueError("cpi は正でなければならない")
    return _match_number(q, a["clock_mhz"] / a["cpi"])


def storage_count(q):
    a = q["calc_args"]
    return _match_number(q, a["total"] // a["each"])


def raid_capacity(q):
    a = q["calc_args"]
    lv, n, s = a["level"], a["disks"], a["size"]
    if lv == 0 and n >= 2:
        cap = n * s
    elif lv == 1 and n >= 2 and n % 2 == 0:
        cap = n // 2 * s
    elif lv == 5 and n >= 3:
        cap = (n - 1) * s
    elif lv == 6 and n >= 4:
        cap = (n - 2) * s
    elif lv == 10 and n >= 4 and n % 2 == 0:
        cap = n // 2 * s
    else:
        raise ValueError(f"未対応の RAID 構成 level={lv} disks={n}")
    return _match_number(q, cap)


CHECKS = {
    "base_convert": base_convert,
    "availability_series_parallel": availability_series_parallel,
    "availability_mtbf": availability_mtbf,
    "file_size": file_size,
    "break_even": break_even,
    "base_add": base_add,
    "cpu_mips": cpu_mips,
    "storage_count": storage_count,
    "raid_capacity": raid_capacity,
}
