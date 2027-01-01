# Does the adapter fix Python expressions?

## Run from Synapse

1. Use a reviewed, clean branch pushed to SeanHogg/Builderforce.ai. Install Node 24 and sign in with GitHub CLI with permission to dispatch the workflow. Optionally set `BF_CODING_RECIPIENT` to a public certificate file before starting Synapse.
2. Open [Coding.code-workspace](Coding.code-workspace) in Synapse and review the tasks before trusting the workspace. Choose **Tasks → Run Task → Model Studio: Train and compare coding adapter**. Opening the workspace alone never trains a model.
3. Keep the run URL. Synapse checks the commit, tracks the remote CPU job and prints the comparison in its terminal. If disconnected, reopen the same revision and choose **Model Studio: Resume coding comparison** with the numeric ID at the end of the URL. Closing Synapse leaves the GitHub job running.
4. Inspect the measurements in the printed folder under `~/.builderforce/research`. Compare correctness and resource use separately. Inputs and decoding settings are fixed. Hardware timing and trained weight bytes may vary across runners.

## Method

Run **Pinned Qwen3 LoRA lifecycle** manually with **coding** enabled on a reviewed commit. The [parent pilot](../README.md) describes the CPU setup. This mode trains Qwen3 0.6B for one epoch on 60 synthetic repairs, using rank 8, batch size 1, seed 42 and a learning rate of 0.0002. It measures the first greedy answer on 30 different tasks.

| Key in coding.json | Weights | Prompt |
|---|---|---|
| baseline | Base | Task alone |
| adapter | Base plus LoRA | Task alone |
| retrieval | Base | Task with a retrieved training example when available |
| candidate | Base plus LoRA | Same prompt as retrieval |

The runner checks prompt hashes within each pair. The scorer gets five cases per task, separate from prompts, training and retrieval. Before training it checks each reference against all five and confirms each buggy expression fails at least one. The split tests freeze the data and detect repeated expressions after variable renaming. Similar repair patterns can still appear in both splits.

The scorer interprets a restricted expression tree with bounded integers and booleans. It never runs generated Python. Unsupported syntax, incorrect types and extra prose fail. A repair needs five correct results. Passing these examples does not prove correctness for every input.

## First Synapse run

[Run 53068944252](https://github.com/SeanHogg/Builderforce.ai/actions/runs/53068944252) used commit `dcaaef2f4` on the research branch. The training worker took 60 steps on 4,267 tokens with a final loss of 0.6995. The adapter weights had SHA-256 `fceaae58c5101b2f9fe590df1e4269d55bf6beb72c3820b1cf57f97581dfeaae`.

| Arm | Passes out of 30 | Load ms | Median latency ms | Tokens/s |
|---|---:|---:|---:|---:|
| Base | 1 | 1335 | 1846 | 5.92 |
| Retrieval | 2 | 1358 | 2172 | 4.58 |
| Adapter | 2 | 1638 | 2096 | 5.70 |
| Adapter with retrieval | 3 | 1686 | 2841 | 4.64 |

**Hold.** Against retrieval the combined arm fixed two tasks and lost one. It also lost a task against the base. Loading and median latency regressed. These are CPU notebook measurements. A separate BFI 2026.12.35 Windows smoke check loaded the adapter with Qwen3 0.6B Q4_K_M. Both base and adapted answers failed to clamp remaining game time at zero. Future tuning needs fresh tasks.

## Review and retention

Read the paired fixes and losses in `coding.json`. The combined candidate needs at least three new passes and zero losses against **each** untuned control, plus the parent pilot's lexical and resource checks. Even then the only next step is a fresh evaluation. Examine the standalone adapter separately. This screen cannot establish repository editing ability or a speedup in BFI.

The workflow retains measurements for seven days. To validate locally, optionally supply only a **public** RSA X.509 certificate as base64 DER in **recipient**. Treat this input as public. Keep the private key on the validation machine. The additional `adapter.cms` contains an encrypted tar archive with two files. Verify the Actions artifact digest, decrypt locally with OpenSSL CMS (binary DER), check the archive names, and verify both files against `manifest.json` before loading. Without a recipient, weights expire with the runner. Answers stay on the disposable runner. Neither mode changes the default model.
