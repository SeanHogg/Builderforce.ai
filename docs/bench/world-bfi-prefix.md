# Agent World first response and warmup

1 January 2027 • [Previous measurements](world-bfi-five-seconds.md) • [Per-call observations](world-bfi-prefix.csv)

**Result.** The selected WebGPU run returned the exact requested value on all ten edits. First content appeared within five seconds on all ten. Nine completed under five seconds. The initial edit missed the completion target at 6.117 s, so the strict benchmark exited with code 1.

| Worker metric | Previous, 5 edits | Selected, same first 5 | Selected, all 10 |
| --- | ---: | ---: | ---: |
| First edit, cached / total input tokens | 1 / 45 | 20 / 54 | 20 / 54 |
| First edit, first content | 4.781 s | 3.881 s | 3.881 s |
| First edit, complete | 7.408 s | 6.117 s | 6.117 s |
| Median first content | 1.587 s | 1.436 s | 1.516 s |
| Median complete | 4.055 s | 3.639 s | 3.631 s |
| Exact result under five seconds | 4/5 | 4/5 | 9/10 |

The selected columns describe one run. Subsequent edits reused 43 of 54 tokens. All nine finished in 3.292–4.696 s. Initializing, loading and priming took 0.424, 10.187 and 6.685 s, respectively. A cold start with no overlap would have taken 23.413 s through the first answer. The previous prime took 5.873 s. The optimization trades more setup work for less request-time work. The cohorts ran separately on a busy host. Treat measured differences as observations, not a guaranteed speedup.

## What changed

Agent World can start loading a cached Bonsai pack before textarea focus. It schedules idle work on mount for an eligible signed-in, saved project with an explicit This device preference in Hybrid, Ask and Auto selected, and no running turn. A hidden page, data saver, missing idle callback or changed consent prevents idle staging. Focus can still initiate preparation. The existing model selection, resident model and busy-worker checks apply.

The BFI GPU warmup and closed string-record prompt now share a static system instruction. The worker uses a synthetic key and empty object. Neither user text nor project data enters the warmup. The real system instructions and user message remain separate. Other schemas keep full instructions and the validator still checks each output. The model may need more time if the first submission interrupts warmup.

## Evaluation

The test uses real Bonsai 1.7B Q1_0, BFI Web 2026.12.35 and WebContainers on the same AMD integrated GPU as the [initial measurements](world-bfi-local.md). Each batch uses a new engine. Inputs change the requested color every round. Timing starts at the worker chat call and ends on completion. A valid edit must terminate normally and contain exactly one property with the requested value. A hex code for a named color fails. The test exercises the production typed prompt builder, not the entire composer. It does not measure how much setup a user overlaps by opening a project before typing.

The five-case baseline reproduced the first-turn miss at 7.408 s, with first content at 4.781 s and one cached token. Subsequent edits took 3.277–4.988 s. Moving the example to the front helped cache reuse, but one short variant produced a hex code for gray. An instruction to preserve literal values resulted in more hex substitutions. Both were rejected. Two ten-case runs overlapped on the GPU and are marked `overlap` in the CSV. Use those for output checks only. The previous builder passed 9/10, and the selected wording passed 10/10 in that comparison.

The four-thread CPU probe used the short candidate without GPU priming. All three results were correct, and all exceeded five seconds. The host reported 100% CPU usage during testing. Results are sensitive to competing workloads, and this single task was used for tuning. A claim across tasks requires fresh validation.

Across the same 13 production files as the initial report, maximum function complexity stayed at 31. Total complexity rose from 496 to 522, including the idle scheduling and cancellation logic. The earlier and current workspace snapshots also contain concurrent composer edits.

## Reproduce

With the [browser prerequisites](world-bfi-local.md) installed, run from the Builderforce.ai root using Node with TypeScript stripping support.

```powershell
node scripts/bench-world-bfi.mjs bonsai webgpu 1 10 --fresh --typed --prime --under-5s
```

The benchmark exits unsuccessfully if even one result is invalid or takes 5,000 ms or more. Setup times in the CSV apply once per batch. The five-second goal still needs verification from submission through a displayed answer in Agent World.
