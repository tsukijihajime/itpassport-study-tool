"""計算問題の検算。CHECKS[calc_id](question) -> 正解選択肢の index。

問題 dict は任意フィールド calc_args を持つ。
base_convert の契約:
  calc_args = {"text": "1010", "from": 2, "to": 10}
  text を from 進数として解釈し to 進数の文字列(英大文字)へ変換、
  choices のうち strip した値がその結果に等しい要素の index を返す。
  一致する選択肢がなければ ValueError。
"""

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


CHECKS = {"base_convert": base_convert}
