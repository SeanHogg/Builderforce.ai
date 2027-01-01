# Optimize a model in BuilderForce Desktop

Use this starter to teach a repeated behavior, such as asking for missing benchmark evidence before recommending a change. Put facts that change, such as current benchmark results, in a knowledge pack. Keep deterministic checks in the tools and release pipeline.

To reproduce the Qwen3 coding experiment in Synapse, [open the coding workspace and run its training task](OPTIMIZATION.md#run-the-coding-experiment-in-synapse). It uses GitHub Actions for training and downloads the comparison to your computer.

## Run an experiment

In BuilderForce Desktop, run **BuilderForce: New Project from Starter** and choose **Optimize a model**. The same starter opens Model Studio on the web. Existing projects can open the Optimize tab directly.

1. **Base model** — Enter a Hugging Face repository such as Qwen/Qwen3-0.6B and its full 40-character commit SHA. Choose an accessible causal language model supported by Transformers and PEFT without custom remote code. Use the original training weights. A local quantized inference file cannot serve as this input.
2. **Examples** — Select a ready instruction dataset with permission to train, or choose **Build a dataset** and refresh. Include reviewed instructions, optional context and expected answers. The workspace splits the data using its seed and ratio. Both splits need examples. The notebook checks for blank fields, duplicate prompts and overlap after normalizing whitespace and case. Review near-duplicates yourself.
3. **Run plan** — Set adapter rank, epochs, batch size and learning rate. Record the settings and the behavior you want to test. Choose **Create job and save notebook**. A saved job is available under **Project runs**. Draft choices before job creation last only in the open session.
4. **Notebook** — Keep the file private. It contains a scoped job token. Run all cells once in a fresh, trusted Linux Python notebook with PyTorch, network access and enough memory for the base model and training. The runtime downloads model weights and workspace data, then uploads the adapter and metrics to the workspace. Hosted compute may incur charges. Save optimization.json from the working directory. If saving the notebook failed, reopen the pending job and save it again.
5. **Results** — Refresh the job. If the comparison is unavailable from the pipeline, import the matching optimization.json for the completed job. Imported results are unverified. Review the adapter in **My models**. No model is published or activated automatically.

## Decide what to keep

The notebook runs the cached base and the base with the adapter in separate processes on the same held-out examples. Higher ROUGE-L means more word-sequence overlap with reference answers. Check factual correctness independently. Lower load time, peak memory and median response time are preferable. Higher tokens per second is preferable. CPU memory measures peak process RSS. CUDA memory measures peak PyTorch tensor allocations. These figures exclude training in the parent process.

For example, include cases where a proposed speedup increases peak memory and cases where timing data is missing. Check whether the model explains the tradeoff and asks for missing evidence. A single run can be noisy. Repeat on the same hardware and verify the deployed artifact with the local inference engine before claiming a performance improvement.

Choose **Start another experiment** to reuse the settings. Change one variable at a time. When switching models, enter the new repository and revision, verify compatibility and compare each adapter against its own base. Keep an independent final test set outside iterative tuning.
