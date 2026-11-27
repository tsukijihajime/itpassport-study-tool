"""静的サイトのビルド。python -m build.build（公開: ルートへ） / --include-unreviewed（プレビュー: _preview/ へ）"""
import argparse
import html
import json
import math
import re
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional

from build.loader import load_questions, load_terms
from build.render import embed_json, render_page
from build.schema import DOMAINS, validate_questions, validate_terms

SITE_TITLE = "ITパスポート学習サイト"


@dataclass
class Page:
    """ページ定義。filename 出力名 / label ナビ表示 / template テンプレート名。
    context(ctx) は {{key}} 置換用 dict、data(ctx) は埋め込む JSON（None なら埋め込まない）。
    is_available(ctx) が False のページは生成せずナビにも出さない。
    """
    filename: str
    label: str
    template: str
    context: Callable[[dict], dict] = lambda ctx: {}
    data: Optional[Callable[[dict], object]] = None
    is_available: Callable[[dict], bool] = lambda ctx: True
    title: Optional[str] = None


DRAFT_MARKER = "<!-- draft -->"
# 最初の空でない行の先頭にある draft マーカー（大文字小文字・空白の有無を問わない。直後に改行がなくてもよい）
_DRAFT_HEAD = re.compile(r"<!--\s*draft\s*-->", re.I)
# HTML コメント（閉じていないコメントはファイル末尾まで）。draft を含むものを全体から探す
_COMMENT = re.compile(r"<!--(.*?)(?:-->|\Z)", re.S)
_DRAFT_WORD = re.compile(r"draft", re.I)
_CHAPTER_HEADING = re.compile(r'<h2\b[^>]*\bid="([^"]+)"[^>]*>(.*?)</h2>', re.S)


class ChapterError(ValueError):
    """章ファイルの draft マーカーが判定できない（公開してよいか分からない）。"""


def _is_draft_chapter(name, text):
    """最初の空でない行が draft マーカーで始まれば True。
    章ファイル全体を見て、その先頭マーカー以外に draft を含む HTML コメントが 1 つでもあれば
    ChapterError（公開しない側に倒す。本文中の単語や属性値の draft、draft を含まないコメントは対象外）。"""
    lines = text.split(chr(10))
    idx = next((i for i, line in enumerate(lines) if line.strip()), None)
    if idx is None:
        return False
    head = lines[idx].strip()
    is_draft = bool(_DRAFT_HEAD.match(head))
    marker_at = None
    if is_draft:
        marker_at = sum(len(line) + 1 for line in lines[:idx]) + len(lines[idx]) - len(lines[idx].lstrip())
    for m in _COMMENT.finditer(text):
        if m.start() == marker_at or not _DRAFT_WORD.search(m.group(1)):
            continue
        lineno = text.count(chr(10), 0, m.start()) + 1
        raise ChapterError(
            f"入門講座の章 {name} の {lineno} 行目に draft を含むコメントがあるが、最初の行の draft マーカー"
            f"（{DRAFT_MARKER}）として判定できない。下書きなら最初の行だけを {DRAFT_MARKER} にし、"
            "公開するならそのコメントを削除してください。")
    return is_draft


def _primer_chapters(root, include_unreviewed):
    """data/primer/ch*.html をファイル名順に読む（utf-8-sig）。draft 章は公開ビルドで除外。
    戻り値: (全章ファイル数, [(ファイル名, 本文)])。マーカーが判定できない章があれば ChapterError。"""
    pdir = Path(root) / "data" / "primer"
    files = sorted(pdir.glob("ch*.html")) if pdir.is_dir() else []
    chapters = []
    for f in files:
        text = f.read_text(encoding="utf-8-sig")
        draft = _is_draft_chapter(f.name, text)
        if draft and not include_unreviewed:
            continue
        chapters.append((f.name, text))
    return len(files), chapters


def _primer_context(ctx):
    toc, bodies = [], []
    for _name, text in ctx["primer_chapters"]:
        m = _CHAPTER_HEADING.search(text)
        toc.append(f'<li><a href="#{html.escape(m.group(1))}">{m.group(2)}</a></li>')
        bodies.append(text)
    return {
        "toc": chr(10).join(toc),
        "chapters": chr(10).join(bodies),
        "page_scripts": '<script src="assets/js/radix.js"></script>'
                        '<script src="assets/js/primer.js"></script>',
    }


_PRACTICE_APP = """<section id="practice-app" class="quiz" aria-label="問題演習">
  <div id="practice-setup" class="quiz-card">
    <div class="field-row">
      <label class="field">分野
        <select id="practice-domain">
          <option value="">全分野</option>
          <option value="strategy">ストラテジ系</option>
          <option value="management">マネジメント系</option>
          <option value="technology">テクノロジ系</option>
        </select>
      </label>
      <label class="field">中分類
        <select id="practice-category"><option value="">すべて</option></select>
      </label>
    </div>
    <label class="check"><input type="checkbox" id="practice-unanswered" checked> まだ解いていない問題を先に出す</label>
    <p id="practice-match" class="muted"></p>
    <button type="button" id="practice-start" class="quiz-next">開始</button>
  </div>
  <div id="practice-status" class="quiz-status" hidden>
    <span id="practice-progress">-</span>
    <span>経過時間 <span id="practice-time">00:00</span></span>
    <span id="practice-accuracy">正答率 -</span>
  </div>
  <div id="practice-card" class="quiz-card" hidden>
    <p class="quiz-label">最も適切なものを選んでください。</p>
    <p id="practice-stem" class="quiz-prompt" tabindex="-1"></p>
    <div id="practice-figure" class="practice-figure" hidden></div>
    <ul id="practice-choices" class="quiz-choices"></ul>
    <div id="practice-feedback" class="quiz-feedback" role="status" aria-live="polite" hidden></div>
  </div>
  <div id="practice-summary" class="quiz-card" hidden></div>
</section>
<noscript><p>問題演習には JavaScript が必要です。</p></noscript>"""


def _has_questions(ctx):
    """問題演習・復習は、含めた問題が 1 件以上あるときだけ生成する。"""
    return len(ctx["questions"]) >= 1


def _practice_context(ctx):
    return {"app": _PRACTICE_APP,
            "page_scripts": '<script src="assets/js/qview.js"></script>'
                            '<script src="assets/js/practice.js"></script>'}


def _practice_data(ctx):
    used = {t for q in ctx["questions"] for t in q["terms"]}
    return {"questions": ctx["questions"],
            "terms": [{"id": t["id"], "name": t["name"]} for t in ctx["terms"] if t["id"] in used]}


_REVIEW_APP = """<section id="review-app" class="quiz" aria-label="復習">
  <h2 id="review-head" hidden></h2>
  <div class="quiz-status"><span id="review-progress" hidden>-</span></div>
  <div id="review-empty" class="quiz-card" hidden>
    <p class="quiz-score">復習する問題はありません。{{practice_link}}</p>
  </div>
  <div id="review-card" class="quiz-card" hidden>
    <p class="quiz-label">最も適切なものを選んでください。</p>
    <p id="review-stem" class="quiz-prompt" tabindex="-1"></p>
    <div id="review-figure" class="practice-figure" hidden></div>
    <ul id="review-choices" class="quiz-choices"></ul>
    <div id="review-feedback" class="quiz-feedback" role="status" aria-live="polite" hidden></div>
  </div>
  <div id="review-summary" class="quiz-card" hidden></div>
</section>
<noscript><p>復習には JavaScript が必要です。</p></noscript>"""


def _review_context(ctx):
    has_practice = any(p.filename == "practice.html" and p.is_available(ctx) for p in PAGES)
    link = '<a href="practice.html">問題演習に進みましょう</a>' if has_practice else ""
    return {"app": _REVIEW_APP.replace("{{practice_link}}", link),
            "page_scripts": '<script src="assets/js/qview.js"></script>'
                            '<script src="assets/js/review.js"></script>'}


def _load_exam_spec(root):
    """data/exam_spec.json を読む。無い・壊れている場合は None（模擬試験は生成しない）。"""
    path = Path(root) / "data" / "exam_spec.json"
    if not path.is_file():
        return None
    try:
        spec = json.loads(path.read_text(encoding="utf-8"))
    except ValueError:
        return None
    return spec if isinstance(spec, dict) and isinstance(spec.get("domains"), dict) else None


def _is_int(v):
    """bool でない int（json の NaN・Infinity は float なので通らない）。"""
    return isinstance(v, int) and not isinstance(v, bool)


def _mock_available(ctx):
    """含める問題プールが spec.domains の分野別必要数を全て満たすときだけ模擬試験を出す。
    spec 自体が不正（分野が既知でない・必要数が 1 以上の整数でない・minutes が有限の正の数でない・
    totalQuestions が分野合計と一致しない）なら出さない。"""
    spec = ctx["exam_spec"]
    if not isinstance(spec, dict):
        return False
    minutes = spec.get("minutes")
    if (isinstance(minutes, bool) or not isinstance(minutes, (int, float))
            or not math.isfinite(minutes) or minutes <= 0):
        return False
    need = spec.get("domains")
    if not isinstance(need, dict) or not need:
        return False
    if not all(d in DOMAINS and _is_int(n) and n >= 1 for d, n in need.items()):
        return False
    total = spec.get("totalQuestions")
    if not _is_int(total) or total != sum(need.values()):
        return False
    counts = {}
    for q in ctx["questions"]:
        counts[q["domain"]] = counts.get(q["domain"], 0) + 1
    return all(counts.get(d, 0) >= n for d, n in need.items())


def _mock_data(ctx):
    data = _practice_data(ctx)
    data["spec"] = ctx["exam_spec"]
    return data


_CARDS = [
    ("primer.html", "STEP 1", "入門", "ITの計算の基礎（進数・論理演算・割合・単位）を、ゼロから学びます。"),
    ("glossary.html", "STEP 2", "用語", "用語集とクイズで、頻出用語を覚えます。"),
    ("practice.html", "STEP 3", "演習", "分野別の問題を解いて、理解を確かめます。"),
    ("mock.html", "STEP 4", "模擬試験", "本番を想定した形式で、実力を測ります。"),
]


def _index_context(ctx):
    """ステップカード。生成されるページはリンク付き、生成されないページは「準備中」表示にする。"""
    live = {p.filename for p in PAGES if p.is_available(ctx)}
    cards = []
    for filename, step, name, desc in _CARDS:
        if filename in live:
            head = f'<h2><a href="{filename}">{name}</a></h2>'
            cls = "card"
        else:
            head = f'<h2>{name} <span class="soon">準備中</span></h2>'
            cls = "card card-soon"
        cards.append(f'  <li class="{cls}"><span class="step">{step}</span>{head}<p>{desc}</p></li>')
    return {"cards": chr(10).join(cards),
            "page_scripts": '<script src="assets/js/home.js"></script>'}


QUIZ_MIN_TERMS = 4  # 用語クイズは 4 択なので、含めた用語が 4 語以上のときだけ生成する

# 新ページは PAGES.append(Page(...)) の数行で追加する。順序がナビ順。
PAGES = [
    Page("index.html", "トップ", "index.html", title=SITE_TITLE,
         context=_index_context),
    Page("primer.html", "入門", "primer.html", context=_primer_context,
         is_available=lambda ctx: bool(ctx["primer_chapters"])),
    Page("glossary.html", "用語集", "glossary.html",
         context=lambda ctx: {"page_scripts": '<script src="assets/js/glossary.js"></script>'},
         data=lambda ctx: ctx["terms"],
         is_available=lambda ctx: len(ctx["terms"]) >= 1),
    Page("quiz.html", "用語クイズ", "quiz.html",
         context=lambda ctx: {"page_scripts": '<script src="assets/js/quizcore.js"></script>'
                                              '<script src="assets/js/termquiz.js"></script>'},
         data=lambda ctx: ctx["terms"],
         is_available=lambda ctx: len(ctx["terms"]) >= QUIZ_MIN_TERMS),
    Page("practice.html", "問題演習", "practice.html",
         context=_practice_context, data=_practice_data, is_available=_has_questions),
    Page("mock.html", "模擬試験", "mock.html",
         context=lambda ctx: {"page_scripts": '<script src="assets/js/qview.js"></script>'
                                              '<script src="assets/js/exam.js"></script>'},
         data=_mock_data, is_available=_mock_available),
    Page("review.html", "復習", "review.html",
         context=_review_context, data=_practice_data, is_available=_has_questions),
]


def _read_data(root, include_unreviewed):
    """戻り値: (全用語（draft 含む。検証用）, 含める用語, 含める問題)"""
    root = Path(root)
    has_terms = (root / "data" / "terms.json").exists()
    all_terms = load_terms(root, include_unreviewed=True) if has_terms else []
    terms = load_terms(root, include_unreviewed) if has_terms else []
    qdir = root / "data" / "questions"
    questions = load_questions(root, include_unreviewed) if qdir.is_dir() else []
    return all_terms, terms, questions


def _validate(all_terms, questions):
    """用語は draft を含めた全件で検証し、問題の terms も全用語の id 集合で検証する
    （公開ビルドに含まれない用語を指していても失敗させない。リンクは含めた用語だけから作る）。"""
    errors = validate_terms(all_terms)
    errors += validate_questions(questions, {t.get("id") for t in all_terms})
    return errors


def _prune(directory, keep_names):
    """directory 直下のファイルのうち keep_names に無いものを削除する（サブディレクトリは触らない）。"""
    if directory.is_dir():
        for f in directory.iterdir():
            if f.is_file() and f.name not in keep_names:
                f.unlink()


def _copy_assets(root, out_dir):
    """src/css, src/js を out_dir/assets/ へコピーし、src から消えたものは out_dir 側でも消す。"""
    out = out_dir / "assets"
    css_src = root / "src" / "css"
    js_src = root / "src" / "js"
    _prune(out / "css", {"style.css"} if (css_src / "style.css").exists() else set())
    _prune(out / "js", {f.name for f in js_src.glob("*.js")} if js_src.is_dir() else set())
    css = css_src / "style.css"
    if css.exists():
        (out / "css").mkdir(parents=True, exist_ok=True)
        shutil.copy2(css, out / "css" / "style.css")
    if js_src.is_dir():
        (out / "js").mkdir(parents=True, exist_ok=True)
        for f in sorted(js_src.glob("*.js")):
            shutil.copy2(f, out / "js" / f.name)


PREVIEW_DIR = "_preview"


def build_site(root, include_unreviewed=False, out_dir=None):
    """root の data/・src/ からサイトを作る。出力先は out_dir（None なら公開ビルドは root、
    未レビュー込みのプレビューは root/_preview/）。成功で 0、検証エラーで 1 を返す。"""
    root = Path(root)
    if out_dir is None:
        out_dir = root / PREVIEW_DIR if include_unreviewed else root
    out_dir = Path(out_dir)
    all_terms, terms, questions = _read_data(root, include_unreviewed)
    errors = _validate(all_terms, questions)
    if errors:
        print("データ検証エラー:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1

    try:
        total, chapters = _primer_chapters(root, include_unreviewed)
    except ChapterError as e:
        print(str(e), file=sys.stderr)
        return 1
    if total == 0:
        print("入門講座の章ファイルがありません: data/primer/ch*.html を置いてください。",
              file=sys.stderr)
        return 1
    for name, text in chapters:
        if not _CHAPTER_HEADING.search(text):
            print(f'入門講座の章 {name} に id 付きの <h2> 見出しがありません。', file=sys.stderr)
            return 1

    ctx = {"root": root, "terms": terms, "questions": questions,
           "primer_chapters": chapters, "exam_spec": _load_exam_spec(root)}
    pages = [p for p in PAGES if p.is_available(ctx)]
    nav = [(p.filename, p.label) for p in pages]
    tpl_dir = root / "src" / "templates"
    base = (tpl_dir / "base.html").read_text(encoding="utf-8")

    outputs = {}
    for p in pages:
        template = (tpl_dir / p.template).read_text(encoding="utf-8")
        context = dict(p.context(ctx))
        data = p.data(ctx) if p.data else None
        context.setdefault("page_scripts", "")
        context["data_script"] = (
            f'<script id="itp-data" type="application/json">{embed_json(data)}</script>'
            if data is not None else "")
        outputs[p.filename] = render_page(
            template, base, title=p.title or f"{p.label} | {SITE_TITLE}",
            active=p.filename, nav=nav, context=context)

    out_dir.mkdir(parents=True, exist_ok=True)
    for name, text in outputs.items():
        with open(out_dir / name, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    # 出力同期: PAGES が生成しうるが今回は生成しないページ（draft 由来など）を、この出力先から削除する
    for p in PAGES:
        if p.filename not in outputs:
            stale = out_dir / p.filename
            if stale.is_file():
                stale.unlink()
    _copy_assets(root, out_dir)
    return 0


def main(argv=None, root=None):
    ap = argparse.ArgumentParser(prog="python -m build.build")
    ap.add_argument("--include-unreviewed", action="store_true",
                    help="未レビューのものも含めたプレビューを _preview/ に作る（公開には使わない）")
    args = ap.parse_args(argv)
    root = Path(root) if root is not None else Path(__file__).resolve().parent.parent
    rc = build_site(root, args.include_unreviewed)
    if rc == 0 and args.include_unreviewed:
        print(f"プレビュー: {PREVIEW_DIR}/index.html を開いてください")
    return rc


if __name__ == "__main__":
    sys.exit(main())
