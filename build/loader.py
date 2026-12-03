"""data/terms.json, data/questions/*.json, data/past/*.json（過去問・出題資料）を読み込む。"""
import json
from pathlib import Path


def _read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def _reviewed(items, include_unreviewed):
    return items if include_unreviewed else [x for x in items if x.get("review_status") == "reviewed"]


def load_terms(root, include_unreviewed=False):
    terms = _read(Path(root) / "data" / "terms.json")
    return sorted(_reviewed(terms, include_unreviewed), key=lambda t: t["id"])


def load_questions(root, include_unreviewed=False):
    qs = []
    for f in sorted((Path(root) / "data" / "questions").glob("*.json")):
        qs.extend(_read(f))
    return sorted(_reviewed(qs, include_unreviewed), key=lambda q: q["id"])


def _past_dir(root):
    return Path(root) / "data" / "past"


def _num(v):
    return v if isinstance(v, int) and not isinstance(v, bool) else 0


def load_past(root, include_unreviewed=False):
    """data/past/*.json（*-reference.json を除く）の過去問。回の降順・no 昇順。data/past が無ければ []。"""
    d = _past_dir(root)
    qs = []
    if d.is_dir():
        for f in sorted(d.glob("*.json")):
            if not f.name.endswith("-reference.json"):
                qs.extend(_read(f))
    qs = _reviewed(qs, include_unreviewed)
    qs.sort(key=lambda q: _num(q.get("no")))
    qs.sort(key=lambda q: str(q.get("exam", "")), reverse=True)
    return qs


def load_past_references(root):
    """data/past/*-reference.json（出題資料）を、ファイル名順に dict のリストで返す。"""
    d = _past_dir(root)
    return [_read(f) for f in sorted(d.glob("*-reference.json"))] if d.is_dir() else []
