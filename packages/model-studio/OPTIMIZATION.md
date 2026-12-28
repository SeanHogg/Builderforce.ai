# Optimize a model in Synapse

Choose **Optimize a model** when creating an AI project, or open **Model Studio → Optimize** in a project. You need developer access to upload data and create a job. You can review and save evidence locally before uploading anything.

## 1. Define the experiment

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
