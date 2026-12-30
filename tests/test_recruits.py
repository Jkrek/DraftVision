"""Recruiting refresh: a bad fetch never replaces a good class."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import build_hs_prospect_cache as hs


def row(i, year, source="espn", to="Ohio State"):
    return {"name": f"P{i}", "year": year, "ranking": i, "committed_to": to, "source": source}


OLD = {"generated_at": "2026-08-23", "total": 30, "prospects":
       [row(i, 2027) for i in range(10)] + [row(i, 2028, to="") for i in range(10)] + [row(i, 2026, None) for i in range(10)]}


def run(classes, names={"194": "Ohio State"}):
    return hs.refresh(OLD, names, fetch=lambda year, _stars, _names: classes.get(year, []))


def test_a_whole_class_is_replaced_and_signed_classes_are_left_alone():
    out, changed = run({2027: [row(i, 2027, to="Texas") for i in range(12)], 2028: [row(i, 2028) for i in range(9)],
                        2026: [row(0, 2026)] * 50})
    assert changed == [2027, 2028] and out["total"] == 31
    assert {p["committed_to"] for p in out["prospects"] if p["year"] == 2027} == {"Texas"}
    assert sum(p["year"] == 2026 for p in out["prospects"]) == 10


def test_a_short_class_or_lost_commitments_keep_the_old_rows():
    for bad in ([], [row(i, 2027) for i in range(5)], [row(i, 2027, to="") for i in range(10)]):
        out, changed = run({2027: bad})
        assert changed == [] and out["prospects"] and out["generated_at"] == "2026-08-23"
    assert run({2027: [row(i, 2027) for i in range(10)]}, names={})[1] == []


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok", name)
