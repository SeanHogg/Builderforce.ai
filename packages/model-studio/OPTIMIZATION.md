# Optimize a model in Model Studio

## Use a training coach in Synapse

Choose **Training Coach** in the Command Palette or the graduation cap on the BuilderForce sidebar. In a compatible Synapse installer the Welcome page also offers offline and online coaching. This opens a separate local trainer without a BuilderForce project or account token.

1. For offline use, select a local generative GGUF file. BFI runs one greedy prompt on this computer. A missing or invalid recommendation never triggers a provider call. For online use, choose a chat model registered with the editor and confirm the provider. Only the fixed coaching instruction, row and run counts, epoch settings and previous scores go to that provider. Provider access and charges depend on the chosen extension.
2. Select the seeded training target or a compatible small `.evermind` checkpoint. Choose training and evaluation data as described below. Review the split and the suggested epoch count. Apply it if appropriate, then start training explicitly. Both modes train on this device.
3. Review the three scores and resource costs. Save a candidate separately and keep the previous model for rollback. You can undo the latest coaching observation. The webview retains up to eight completed observations per coach, target and ordered split in local storage. Repeated use of the same holdout can bias decisions. Confirm any improvement on fresh cases.

The local coach fits a small statistical model of which epoch settings helped. Each setting starts with a Beta(1,1) prior. A win means the candidate beat both controls on ROUGE-L without a reported resource tradeoff. Missing resource measurements do not establish safety for release. On each run or undo the coach recalculates the estimates from retained observations. It prefers settings with a mean win probability above half and positive cumulative gain. Ties favor larger average gains, then fewer epochs. When no setting qualifies, it tries an untested setting in order. A known losing suggestion falls back to this policy.

The GGUF weights stay fixed. The local training worker updates the target adapter. The separate research workflow below trains Qwen itself using GitHub compute.

Choose **Optimize a model** when creating an AI project, or open **Model Studio → Optimize** in a project. You need developer access to upload data and create a job. You can review and save evidence locally before uploading anything.

## Run the coding experiment in Synapse

Use the tracked workspace to repeat the Qwen3 0.6B Python repair experiment. Synapse starts a GitHub Actions CPU job with fixed training examples, held-out tasks and settings. Each new run consumes Actions minutes.

1. Check out the reviewed commit on its pushed branch. Follow the [coding pilot setup](../../api/qwen-pilot/coding/README.md) and make sure Git, Node.js and the authenticated GitHub CLI are available in Synapse.
2. Choose **File → Open Workspace from File…** and open [Coding.code-workspace](../../api/qwen-pilot/coding/Coding.code-workspace) under `api/qwen-pilot/coding/`.
3. Open the Command Palette, choose **Tasks: Run Task**, then **Model Studio: Train and compare coding adapter**. Keep the run ID shown in the terminal. If interrupted, stay on the same commit and use **Model Studio: Resume coding comparison** with that ID to avoid starting another job.
4. Open `coding.json` in the results folder printed by the task. Compare the base model and adapter on the same 30 repairs, both with and without retrieval. Review which repairs each gained or lost. The task leaves your default model unchanged.

## Train locally in BuilderForce Desktop or on the web

In BuilderForce Desktop, or on the web, open **Model Studio → Optimize → BuilderForce Runtime** with developer access. Use **Notebook** for Qwen and other compatible Transformers checkpoints.

1. Start with the fixed-seed, untrained BuilderForce Models text model or select a compatible text `.evermind` package up to 8 MiB with a matching embedded BPE tokenizer. The worker makes an FP16 copy. Keep your original.
2. Choose **Training examples** or review engineering reports and select **Use approved examples**. An optional second file supplies a fixed holdout. Otherwise the project splitter aims for 20% evaluation. Use unique prompts and keep each related group on one side. Each UTF-8 JSONL file may be up to 1 MiB. Use at most 200 training rows, 50 evaluation rows and 1,024 characters of combined instruction, input and output per row.
3. Select 1–8 epochs. Check the split and choose **Train locally**. A private BuilderForce Runtime container runs CPU LoRA on the full prompt and answer with rank 4, alpha 8 and learning rate 0.005. The process has a 15-minute limit. **Stop**, switching to **Notebook** or closing Model Studio terminates it. Switching Studio tabs leaves it running.
4. Compare base, retrieval and merged model with retrieval on the same held-out prompts. The worker indexes only training prompts. It loads each arm sequentially and uses greedy decoding with a 128-token limit. Timing includes prompt processing. On isolated pages that support memory measurement, the owning window samples the page and its workers at launch and on completed epochs, no more than once every 30 seconds. Short runs can finish before a reading arrives. The highest completed sample includes unrelated workers. Keep it separate from model measurements. Per-arm peak memory is unavailable, so even a quality gain cannot qualify for promotion.
5. Download the base, adapter, merged package and comparison before switching modes or leaving. The comparison contains measurements, exact file sizes in bytes, settings and SHA-256 digests of the ordered splits and files. Keep the original examples separately. Scores apply to the merged package with retrieval. Replaying the standalone FP16 adapter can round differently. No workspace upload or registration occurs in this mode.

For a frozen training and evaluation pair, follow the [public optimization example](../../api/qwen-pilot/README.md). It also explains how to compare a pinned Qwen3 adapter with both controls using the notebook path in CI.

For a first local exercise, save the following as `training.jsonl` and leave the holdout picker empty.

```jsonl
{"instruction":"How should I evaluate a loop rewrite?","output":"Check output parity and measure runtime and allocations at several input sizes."}
{"instruction":"What does a lower complexity score prove?","output":"There are fewer decision paths. Measure load time and peak memory separately."}
{"instruction":"When should I retain the current model?","output":"Keep the current model if quality drops or any resource measurement regresses."}
```

This small exercise validates the workflow. Use independent cases and a measured deployment comparison for release decisions.

## 1. Define the notebook experiment

Choose a Transformers causal language model compatible with PEFT LoRA. Enter its repository and full 40-character commit. For the initial CPU experiment we used `Qwen/Qwen3-0.6B` at `c1899de289a04d12100db370d81485cdf75e47ca`. Confirm model and dataset permissions. Record the intended behavior, target hardware, resource limits and rollback model before starting.

This path trains an adapter in a Python notebook. Local inference through BFI uses a separate serving artifact. A quantized file with the same model name does not establish that its source revision, tokenizer or template matches.

## 2. Review and build examples

Choose a ready instruction dataset or expand the evidence section under **Examples**. Import a RunDelta v1 JSON report with measured before and after cyclomatic complexity. Excluded changes, blocking findings, absent measurements and malformed reports are ineligible. Check the base revision and digest against the originating run. An imported digest is a reference, not a signature.

Review each proposed question, numerical input and answer. Only approve examples cleared for this project. Complexity and possible JavaScript or TypeScript loop copies can suggest an investigation. They cannot prove a speedup. Save a private project evidence archive to reopen later. Reopening requires fresh approval. JSONL exports contain only approved instruction, input and answer fields.

Give the selection a name and build the project dataset to upload approved examples. The builder targets a 20% holdout, selecting a deterministic seed before training to avoid empty splits. Two examples suffice to exercise the workflow. For a serious comparison use diverse incidents and independent test cases. Keep related cases together, reserve an untouched external test set and never train on private logs or held-out answers.

## 3. Run the comparison

Choose rank, learning rate, batch size and epochs. Start with a small pilot. Save the generated notebook in a private location. It contains a job credential. Run all cells once in a clean, trusted Linux environment with enough memory for the model and optimizer. Each job downloads the dataset and pinned model, trains on answer tokens, then uploads the adapter and evaluation to the workspace. Review the dependencies before execution.

Three fresh processes evaluate up to 50 held-out rows with greedy generation capped at 128 new tokens. The first uses the base. The second retrieves a training example by binary TF-IDF cosine similarity over instructions and inputs. The third loads the adapter and uses exactly the same retrieval prompts. A missing match or oversized reference leaves the prompt unaugmented. No held-out answers are indexed. Review retrieved content for relevance.

## 4. Decide and repeat

Refresh the project and select the completed run. Compare ROUGE-L, load time, peak memory, median response time and tokens per second. Inspect the training, holdout and adapter file-list hashes under **Decision**. Save the comparison with your experiment notes. If the completed run’s report is missing from the timeline, import its saved `optimization.json` from the run step. File imports are unverified and have no registration effect.

The generated notebook marks its adapter for comparison during upload. Registration requires a matching scored evaluation, at least 30 held-out rows, higher ROUGE-L than both controls and no regression in the four resource measurements. A failing result keeps that artifact out of promotion. Start a new run for a revised candidate. Older notebooks and ordinary uploads without the marker keep their existing behavior. The server checks data and artifact bindings. Client-reported timings and outputs still require independent verification.

A passing result qualifies for review. Check factual correctness, refusal to invent missing measurements and unrelated capabilities. Run the actual serving model and adapter on the intended device. Alternate order, separate warm and cold measurements, retain ranges and record prompt processing and decoding separately. Require identical outputs for engine-only changes. Keep the previous model available for rollback. Nothing in the stepper publishes automatically.

Turn failures into independent training cases and repeat. If you change the approach after examining the holdout, treat it as development data and collect new cases for the next release decision.
