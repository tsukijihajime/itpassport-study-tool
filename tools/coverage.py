"""分野別の reviewed/draft 数と目標を表示する。使い方: python tools/coverage.py"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from build import loader, schema  # noqa: E402


def main():
    spec = json.loads((ROOT / "data" / "exam_spec.json").read_text(encoding="utf-8"))
    total = spec["totalQuestions"] * spec["poolTargetMultiplier"]
    ratio_sum = sum(spec["domains"].values())
    counts = {d: {"reviewed": 0, "draft": 0} for d in schema.DOMAINS}
    try:
        qs = loader.load_questions(ROOT, include_unreviewed=True)
    except FileNotFoundError:
        qs = []
    for q in qs:
        if q["domain"] in counts and q["review_status"] in counts[q["domain"]]:
            counts[q["domain"]][q["review_status"]] += 1
    print(f"{'分野':<10}{'reviewed':>10}{'draft':>8}{'目標':>8}")
    for d, label in schema.DOMAINS.items():
        target = round(total * spec["domains"][d] / ratio_sum)
        print(f"{label:<10}{counts[d]['reviewed']:>10}{counts[d]['draft']:>8}{target:>8}")


if __name__ == "__main__":
    main()
