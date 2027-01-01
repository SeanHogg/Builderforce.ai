"""CI-only pilot. Use exactly the two reviewed local splits; no workspace or HF requests."""
import hashlib
import json
import math
import os
import platform
import subprocess  # The pilot skips bf-install, which normally imports this for measure().
import sys
from importlib.metadata import version
from pathlib import Path
from types import SimpleNamespace

def diagnostic(kind, error, trace):
    # No tokens, prompts, predictions or remote error messages in Actions logs.
    while trace.tb_next:
        print(f"frame={Path(trace.tb_frame.f_code.co_filename).name}:{trace.tb_lineno}")
        trace = trace.tb_next
    print(f"BF_FAILED={kind.__name__}:{trace.tb_lineno}")

sys.excepthook = diagnostic
os.environ["OMP_NUM_THREADS"] = os.environ["MKL_NUM_THREADS"] = "4"
import torch
torch.set_num_threads(4)
from safetensors.torch import load_file

coding = os.environ.get("BF_CODING_PILOT") == "true"
fixture = Path(os.environ["RUNNER_TEMP"]) / "splits"
work = Path(os.environ["RUNNER_TEMP"]) / "qwen-run"
work.mkdir(mode=0o700)
os.chdir(work)
assert not torch.cuda.is_available() and torch.get_num_threads() == 4
assert os.environ["HF_HUB_OFFLINE"] == "1"

def digest(path):
    with path.open("rb") as data:
        return hashlib.file_digest(data, "sha256").hexdigest()

def examples(name, count):
    data = (fixture / name).read_text(encoding="utf-8-sig")
    rows = [json.loads(line) for line in data.splitlines() if line.strip()]
    assert len(rows) == count
    assert all(set(r) == {"instruction", "input", "output"} for r in rows)
    return rows

splits = {"train": examples("train.jsonl", 60), "eval": examples("holdout.jsonl", 30)}
notebook = json.load(sys.stdin)
cells = {c["id"]: "".join(c["source"]) for c in notebook["cells"] if c["cell_type"] == "code"}
exec(cells["bf-config"])
assert CONFIG["baseRepo"] == "Qwen/Qwen3-0.6B" and CONFIG["baseRevision"] == os.environ["QWEN_REVISION"]
assert CONFIG["method"] == "lora" and CONFIG["optimization"] and CONFIG["outputs"] == []
assert CONFIG["maxEvalRows"] >= len(splits["eval"])
exec(cells["bf-api"])
statuses, spans, evaluations = [], [], []
adapter_files = {}

def local_request(method, url, **kwargs):
    assert url.startswith(CONFIG["apiBase"])
    path = url[len(CONFIG["apiBase"]):]
    result, text = {}, ""
    if method == "GET" and path == CONFIG["datasetPath"]:
        text = NL.join(json.dumps(r) for r in splits[kwargs["params"]["split"]])
    elif method == "PUT" and path == CONFIG["jobPath"]:
        statuses.append(kwargs["json"]["status"])
    elif method == "POST" and path == CONFIG["artifactsPath"]:
        assert kwargs["data"]["format"] == "lora-adapter"
        for _, (name, handle) in kwargs["files"]:
            adapter_files[name] = hashlib.file_digest(handle, "sha256").hexdigest()
        assert set(adapter_files) == {"adapter_config.json", "adapter_model.safetensors"}
        # The test compares the local response against the shared artifactDigest implementation.
        canonical = "\n".join(
            f"{key}\t{adapter_files[key]}\t{(Path('bf-adapter') / key).stat().st_size}"
            for key in sorted(adapter_files)
        )
        result = {"artifact": {"id": "local-pilot"}, "artifactDigest": hashlib.sha256(canonical.encode()).hexdigest()}
    elif method == "POST" and path == CONFIG["spansPath"]:
        spans.extend(kwargs["json"])
    elif method == "POST" and path == CONFIG["evalsPathTemplate"].replace("{id}", "local-pilot"):
        evaluations.append(kwargs["json"])
    else:
        raise AssertionError("unexpected workspace operation")
    return SimpleNamespace(status_code=200, content=b"{}", text=text, json=lambda: result)

assert SESSION.headers["X-BuilderForce-Optimization"] == "1"
SESSION.request = local_request
arms = ("baseline", "retrieval", "candidate")
for name, source in cells.items():
    if name in ("bf-install", "bf-config", "bf-api"):
        continue
    if coding and name == "bf-compare":
        # Capture answers only in this synthetic pilot after all timed operations.
        marker = "def records(source):"
        assert source.count(marker) == 1
        capture = """
label = "adapter" if arm == "candidate" and not knowledge else arm
with open(label + "-answers.json", "x", encoding="utf-8") as sink:
    json.dump([entry["output"] for entry in transcript], sink)
"""
        source = source.replace(marker, "worker += " + repr(capture) + "\n" + marker)
    exec(compile(source, name, "exec"))
    if name == "bf-train":
        assert args.seed == 42 and args.per_device_train_batch_size == 1
        assert len(encoded) == len(splits["train"]) and all(-100 in r["labels"] and r["labels"][-1] != -100 for r in encoded)
        template_hash = hashlib.sha256(tok.chat_template.encode()).hexdigest()
        assert DTYPE == torch.float32

observed = {"baseline": baseline, "retrieval": retrieval, "candidate": candidate}
assert rows == splits["eval"] and knowledge == splits["train"]
assert "do_sample=False" in worker
assert retrieval["promptDigest"] == candidate["promptDigest"] != baseline["promptDigest"]
assert statuses == ["running", "completed"]
assert len(spans) == len(evaluations) == 1 and spans[0]["kind"] == "own_model.train"
attributes = spans[0]["attributes"]
assert attributes["steps"] == len(splits["train"]) and math.isfinite(attributes["finalLoss"])
text = Path("optimization.json").read_text()
assert text == attributes["optimizationV1"] + attributes.get("optimizationV1Tail", "")
report = json.loads(text)
assert report["trainRows"] == len(splits["train"]) and report["evalRows"] == len(splits["eval"])
assert report["memoryKind"] == "rss" and report["device"] == "cpu"
assert report["evalDigest"] == records_digest(splits["eval"])
assert report["knowledgeDigest"] == records_digest(splits["train"])
assert evaluations[0]["optimization"] == report
assert evaluations[0]["rowScores"] == observed["candidate"]["rows"]
for arm in arms:
    assert report[arm] == observed[arm]["scores"]
    assert 0 <= report[arm]["rougeL"] <= 1
    for key in ("loadMs", "peakBytes", "latencyMs", "tokensPerSec"):
        assert math.isfinite(report[arm][key]) and report[arm][key] > 0
for name, expected in adapter_files.items():
    assert digest(Path("bf-adapter") / name) == expected
weights = load_file("bf-adapter/adapter_model.safetensors")
assert any(".lora_B." in name and torch.count_nonzero(t).item() for name, t in weights.items())
assert all(torch.isfinite(t).all().item() for t in weights.values())
assert not Path("bf-merged").exists()
snapshot = Path(os.environ["HF_HOME"]) / "hub/models--Qwen--Qwen3-0.6B/snapshots" / CONFIG["baseRevision"]
manifest = {
    "source": os.environ["GITHUB_SHA"], "run": os.environ["GITHUB_RUN_ID"], "seed": args.seed,
    "settings": {k: CONFIG[k] for k in ("baseRepo", "baseRevision", "epochs", "loraRank", "maxLength",
                                      "maxEvalRows", "batchSize", "learningRate", "method")},
    "training": {k: attributes[k] for k in ("steps", "finalLoss", "wallMs", "tokens", "tokensPerSec")},
    "generation": {"do_sample": False, "max_new_tokens": 128, "enable_thinking": False},
    "snapshotSha256": {p.name: digest(p) for p in snapshot.iterdir() if p.is_file()},
    "adapterSha256": adapter_files, "chatTemplateSha256": template_hash,
    "inputSha256": {f: digest(fixture / f) for f in ("train.jsonl", "holdout.jsonl")},
    "resultSha256": {"optimization.json": digest(Path("optimization.json"))},
    "machine": {"arch": platform.machine(), "kernel": platform.release(), "threads": torch.get_num_threads(),
                "cpu": next(line.split(":", 1)[1].strip() for line in Path("/proc/cpuinfo").read_text().splitlines()
                            if line.startswith("model name")), "dtype": str(DTYPE)},
    "python": platform.python_version(),
    "packages": {p: version(p) for p in ("torch", "transformers", "datasets", "peft", "accelerate", "tokenizers",
                                       "huggingface-hub", "safetensors", "numpy", "pyarrow")},
    "scope": "Single CPU pilot using public evidence and hypothetical exercises. Holdout excluded from training and retrieval. No deployed GGUF equivalence claim.",
}
if coding:
    # Same adapter worker, with no retrieval and exactly the baseline prompts.
    original = knowledge
    try:
        knowledge = []
        plain = measure("candidate")
    finally:
        knowledge = original
    assert plain["promptDigest"] == baseline["promptDigest"]
    Path("adapter-scores.json").write_text(json.dumps(plain["scores"], allow_nan=False))
    manifest["scope"] = "Synthetic Python expression repairs. Holdout excluded from training and retrieval."
    manifest["plainAdapterPromptDigest"] = plain["promptDigest"]
Path("manifest.json").write_text(json.dumps(manifest, indent=2, allow_nan=False))
