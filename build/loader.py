"""data/terms.json と data/questions/*.json を読み込む。"""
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
