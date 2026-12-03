"""データ検証。エラー文は日本語で「どの id の何が悪いか」を含める。

用語: id, name, name_en, domain, category, importance, desc, plain, related,
      review_status("draft"|"reviewed")
  任意: aliases (文字列のリスト。略称・フルスペル・別表記。用語クイズで伏せ、用語集の検索に使う)
問題: id, domain, category, q, choices(4), answer(0-3), explanation,
      wrong_notes(4, 正解位置は ""), terms, difficulty(1-3),
      review_status("draft"|"reviewed"), created("YYYY-MM-DD")
  任意: calc_id (tools.calc_checks.CHECKS のキー), calc_args (calc_id の引数 dict),
        figure (SVG 文字列。許可リスト方式: 厳格 XML、許可要素/属性のみ、実体参照・href・style・外部参照禁止),
        figure_alt (figure があるとき必須。図の代替テキスト、空でない文字列)
過去問（data/past/*.json）は問題の項目に加えて exam, exam_label, no, source が必須
  （id は p<回>-<3 桁の問番号>）。任意: source_note（改変の注記）, needs_reference（出題資料の参照が前提, bool）
出題資料（data/past/<回>-reference.json）: exam, title, sections[{heading, html}]（html は許可タグ・属性・実体参照のみ）
"""
import re
from html.parser import HTMLParser

DOMAINS = {"strategy": "ストラテジ系", "management": "マネジメント系", "technology": "テクノロジ系"}
IMPORTANCE = ("◎", "○", "△")
REVIEW_STATUS = ("draft", "reviewed")
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_SVG_NS = "http://www.w3.org/2000/svg"
_FIG_ELEMENTS = frozenset((
    "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
    "text", "tspan", "title", "desc", "defs", "marker"))
_FIG_ATTRS = frozenset((
    "viewBox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
    "d", "points", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
    "stroke-dasharray", "transform", "text-anchor", "font-size", "font-family", "font-weight",
    "dominant-baseline", "id", "class", "marker-end", "marker-start", "orient", "refX", "refY",
    "markerWidth", "markerHeight", "markerUnits", "xmlns", "role", "aria-label", "aria-hidden",
    "focusable"))
_URL_REF = re.compile(r"url\(([^)]*)\)", re.I)


def _figure_errors(fig):
    """figure（SVG 文字列）を許可リスト方式で検査し、不正な点の説明リストを返す。"""
    import xml.etree.ElementTree as ET

    low = fig.lower()
    if not fig.lstrip().startswith("<svg"):
        return ["<svg で始まる文字列でなければならない"]
    for token, label in (("<!", "DOCTYPE・ENTITY・コメント・CDATA（<! で始まる記述）"),
                         ("<?", "処理命令（<? で始まる記述）"),
                         ("&", "実体参照（&）")):
        if token in low:
            return [f"{label}は使用できない"]
    try:
        root = ET.fromstring(fig)
    except ET.ParseError as e:
        return [f"XML として解析できない（{e}）"]
    errors = []
    for el in root.iter():
        tag = el.tag
        if not isinstance(tag, str):
            errors.append("コメント等の要素は使用できない")
            continue
        ns, _, local = tag.rpartition("}")
        if ns and ns != "{" + _SVG_NS:
            errors.append(f"許可されていない名前空間の要素 {tag} がある")
            continue
        if local not in _FIG_ELEMENTS:
            errors.append(f"許可されていない要素 <{local}> がある")
        for name, value in el.attrib.items():
            if name not in _FIG_ATTRS:
                errors.append(f"許可されていない属性 {name} がある（<{local}>）")
                continue
            v = "".join(ch for ch in value if not ch.isspace() and ord(ch) > 31).lower()
            if "javascript:" in v or "data:" in v:
                errors.append(f"属性 {name} の値に javascript: / data: が含まれる")
            for ref in _URL_REF.findall(value):
                if not re.fullmatch(r"#[\w.-]+", ref.strip().strip("'\"")):
                    errors.append(f"属性 {name} に外部参照の url() がある")
            if "url(" in value.lower() and not _URL_REF.search(value):
                errors.append(f"属性 {name} の url() が不正")
    if root.tail and root.tail.strip():
        errors.append("</svg> の後ろに余分な内容がある")
    return errors


TERM_FIELDS = ("id", "name", "name_en", "domain", "category", "importance", "desc", "plain", "related",
               "review_status")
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
        if t["review_status"] not in REVIEW_STATUS:
            errors.append(f"用語 {i}: review_status が不正 ({t['review_status']!r})")
        if "aliases" in t:
            al = t["aliases"]
            if not (isinstance(al, list) and all(isinstance(a, str) and a.strip() for a in al)):
                errors.append(f"用語 {i}: aliases は空でない文字列のリストでなければならない")
        if not isinstance(t["related"], list):
            errors.append(f"用語 {i}: related はリストでなければならない")
        else:
            for r in t["related"]:
                if r not in ids:
                    errors.append(f"用語 {i}: related に存在しない用語 id {r!r}")
    return errors


_PAST_ID = re.compile(r"^p([0-9A-Za-z_]+)-(\d{3})$")


def _nonblank(v):
    return isinstance(v, str) and bool(v.strip())


def _past_errors(q):
    """過去問の追加フィールドの検査（必須項目の存在は呼び出し側で確認済み）。"""
    i, errors = q["id"], []
    for f in ("exam", "exam_label", "source"):
        if not _nonblank(q[f]):
            errors.append(f"問題 {i}: {f} は空でない文字列でなければならない")
    no = q["no"]
    no_ok = isinstance(no, int) and not isinstance(no, bool) and no >= 1
    if not no_ok:
        errors.append(f"問題 {i}: no は 1 以上の整数でなければならない ({no!r})")
    m = _PAST_ID.match(i) if isinstance(i, str) else None
    if not m:
        errors.append(f"問題 {i}: 過去問の id は p<回>-<3 桁の問番号> の形式でなければならない")
    else:
        if m.group(1) != q["exam"]:
            errors.append(f"問題 {i}: id の回 {m.group(1)!r} が exam {q['exam']!r} と一致しない")
        if no_ok and int(m.group(2)) != no:
            errors.append(f"問題 {i}: id の問番号が no ({no}) と一致しない")
    if "source_note" in q and not isinstance(q["source_note"], str):
        errors.append(f"問題 {i}: source_note は文字列でなければならない")
    if "needs_reference" in q and not isinstance(q["needs_reference"], bool):
        errors.append(f"問題 {i}: needs_reference は true / false でなければならない")
    return errors


PAST_FIELDS = ("exam", "exam_label", "no", "source")
_PAST_TAGS = frozenset(("p", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "code", "br",
                        "strong", "em", "sup", "sub"))
_PAST_VOID = frozenset(("br",))
_PAST_ATTRS = {"th": ("colspan", "rowspan"), "td": ("colspan", "rowspan")}
_BARE_AMP = re.compile(r"&(?!(?:lt|gt|amp);)")


class _RefHTMLChecker(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.errors, self.stack = [], []

    def handle_starttag(self, tag, attrs):
        if tag not in _PAST_TAGS:
            self.errors.append(f"許可されていないタグ <{tag}> がある")
            return
        for name, value in attrs:
            if name not in _PAST_ATTRS.get(tag, ()):
                self.errors.append(f"許可されていない属性 {name} がある（<{tag}>）")
            elif not (value or "").isdigit():
                self.errors.append(f"属性 {name} は数字でなければならない（<{tag}>）")
        if tag not in _PAST_VOID:
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag in _PAST_TAGS and tag not in _PAST_VOID:
            self.stack.pop()

    def handle_endtag(self, tag):
        if tag in _PAST_VOID:
            return
        if tag not in _PAST_TAGS:
            self.errors.append(f"許可されていないタグ </{tag}> がある")
        elif not self.stack or self.stack[-1] != tag:
            self.errors.append(f"終了タグ </{tag}> の対応が取れない")
        else:
            self.stack.pop()

    def handle_data(self, data):
        if "<" in data:
            self.errors.append("本文に生の < がある（&lt; を使う）")

    def handle_comment(self, data):
        self.errors.append("HTML コメントは使用できない")

    def handle_decl(self, decl):
        self.errors.append("宣言（<!...>）は使用できない")

    def handle_pi(self, data):
        self.errors.append("処理命令は使用できない")

    def unknown_decl(self, data):
        self.errors.append("宣言（<![...）は使用できない")


def _reference_html_errors(h):
    errors = []
    if _BARE_AMP.search(h):
        errors.append("実体参照は &lt; &gt; &amp; だけが使える（それ以外の & は不可）")
    c = _RefHTMLChecker()
    c.feed(h)
    c.close()
    errors += c.errors
    if c.stack:
        errors.append(f"閉じられていないタグ <{c.stack[-1]}> がある")
    out = []
    for e in errors:
        if e not in out:
            out.append(e)
    return out


def validate_reference(ref):
    """出題資料 {exam, title, sections:[{heading, html}]} を検査し、問題点の説明リストを返す。"""
    if not isinstance(ref, dict):
        return ["出題資料: オブジェクトでなければならない"]
    errors = []
    ident = ref["exam"] if _nonblank(ref.get("exam")) else "(exam なし)"
    if not _nonblank(ref.get("exam")):
        errors.append(f"出題資料 {ident}: exam は空でない文字列でなければならない")
    if not _nonblank(ref.get("title")):
        errors.append(f"出題資料 {ident}: title は空でない文字列でなければならない")
    secs = ref.get("sections")
    if not (isinstance(secs, list) and secs):
        errors.append(f"出題資料 {ident}: sections は 1 件以上のリストでなければならない")
        return errors
    for n, s in enumerate(secs, 1):
        if not (isinstance(s, dict) and _nonblank(s.get("heading")) and _nonblank(s.get("html"))):
            errors.append(f"出題資料 {ident}: sections[{n}] は空でない heading と html が必要")
            continue
        for msg in _reference_html_errors(s["html"]):
            errors.append(f"出題資料 {ident}: sections[{n}] の html が不正: {msg}")
    return errors


def validate_questions(questions, term_ids, past=()):
    """past: questions に含まれる過去問（追加フィールドも検査する。id 重複は自作と過去問を通じて検査）。"""
    from tools.calc_checks import CHECKS

    errors, seen = [], set()
    past_ids = {id(q) for q in past}
    for q in questions:
        is_past = id(q) in past_ids
        miss = _missing(q, QUESTION_FIELDS + (PAST_FIELDS if is_past else ()), "問題")
        errors += miss
        if miss:
            continue
        i = q["id"]
        if i in seen:
            errors.append(f"問題 {i}: id が重複している")
        seen.add(i)
        if is_past:
            errors += _past_errors(q)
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
            if not isinstance(fig, str):
                errors.append(f"問題 {i}: figure は文字列でなければならない")
            else:
                for msg in _figure_errors(fig):
                    errors.append(f"問題 {i}: figure が不正: {msg}")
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
