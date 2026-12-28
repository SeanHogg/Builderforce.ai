/**
 * The notebook executor's cells — TEMPLATE AS DATA (docs/specs/own-model.md §4, Train).
 *
 * Every code cell is a fixed list of Python lines. Nothing is interpolated into them: the one
 * generated cell is the config cell (`buildTrainingNotebook`), which hands every value to the
 * Python as a JSON document, so no value is ever spliced into code. The Python reads only
 * `CONFIG[...]`.
 *
 * Conventions that keep this file safe to edit: the Python uses double quotes only, never an
 * apostrophe (these are single-quoted TypeScript strings), and builds newlines with `NL`
 * rather than a backslash escape. The job token lives only in the session header and is never
 * printed, so a shared notebook output or a Kaggle log does not leak it.
 *
 * The held-out eval runs in this notebook's PyTorch, on the weights before export, so it posts
 * `CONFIG["evalEngine"]` = `torch-notebook` (the registry's eval-only engine).
 *
 * Metric names match the API's (evalMetrics / OWN_MODEL_STAGES): exact, rougeL, perplexity,
 * latencyP50Ms, latencyP95Ms, tokensPerSec; the train span carries method, executor, format,
 * base, device, steps, epochs, tokens, tokensPerSec, wallMs, peakMemoryBytes, finalLoss, cancelled.
 */

import { SUPERVISED_EXAMPLE } from './optimizationExamples';

export interface NotebookCell {
  kind: 'markdown' | 'code';
  /** A stable cell id (nbformat 4.5). */
  id: string;
  lines: readonly string[];
}

export const INTRO_CELL: NotebookCell = {
  kind: 'markdown',
  id: 'bf-intro',
  lines: [
    '# Builderforce: train your model on a free GPU',
    '',
    'This notebook was generated for ONE training job. Run all cells on a GPU runtime',
    '(Kaggle: Settings > Accelerator > GPU; Colab: Runtime > Change runtime type > GPU).',
    '',
    'It downloads the job dataset, fine-tunes the base model, evaluates it on the held-out',
    'split, exports the requested formats and uploads every artifact, the evaluation and the',
    'performance metrics back to Builderforce with a job token that expires in 24 hours.',
    '',
    'Do not share this notebook: the config cell holds that token.',
  ],
};

export function installCell(optimization: boolean): NotebookCell {
  return {
    kind: 'code',
    id: 'bf-install',
    lines: [
      'import os, subprocess, sys',
      '',
      'def pip(*packages):',
      '    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", *packages])',
      '',
      optimization
        ? 'pip("transformers==4.56.2", "peft==0.17.1", "datasets==4.1.1", "accelerate==1.10.1", "safetensors", "sentencepiece", "requests")'
        : 'pip("transformers>=4.46", "peft>=0.13", "datasets>=3.0", "accelerate>=1.0", "safetensors", "sentencepiece", "requests")',
      'if "onnx" in CONFIG["outputs"]:',
      '    pip("optimum[exporters]>=1.23", "onnx", "onnxruntime")',
      'if "gguf" in CONFIG["outputs"]:',
      '    if not os.path.isdir("llama.cpp"):',
      '        subprocess.check_call(["git", "clone", "--depth", "1", "https://github.com/ggerganov/llama.cpp"])',
      '    pip("gguf", "protobuf", "-r", "llama.cpp/requirements/requirements-convert_hf_to_gguf.txt")',
    ],
  };
}

export const INSTALL_CELL = installCell(false);

export const API_CELL: NotebookCell = {
  kind: 'code',
  id: 'bf-api',
  lines: [
    'import datetime, hashlib, json, math, time',
    'import requests',
    '',
    'NL = chr(10)',
    'SESSION = requests.Session()',
    '# The token rides in the header only; it is never printed.',
    'SESSION.headers["Authorization"] = "Bearer " + CONFIG["jobToken"]',
    'if CONFIG.get("optimization"):',
    '    SESSION.headers["X-BuilderForce-Optimization"] = "1"',
    '',
    'def api(method, path, **kwargs):',
    '    response = SESSION.request(method, CONFIG["apiBase"] + path, timeout=900, **kwargs)',
    '    if response.status_code >= 400:',
    '        raise RuntimeError(method + " " + path + " failed: HTTP " + str(response.status_code) + " " + response.text[:300])',
    '    return response.json() if response.content else {}',
    '',
    'def now_iso():',
    '    return datetime.datetime.now(datetime.timezone.utc).isoformat()',
    '',
    'def post_span(kind, started_iso, duration_ms, attributes, error=None):',
    '    span = {"kind": kind, "traceId": CONFIG["traceId"], "taskId": CONFIG["jobId"], "ts": started_iso,',
    '            "durationMs": duration_ms, "attributes": attributes}',
    '    if error is not None:',
    '        span["error"] = str(error)[:500]',
    '    api("POST", CONFIG["spansPath"], json=[span])',
    '',
    'def report_status(status, error=None):',
    '    # No metrics here: the train span is posted by post_span, so the run is recorded once.',
    '    body = {"status": status}',
    '    if error is not None:',
    '        body["errorMessage"] = str(error)[:500]',
    '    api("PUT", CONFIG["jobPath"], json=body)',
  ],
};

export const DATASET_CELL: NotebookCell = {
  kind: 'code',
  id: 'bf-dataset',
  lines: [
    '# The server applies the dataset seed-and-ratio split, so this notebook trains and scores',
    '# exactly the rows every other host does.',
    'def fetch_split(side):',
    '    response = SESSION.get(CONFIG["apiBase"] + CONFIG["datasetPath"], params={"split": side}, timeout=900)',
    '    if response.status_code >= 400:',
    '        raise RuntimeError("dataset download failed: HTTP " + str(response.status_code))',
    '    return [json.loads(line) for line in response.text.splitlines() if line.strip()]',
    '',
    'TRAIN_ROWS = fetch_split("train")',
    'EVAL_ROWS = fetch_split("eval")',
    'print("train rows:", len(TRAIN_ROWS), "| eval rows:", len(EVAL_ROWS))',
    'report_status("running")',
  ],
};

export const ROW_PROMPT_LINES = [
  'def row_prompt(row):',
  '    # The same prompt the API eval asks: the instruction, then its context when present.',
  '    return row["instruction"] + ((NL + NL + row["input"]) if row.get("input") else "")',
  '',
] as const;

export function trainCell(optimization: boolean): NotebookCell {
  return {
    kind: 'code',
    id: 'bf-train',
    lines: [
      'try:',
      '    import torch',
      '    from datasets import Dataset',
      '    from peft import LoraConfig, get_peft_model',
      '    from transformers import AutoModelForCausalLM, AutoTokenizer, DataCollatorForLanguageModeling, Trainer, TrainingArguments',
      '',
      '    CUDA = torch.cuda.is_available()',
      '    DEVICE = torch.cuda.get_device_name(0) if CUDA else "cpu"',
      '    BF16 = CUDA and torch.cuda.is_bf16_supported()',
      '    DTYPE = torch.bfloat16 if BF16 else torch.float32',
      '    tok = AutoTokenizer.from_pretrained(CONFIG["baseRepo"], revision=CONFIG["baseRevision"], trust_remote_code=False)',
      '    if tok.pad_token is None:',
      '        tok.pad_token = tok.eos_token',
      '',
      'except BaseException as err:',
      '    report_status("cancelled" if isinstance(err, KeyboardInterrupt) else "failed", "Training setup failed")',
      '    raise',
      '',
      ...ROW_PROMPT_LINES,
      ...(optimization ? SUPERVISED_EXAMPLE : [
        'def row_text(row):',
        '    if CONFIG["method"] == "cpt":',
        '        return row["text"]',
        '    return row_prompt(row) + NL + row["output"] + (tok.eos_token or "")',
        '',
      ]),
      'TRAIN_STARTED_ISO = now_iso()',
      'TRAIN_STARTED = time.perf_counter()',
      'try:',
      ...(optimization ? [
        '    from transformers import DataCollatorForSeq2Seq',
        '    check_holdout(EVAL_ROWS)',
        '    encoded = [supervised_example(row) for row in TRAIN_ROWS]',
        '    TOKENS = sum(len(row["input_ids"]) for row in encoded) * CONFIG["epochs"]',
        '    train_ds = Dataset.from_list(encoded)',
      ] : [
        '    encoded = tok([row_text(r) for r in TRAIN_ROWS], truncation=True, max_length=CONFIG["maxLength"])',
        '    TOKENS = sum(len(ids) for ids in encoded["input_ids"]) * CONFIG["epochs"]',
        '    train_ds = Dataset.from_dict({"input_ids": encoded["input_ids"], "attention_mask": encoded["attention_mask"]})',
      ]),
      '    model = AutoModelForCausalLM.from_pretrained(CONFIG["baseRepo"], revision=CONFIG["baseRevision"], torch_dtype=DTYPE, trust_remote_code=False)',
      '    if CONFIG["method"] == "lora":',
      '        model = get_peft_model(model, LoraConfig(r=CONFIG["loraRank"], lora_alpha=CONFIG["loraRank"] * 2, lora_dropout=0.05,',
      '                                                 target_modules="all-linear", task_type="CAUSAL_LM"))',
      '    if CUDA:',
      '        model = model.to("cuda")',
      '        torch.cuda.reset_peak_memory_stats()',
      '    args = TrainingArguments(output_dir="bf-out", num_train_epochs=CONFIG["epochs"], per_device_train_batch_size=CONFIG["batchSize"],',
      '                             learning_rate=CONFIG["learningRate"], logging_steps=10, save_strategy="no", report_to=[], bf16=BF16)',
      optimization
        ? '    trainer = Trainer(model=model, args=args, train_dataset=train_ds, data_collator=DataCollatorForSeq2Seq(tokenizer=tok, label_pad_token_id=-100))'
        : '    trainer = Trainer(model=model, args=args, train_dataset=train_ds, data_collator=DataCollatorForLanguageModeling(tok, mlm=False))',
      '    result = trainer.train()',
      '    WALL_MS = (time.perf_counter() - TRAIN_STARTED) * 1000',
      '    TRAIN_METRICS = {',
      '        "method": CONFIG["method"], "executor": "notebook", "format": CONFIG["primaryFormat"], "base": CONFIG["baseRepo"],',
      '        "device": DEVICE, "steps": int(result.global_step), "epochs": CONFIG["epochs"], "tokens": int(TOKENS),',
      '        "tokensPerSec": round(TOKENS / max(WALL_MS / 1000, 1e-3), 2), "wallMs": round(WALL_MS),',
      '        "finalLoss": round(float(result.training_loss), 4), "cancelled": False,',
      '    }',
      '    if CUDA:',
      '        TRAIN_METRICS["peakMemoryBytes"] = int(torch.cuda.max_memory_allocated())',
      '    if not CONFIG.get("optimization"):',
      '        post_span("own_model.train", TRAIN_STARTED_ISO, round(WALL_MS), TRAIN_METRICS)',
      '    print("trained:", TRAIN_METRICS["steps"], "steps, final loss", TRAIN_METRICS["finalLoss"], "on", DEVICE)',
      'except BaseException as err:',
      '    # A run that fails (or is interrupted) still records its span and ends the job, then stops.',
      '    elapsed = round((time.perf_counter() - TRAIN_STARTED) * 1000)',
      '    cancelled = isinstance(err, KeyboardInterrupt)',
      '    post_span("own_model.train", TRAIN_STARTED_ISO, elapsed, {"method": CONFIG["method"], "executor": "notebook",',
      '              "format": CONFIG["primaryFormat"], "base": CONFIG["baseRepo"], "device": DEVICE, "wallMs": elapsed,',
      '              "cancelled": cancelled}, error=None if cancelled else err)',
      '    report_status("cancelled" if cancelled else "failed", None if cancelled else err)',
      '    raise',
    ],
  };
}

export const TRAIN_CELL = trainCell(false);

export const EVAL_TOKENS = [
  'import re',
  '',
  'def eval_tokens(text):',
  '    return re.findall(r"[^\\W_]+", text.lower())',
  '',
];

/** Shared scoring and greedy decoding for the notebook and isolated comparison workers. */
export function evaluationLines(isolated: boolean): string[] {
  return [
    ...(isolated ? [] : EVAL_TOKENS),
    'def exact_match(output, expected):',
    '    norm = lambda s: " ".join(s.split()).lower()',
    '    return 1.0 if norm(output) == norm(expected) else 0.0',
    '',
    'def rouge_l(output, expected):',
    '    a, b = eval_tokens(output), eval_tokens(expected)',
    '    if not a and not b:',
    '        return 1.0',
    '    if not a or not b:',
    '        return 0.0',
    '    prev = [0] * (len(b) + 1)',
    '    for x in a:',
    '        curr = [0] * (len(b) + 1)',
    '        for j, y in enumerate(b, 1):',
    '            curr[j] = prev[j - 1] + 1 if x == y else max(prev[j], curr[j - 1])',
    '        prev = curr',
    '    lcs = prev[len(b)]',
    '    if lcs == 0:',
    '        return 0.0',
    '    p, r = lcs / len(a), lcs / len(b)',
    '    return 2 * p * r / (p + r)',
    '',
    'def percentile(values, p):',
    '    if not values:',
    '        return 0',
    '    ordered = sorted(values)',
    '    return ordered[min(len(ordered), max(1, math.ceil(p / 100 * len(ordered)))) - 1]',
    '',
    'def perplexity(text):',
    '    ids = tok(text, return_tensors="pt", truncation=True, max_length=CONFIG["maxLength"]).to(model.device)',
    '    if ids["input_ids"].shape[1] < 2:',
    '        return None',
    '    with torch.no_grad():',
    '        loss = model(**ids, labels=ids["input_ids"]).loss',
    '    return math.exp(float(loss))',
    '',
    'model.eval()',
    'rows = EVAL_ROWS[: CONFIG["maxEvalRows"]]',
    'latencies, exact, rouge, logs, transcript = [], [], [], [], []',
    'completion_tokens, generation_ms = 0, 0.0',
    'for row in rows:',
    '    started = time.perf_counter()',
    '    if CONFIG["method"] == "cpt":',
    '        ppl = perplexity(row["text"])',
    '        latencies.append((time.perf_counter() - started) * 1000)',
    '        transcript.append({"text": row["text"], "perplexity": ppl})',
    '        if ppl:',
    '            logs.append(math.log(ppl))',
    '        continue',
    ...(isolated ? [
      '    prompt, ids = evaluation_inputs(row_prompt(row))',
    ] : [
      '    prompt = row_prompt(row)',
      '    ids = tok(prompt, return_tensors="pt").to(model.device)',
    ]),
    '    with torch.no_grad():',
    '        out = model.generate(**ids, max_new_tokens=128, do_sample=False, pad_token_id=tok.pad_token_id)',
    ...(isolated ? ['    if CUDA:', '        torch.cuda.synchronize()'] : []),
    '    ms = (time.perf_counter() - started) * 1000',
    '    new_tokens = out[0][ids["input_ids"].shape[1]:]',
    '    text = tok.decode(new_tokens, skip_special_tokens=True).strip()',
    '    latencies.append(ms)',
    '    generation_ms += ms',
    '    completion_tokens += int(new_tokens.shape[0])',
    '    exact.append(exact_match(text, row["output"]))',
    '    rouge.append(round(rouge_l(text, row["output"]), 4))',
    '    transcript.append({"prompt": prompt, "output": text})',
    '',
    'EVAL_METRICS = {}',
    'if CONFIG["method"] == "cpt":',
    '    if logs:',
    '        EVAL_METRICS["perplexity"] = round(math.exp(sum(logs) / len(logs)), 4)',
    '    scored_rows = len(logs)',
    'else:',
    '    if rouge:',
    '        EVAL_METRICS["exact"] = round(sum(exact) / len(exact), 4)',
    '        EVAL_METRICS["rougeL"] = round(sum(rouge) / len(rouge), 4)',
    '        ppl = perplexity(NL.join(r["output"] for r in rows))',
    '        if ppl:',
    '            EVAL_METRICS["perplexity"] = round(ppl, 4)',
    '    scored_rows = len(rouge)',
    'EVAL_TIMING = {"latencyP50Ms": round(percentile(latencies, 50), 2), "latencyP95Ms": round(percentile(latencies, 95), 2),',
    '               "tokensPerSec": round(completion_tokens / generation_ms * 1000, 2) if generation_ms > 0 else 0}',
    'TRANSCRIPT_DIGEST = hashlib.sha256(json.dumps(transcript).encode("utf-8")).hexdigest()',
    'ROW_SCORES = rouge',
  ];
}

export const EVAL_CELL: NotebookCell = {
  kind: 'code',
  id: 'bf-eval',
  lines: [
    'EVAL_STARTED_ISO = now_iso()',
    ...evaluationLines(false),
    'print("eval:", EVAL_METRICS, EVAL_TIMING)',
  ],
};

export const EXPORT_CELL: NotebookCell = {
  kind: 'code',
  id: 'bf-export',
  lines: [
    '# The primary artifact first (the PEFT adapter for LoRA, the merged weights otherwise),',
    '# then the merged model in each requested serving format. A file over the one-request size',
    '# goes through the chunked upload with the same job token.',
    'import glob, shutil',
    '',
    'def files_in(folder, patterns):',
    '    found = []',
    '    for pattern in patterns:',
    '        found.extend(sorted(glob.glob(os.path.join(folder, pattern))))',
    '    return found',
    '',
    'def upload_chunked(format_id, paths):',
    '    # Too large for one request: open a chunked upload, send each file in parts, then complete.',
    '    files = [{"path": os.path.basename(p), "bytes": os.path.getsize(p)} for p in paths]',
    '    session = api("POST", CONFIG["uploadsPath"], json={"format": format_id, "files": files})',
    '    upload_path = CONFIG["uploadsPath"] + "/" + session["uploadId"]',
    '    try:',
    '        for p in paths:',
    '            with open(p, "rb") as handle:',
    '                number = 1',
    '                while True:',
    '                    chunk = handle.read(session["partSize"])',
    '                    if not chunk:',
    '                        break',
    '                    api("PUT", upload_path + "/parts/" + str(number), params={"path": os.path.basename(p)}, data=chunk,',
    '                        headers={"Content-Type": "application/octet-stream"})',
    '                    number += 1',
    '        body = api("POST", upload_path + "/complete")',
    '    except BaseException:',
    '        try:',
    '            api("DELETE", upload_path)',
    '        except BaseException as abort_err:',
    '            print("the unfinished upload could not be aborted:", abort_err)',
    '        raise',
    '    print("uploaded", format_id, body["artifact"]["id"], "(chunked)")',
    '    return body',
    '',
    'def upload(format_id, paths):',
    '    if any(os.path.getsize(p) > CONFIG["chunkedUploadBytes"] for p in paths):',
    '        return upload_chunked(format_id, paths)',
    '    handles = [("files", (os.path.basename(p), open(p, "rb"))) for p in paths]',
    '    try:',
    '        body = api("POST", CONFIG["artifactsPath"], data={"format": format_id}, files=handles)',
    '    finally:',
    '        for _, (_, handle) in handles:',
    '            handle.close()',
    '    print("uploaded", format_id, body["artifact"]["id"])',
    '    return body',
    '',
    'ARTIFACTS = {}',
    'try:',
    '    if CONFIG["method"] == "lora":',
    '        model.save_pretrained("bf-adapter")',
    '        ARTIFACTS["lora-adapter"] = upload("lora-adapter", files_in("bf-adapter", ["adapter_config.json", "adapter_model.safetensors"]))',
    '        adapter_only = CONFIG.get("optimization") and CONFIG["primaryFormat"] == "lora-adapter" and not CONFIG["outputs"]',
    '        merged = None if adapter_only else model.merge_and_unload()',
    '    else:',
    '        merged = model',
    '    if merged is not None:',
    '        merged.save_pretrained("bf-merged", safe_serialization=True, max_shard_size="40GB")',
    '        tok.save_pretrained("bf-merged")',
    '    if CONFIG["primaryFormat"] == "safetensors":',
    '        ARTIFACTS["safetensors"] = upload("safetensors", files_in("bf-merged", ["*.safetensors"])[:1])',
    '    elif CONFIG["primaryFormat"] == "hf-bundle":',
    '        ARTIFACTS["hf-bundle"] = upload("hf-bundle", files_in("bf-merged", ["*.json", "*.safetensors"]))',
    '    if "gguf" in CONFIG["outputs"]:',
    '        subprocess.check_call([sys.executable, "llama.cpp/convert_hf_to_gguf.py", "bf-merged", "--outfile", "bf-model.gguf", "--outtype", "q8_0"])',
    '        ARTIFACTS["gguf"] = upload("gguf", ["bf-model.gguf"])',
    '    if "onnx" in CONFIG["outputs"]:',
    '        subprocess.check_call(["optimum-cli", "export", "onnx", "--model", "bf-merged", "--task", "text-generation-with-past", "bf-onnx"])',
    '        onnx_files = files_in("bf-onnx", ["*.onnx"])',
    '        if files_in("bf-onnx", ["*.onnx_data", "*.onnx.data"]):',
    '            print("ONNX export uses external weight data; a single-file ONNX artifact cannot hold it, so it was not uploaded.")',
    '        elif onnx_files:',
    '            ARTIFACTS["onnx"] = upload("onnx", onnx_files[:1])',
    'except BaseException as err:',
    '    report_status("failed", err)',
    '    raise',
  ],
};

export const REPORT_CELL: NotebookCell = {
  kind: 'code',
  id: 'bf-report',
  lines: [
    '# The held-out eval is recorded on the primary artifact, then the job is closed (which also',
    '# ends this token).',
    'try:',
    '    primary = ARTIFACTS[CONFIG["primaryFormat"]]',
    '    api("POST", CONFIG["evalsPathTemplate"].replace("{id}", primary["artifact"]["id"]), json={',
    '        "datasetId": CONFIG["datasetId"],',
    '        "summary": {"rows": scored_rows, "metrics": EVAL_METRICS, "scored": bool(EVAL_METRICS),',
    '                    "engine": CONFIG["evalEngine"], "artifactDigest": primary["artifactDigest"]},',
    '        "transcriptDigest": TRANSCRIPT_DIGEST,',
    '        "rowScores": ROW_SCORES,',
    '        "timing": EVAL_TIMING,',
    '        **({"optimization": report} if CONFIG.get("optimization") else {}),',
    '    })',
    '    report_status("completed")',
    '    print("done: the job, its artifacts and the eval are in Builderforce")',
    'except BaseException as err:',
    '    report_status("failed", err)',
    '    raise',
  ],
};

/** The fixed cells, in run order, after the generated config cell. */
export const NOTEBOOK_CELLS_AFTER_CONFIG: readonly NotebookCell[] = [INSTALL_CELL, API_CELL, DATASET_CELL, TRAIN_CELL, EVAL_CELL, EXPORT_CELL, REPORT_CELL];
