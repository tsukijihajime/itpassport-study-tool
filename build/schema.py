"""データ検証。エラー文は日本語で「どの id の何が悪いか」を含める。

用語: id, name, name_en, domain, category, importance, desc, plain, related
問題: id, domain, category, q, choices(4), answer(0-3), explanation,
      wrong_notes(4, 正解位置は ""), terms, difficulty(1-3),
      review_status("draft"|"reviewed"), created("YYYY-MM-DD")
  任意: calc_id (tools.calc_checks.CHECKS のキー), calc_args (calc_id の引数 dict),
        figure (SVG 文字列。"<svg" で始まり script / on*= / javascript: / foreignObject 禁止),
        figure_alt (figure があるとき必須。図の代替テキスト、空でない文字列)
"""
import re

DOMAINS = {"strategy": "ストラテジ系", "management": "マネジメント系", "technology": "テクノロジ系"}
IMPORTANCE = ("◎", "○", "△")
REVIEW_STATUS = ("draft", "reviewed")
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_FIGURE_FORBIDDEN = (
    (re.compile(r"<\s*script", re.I), "<script"),
    (re.compile(r"[\s\"'/]on\w+\s*=", re.I), "on*= イベントハンドラ属性"),
    (re.compile(r"javascript\s*:", re.I), "javascript:"),
    (re.compile(r"<\s*foreignObject", re.I), "<foreignObject"),
)

TERM_FIELDS = ("id", "name", "name_en", "domain", "category", "importance", "desc", "plain", "related")
QUESTION_FIELDS = ("id", "domain", "category", "q", "choices", "answer", "explanation",
                   "wrong_notes", "terms", "difficulty", "review_status", "created")


def _missing(item, fields, label):
    ident = item.get("id", "(id なし)")
    return [f"{label} {ident}: 必須フィールド {f} がない" for f in fields if f not in item]


def validate_terms(terms):
    errors, seen = [], set()
    ids = {t.get("id") for t in terms}
    for t in terms:
        miss = _missing(t, TERM_FIELDS, "用語")
        errors += miss
        if miss:
            continue
        i = t["id"]
        if i in seen:
            errors.append(f"用語 {i}: id が重複している")
        seen.add(i)
        if t["domain"] not in DOMAINS:
            errors.append(f"用語 {i}: domain が不正 ({t['domain']!r})")
        if t["importance"] not in IMPORTANCE:
            errors.append(f"用語 {i}: importance が不正 ({t['importance']!r})")
        if not isinstance(t["related"], list):
            errors.append(f"用語 {i}: related はリストでなければならない")
        else:
            for r in t["related"]:
                if r not in ids:
                    errors.append(f"用語 {i}: related に存在しない用語 id {r!r}")
    return errors


def validate_questions(questions, term_ids):
    from tools.calc_checks import CHECKS

    errors, seen = [], set()
    for q in questions:
        miss = _missing(q, QUESTION_FIELDS, "問題")
        errors += miss
        if miss:
            continue
        i = q["id"]
        if i in seen:
            errors.append(f"問題 {i}: id が重複している")
        seen.add(i)
        if q["domain"] not in DOMAINS:
            errors.append(f"問題 {i}: domain が不正 ({q['domain']!r})")
        choices_ok = isinstance(q["choices"], list) and len(q["choices"]) == 4
        if not choices_ok:
            errors.append(f"問題 {i}: choices は 4 個でなければならない")
        ans = q["answer"]
        ans_ok = isinstance(ans, int) and not isinstance(ans, bool) and 0 <= ans <= 3
        if not ans_ok:
            errors.append(f"問題 {i}: answer は 0〜3 でなければならない ({ans!r})")
        wn = q["wrong_notes"]
        if not (isinstance(wn, list) and len(wn) == 4):
            errors.append(f"問題 {i}: wrong_notes は 4 個でなければならない")
        elif ans_ok and wn[ans] != "":
            errors.append(f"問題 {i}: wrong_notes の正解位置 [{ans}] は空文字でなければならない")
        for t in q["terms"]:
            if t not in term_ids:
                errors.append(f"問題 {i}: terms に存在しない用語 id {t!r}")
        if q["difficulty"] not in (1, 2, 3):
            errors.append(f"問題 {i}: difficulty は 1〜3 でなければならない ({q['difficulty']!r})")
        if q["review_status"] not in REVIEW_STATUS:
            errors.append(f"問題 {i}: review_status が不正 ({q['review_status']!r})")
        if not (isinstance(q["created"], str) and _DATE.match(q["created"])):
            errors.append(f"問題 {i}: created は YYYY-MM-DD 形式でなければならない")
        if "figure" in q:
            fig = q["figure"]
            if not (isinstance(fig, str) and fig.lstrip().startswith("<svg")):
                errors.append(f"問題 {i}: figure は <svg で始まる文字列でなければならない")
            else:
                for pat, label in _FIGURE_FORBIDDEN:
                    if pat.search(fig):
                        errors.append(f"問題 {i}: figure に使用できない記述 {label} が含まれる")
            alt = q.get("figure_alt")
            if not (isinstance(alt, str) and alt.strip()):
                errors.append(f"問題 {i}: figure があるとき figure_alt（空でない文字列）が必要")
        cid = q.get("calc_id")
        if cid is not None:
            if cid not in CHECKS:
                errors.append(f"問題 {i}: calc_id {cid!r} が CHECKS に未登録")
            elif ans_ok and choices_ok:
                try:
                    got = CHECKS[cid](q)
                except Exception as e:  # 検証側で原因を示す
                    errors.append(f"問題 {i}: calc_id {cid!r} の計算に失敗 ({e})")
                else:
                    if got != ans:
                        errors.append(f"問題 {i}: calc 検算の正解 index {got} が answer {ans} と不一致")
    return errors
