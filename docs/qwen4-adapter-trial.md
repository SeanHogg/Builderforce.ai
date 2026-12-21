# Qwen4 adapter trial

The December 20, 2026 Daily AI Brief recommended testing [Hugging Face’s multi-effort LoRA](https://huggingface.co/blog/qwen4-harness-adapters). The [model card](https://huggingface.co/harness-hub/Qwen4-35B-A3B-pi-adapted) specifies Qwen/Qwen4-35B-A3B, pi, effort settings, three attempts and common-task efficiency metrics. The published results compare against the base model under pi. BuilderForce needs its own comparison against the incumbent.

## Current behavior and plan

- The browser trainer in frontend/src/lib/training/loraEngineTrainer.ts trains Evermind weights. Qwen4 requires a separate serving runtime. Trial the published checkpoint first. Reproducing its reinforcement learning recipe would require executable tasks and rewards beyond supervised completions.
- The IDE evaluation route in api/src/presentation/routes/ideRoutes.ts samples the original dataset and prompts a proxy about the base model. The ledger comparison in api/src/application/eval/variantEval.ts uses independent samples. Neither measures paired runs across efforts.
- Freeze the actual training export, select unseen runs, screen the served models if useful, then compare graded runs. Keep routing and training defaults unchanged pending results.

## Inputs

Use Node 22.18+ from the repository root. Keep exports outside source control. Use the exact training snapshot for the incumbent. A fresh tenant export from GET /api/dataset/sft?format=jsonl&actionType=code may contain different records. Include all locally trained candidate examples in the exclusion file too.

Both files accept JSONL with prompt/completion or instruction/optional input/output. New SFT exports include runId from the execution. Keep one representative task per held-out run and exclude related tasks manually. The check rejects repeated whitespace-normalized prompts and repeated run IDs in evaluation or across sets. Legacy files without IDs only support prompt checks. Verify provenance independently, including possible public benchmark contamination.

## Compare graded coding runs

Serve the published adapter as qwen4-pi following the model card. Use the actual current adapter ID in place of current-id. If bases differ, interpret the result as a comparison of the full systems. Run both through the same isolated coding harness with identical tools, budgets, repository revisions and tests. Use low, high and xhigh with seeds 1, 2 and 3 each. Record timeouts as failures and retry infrastructure errors. The command consumes existing grades and does not execute agent code.

Supply one JSONL row per attempt in runs.jsonl. Use the exact prompt or the IDE instruction followed by a newline and “Context: ” plus nonempty input. Count reasoning in outputTokens and aggregate across all agent steps.

~~~json
{"model":"qwen4-pi","effort":"low","seed":1,"prompt":"Fix the failing parser test","solved":true,"outputTokens":850,"toolCalls":4}
~~~

~~~sh
node packages/pipeline-bench/bin/adapter-trial.mjs train.jsonl heldout.jsonl current-id qwen4-pi graded runs.jsonl
~~~

Read avgAt3 as the fraction of successful attempts. The delta is candidate minus current in percentage points. Efficiency averages successful attempts on tasks each model solved at least once at that effort. Null means no shared successes. Review sample sizes and total tokens including failures. These are descriptive results without significance testing or automatic promotion.

## Optional single-turn screen

~~~sh
node packages/pipeline-bench/bin/adapter-trial.mjs train.jsonl heldout.jsonl current-id qwen4-pi reference http://127.0.0.1:8000/v1/chat/completions
~~~

Use a trusted vLLM endpoint serving both IDs with the HF tokenizer and reasoning parser per the model card. This sends held-out prompts only, 18 requests per task at temperature 1 and up to 8192 completion tokens each. Success means trimmed exact match with the reference. Tool counts are zero by design. This screen cannot measure agentic coding success or establish equivalence of alternative solutions.
