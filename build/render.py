"""単純置換のテンプレート描画と JSON 埋め込み。"""
import html
import json
import re

_PLACEHOLDER = re.compile(r"\{\{\s*([A-Za-z0-9_]+)\s*\}\}")


def embed_json(obj):
    """<script type="application/json"> に安全に埋め込める JSON 文字列を返す。"""
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    return (s.replace("<", "\\u003c").replace(">", "\\u003e")
             .replace("&", "\\u0026")
             .replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))


def _substitute(text, values):
    def repl(m):
        return values[m.group(1)]  # 未定義キーは KeyError
    return _PLACEHOLDER.sub(repl, text)


def _nav_html(nav, active):
    items = []
    for href, label in nav:
        cur = ' aria-current="page"' if href == active else ""
        items.append(f'<li><a href="{html.escape(href)}"{cur}>{html.escape(label)}</a></li>')
    return "\n".join(items)


def render_page(template, base, *, title, active, nav, context):
    """template を context で置換して base に埋め込む。値は再展開しない。"""
    content = _substitute(template, context)
    values = dict(context)
    values.update(title=html.escape(title), nav=_nav_html(nav, active), content=content)
    return _substitute(base, values)
