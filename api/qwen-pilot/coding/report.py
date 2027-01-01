"""Functional scorecard for the public expression-repair fixture only."""
import hashlib
import json
import sys
from pathlib import Path

from score import score

ARMS = ("baseline", "retrieval", "candidate", "adapter")


def validate(folder):
    checks = json.loads((folder / "checks.json").read_text())
    for split, size in (("train", 60), ("holdout", 30)):
        rows = [json.loads(line) for line in (folder / (split + ".jsonl")).read_text().splitlines()]
        if len(rows) != size or len(checks[split]) != size:
            raise ValueError("incomplete split")
        for row, case in zip(rows, checks[split], strict=True):
            name, tests = case["id"], case["tests"]
            prefix = "Buggy expression: "
            if not row["input"].startswith(prefix) or len(tests) != 5:
                raise ValueError("invalid case " + name)
            if not score(row["output"], tests):
                raise ValueError("incorrect reference " + name)
            if score(row["input"][len(prefix):], tests):
                raise ValueError("undetected bug " + name)
    return checks["holdout"]


def assess(cases, answers):
    if len(cases) != 30 or len(answers) != len(cases):
        raise ValueError("expected exactly 30 answers")
    return [case["id"] for case, answer in zip(cases, answers, strict=True)
            if score(answer, case["tests"])]


def compare(passed, control, candidate):
    before, after = set(passed[control]), set(passed[candidate])
    return {"fixed": sorted(after - before), "lost": sorted(before - after)}


def verdict(passed, prior):
    # Passing this screen only qualifies an adapter for another, independent evaluation.
    for control in ("baseline", "retrieval"):
        delta = compare(passed, control, "candidate")
        if delta["lost"] or len(delta["fixed"]) < 3:
            return "hold"
    return "fresh-evaluation" if prior == "review" else "hold"


def report(folder, work):
    cases = validate(folder)
    read = lambda name: json.loads((work / (name + ".json")).read_text())
    passed = {arm: assess(cases, read(arm + "-answers")) for arm in ARMS}
    perf = read("optimization")
    perf["adapter"] = read("adapter-scores")
    comparisons = {f"{arm}_vs_{base}": compare(passed, base, arm)
                   for arm, base in (("candidate", "retrieval"), ("adapter", "baseline"),
                                     ("candidate", "baseline"), ("retrieval", "baseline"))}
    decision = verdict(passed, read("decision")["decision"])
    payload = {
        "tasks": len(cases), "checksPerTask": 5, "passed": passed, "changes": comparisons,
        "metrics": {arm: perf[arm] for arm in ARMS},
        "checksSha256": hashlib.sha256((folder / "checks.json").read_bytes()).hexdigest(),
        "release": "research-only", "codingVerdict": decision,
    }
    (work / "coding.json").write_text(json.dumps(payload, allow_nan=False, indent=2))
    with (work / "summary.md").open("a") as summary:
        print("\n### Python expression repair\n", file=summary)
        print(f"A task passes only when all five checks pass. Decision **{decision}**. No automatic promotion.\n", file=summary)
        for arm in ARMS:
            print(f"- {arm} passed {len(passed[arm])}/30", file=summary)
        for name, changes in comparisons.items():
            print(f"- {name} fixed {len(changes['fixed'])} and lost {len(changes['lost'])}", file=summary)


if __name__ == "__main__":
    if len(sys.argv) == 2:
        validate(Path(sys.argv[1]))
    else:
        report(Path(sys.argv[1]), Path(sys.argv[2]))
