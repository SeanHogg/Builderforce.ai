# Agent World and browser worker routing verification

1 January 2027 • [Execution spec](../specs/web-local-execution.md) • [100 measured pairs](world-routing-pairs-2027-01-01.csv)

**Hold the no-regression claim.** Replay answers and acceptance held steady. Aggregate latency held steady or improved, but Agent World planning p95 rose 10 ms and total source complexity increased. The replay replaces the model stream. It cannot establish live model quality, local throughput or Free API behavior.

## Matched Web runs

The first comparison used the two production Web benchmark drivers, five repeats per case. Vitest loaded the pre-change request builder, worker runner and worker loop from `d47201de9` for the baseline. The remaining dependencies came from the working tree. All 25 answer pairs and request fingerprints matched. Each side passed 15 of 25 acceptance checks. The machine was busy and the suites ran separately.

### Full pipeline gate

The repository replay command `node packages/pipeline-bench/bin/bench.mjs --mode replay --runs 5` returned a failing verdict. Six hosts produced 130 records. Agent World (15), browser worker (10) and Rovr (15) had **zero budget breaches**. The other hosts had 29 breaches across cloud (14 of the breaches, 30 runs), on-prem (13, 35 runs) and workforce (2, 25 runs). The machine calibration was 4.48× the reference, beyond the 1.5× normalization cap. This run cannot distinguish background load from regressions on those hosts.

All eight new consistency findings were missing VS Code cases. The extension suite rejected stale linked builds. Rebuilding once succeeded, but later validation found stale inputs again. Additional rebuilds could not certify a stable set while shared Agent World and sync files were changing. The freshness check remained enabled. Run the full gate again on an unchanged checkout before release.

For the follow-up, both variants ran in the same Vitest process using a fixed copy of the built Brain runtime and the repository's replay cassettes. Each driver ran 21 pairs per case, alternating which variant went first. Discarding the first pair in each case left 20 per case. Each measurement covers the driver's end-to-end run, excluding suite import and compilation. Percentiles use nearest rank. A paired delta takes the difference within each pair before computing its median.

| Host and task | Before p50 / p95 ms | After p50 / p95 ms | Median paired change ms | Slower pairs |
|---|---:|---:|---:|---:|
| Agent World greeting | 13 / 19 | 14 / 19 | −1 | 8/20 |
| Agent World recall | 10 / 14 | 11 / 13 | 0 | 7/20 |
| Agent World planning | 47 / 59 | 45 / 69 | 0 | 10/20 |
| Worker greeting | 5 / 10 | 5 / 6 | 0 | 7/20 |
| Worker planning | 41 / 53 | 39 / 49 | −3 | 6/20 |
| All end-to-end | 14 / 54 | 14 / 50 | | |
| All excluding replay model time | 14 / 39 | 14 / 35 | | |

The Agent World planning tail is sensitive to a few samples. Before, the two slowest runs took 59 and 60 ms. After, they took 69 and 86 ms. The paired median was unchanged. A quiet-machine repeat is needed to attribute the tail change. Leave the timing budgets unchanged.

### Quality and execution complexity

- All 100 paired final answers, tool-name sequences, token usage, model-turn counts and recorded standards verdicts matched. Zero driver errors on either side. Both sides made 200 tool calls and consumed 3,394,640 recorded input tokens.
- The repository's `acceptanceFailures` accepted 60/100 before and after. Both versions failed every planning case because four model turns exceeded the two-turn limit. A successful suite execution does not clear those failures.
- Planning request hashes varied in the alternating run, including across repeats within the same variant. Each variant produced 20 distinct hash sets per planning case. These traces establish output parity only. They cannot prove identical requests. Greeting and recall made no model calls.
- The Agent World replay uses the historical `canvas` fixture ID. Its injected stream bypasses the live permission check. Browser worker replay also injects a model. Separate routing tests cover permission changes, pin rejection, unassigned dispatch and truncated output. A browser run with a real local model and network capture remains necessary.

### Source complexity

Measured with `node scripts/report-complexity.mjs --base d47201de9` over the seven production files below. Scores are cyclomatic complexity. Max is the highest function score. Total includes new code.

| File under frontend/src/lib | Max before → after | Total before → after |
|---|---:|---:|
| canvasBrainRequest.ts | 20 → 20 | 33 → 33 |
| brain/localFirst.ts | 2 → 5 | 7 → 17 |
| brain/worldRunStream.ts | new → 4 | 0 → 5 |
| browserRuntime/factory.ts | 3 → 2 | 12 → 10 |
| browserRuntime/runner.ts | 12 → 10 | 29 → 29 |
| browserRuntime/transport.ts | 6 → 5 | 18 → 24 |
| browserRuntime/workerRun.ts | 17 → 17 | 43 → 45 |
| Scope | 20 → 20 | 142 → 163 |

The additional decisions cover device constraints and transport selection. The measured duplication check for JS/TS and Python reported 0 → 0 duplicate groups, 0 → 0 touched groups and 0 → 0 copy-paste clones. Frontend typechecking passed. The nine focused suites passed 40 tests. During a later run a linked package was being rebuilt and one suite failed to import. The other 38 tests passed and the affected suite passed both tests on retry.
