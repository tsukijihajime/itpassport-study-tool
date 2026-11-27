"""静的サイトのビルド。python -m build.build [--include-unreviewed]"""
import argparse
import html
import re
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional

from build.loader import load_questions, load_terms
from build.render import embed_json, render_page
from build.schema import validate_questions, validate_terms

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
_CHAPTER_HEADING = re.compile(r'<h2\b[^>]*\bid="([^"]+)"[^>]*>(.*?)</h2>', re.S)


def _primer_chapters(root, include_unreviewed):
    """data/primer/ch*.html をファイル名順に読む。先頭行が draft マーカーの章は公開ビルドで除外。
    戻り値: (全章ファイル数, [(ファイル名, 本文)])"""
    pdir = Path(root) / "data" / "primer"
    files = sorted(pdir.glob("ch*.html")) if pdir.is_dir() else []
    chapters = []
    for f in files:
        text = f.read_text(encoding="utf-8")
        draft = text.split(chr(10), 1)[0].strip() == DRAFT_MARKER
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


# 新ページは PAGES.append(Page(...)) の数行で追加する。順序がナビ順。
PAGES = [
    Page("index.html", "トップ", "index.html", title=SITE_TITLE,
         context=lambda ctx: {"page_scripts": '<script src="assets/js/home.js"></script>'}),
    Page("primer.html", "入門", "primer.html", context=_primer_context,
         is_available=lambda ctx: bool(ctx["primer_chapters"])),
    Page("glossary.html", "用語集", "glossary.html",
         context=lambda ctx: {"page_scripts": '<script src="assets/js/glossary.js"></script>'},
         data=lambda ctx: ctx["terms"],
         is_available=lambda ctx: bool(ctx["terms"])),
    Page("quiz.html", "用語クイズ", "quiz.html",
         context=lambda ctx: {"page_scripts": '<script src="assets/js/quizcore.js"></script>'
                                              '<script src="assets/js/termquiz.js"></script>'},
         data=lambda ctx: ctx["terms"],
         is_available=lambda ctx: bool(ctx["terms"])),
]


def _read_data(root, include_unreviewed):
    root = Path(root)
    terms = load_terms(root) if (root / "data" / "terms.json").exists() else []
    qdir = root / "data" / "questions"
    questions = load_questions(root, include_unreviewed) if qdir.is_dir() else []
    return terms, questions


def _validate(terms, questions):
    errors = validate_terms(terms)
    errors += validate_questions(questions, {t.get("id") for t in terms})
    return errors


def _prune(directory, keep_names):
    """directory 直下のファイルのうち keep_names に無いものを削除する（サブディレクトリは触らない）。"""
    if directory.is_dir():
        for f in directory.iterdir():
            if f.is_file() and f.name not in keep_names:
                f.unlink()


def _copy_assets(root):
    out = root / "assets"
    css_src = root / "src" / "css"
    js_src = root / "src" / "js"
    _prune(out / "css", {"style.css"} if (css_src / "style.css").exists() else set())
    _prune(out / "js", {f.name for f in js_src.glob("*.js")} if js_src.is_dir() else set())
    css = root / "src" / "css" / "style.css"
    if css.exists():
        (out / "css").mkdir(parents=True, exist_ok=True)
        shutil.copy2(css, out / "css" / "style.css")
    js_dir = root / "src" / "js"
    if js_dir.is_dir():
        (out / "js").mkdir(parents=True, exist_ok=True)
        for f in sorted(js_dir.glob("*.js")):
            shutil.copy2(f, out / "js" / f.name)


def build_site(root, include_unreviewed=False):
    root = Path(root)
    terms, questions = _read_data(root, include_unreviewed)
    errors = _validate(terms, questions)
    if errors:
        print("データ検証エラー:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1

    total, chapters = _primer_chapters(root, include_unreviewed)
    if total == 0:
        print("入門講座の章ファイルがありません: data/primer/ch*.html を置いてください。",
              file=sys.stderr)
        return 1
    for name, text in chapters:
        if not _CHAPTER_HEADING.search(text):
            print(f'入門講座の章 {name} に id 付きの <h2> 見出しがありません。', file=sys.stderr)
            return 1

    ctx = {"root": root, "terms": terms, "questions": questions,
           "primer_chapters": chapters}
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

    for name, text in outputs.items():
        with open(root / name, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    # 出力同期: PAGES が生成しうるが今回は生成しないページ（draft 由来など）を削除する
    for p in PAGES:
        if p.filename not in outputs:
            stale = root / p.filename
            if stale.is_file():
                stale.unlink()
    _copy_assets(root)
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m build.build")
    ap.add_argument("--include-unreviewed", action="store_true",
                    help="review_status が reviewed でない問題も含める")
    args = ap.parse_args(argv)
    root = Path(__file__).resolve().parent.parent
    return build_site(root, args.include_unreviewed)


if __name__ == "__main__":
    sys.exit(main())
