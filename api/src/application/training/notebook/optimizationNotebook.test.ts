import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { FakeTrainingJobs } from '../trainingFakes.testUtil';
import { buildTrainingNotebook } from './buildTrainingNotebook';

const pin = 'b'.repeat(40);
const token = 'SECRET.JOB.TOKEN';

function generate(optimization: boolean, method: 'lora' | 'cpt' = 'lora', revision = pin) {
  const job = new FakeTrainingJobs().seed({ executor: 'notebook', method, baseModel: `Qwen/fixture@${revision}` });
  return buildTrainingNotebook({ job, apiBase: 'https://api.example.test', jobToken: token, outputs: [], optimization });
}

// Exercise the actual worker in fresh interpreters. Only the model libraries and external callbacks
// are fakes. No pip, model download, accelerator, credentials or network are involved.
const harness = String.raw`
import ast, contextlib, hashlib, json, os, subprocess, sys, tempfile, time
from pathlib import Path
from types import SimpleNamespace

notebook = json.load(sys.stdin)
cells = {c["id"]: "".join(c["source"]) for c in notebook["cells"] if c["cell_type"] == "code"}
for name, code in cells.items():
    compile(code, name, "exec")
exec(cells["bf-config"])
NL = chr(10)
CONFIG["maxEvalRows"] = 2
assert CONFIG["optimization"]
assert 'SESSION.headers["X-BuilderForce-Optimization"] = "1"' in "".join(cells.values())
assert cells["bf-train"].index("check_holdout(EVAL_ROWS)") < cells["bf-train"].index("trainer.train(")
assert list(cells).index("bf-check-splits") < list(cells).index("bf-train")
statuses, spans = [], []
def report_status(*args): statuses.append(args[0])
def post_span(*args): spans.append(args)
a = dict(instruction="Alpha", input="one", output="secret gold")
b = dict(instruction="Beta", input="", output="secret gold")
c = dict(instruction="Gamma", output="secret gold")
overlap = dict(instruction=" alpha    one ", output="different")
for TRAIN_ROWS, EVAL_ROWS in [([], [a]), ([a], []), ([a, overlap], [b]), ([a], [b, b]),
                               ([a], [b, c, overlap]), ([a], [dict(b, output=" ")])]:
    try:
        exec(cells["bf-check-splits"])
        raise AssertionError("bad split accepted")
    except ValueError:
        assert statuses.pop() == "failed"
def interrupt(seed): raise KeyboardInterrupt
sys.modules["transformers"] = SimpleNamespace(set_seed=interrupt)
TRAIN_ROWS, EVAL_ROWS = [a], [b]
try:
    exec(cells["bf-check-splits"])
    raise AssertionError("interrupt swallowed")
except KeyboardInterrupt:
    assert statuses.pop() == "cancelled"
sys.modules["transformers"].set_seed = lambda seed: None
class Denied:
    @staticmethod
    def from_pretrained(repo, **kwargs):
        assert kwargs["trust_remote_code"] is False and kwargs["revision"] == "b" * 40
        raise PermissionError("unavailable")
sys.modules["transformers"].AutoTokenizer = Denied
for attr in ("AutoModelForCausalLM", "DataCollatorForLanguageModeling", "Trainer", "TrainingArguments"):
    setattr(sys.modules["transformers"], attr, None)
sys.modules["torch"] = SimpleNamespace(cuda=SimpleNamespace(is_available=lambda: False), float32=1)
sys.modules["datasets"] = SimpleNamespace(Dataset=None)
sys.modules["peft"] = SimpleNamespace(LoraConfig=None, get_peft_model=None)
try:
    exec(cells["bf-train"])
    raise AssertionError("unavailable base accepted")
except PermissionError:
    assert statuses.pop() == "failed"

# A tie must select the first training row. The unseen third evaluation row is beyond the score cap.
a = dict(a, output="first teaching example")
b = dict(b, input="Alpha")
c = dict(c, input="")
TRAIN_ROWS = [a, dict(a, input="different", output="second teaching example")]
EVAL_ROWS = [b, c, dict(a, input="two")]
exec(cells["bf-check-splits"])

# Exercise the generated training transformations without importing model libraries.
for node in ast.parse(cells["bf-train"]).body:
    if isinstance(node, ast.FunctionDef):
        exec(compile(ast.Module(body=[node], type_ignores=[]), "training-functions", "exec"))
class TrainingTokenizer:
    eos_token_id = 9
    chat_template = "enabled"
    def apply_chat_template(self, messages, **options):
        assert options == dict(tokenize=False, add_generation_prompt=True, enable_thinking=False)
        return "chat:" + messages[0]["content"]
    def __call__(self, text, add_special_tokens):
        if "boundary" in text:
            return {"input_ids": [1] * (CONFIG["maxLength"] + int("over" in text))}
        if text == a["output"]:
            assert not add_special_tokens
            return {"input_ids": [7]}
        if text == "empty": return {"input_ids": []}
        if text == "too long": return {"input_ids": [7] * CONFIG["maxLength"]}
        assert text == ("chat:" + row_prompt(a) if self.chat_template else row_prompt(a) + NL)
        assert add_special_tokens == (not self.chat_template)
        return {"input_ids": [1, 2]}
tok = TrainingTokenizer()
for tok.chat_template in ("enabled", None):
    check_holdout([dict(b, instruction="boundary")])
    try:
        check_holdout([dict(b, instruction="boundary over")])
        raise AssertionError("oversize holdout accepted")
    except ValueError:
        pass
    assert supervised_example(a) == {"input_ids": [1, 2, 7, 9], "labels": [-100, -100, 7, 9], "attention_mask": [1] * 4}
    for bad in ("empty", "too long"):
        try:
            supervised_example(dict(a, output=bad))
            raise AssertionError("invalid target accepted")
        except ValueError:
            pass

stubs = """
import contextlib, sys, io
from pathlib import Path
if not Path("/proc/self/status").exists():
    def open(path):
        assert path == "/proc/self/status"
        return io.StringIO("VmHWM: 4096 kB")
from types import SimpleNamespace
class Ids(dict):
    def to(self, device): return self
class Tokens:
    shape = (1, 1)
    def __init__(self, candidate=False): self.candidate = candidate
    def __getitem__(self, index): return SimpleNamespace(shape=(3,), candidate=self.candidate)
class Fake:
    device = "cpu"
    pad_token = "pad"
    pad_token_id = 1
    candidate = False
    @staticmethod
    def from_pretrained(repo, **kwargs):
        assert repo == "Qwen/fixture" and kwargs["revision"] == "b" * 40 and kwargs["local_files_only"]
        return Fake()
    chat_template = "test"
    def apply_chat_template(self, messages, **options):
        assert options == dict(tokenize=False, add_generation_prompt=True, enable_thinking=False)
        return "chat:" + messages[0]["content"]
    def __call__(self, text, **kwargs):
        if "max_length" not in kwargs:
            assert not kwargs["add_special_tokens"]
            if "return_tensors" not in kwargs: return {"input_ids": [9]}
            assert text.startswith("chat:") and "secret gold" not in text
            hit = arm != "baseline" and "Beta" in text
            assert ("first teaching example" in text) == hit and "second teaching example" not in text
        return Ids(input_ids=Tokens())
    def eval(self): pass
    def generate(self, **kwargs):
        assert not kwargs["do_sample"]
        return [Tokens(self.candidate)]
    def decode(self, tokens, **kwargs): return "secret gold" if tokens.candidate else "baseline"
class Adapter:
    @staticmethod
    def from_pretrained(model, path, **kwargs):
        assert path == "bf-adapter"
        model.candidate = True
        return model
sys.modules["torch"] = SimpleNamespace(cuda=SimpleNamespace(is_available=lambda: False), no_grad=contextlib.nullcontext, float32=1)
sys.modules["peft"] = SimpleNamespace(PeftModel=Adapter)
sys.modules["transformers"] = SimpleNamespace(AutoTokenizer=Fake, AutoModelForCausalLM=Fake, set_seed=lambda seed: None)
"""
requests = []
def run(cmd, **kwargs):
    payload = json.loads(kwargs["input"])
    assert "SECRET.JOB.TOKEN" not in kwargs["input"] and "secret gold" not in cmd[2]
    requests.append(payload)
    # A rare shared term should beat an earlier, longer row with only common words.
    prefix = cmd[2].split("load_ms =")[0]
    index_code = "from collections import defaultdict" + prefix.split("from collections import defaultdict")[-1]
    scope = dict(math=__import__("math"), row_prompt=lambda r: r, eval_tokens=str.split,
                 knowledge=["the a and unrelated words", "tokenizer", "the a and other"])
    exec(index_code, scope)
    assert scope["evidence_for"]("the a tokenizer") == "tokenizer"
    assert scope["evidence_for"]("unseen") is None
    cmd[2] = stubs + NL + cmd[2]
    child = subprocess_run(cmd, **kwargs)
    assert child.returncode == 0, child.stderr
    return child

subprocess_run = subprocess.run
subprocess = SimpleNamespace(run=run)
TRAIN_METRICS, TRAIN_STARTED_ISO, WALL_MS = {}, "start", 10
class TrainingModel:
    def save_pretrained(self, folder):
        assert folder == "bf-adapter"
        Path(folder).mkdir()
        for name in ("adapter_config.json", "adapter_model.safetensors"):
            (Path(folder) / name).write_bytes(b"adapter")
    def merge_and_unload(self):
        raise AssertionError("adapter-only optimization should never merge")
model = TrainingModel()
trainer = train_ds = encoded = tok = None
CUDA, DEVICE = False, "cpu"
def api(method, path, **kwargs):
    if path == CONFIG["artifactsPath"]:
        assert method == "POST" and kwargs["data"]["format"] == "lora-adapter"
        assert len(kwargs["files"]) == 2
        return {"artifact": {"id": "aid"}, "artifactDigest": "digest"}
    assert method == "POST" and path.endswith("/aid/evals")
    assert kwargs["json"]["rowScores"] == [1.0, 1.0]
    assert kwargs["json"]["optimization"] == json.loads(optimization_json)
with tempfile.TemporaryDirectory() as folder:
    initial = os.getcwd()
    os.chdir(folder)
    exec(cells["bf-export"])
    assert merged is None and not Path("bf-merged").exists()
    CONFIG["jobId"] = "job" * 200
    exec(cells["bf-compare"])
    assert requests[0][:2] == requests[1][:2] == requests[2][:2] and requests[0][1] == [b, c]
    assert [r[2] for r in requests] == ["baseline", "retrieval", "candidate"]
    assert requests[0][3] == [] and requests[1][3] == requests[2][3] == TRAIN_ROWS
    assert not Path("optimization.json").exists()
    exec(cells["bf-report"])
    assert statuses == ["completed"]
    exec(cells["bf-optimization-report"])
    text = Path("optimization.json").read_text()
    os.chdir(initial)
    assert len(spans) == 1 and spans[0][3]["optimizationV1"] + spans[0][3]["optimizationV1Tail"] == text
    assert len(spans[0][3]["optimizationV1"]) == 1024 and len(spans[0][3]["optimizationV1Tail"]) <= 1024
    assert "SECRET.JOB.TOKEN" not in text and "secret gold" not in text and "Beta" not in text
    report = json.loads(text)
    assert report["evalRows"] == 2 and report["trainRows"] == 2 and report["memoryKind"] == "rss"
    assert report["artifactId"] == "aid" and report["artifactDigest"] == "digest"
    assert report["retrieval"]["rougeL"] == 0 and "teaching example" not in text
    for field, data in [("knowledgeDigest", TRAIN_ROWS), ("evalDigest", [b, c])]:
        assert report[field] == hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert report["baseline"]["rougeL"] == 0 and report["candidate"]["rougeL"] == 1
    for key in ("loadMs", "peakBytes", "latencyMs", "tokensPerSec"):
        assert report["baseline"][key] > 0 and report["candidate"][key] > 0 and report["retrieval"][key] > 0
`;

describe('optimization notebook', () => {
  it('requires LoRA and a full revision only for opt-in comparisons', () => {
    expect(generate(true, 'cpt')).toMatchObject({ ok: false, code: 'optimization_requires_lora' });
    expect(generate(true, 'lora', 'main')).toMatchObject({ ok: false, code: 'optimization_requires_pin' });
    expect(generate(true, 'lora', pin.toUpperCase())).toMatchObject({ ok: false, code: 'optimization_requires_pin' });
    const normal = generate(false, 'lora', 'main');
    expect(normal.ok).toBe(true);
    expect(JSON.stringify(normal)).not.toContain('bf-compare');
    expect(JSON.stringify(normal)).toContain('transformers>=4.46');
    const comparison = JSON.stringify(generate(true));
    for (const spec of ['transformers==4.56.2', 'peft==0.17.1', 'datasets==4.1.1', 'accelerate==1.10.1']) {
      expect(comparison).toContain(spec);
    }
  });

  it('checks the generated Python, split rejection and isolated measurements against stubbed models', () => {
    const built = generate(true);
    if (!built.ok) throw new Error(built.code);
    const input = JSON.stringify(built.notebook);
    expect(input.split(token)).toHaveLength(2);
    const result = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-c', harness], { input, encoding: 'utf8', timeout: 15000 });
    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
  });
});
