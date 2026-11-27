"""data/terms.json と data/questions/*.json を読み込む。"""
import json
from pathlib import Path


def _read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def load_terms(root):
    terms = _read(Path(root) / "data" / "terms.json")
    return sorted(terms, key=lambda t: t["id"])


def load_questions(root, include_unreviewed=False):
    qs = []
    for f in sorted((Path(root) / "data" / "questions").glob("*.json")):
        qs.extend(_read(f))
    if not include_unreviewed:
        qs = [q for q in qs if q.get("review_status") == "reviewed"]
    return sorted(qs, key=lambda q: q["id"])
