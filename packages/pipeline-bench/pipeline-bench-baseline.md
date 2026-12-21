[Current status and metrics](#shared-checkpoints) cover all 34 cells across seven surfaces. The Phase 0 report below is historical.

# Pipeline bench — Phase 0 baseline (2026-12-17)

Replay of every surface over the committed cassettes (pipeline-bench run 50080372798, 5 repeats per prompt), recorded live from the VSIX reference surface and the workforce on `claude-haiku-5-5` (runs 50074449890, 50079799071). Budgets in `baseline.json` are each stage's worst p95 + 25%, at least +15 ms; the 74 consistency findings below are triaged there to the divergence that closes them (D2 11, D3 38, D4 20, D5 1, D7 4). Replay times are in-process (no network); live timings come from `mode=live`.

# Pipeline bench (replay)

Distributions are p50 / p95. Waste = re-reads/retries/aborted turns/compactions/fallbacks/guard blocks.

| prompt | surface | n | end to end ms | overhead ms | first token ms | model turns | no model | prompt tokens/turn | cache read | tool calls | waste | stop ms | request drift |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| greeting | browser-worker | 5 | 0 / 2 | 0 / 1 | 0 / 2 (completion) | 1 / 1 | no | 20658 / 20658 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 5 unrecorded |
| plan-only | browser-worker | 5 | 2 / 3 | 0 / 0 | 0 / 1 (completion) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 0 changed, 20 unrecorded |
| greeting | canvas | 5 | 72 / 150 | 17 / 92 | 11 / 58 (stream) | 7 / 7 | no | 21352 / 21352 | 85% | 4 / 4 | 0/0/0/0/0/0 | — | 0 changed, 35 unrecorded |
| memory-recall | canvas | 5 | 17 / 18 | 7 / 8 | 9 / 10 (stream) | 2 / 2 | no | 16400 / 16400 | 49% | 2 / 2 | 0/0/0/0/0/0 | — | 0 changed, 10 unrecorded |
| plan-only | canvas | 5 | 30 / 34 | 8 / 10 | 10 / 14 (stream) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 0 changed, 20 unrecorded |
| greeting | cloud | 5 | 201 / 354 | 194 / 347 | 35 / 97 (completion) | 7 / 7 | no | 21352 / 21352 | 85% | 4 / 4 | 0/0/0/0/0/0 | — | 0 changed, 35 unrecorded |
| memory-recall | cloud | 5 | 151 / 175 | 150 / 174 | 31 / 33 (completion) | 2 / 2 | no | 16400 / 16400 | 49% | 2 / 2 | 0/0/0/0/0/0 | — | 0 changed, 10 unrecorded |
| plan-only | cloud | 5 | 168 / 187 | 164 / 186 | 31 / 33 (completion) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 0 changed, 20 unrecorded |
| read-only | cloud | 5 | 103 / 106 | 101 / 104 | 30 / 32 (completion) | 2 / 2 | no | 17286 / 17286 | 50% | 1 / 1 | 0/0/0/0/0/0 | — | 0 changed, 10 unrecorded |
| single-edit | cloud | 5 | 183 / 192 | 178 / 187 | 32 / 37 (completion) | 6 / 6 | no | 19729 / 19729 | 84% | 8 / 8 | 0/0/0/0/0/0 | — | 0 changed, 30 unrecorded |
| stop-midrun | cloud | 5 | 91 / 101 | 91 / 100 | 30 / 32 (completion) | 2 / 2 | no | 10337 / 10337 | 100% | 1 / 1 | 0/0/0/0/0/0 | — | 0 changed, 5 unrecorded |
| greeting | on-prem | 5 | 13 / 59 | 6 / 51 | 3 / 30 (completion) | 7 / 7 | no | 21352 / 21352 | 85% | 4 / 4 | 0/2/0/0/0/1 | — | 0 changed, 35 unrecorded |
| multi-edit-test | on-prem | 5 | 68 / 81 | 62 / 74 | 2 / 3 (completion) | 6 / 6 | no | 20305 / 20305 | 83% | 7 / 7 | 0/0/0/0/0/2 | — | 0 changed, 30 unrecorded |
| plan-only | on-prem | 5 | 18 / 28 | 15 / 26 | 2 / 2 (completion) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 0 changed, 20 unrecorded |
| read-only | on-prem | 5 | 3 / 5 | 3 / 5 | 1 / 2 (completion) | 2 / 2 | no | 17286 / 17286 | 50% | 1 / 1 | 0/0/0/0/0/0 | — | 0 changed, 10 unrecorded |
| single-edit | on-prem | 5 | 9 / 27 | 5 / 24 | 2 / 2 (completion) | 6 / 6 | no | 19729 / 19729 | 84% | 8 / 8 | 0/0/0/0/0/4 | — | 0 changed, 30 unrecorded |
| spawn-child | on-prem | 5 | 5 / 5 | 2 / 4 | 2 / 2 (completion) | 4 / 4 | no | 21498 / 21498 | 97% | 4 / 4 | 0/0/0/0/0/0 | — | 0 changed, 20 unrecorded |
| stop-midrun | on-prem | 5 | 2 / 3 | 1 / 2 | 1 / 2 (completion) | 2 / 2 | no | 10337 / 10337 | 100% | 1 / 1 | 0/0/2/0/0/0 | — | 0 changed, 5 unrecorded |
| greeting | rovr | 5 | 20 / 90 | 8 / 79 | 3 / 47 (stream) | 7 / 7 | no | 21352 / 21352 | 85% | 4 / 4 | 0/0/0/0/0/0 | — | 0 changed, 35 unrecorded |
| memory-recall | rovr | 5 | 4 / 4 | 3 / 4 | 2 / 2 (stream) | 2 / 2 | no | 16400 / 16400 | 49% | 2 / 2 | 0/0/0/0/0/0 | — | 0 changed, 10 unrecorded |
| plan-only | rovr | 5 | 5 / 6 | 3 / 4 | 1 / 2 (stream) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 0 changed, 20 unrecorded |
| greeting | vscode | 5 | 37 / 114 | 23 / 94 | 5 / 46 (stream) | 7 / 7 | no | 21352 / 21352 | 85% | 4 / 4 | 0/0/0/0/0/0 | — | 28 changed, 0 unrecorded |
| memory-recall | vscode | 5 | 20 / 27 | 17 / 24 | 5 / 8 (stream) | 2 / 2 | no | 16400 / 16400 | 49% | 2 / 2 | 0/0/0/0/0/0 | — | 8 changed, 0 unrecorded |
| multi-edit-test | vscode | 5 | 137 / 162 | 107 / 133 | 5 / 5 (stream) | 15 / 15 | no | 20167 / 20167 | 81% | 17 / 17 | 0/0/0/0/0/8 | — | 60 changed, 0 unrecorded |
| plan-only | vscode | 5 | 26 / 33 | 17 / 24 | 4 / 5 (stream) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 16 changed, 0 unrecorded |
| read-only | vscode | 5 | 8 / 11 | 5 / 7 | 4 / 4 (stream) | 2 / 2 | no | 17286 / 17286 | 50% | 1 / 1 | 0/0/0/0/0/0 | — | 8 changed, 0 unrecorded |
| single-edit | vscode | 5 | 78 / 83 | 57 / 62 | 4 / 5 (stream) | 12 / 12 | no | 18853 / 18853 | 83% | 12 / 12 | 0/0/0/0/0/4 | — | 48 changed, 0 unrecorded |
| spawn-child | vscode | 5 | 37 / 45 | 19 / 32 | 4 / 5 (stream) | 8 / 10 | no | 18143 / 18143 | 79% | 6 / 6 | 0/0/0/0/0/0 | — | 35 changed, 0 unrecorded |
| stop-midrun | vscode | 5 | 6 / 6 | 3 / 5 | 4 / 4 (stream) | 2 / 2 | no | 10337 / 10337 | 100% | 1 / 1 | 0/0/2/0/0/0 | 1 / 1 | 4 changed, 0 unrecorded |
| greeting | workforce | 5 | 4 / 38 | 4 / 36 | 2 / 29 (completion) | 1 / 1 | no | 1248 / 1248 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded |
| memory-recall | workforce | 5 | 5 / 7 | 4 / 6 | 2 / 3 (completion) | 1 / 1 | no | 1309 / 1309 | 89% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded |
| plan-only | workforce | 5 | 6 / 11 | 6 / 10 | 1 / 2 (completion) | 3 / 3 | no | 1550 / 1550 | 87% | 3 / 3 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded |
| read-only | workforce | 5 | 5 / 6 | 5 / 5 | 1 / 2 (completion) | 3 / 3 | no | 1390 / 1390 | 91% | 2 / 2 | 0/0/0/0/0/1 | — | 0 changed, 0 unrecorded |
| stop-midrun | workforce | 5 | 2 / 4 | 2 / 3 | 1 / 2 (completion) | 2 / 2 | no | 632 / 632 | 0% | 1 / 1 | 0/0/2/0/0/0 | — | 0 changed, 0 unrecorded |

## Consistency

| status | surface | prompt | field | expected | actual | diverges at |
| --- | --- | --- | --- | --- | --- | --- |
| NEW | canvas | greeting | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | cloud | greeting | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | on-prem | greeting | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | rovr | greeting | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | vscode | greeting | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | workforce | greeting | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | cloud | greeting | path | surface | start | packages/agent-run/src/openRun.ts |
| NEW | on-prem | greeting | path | surface | start | packages/agent-run/src/openRun.ts |
| NEW | workforce | greeting | path | surface | start | packages/agent-run/src/openRun.ts |
| NEW | cloud | greeting | helpers.deterministicFinish | true | false | packages/brain-embedded/src/runStore/deterministicFinish.ts |
| NEW | on-prem | greeting | helpers.deterministicFinish | true | false | packages/brain-embedded/src/runStore/deterministicFinish.ts |
| NEW | workforce | greeting | helpers.deterministicFinish | true | false | packages/brain-embedded/src/runStore/deterministicFinish.ts |
| NEW | workforce | greeting | toolSequence | ["git_status","list_files","read_file","list_files"] | [] | packages/agent-run/src/kernelToolHooks.ts |
| NEW | workforce | greeting | modelTurns | {"plan":7} | {"plan":1} | packages/agent-run/src/turnModel.ts |
| NEW | canvas | memory-recall | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | cloud | memory-recall | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | rovr | memory-recall | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | vscode | memory-recall | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | workforce | memory-recall | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | cloud | memory-recall | path | surface | start | packages/agent-run/src/openRun.ts |
| NEW | workforce | memory-recall | path | surface | start | packages/agent-run/src/openRun.ts |
| NEW | cloud | memory-recall | helpers.deterministicFinish | true | false | packages/brain-embedded/src/runStore/deterministicFinish.ts |
| NEW | workforce | memory-recall | helpers.deterministicFinish | true | false | packages/brain-embedded/src/runStore/deterministicFinish.ts |
| NEW | workforce | memory-recall | toolSequence | ["search_code","search_code"] | [] | packages/agent-run/src/kernelToolHooks.ts |
| NEW | workforce | memory-recall | modelTurns | {"code":2} | {"code":1} | packages/agent-run/src/turnModel.ts |
| NEW | canvas | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | cloud | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | on-prem | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | rovr | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | vscode | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | workforce | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | workforce | plan-only | toolNaming | list_files | env_fs_list | packages/agent-run/src/runCatalog.ts |
| NEW | workforce | plan-only | toolNaming | read_file | env_fs_read | packages/agent-run/src/runCatalog.ts |
| NEW | cloud | plan-only | path | surface | start | packages/agent-run/src/openRun.ts |
| NEW | on-prem | plan-only | path | surface | start | packages/agent-run/src/openRun.ts |
| NEW | vscode | plan-only | path | kernel:model_synthesis | kernel:model_request | packages/agent-loop/src |
| NEW | workforce | plan-only | path | surface | start | packages/agent-run/src/openRun.ts |
| NEW | vscode | plan-only | helpers.deterministicFinish | false | true | packages/brain-embedded/src/runStore/deterministicFinish.ts |
| NEW | workforce | plan-only | toolSequence | ["semantic_search","repo_map","search_code","list_files","read_file"] | ["list_files","read_file","read_file"] | packages/agent-run/src/kernelToolHooks.ts |
| NEW | canvas | plan-only | modelTurns | {"plan":4} | {"chat":1,"plan":3} | packages/agent-run/src/turnModel.ts |
| NEW | rovr | plan-only | modelTurns | {"plan":4} | {"chat":1,"plan":3} | packages/agent-run/src/turnModel.ts |
| NEW | workforce | plan-only | modelTurns | {"plan":4} | {"plan":3} | packages/agent-run/src/turnModel.ts |
| NEW | workforce | read-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | workforce | read-only | toolNaming | list_files | env_fs_list | packages/agent-run/src/runCatalog.ts |
| NEW | on-prem | read-only | path | settle | kernel:model_request | packages/agent-run/src/runSettle.ts |
| NEW | vscode | read-only | path | start | surface | packages/agent-run/src/openRun.ts |
| NEW | workforce | read-only | path | settle | kernel:model_request | packages/agent-run/src/runSettle.ts |
| NEW | vscode | read-only | helpers.deterministicFinish | false | true | packages/brain-embedded/src/runStore/deterministicFinish.ts |
| NEW | workforce | read-only | toolSequence | ["list_files"] | ["list_files","list_files"] | packages/agent-run/src/kernelToolHooks.ts |
| NEW | workforce | read-only | modelTurns | {"code":2} | {"code":3} | packages/agent-run/src/turnModel.ts |
| NEW | cloud | single-edit | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | on-prem | single-edit | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | vscode | single-edit | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | on-prem | single-edit | path | settle | kernel:model_request | packages/agent-run/src/runSettle.ts |
| NEW | vscode | single-edit | path | start | surface | packages/agent-run/src/openRun.ts |
| NEW | vscode | single-edit | helpers.deterministicFinish | false | true | packages/brain-embedded/src/runStore/deterministicFinish.ts |
| NEW | vscode | single-edit | toolSequence | ["list_files","read_file","edit_file","git_diff","edit_file","git_diff","run_command","git_status"] | ["list_files","read_file","edit_file","git_diff","run_command","git_status","run_command","list_files","run_command","git_status","run_command","git_status"] | packages/agent-run/src/kernelToolHooks.ts |
| NEW | on-prem | single-edit | modelTurns | {"plan":6} | {"chat":1,"plan":5} | packages/agent-run/src/turnModel.ts |
| NEW | vscode | single-edit | modelTurns | {"plan":6} | {"code":3,"plan":3,"review":6} | packages/agent-run/src/turnModel.ts |
| NEW | cloud | stop-midrun | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | workforce | stop-midrun | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | workforce | stop-midrun | toolNaming | list_files | env_fs_list | packages/agent-run/src/runCatalog.ts |
| NEW | cloud | stop-midrun | path | kernel:model_request | settle | packages/agent-loop/src |
| NEW | vscode | stop-midrun | path | start | surface | packages/agent-run/src/openRun.ts |
| NEW | vscode | multi-edit-test | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | vscode | multi-edit-test | path | start | surface | packages/agent-run/src/openRun.ts |
| NEW | vscode | multi-edit-test | toolSequence | ["read_file","edit_file","run_command","edit_file","run_command","git_diff","run_command"] | ["read_file","edit_file","run_command","git_diff","run_command","run_command","git_diff","read_file","run_command","run_command","git_commit","read_file","run_command","spawn_agent","run_command","run_command","run_command"] | packages/agent-run/src/kernelToolHooks.ts |
| NEW | vscode | multi-edit-test | modelTurns | {"plan":6} | {"chat":1,"code":4,"plan":2,"review":8} | packages/agent-run/src/turnModel.ts |
| NEW | vscode | spawn-child | accepted | true | false | packages/agent-run/src/runSettle.ts |
| NEW | vscode | spawn-child | path | start | surface | packages/agent-run/src/openRun.ts |
| NEW | vscode | spawn-child | helpers.deterministicFinish | false | true | packages/brain-embedded/src/runStore/deterministicFinish.ts |
| NEW | vscode | spawn-child | toolSequence | ["list_files","list_files","spawn_agents","wait_agents"] | ["list_files","list_files","spawn_agents","wait_agents","child:0/read_file","child:1/read_file"] | packages/agent-run/src/kernelToolHooks.ts |
| NEW | vscode | spawn-child | modelTurns | {"plan":4} | {"code":4,"plan":4} | packages/agent-run/src/turnModel.ts |
| NEW | vscode | stop-midrun | repeatPath | dispatch:governance_check | finish:user_stop (repeat 1) | packages/agent-run/src/kernelToolHooks.ts |

## Budget

| prompt | surface | metric | budget | measured |
| --- | --- | --- | --- | --- |
| greeting | browser-worker | model turns | 0 | 1 |
| plan-only | browser-worker | model turns | 2 | 4 |
| plan-only | browser-worker | tool calls | 2 | 5 |
| greeting | canvas | route p95 ms | 5 | 13 |
| greeting | canvas | model turns | 0 | 7 |
| greeting | canvas | tool calls | 0 | 4 |
| memory-recall | canvas | model turns | 0 | 2 |
| memory-recall | canvas | tool calls | 0 | 2 |
| plan-only | canvas | model turns | 2 | 4 |
| plan-only | canvas | tool calls | 2 | 5 |
| greeting | cloud | model turns | 0 | 7 |
| greeting | cloud | tool calls | 0 | 4 |
| memory-recall | cloud | model turns | 0 | 2 |
| memory-recall | cloud | tool calls | 0 | 2 |
| plan-only | cloud | model turns | 2 | 4 |
| plan-only | cloud | tool calls | 2 | 5 |
| single-edit | cloud | model turns | 4 | 6 |
| single-edit | cloud | tool calls | 3 | 8 |
| greeting | on-prem | route p95 ms | 5 | 13 |
| greeting | on-prem | model turns | 0 | 7 |
| greeting | on-prem | tool calls | 0 | 4 |
| multi-edit-test | on-prem | tool calls | 6 | 7 |
| plan-only | on-prem | model turns | 2 | 4 |
| plan-only | on-prem | tool calls | 2 | 5 |
| single-edit | on-prem | model turns | 4 | 6 |
| single-edit | on-prem | tool calls | 3 | 8 |
| greeting | rovr | route p95 ms | 5 | 16 |
| greeting | rovr | model turns | 0 | 7 |
| greeting | rovr | tool calls | 0 | 4 |
| memory-recall | rovr | model turns | 0 | 2 |
| memory-recall | rovr | tool calls | 0 | 2 |
| plan-only | rovr | model turns | 2 | 4 |
| plan-only | rovr | tool calls | 2 | 5 |
| greeting | vscode | route p95 ms | 5 | 12 |
| greeting | vscode | model turns | 0 | 7 |
| greeting | vscode | tool calls | 0 | 4 |
| memory-recall | vscode | model turns | 0 | 2 |
| memory-recall | vscode | tool calls | 0 | 2 |
| multi-edit-test | vscode | model turns | 6 | 15 |
| multi-edit-test | vscode | tool calls | 6 | 17 |
| plan-only | vscode | model turns | 2 | 4 |
| plan-only | vscode | tool calls | 2 | 5 |
| single-edit | vscode | model turns | 4 | 12 |
| single-edit | vscode | tool calls | 3 | 12 |
| spawn-child | vscode | model turns | 6 | 10 |
| spawn-child | vscode | tool calls | 4 | 6 |
| greeting | workforce | route p95 ms | 5 | 13 |
| greeting | workforce | model turns | 0 | 1 |
| memory-recall | workforce | model turns | 0 | 1 |
| plan-only | workforce | model turns | 2 | 3 |
| plan-only | workforce | tool calls | 2 | 3 |
| read-only | workforce | model turns | 2 | 3 |
| read-only | workforce | tool calls | 1 | 2 |

## greeting · browser-worker

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 0 | 5 |
| kernel | model_request | 0 | 2 | 5 |
| settle | host_settle | 0 | 0 | 5 |

## plan-only · browser-worker

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 0 | 5 |
| kernel | model_request | 2 | 3 | 5 |
| dispatch |  | 0 | 0 | 5 |
| settle | host_settle | 0 | 0 | 5 |

## greeting · canvas

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 17 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 13 | 5 |
| work |  | 0 | 1 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 66 | 111 | 5 |
| kernel | model_request | 53 | 78 | 5 |
| dispatch |  | 0 | 1 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| dispatch | platform_preflight | 0 | 1 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 1 | 5 |
| finish | close_out | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | host_settle | 0 | 1 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## memory-recall · canvas

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 2 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 0 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 13 | 15 | 5 |
| kernel | model_request | 10 | 10 | 5 |
| dispatch |  | 0 | 0 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| dispatch | platform_preflight | 0 | 0 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| finish | close_out | 0 | 0 | 5 |
| settle |  | 0 | 1 | 5 |
| settle | host_settle | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 1 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 1 | 5 |
| outcome |  | 0 | 0 | 5 |

## plan-only · canvas

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 1 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 0 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 25 | 29 | 5 |
| kernel | model_request | 19 | 24 | 5 |
| kernel | model_synthesis | 2 | 3 | 5 |
| dispatch |  | 0 | 4 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| dispatch | platform_preflight | 0 | 0 | 5 |
| settle |  | 0 | 1 | 5 |
| settle | host_settle | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 1 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## greeting · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 2 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 4 | 7 | 5 |
| compose |  | 0 | 1 | 5 |
| kernel |  | 117 | 204 | 5 |
| kernel | model_request | 65 | 116 | 5 |
| dispatch |  | 6 | 11 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| settle |  | 2 | 3 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |

## memory-recall · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 0 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 1 | 5 |
| opening | context_pack | 4 | 5 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 107 | 108 | 5 |
| kernel | model_request | 44 | 46 | 5 |
| dispatch |  | 88 | 96 | 5 |
| dispatch | governance_check | 0 | 1 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| settle |  | 1 | 2 | 5 |
| settle | memory_consolidate | 0 | 1 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |

## plan-only · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 4 | 4 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 104 | 131 | 5 |
| kernel | model_request | 49 | 72 | 5 |
| dispatch |  | 26 | 27 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| ledger |  | 0 | 1 | 5 |
| finish |  | 0 | 0 | 5 |
| settle |  | 2 | 2 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |

## read-only · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 1 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 1 | 5 |
| opening | context_pack | 3 | 4 | 5 |
| compose |  | 0 | 1 | 5 |
| kernel |  | 61 | 64 | 5 |
| kernel | model_request | 47 | 52 | 5 |
| dispatch |  | 1 | 1 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| settle |  | 1 | 1 | 5 |
| settle | memory_consolidate | 0 | 1 | 5 |
| settle | store_save | 0 | 1 | 5 |
| grade |  | 0 | 0 | 5 |

## single-edit · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 1 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 4 | 5 | 5 |
| compose |  | 0 | 1 | 5 |
| kernel |  | 107 | 111 | 5 |
| kernel | model_request | 54 | 58 | 5 |
| dispatch |  | 10 | 11 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 1 | 5 |
| settle |  | 2 | 2 | 5 |
| settle | memory_consolidate | 0 | 1 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |

## stop-midrun · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 0 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 4 | 4 | 5 |
| compose |  | 0 | 1 | 5 |
| kernel |  | 57 | 66 | 5 |
| kernel | model_request | 47 | 52 | 5 |
| dispatch |  | 1 | 3 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| settle |  | 1 | 1 | 5 |
| settle | memory_consolidate | 0 | 1 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 1 | 5 |

- error: Aborted
- error: Aborted
- error: Aborted
- error: Aborted
- error: Aborted

## greeting · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 13 | 5 |
| work |  | 0 | 1 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 12 | 35 | 5 |
| kernel | model_request | 8 | 8 | 5 |
| dispatch |  | 1 | 6 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| ledger |  | 0 | 1 | 5 |
| finish |  | 0 | 0 | 5 |
| settle |  | 0 | 1 | 5 |
| settle | memory_consolidate | 0 | 1 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 1 | 5 |
| outcome |  | 0 | 0 | 5 |

## multi-edit-test · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 1 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 67 | 80 | 5 |
| kernel | model_request | 6 | 7 | 5 |
| dispatch |  | 57 | 62 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 1 | 5 |
| settle |  | 0 | 1 | 5 |
| settle | memory_consolidate | 0 | 1 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## plan-only · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 17 | 27 | 5 |
| kernel | model_request | 3 | 4 | 5 |
| dispatch |  | 13 | 21 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| settle |  | 0 | 1 | 5 |
| settle | memory_consolidate | 0 | 1 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## read-only · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 1 | 5 |
| route |  | 0 | 0 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 3 | 5 | 5 |
| kernel | model_request | 1 | 2 | 5 |
| dispatch |  | 0 | 2 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## single-edit · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 1 | 5 |
| route |  | 0 | 0 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 8 | 26 | 5 |
| kernel | model_request | 4 | 4 | 5 |
| kernel | model_synthesis | 0 | 0 | 5 |
| dispatch |  | 3 | 21 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## spawn-child · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 0 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 4 | 5 | 5 |
| kernel | model_request | 3 | 4 | 5 |
| dispatch |  | 0 | 2 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| spawn |  | 0 | 0 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## stop-midrun · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 0 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 2 | 2 | 5 |
| kernel | model_request | 1 | 2 | 5 |
| dispatch |  | 0 | 1 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## greeting · rovr

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 23 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 16 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 15 | 52 | 5 |
| kernel | model_request | 9 | 14 | 5 |
| dispatch |  | 1 | 3 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| dispatch | platform_preflight | 0 | 1 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 1 | 5 |
| finish | close_out | 0 | 0 | 5 |
| settle |  | 0 | 1 | 5 |
| settle | host_settle | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 1 | 5 |
| outcome |  | 0 | 0 | 5 |

## memory-recall · rovr

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 1 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 3 | 3 | 5 |
| kernel | model_request | 1 | 2 | 5 |
| dispatch |  | 0 | 0 | 5 |
| dispatch | governance_check | 0 | 1 | 5 |
| dispatch | platform_preflight | 0 | 0 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| finish | close_out | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | host_settle | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## plan-only · rovr

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 1 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 4 | 4 | 5 |
| kernel | model_request | 2 | 3 | 5 |
| kernel | model_synthesis | 1 | 1 | 5 |
| dispatch |  | 0 | 3 | 5 |
| dispatch | governance_check | 0 | 1 | 5 |
| dispatch | platform_preflight | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | host_settle | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## greeting · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 18 | 5 |
| surface | host_directives | 0 | 1 | 5 |
| surface | host_grounding | 1 | 2 | 5 |
| surface | host_identity_bind | 0 | 1 | 5 |
| surface | host_model_setup | 0 | 0 | 5 |
| surface | host_policy_gates | 0 | 1 | 5 |
| surface | host_tool_catalog | 0 | 2 | 5 |
| start |  | 0 | 1 | 5 |
| route |  | 1 | 12 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 1 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 34 | 76 | 5 |
| kernel | model_request | 16 | 22 | 5 |
| dispatch |  | 13 | 19 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| dispatch | platform_preflight | 0 | 1 | 5 |
| ledger |  | 0 | 2 | 5 |
| finish |  | 0 | 1 | 5 |
| finish | close_out | 0 | 0 | 5 |
| settle |  | 0 | 1 | 5 |
| settle | host_settle | 0 | 1 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## memory-recall · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 1 | 5 |
| surface | host_directives | 0 | 1 | 5 |
| surface | host_grounding | 0 | 1 | 5 |
| surface | host_identity_bind | 0 | 0 | 5 |
| surface | host_model_setup | 0 | 0 | 5 |
| surface | host_policy_gates | 0 | 1 | 5 |
| surface | host_tool_catalog | 0 | 1 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 1 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 16 | 23 | 5 |
| kernel | model_request | 3 | 4 | 5 |
| dispatch |  | 18 | 26 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| dispatch | platform_preflight | 0 | 1 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| finish | close_out | 0 | 0 | 5 |
| settle |  | 0 | 1 | 5 |
| settle | host_settle | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## multi-edit-test · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 1 | 5 |
| surface | host_directives | 0 | 1 | 5 |
| surface | host_grounding | 0 | 1 | 5 |
| surface | host_identity_bind | 0 | 1 | 5 |
| surface | host_model_setup | 0 | 0 | 5 |
| surface | host_policy_gates | 0 | 0 | 5 |
| surface | host_tool_catalog | 0 | 1 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 0 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 134 | 157 | 5 |
| kernel | model_request | 30 | 30 | 5 |
| kernel | model_synthesis | 1 | 2 | 5 |
| dispatch |  | 73 | 83 | 5 |
| dispatch | governance_check | 0 | 1 | 5 |
| dispatch | platform_preflight | 1 | 2 | 5 |
| spawn |  | 0 | 1 | 5 |
| finish |  | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | host_settle | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## plan-only · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 1 | 5 |
| surface | host_directives | 0 | 1 | 5 |
| surface | host_grounding | 0 | 1 | 5 |
| surface | host_identity_bind | 0 | 1 | 5 |
| surface | host_model_setup | 0 | 0 | 5 |
| surface | host_policy_gates | 0 | 0 | 5 |
| surface | host_tool_catalog | 0 | 0 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 23 | 30 | 5 |
| kernel | model_request | 9 | 10 | 5 |
| dispatch |  | 26 | 41 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| dispatch | platform_preflight | 0 | 1 | 5 |
| ledger |  | 0 | 1 | 5 |
| finish |  | 0 | 0 | 5 |
| finish | close_out | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | host_settle | 0 | 1 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## read-only · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 1 | 5 |
| surface | host_directives | 0 | 1 | 5 |
| surface | host_grounding | 1 | 1 | 5 |
| surface | host_identity_bind | 0 | 0 | 5 |
| surface | host_model_setup | 0 | 0 | 5 |
| surface | host_policy_gates | 0 | 0 | 5 |
| surface | host_tool_catalog | 0 | 0 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 0 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 1 | 5 |
| kernel |  | 6 | 10 | 5 |
| kernel | model_request | 3 | 4 | 5 |
| dispatch |  | 0 | 2 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| dispatch | platform_preflight | 0 | 0 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| finish | close_out | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | host_settle | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## single-edit · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 1 | 5 |
| surface | host_directives | 0 | 1 | 5 |
| surface | host_grounding | 0 | 0 | 5 |
| surface | host_identity_bind | 0 | 1 | 5 |
| surface | host_model_setup | 0 | 0 | 5 |
| surface | host_policy_gates | 0 | 0 | 5 |
| surface | host_tool_catalog | 0 | 0 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 76 | 82 | 5 |
| kernel | model_request | 21 | 23 | 5 |
| dispatch |  | 36 | 36 | 5 |
| dispatch | governance_check | 0 | 1 | 5 |
| dispatch | platform_preflight | 0 | 1 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| finish | close_out | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | host_settle | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## spawn-child · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 1 | 5 |
| surface | host_directives | 1 | 1 | 5 |
| surface | host_grounding | 0 | 1 | 5 |
| surface | host_identity_bind | 0 | 0 | 5 |
| surface | host_model_setup | 0 | 0 | 5 |
| surface | host_policy_gates | 0 | 0 | 5 |
| surface | host_tool_catalog | 0 | 0 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 35 | 43 | 5 |
| kernel | model_request | 8 | 9 | 5 |
| dispatch |  | 25 | 33 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| dispatch | platform_preflight | 0 | 1 | 5 |
| spawn |  | 1 | 4 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 0 | 5 |
| finish | close_out | 0 | 0 | 5 |
| settle |  | 0 | 0 | 5 |
| settle | host_settle | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## stop-midrun · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 1 | 5 |
| surface | host_directives | 0 | 1 | 5 |
| surface | host_grounding | 0 | 1 | 5 |
| surface | host_identity_bind | 0 | 0 | 5 |
| surface | host_model_setup | 0 | 0 | 5 |
| surface | host_policy_gates | 0 | 0 | 5 |
| surface | host_tool_catalog | 0 | 1 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 4 | 4 | 5 |
| kernel | model_request | 3 | 4 | 5 |
| dispatch |  | 0 | 1 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| dispatch | platform_preflight | 0 | 0 | 5 |
| finish | user_stop | 1 | 1 | 5 |
| settle |  | 0 | 1 | 5 |
| settle | host_settle | 0 | 0 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 1 | 5 |
| outcome |  | 0 | 0 | 5 |

## greeting · workforce

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 3 | 5 |
| start |  | 0 | 1 | 5 |
| route |  | 0 | 13 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 2 | 14 | 5 |
| kernel | model_request | 0 | 2 | 5 |
| ledger |  | 0 | 1 | 5 |
| finish |  | 0 | 1 | 5 |
| settle |  | 1 | 1 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 1 | 1 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## memory-recall · workforce

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 1 | 5 |
| start |  | 0 | 1 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 1 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 2 | 4 | 5 |
| kernel | model_request | 1 | 1 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 1 | 5 |
| settle |  | 1 | 1 | 5 |
| settle | memory_consolidate | 0 | 1 | 5 |
| settle | store_save | 0 | 1 | 5 |
| grade |  | 0 | 1 | 5 |
| outcome |  | 0 | 0 | 5 |

## plan-only · workforce

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 1 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 0 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 4 | 9 | 5 |
| kernel | model_request | 1 | 2 | 5 |
| dispatch |  | 1 | 2 | 5 |
| dispatch | governance_check | 0 | 1 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 1 | 5 |
| settle |  | 1 | 1 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 1 | 1 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 1 | 5 |

## read-only · workforce

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 0 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 3 | 3 | 5 |
| kernel | model_request | 0 | 1 | 5 |
| dispatch |  | 0 | 2 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| ledger |  | 0 | 0 | 5 |
| finish |  | 0 | 1 | 5 |
| settle |  | 0 | 1 | 5 |
| settle | memory_consolidate | 0 | 0 | 5 |
| settle | store_save | 0 | 1 | 5 |
| grade |  | 0 | 0 | 5 |
| outcome |  | 0 | 0 | 5 |

## stop-midrun · workforce

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 0 | 5 |
| start |  | 0 | 0 | 5 |
| route |  | 0 | 1 | 5 |
| work |  | 0 | 0 | 5 |
| opening |  | 0 | 0 | 5 |
| opening | context_pack | 0 | 0 | 5 |
| compose |  | 0 | 0 | 5 |
| kernel |  | 2 | 2 | 5 |
| kernel | model_request | 1 | 2 | 5 |
| dispatch |  | 0 | 0 | 5 |
| dispatch | governance_check | 0 | 0 | 5 |
| settle |  | 0 | 1 | 5 |
| settle | memory_consolidate | 0 | 1 | 5 |
| settle | store_save | 0 | 0 | 5 |
| grade |  | 0 | 1 | 5 |
| outcome |  | 0 | 0 | 5 |

- error: cancelled
- error: cancelled
- error: cancelled
- error: cancelled
- error: cancelled

## P2 tool catalog cache (2026-12-20)

Windows replay, five repeats per prompt. The Phase 0 column includes cold starts because those spans had no cache counter. The local control used the VS Code sources at `d3eb460ca` with the same cassettes and linked builds as P2. The cache-read column is the recorded model token share, rounded to whole percentages as in Phase 0.

| VS Code prompt | Phase 0 catalog p95 ms | Local control p95 ms | P2 all p95 ms | P2 hit p95 ms | Hits / runs | Cache read before → after |
|---|---:|---:|---:|---:|---:|---:|
| greeting | 2 | 4 | 5 | 1 | 4 / 5 | 85% → 85% |
| memory-recall | 1 | 1 | 1 | 1 | 5 / 5 | 49% → 49% |
| multi-edit-test | 1 | 1 | 1 | 1 | 5 / 5 | 81% → 81% |
| plan-only | 0 | 1 | 1 | 1 | 5 / 5 | 99% → 99% |
| read-only | 0 | 1 | 1 | 1 | 5 / 5 | 50% → 50% |
| single-edit | 0 | 1 | 1 | 1 | 5 / 5 | 83% → 83% |
| spawn-child | 0 | 1 | 1 | 1 | 5 / 5 | 79% → 79% |
| stop-midrun | 1 | 1 | 2 | 2 | 5 / 5 | 100% → 100% |

All 39 warm builds met the 10 ms target. The signed-out driver exercises the local base only. The one cold build took 5 ms. The timing resolution and variation do not establish a speedup. The relay tests cover connection changes, grant changes and per-run binding.

| Check | Before | After |
|---|---:|---:|
| Duplicate groups in measured packages | 5 | 5 |
| Duplicate groups in touched files | 0 | 0 |
| VS Code budget breaches | 12 | 12 |

Both local runs exceeded the same dispatch and kernel p50 budgets on greeting, memory-recall, multi-edit-test, plan-only, single-edit and spawn-child. For example, multi-edit-test dispatch measured 3,453 → 2,329 ms against 118 ms. The catalog stayed within budget. The committed budgets remain unchanged.

The full replay completed 170 runs across 34 cells and seven surfaces. All suites ran, with 71 known consistency findings and zero new findings. The gate failed on 29 timing budgets across VS Code (12), cloud (12) and on-prem (5). All were dispatch, kernel or model_request timings. Only VS Code was replayed separately at the starting commit.

[CI replay 50660351431](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50660351431) passed on the P2 commit with all 34 cells, 170 runs, 71 known findings, zero new findings and zero budget breaches. The signed-out VS Code driver recorded 39 hits with per-prompt hit p95 of 0–1 ms and one 2 ms miss. The overall catalog p95 range stayed at 0–2 ms and recorded cache-read shares matched [the previous main replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50448978705). No budget was relaxed.

## P1 concurrent host setup (2026-12-20)

The controlled VS Code host test measured 150 → 60 ms through request assembly. Both versions used the same fake clock with 10 ms for policy, 15 for directives, 25 for grounding, 45 for identity, 35 for tools and 20 for model setup. The catalog starts after directives, so the longest branch takes 50 ms. A separate test covers the deferred first server mapping.

| VS Code prompt | Surface p95 ms before → after | End-to-end p95 ms before → after |
|---|---:|---:|
| greeting | 18 → 24 | 119 → 156 |
| memory-recall | 1 → 2 | 23 → 36 |
| multi-edit-test | 1 → 1 | 147 → 217 |
| plan-only | 1 → 1 | 28 → 46 |
| read-only | 1 → 1 | 14 → 15 |
| single-edit | 1 → 1 | 80 → 124 |
| spawn-child | 1 → 1 | 44 → 61 |
| stop-midrun | 1 → 1 | 7 → 10 |

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50660944242) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50661828753) each covered 34 cells × 5 repeats. Both had 71 known findings, zero new findings and zero budget breaches. The Brain surface timer starts after host setup. The sum of per-prompt end-to-end p95s rose on all seven surfaces, including the six unchanged ones. The replay does not establish an end-to-end speedup. The duplicate gate against `51ea4f492` measured 5 → 5 groups and 0 → 0 in touched files. Budgets were unchanged.

## P3 overlapped preflight (2026-12-20)

The same fake clock with a 200 ms gate miss and a 150 ms cache miss measured 350 → 200 ms to the first stream call. A timely hint can cause a second recall. A speculative cache hit requires confirmation for accounting.

| Surface and prompt | Surface p95 ms before → after | Opening p95 ms before → after | End-to-end p95 ms before → after |
|---|---:|---:|---:|
| Canvas greeting | 23 → 23 | 0 → 0 | 182 → 186 |
| Canvas memory-recall | 3 → 2 | 0 → 0 | 23 → 23 |
| Canvas plan-only | 1 → 1 | 0 → 0 | 51 → 43 |
| Rovr greeting | 21 → 22 | 0 → 1 | 84 → 85 |
| Rovr memory-recall | 1 → 2 | 0 → 0 | 6 → 6 |
| Rovr plan-only | 1 → 1 | 0 → 0 | 8 → 8 |
| VSCode greeting | 22 → 23 | 0 → 0 | 140 → 162 |
| VSCode memory-recall | 2 → 2 | 0 → 0 | 29 → 34 |
| VSCode multi-edit-test | 2 → 1 | 0 → 0 | 194 → 201 |
| VSCode plan-only | 1 → 1 | 0 → 0 | 37 → 41 |
| VSCode read-only | 1 → 1 | 0 → 0 | 14 → 13 |
| VSCode single-edit | 1 → 1 | 0 → 0 | 101 → 107 |
| VSCode spawn-child | 1 → 1 | 1 → 0 | 58 → 58 |
| VSCode stop-midrun | 1 → 1 | 0 → 0 | 9 → 9 |

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50662818226) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50663348510) each covered 34 cells × 5 repeats. Both had 71 known findings, zero new findings and zero breaches. All 14 cells above still called the model. Replay establishes no consistent latency gain. Live gate latency remains unmeasured. The duplicate gate against `5215bbcf1` measured 0 → 0 groups overall and 0 → 0 in touched files. Budgets were unchanged.

## D3 opening answers

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50663348510) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50665137427) cover 34 cells × 5 repeats. The shared opening rule handles standalone greetings and exact matches to explicit decision records. Ordinary notes, conflicting decisions and follow-ups fall through.

| Measure | Before | After |
|---|---:|---:|
| Greeting without a model, parity surfaces | 0/6 | 6/6 |
| Memory recall without a model, eligible parity surfaces | 0/5 | 5/5 |
| Browser worker greeting, model turns p50 | 1 | 1 |
| Multi-edit model turns p50, VS Code / on-prem | 15 / 6 | 15 / 6 |
| Known findings | 71 | 51 |
| New findings / timing breaches | 0 / 0 | 0 / 0 |
| Duplicate groups / touched groups against `db594cdbf` | 0 / 0 | 0 / 0 |

The baseline drops 18 D3 and 2 D2 findings and tightens turn, tool and prompt token limits to the observed maxima for these two prompts. Timing budgets are unchanged. The browser worker is tracked under D1. The suite excludes on-prem from memory recall.

D3 remains open. The recorded multi-edit run lacks a Git repository and does not demonstrate a verified shipment with a linked ticket. The close-out span alone cannot establish a saved turn. Host gate consolidation, deterministic finish and fresh recordings remain outstanding.

## D3 shared prefetch and close-out decision

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50736032871) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50738951289) each covered 34 cells × 5 repeats. The on-prem channel supplies its executors and confirmation UI. The shared opening adopts the answer and stores prefetched facts in the context pack. A channel with no configured gate retains model delivery. The shared finish policy checks shipment, verification, placeholders and ticket evidence. Pending review prevents closure.

| Measure | Before | After |
|---|---:|---:|
| Greeting and memory without a model, eligible parity cells | 11/11 | 11/11 |
| Multi-edit turns p50, VS Code / on-prem | 15 / 6 | 15 / 6 |
| Multi-edit finish p95 ms, VS Code / on-prem | 1 / 0 | 0 / 1 |
| Multi-edit end-to-end p95 ms, VS Code / on-prem | 210 / 95 | 280 / 112 |
| Known findings / new findings / budget breaches | 51 / 0 / 0 | 51 / 0 / 0 |
| Duplicate groups / touched groups against `86bf65fe2` | 287 / 0 | 287 / 0 |

The consolidation scan covered agent-runtime, agent-run, brain-embedded, api and pipeline-bench. The latter two were included through unrelated working-tree edits outside the commit. Neither multi-edit cell recorded a close-out action. This run demonstrates no saved model turn or end-to-end speedup. The timing limits and findings baseline are unchanged.

## D3 verified local finish

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50738951289) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50745223334) each ran 34 cells five times. The disposable workspaces request local edits only. VS Code and on-prem receive the recorded model choice before planning. The shared policy checks the written files, the requested command and its result, then applies the finish gates. Only the skipped final call counts toward the finish counter. Other savings include avoiding retries and model handoffs.

| Measure | Before | After |
|---|---:|---:|
| Eligible greetings and recalls without a model | 11/11 | 11/11 |
| Multi-edit turns p50, VS Code / on-prem | 15 / 6 | 2 / 2 |
| Verified finish calls saved p50, VS Code / on-prem | 0 / 0 | 1 / 1 |
| Multi-edit end-to-end p95 ms, VS Code / on-prem | 280 / 112 | 130 / 70 |
| Single-edit turns p50, VS Code | 12 | 6 |
| Known findings / new findings / budget breaches | 51 / 0 / 0 | 45 / 0 / 0 |
| Duplicate groups / touched groups against `c28aa8fe1` | 293 / 0 | 293 / 0 |

The consolidation scan included unrelated API edits. The single-edit prompt still exceeds its four-turn target. The Windows run exceeded 29 timing limits locally. The CI replay passed unchanged timing limits. No paid measurement ran.

## D1 browser worker

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50745223334) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50747920140) measured five runs per cell. The production worker supplies the shared Brain with its role, task, authenticated stream and tab tools. The suite reads the shared trace and event stream. The initial migration retained the Phase 0 dispatcher view until its assertions were updated.

| Measure | Before | After |
|---|---:|---:|
| Parity cells | 32 | 34 |
| Worker greeting / planning calls | 1 / 4 | 0 / 4 |
| Worker greeting / planning p95 ms | 4 / 4 | 25 / 28 |
| Worker planning kernel / dispatch p95 ms | — | 23 / 4 |
| Known findings / untriaged / breaches | 45 / 0 / 0 | 46 / 0 / 0 |
| Duplicate groups / touched against `01513a779` | 172 / 0 | 172 / 0 |

The shared run adds overhead over the former loop. Canvas p95 measured 38 / 58 ms, with planning kernel / dispatch at 52 / 5 ms. Worker planning governance, platform preflight and memory consolidation were each 1 ms slower. Worker and Canvas fingerprints agree. Both miss the two-turn planning target. Rechecking the pre-migration worker records found the same four-turn miss, now included as a D4 finding. The greeting turn and prompt-token limits are zero across all seven surfaces. Timing limits are unchanged.

## D5 routing and Stop order

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50747920140) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50753044551) each measured 34 cells five times. Each prompt starts the routing generator at seed 42. Production draws still use Math.random by default. Explicit learner, difficulty and local routing overrides take precedence. The proxy also accepts a random source. Replay cannot measure a remote gateway's exploration decisions.

| Measure | Before | After |
|---|---:|---:|
| VS Code Stop repeat-path findings | 1 | 0 |
| Repeat route findings | unmeasured | 0 |
| VS Code stop-midrun end-to-end p50 / p95 ms | 6 / 13 | 5 / 8 |
| Known / new / breaches | 46 / 0 / 0 | 45 / 0 / 0 |
| Duplicate groups / touched against `1603a9bec` | 107 / 0 | 107 / 0 |

Stop now opens at the press. The host and bundled Brain share one span sequence for timestamp ties. A separate ten-repeat Stop replay passed. Routing comparisons retain role, selection mode and requested model changes in each lane, using the same child ordering as tool sequences. An eight-run local child replay alternated between eight and ten calls on identical routes. Those calls remain in the turn metrics and budgets.

## D1 recording assertions

The two superseded test expectations now require the shared trace and event recording. The dispatcher view and its profile override were removed. A five-repeat local replay of the worker and Canvas passed with no new findings or breaches.

| Measure | Before | After |
|---|---:|---:|
| Worker greeting / planning turns | 0 / 4 | 0 / 4 |
| Canvas greeting / planning turns | 0 / 4 | 0 / 4 |
| Duplicate groups / touched against `83798b88d` | 172 / 0 | 172 / 0 |

## Static rules 5–7

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50753044551) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50755129407) covered 34 cells × 5. The guard now scans worker sources, enforces the surface rule in both extension clients and checks model requests carrying tools against six registered transport paths. The cloud request moved into `cloudLlmTurn/request.ts`. The Brain attaches tool catalogs in `streamChatCompletion.ts`. The guard checks syntax, including local aliases and conditional spreads. It cannot resolve arbitrary runtime-generated requests.

| Measure | Before | After |
|---|---:|---:|
| Unregistered tool-carrying model calls under the new check | 4 | 0 |
| Allowlist entries | 0 | 0 |
| Known / new / breaches | 45 / 0 / 0 | 45 / 0 / 0 |
| Duplicate groups / touched against `cd7873fbe` | 172 / 0 | 172 / 0 |

Seven static tests, 51 Brain tests and 12 cloud tests passed. No budget changed.

## D7 confirmed cancellation

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50755129407) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50756541401) each ran 34 cells five times. The kernel normalizes an interrupted call under an aborted signal. Cloud checks durable cancellation if an abort beats its poll. A provider abort by itself remains an error. The workforce event and driver use the same verdict.

| Measure | Before | After |
|---|---:|---:|
| Cloud / workforce Stop acceptance findings | 1 / 1 | 0 / 0 |
| Stop prompt model calls per surface | 2 | 2 |
| Cloud / workforce whole prompt p95 ms | 93 / 4 | 125 / 5 |
| VS Code Stop press to settle p50 / p95 ms | 0 / 2 | 0 / 3 |
| Known / new / breaches | 45 / 0 / 0 | 43 / 0 / 0 |
| Duplicate groups / touched against `971f0908f` | 101 / 0 | 101 / 0 |

The two Windows cloud breaches were on the initial model request and kernel. The CI limits held. Cloud and workforce had no user_stop span in either report, so whole prompt duration cannot establish Stop latency. The cloud tick path and workforce tool spelling still differ. The live and recording runs remain paused.

## Stop timing on all four hosts

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50756541401) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50758082889) each ran all 34 cells five times. The driver times the Stop signal through settlement, excluding read-back and cleanup. The report prefers a native user_stop span when available. Timing alone never satisfies the Stop acceptance rule.

| Measure | Before | After |
|---|---:|---:|
| Cloud Stop p50 / p95 ms | — | 6 / 7 |
| Workforce Stop p50 / p95 ms | — | 1 / 2 |
| On-prem Stop p50 / p95 ms | — | 0 / 1 |
| VS Code native Stop p50 / p95 ms | 0 / 3 | 1 / 2 |
| Known / new / breaches | 43 / 0 / 0 | 43 / 0 / 0 |
| Duplicate groups / touched against `6afb7afbf` | 96 / 0 | 96 / 0 |

## Ticket close-out eligibility

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50758082889) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50759431254) each ran 34 cells five times. A Brain without a project or tool executor no longer binds a ticket handler that could only return. A project with both dependencies still checks for edits and cancellation at execution.

| Measure | Before | After |
|---|---:|---:|
| Deterministic finish helper differences | 3 | 0 |
| Multi-edit model calls p50, VS Code / on-prem | 2 / 2 | 2 / 2 |
| Multi-edit finish calls avoided p50, VS Code / on-prem | 1 / 1 | 1 / 1 |
| Known / new / breaches | 43 / 0 / 0 | 40 / 0 / 0 |
| Duplicate groups / touched against `a74364ea4` | 100 / 0 | 100 / 0 |

## Remaining work after the 11 steps

See the [latest measurement](#delegation-and-checkpoint-parity) for current counts. The following table describes the earlier f1ee1f873 checkpoint.

The replay gate allows listed findings. Section 10 requires zero. The first live report is also outstanding. No cassette was replaced during the offline implementation.

| Finding | Count | Evidence and follow-up |
|---|---:|---|
| Stage path | 7 | Cloud checkpoints on four prompts. Five unavailable repository calls trigger synthesis on the three browser hosts during planning. |
| Acceptance | 11 | Planning takes four turns against two on all seven hosts. Single edit takes six against four on three hosts. VS Code child work exceeds six. |
| Tool naming | 0 | All seven surfaces use the shared names. |
| Tool sequence | 1 | The on-prem runner lacks the two child reads on the VS Code trace. |
| Turns by role | 1 | Those two children account for four code turns. |

The [main run at f1ee1f873](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50873745340) confirmed these counts across 170 runs with no new findings or breaches.

The benchmark continues to check the original prompt targets. Replaying fixed model responses measures host behavior, but cannot establish how a live model would change its answers. The live performance targets for setup and preflight also need live observations.

## D1 productive rounds and worker transport

[Five repeats](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50862958334) compared with [main](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50760379993). A productive run can use all 16 rounds. Repeated status calls still trigger the shared no-progress guard. Text-only requests pass directly through to the shared stream.

| Metric | Before | After |
|---|---:|---:|
| Productive worker tool rounds allowed | 10 | 16 |
| Worker greeting / planning p95 ms | 28 / 30 | 27 / 29 |
| Canvas greeting / planning p95 ms | 40 / 54 | 41 / 58 |
| Known findings / new findings / breaches | 40 / 0 / 0 | 40 / 0 / 0 |
| Duplicate groups / touched | 172 / 0 | 172 / 0 |

Fingerprint parity holds. Worker greeting context pack and planning route, settle and grade each measured 1 ms versus 0 on Canvas. The strict per-stage timing target remains open. No budget changed.

## D2 shared environment catalog

[Before](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50862958334) and [after](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50866201738) cover 34 cells with five repeats. All surfaces replay the same canonical recordings. The workforce binds the shared tool definitions to its existing environment port, including permission checks and per-call identity. No cassette changed.

| Measure | Before | After |
|---|---:|---:|
| Tool naming findings | 4 | 0 |
| Tool sequence / role count findings | 3 / 3 | 1 / 1 |
| Workforce read-only turns / tools | 3 / 2 | 2 / 1 |
| Workforce read-only p95 ms | 8 | 7 |
| Workforce planning turns / tools | 3 / 3 | 4 / 5 |
| Findings / budget breaches | 40 / 0 | 30 / 0 |
| Duplicate groups / touched against a581d99b6 | 106 / 0 | 106 / 0 |

The initial gate failed on one reversed D3 path comparison. Holding the original cloud, VS Code and on-prem records fixed and replacing only workforce reproduced it. Cloud still checkpoints after dispatch. Workforce now matches on-prem, so the reference moved from the cloud path to the direct second request. The two previous read-only path findings against on-prem and workforce become one against cloud. No shared stage was excluded. Read-only limits tightened from 3 to 2 turns, 2 to 1 tool call and 21608 to 17286 prompt tokens per turn.

The remaining tool sequence difference concerns child execution. The VS Code run dispatches both child reads. The on-prem runner supports individual blocking children and lacks concurrent writer isolation for fan-out.

### D3 follow-up on 2026-12-21

The [before run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50867636809) and [validation run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50872214266) cover 34 cells at five repeats. Fresh runs admit the route before composition. Cloud measures outcome mapping, and the hosts report setup and settlement. The shared preflight now measures catalog and native dispatch together. Workforce and on-prem honor the same rollout for concurrent independent reads.

| Measure | Before | After |
|---|---:|---:|
| Findings / budget breaches | 30 / 0 | 20 / 0 |
| Shared path findings | 17 | 7 |
| Tool naming findings | 0 | 0 |
| Greeting p95 turns on cloud, on-prem and workforce | 0 | 0 |
| Recall p95 turns on cloud and workforce | 0 | 0 |
| Cloud greeting / recall / planning p95 ms | 132 / 53 / 324 | 106 / 44 / 288 |
| On-prem greeting / planning / child p95 ms | 30 / 63 / 9 | 23 / 41 / 10 |
| Workforce greeting / recall / planning p95 ms | 30 / 5 / 53 | 23 / 6 / 39 |
| Duplicate groups / touched against 64028ec57 | 287 / 0 | 287 / 0 |

The [first run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50868930626) exposed six cloud setup breaches. After overlapping independent reads, the [instrumented run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50870856486) still exceeded the 15 ms model setup limit. Validation measured 13 to 15 ms for that operation. The sums of cloud setup component medians were 23, 22, 20, 21, 21 and 19 ms for greeting, recall, planning, read, edit and stop respectively. These sums include the residual adapter time and are not wall-clock medians. Runner variation remains a risk. Worker greeting and planning p95 were 28 and 31 ms against Canvas at 40 and 56 ms. Individual stage timings still cross by 1 ms.

Four changed comparisons failed the initial findings gate. Earlier traces already showed cloud saving a durable tick after dispatch and on-prem and workforce making an ordinary fourth planning request. The previous surface/start mismatch masked those three planning differences. For single-edit the reference changed sides as on-prem and VS Code aligned, leaving cloud as the outlier. The baseline keeps all four comparisons under D3. No shared operation, prompt target, recording or timing limit changed to clear the gate.

Seven paths remain open. Four involve cloud checkpoints for cancellation and steering. Three involve planning synthesis versus an ordinary request. The other 13 findings cover eleven prompt acceptance failures and two child execution differences in turns and tool sequence. Paid recording and the first live run remain paused.

## Delegation and checkpoint parity

Measured on 2026-12-21. Each CI replay ran 34 cells five times. The [initial replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50759431254), [previous main](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50873745340) and [isolated replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50893724706) used the same prompt targets. The intermediate [child execution](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50887242322) and [child traces](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50892116063) runs exposed incomplete and accumulated measurements respectively.

| Finding | Initial | Previous main | Isolated replay |
|---|---:|---:|---:|
| Tool names | 4 | 0 | 0 |
| Tool sequence | 3 | 1 | 0 |
| Turns per role | 3 | 1 | 0 |
| Stage path | 18 | 7 | 7 |
| Prompt acceptance | 12 | 11 | 12 |
| Total | 40 | 20 | 19 |
| Cells clear of all findings | 11/34 | 21/34 | 20/34 |

### What changed

- On-prem now executes both children through the shared batch tool. They run serially to keep one writer in the workspace. The host returns reports immediately after the batch. The recorded follow-up `wait_agents` is still unavailable on this blocking host. Matching call names alone does not establish that each call succeeded.
- The shared `agent-tools` module parses both individual and batch requests, validates the whole batch and schedules the starts. Host ports resolve identities, scope grants and start the children. The VS Code adapter no longer owns a second batch dispatcher.
- VS Code and on-prem both measure child setup, policy, tools and delivery. Before isolation, the second editor repeat read five run IDs including two from the first repeat. Each of five local repeats now reads three distinct IDs, with zero reuse across 15 IDs. Metrics include every child. Order is compared within each lane so scheduling cannot conceal a missing stage.
- A saved and resumed loop used to forget consecutive tool failures. The regression test now trips the same guard on failure five as uninterrupted execution. A successful tool clears the saved streak.
- Cloud routing uses one grouped outcome scan per scope for action and role statistics, down from two. Ratings still use their own query. Database tests verify scoped totals and exclusions.

| Measure | Before | After |
|---|---:|---:|
| On-prem child reads / total tool calls | 0 / 4 | 2 / 6 |
| On-prem planning / child model turns | 4 / 0 | 4 / 4 |
| VS Code child prompt p95 model turns | 10 | 8 |
| Cloud model setup p50 range, ms | 15 to 18 | 12 to 16 |
| VS Code child prompt p50 directives / dispatch / kernel, ms | 40 / 63 / 123 | 13 / 30 / 52 |
| Duplicate groups against f1ee1f873, touched | 301, 0 | 301, 0 |
| Duplicate groups against 7c95abd17, touched | 108, 0 | 108, 0 |
| Duplicate groups against 7d8ac6658, touched | 101, 0 | 101, 0 |

Duplicate counts are scoped to measured packages at each step. Each consolidation check found zero touched groups and zero copy-paste clones. The cloud comparison uses the child execution run as its starting point. The editor timing comparison uses the child traces run. The latter measures a correction to accumulated spans and cannot establish an equivalent speedup for a single user.

### Open acceptance criteria

The on-prem child prompt previously passed by counting only owner turns. Executing the children exposes the same eight-turn cost as VS Code against a six-turn target. This is an additional acceptance failure. The recorded planning sequence takes four turns against two across seven surfaces. Single edit takes six against four on three surfaces. No target was raised.

The cloud checkpoint is still visible on planning, read, edit and Stop. The Durable Object saves after each step, then reopens with cancellation, steering and credential checks. On planning, five replayed repository calls fail on Canvas, Rovr and the browser worker, which lack repository authority. The shared failure guard selects synthesis there. VS Code, on-prem and workforce continue with an ordinary request. These differences remain in the measured paths.

The first live benchmark and fresh recordings remain paused. The zero-finding acceptance criterion remains open.

### Cloud opening and full verification

[Verification at b2716e182](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50896183063) ran five repeats per cell. All 170 executions completed without a driver error. The replay had 0 timing or cost breaches and 19 consistency findings. It failed the previous baseline because the on-prem child prompt now includes real child turns. The updated inventory removes two resolved differences and records that single failure explicitly. The original six-turn target stays in effect.

| Surface | Clear cells | Path findings | Acceptance failures | Changed hashes | Missing hashes |
|---|---:|---:|---:|---:|---:|
| browser-worker | 1/2 | 0 | 1 | 0 | 20 |
| canvas | 2/3 | 0 | 1 | 0 | 20 |
| cloud | 2/6 | 4 | 2 | 0 | 65 |
| on-prem | 4/7 | 1 | 3 | 0 | 115 |
| rovr | 2/3 | 0 | 1 | 0 | 20 |
| vscode | 5/8 | 1 | 3 | 115 | 0 |
| workforce | 4/5 | 1 | 1 | 0 | 35 |
| Total | 20/34 | 7 | 12 | 115 | 275 |

Clear cells have no consistency findings. The two hash columns count individual replay requests across all five repeats. Previous main had 119 changed hashes and 255 missing reference hashes. Missing hashes do not prove request equality. Recording remains paused.

| Measure | Before | After |
|---|---:|---:|
| Cloud greeting setup p50, ms | 16 | 7 |
| Cloud setup p50 range, ms | 12 to 16 | 7 to 15 |
| Optional ranking calls on a fresh local greeting | 1 | 0 |
| Greeting and recall cells with zero model calls | 12/12 | 12/12 |
| Duplicate groups against 1d57d0355, touched | 100, 0 | 100, 0 |

The child regression ceiling fell from 10 to 8 turns and from 26,873 to 22,679 prompt tokens per turn. Both surfaces measured 18,142.875 tokens per turn at p95. Browser worker greeting and planning p95 measured 36 and 40 ms against Canvas at 50 and 76 ms. Platform preflight on planning took 3 ms against 1 ms.

The cloud host reuses the agent's opening decision to avoid optional classification and ranking. It still enforces tenant credentials and the model pin. The regression test checks that a model-bound read resolves ranking exactly once across durable ticks. Both type checks and 22 focused tests passed. The consolidation scan found zero touched groups and zero clones.

## Shared checkpoints

The [previous main run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50897579623) and [checkpoint validation](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50899959511) used the same 34 cells, five repeats, cassettes and budgets. All 170 executions completed without a driver error. The older baseline rejected three changed path signatures. They remain explicit failures in the new baseline.

| Metric | df2998e6e | e3ffdc432 |
|---|---:|---:|
| Cloud path findings | 4 | 0 |
| Other path findings | 3 | 3 |
| Cells with matching paths | 27/34 | 31/34 |
| Cells meeting prompt targets | 22/34 | 22/34 |
| Cells clear of all findings | 20/34 | 22/34 |
| Consistency findings | 19 | 15 |
| Budget breaches | 3 | 0 |
| Cloud setup p50 range, ms | 8 to 17 | 6 to 12 |
| VS Code child kernel p50, ms | 63 | 50 |
| Changed / missing request hashes | 115 / 275 | 115 / 275 |
| Duplicate groups in measured packages | 100 | 100 |
| Touched groups / clones | 0 / 0 | 0 / 0 |

Each host now runs one kernel step per checkpoint. An in-process host consumes the next step immediately with the same spend ledger. The Durable Object resumes from JSON on the next tick. The three browser hosts lack repository access. After five failed calls they invoke final synthesis while the four repository-capable hosts checkpoint and continue. This changes which group is the majority in the path comparison. The three changed signatures belong to Canvas, Rovr and the browser worker. Each is also one of the seven failed planning cells.

The regression tests compare inline and JSON-resumed stage order, state saves, single routing and grading, and verified completion without another model call. The shared state carries a pending verified result and retry counters. The duration samples vary across runners. The earlier validation already had zero breaches, so these timing changes do not establish a speedup caused by checkpointing.

The 12 failed targets are seven planning cells (4 turns against 2), three single edits (6 against 4) and two child runs (8 against 6). Tool naming, sequence, role counts and repeat path findings remain zero. Worker end-to-end p95 measured 28 ms for greeting and 31 ms for planning against Canvas at 40 and 58 ms. The next evidence needed is a fresh reference recording and live run under the pinned model. Paid jobs remain paused.

### Setup latency after checkpointing

The [main replay at f83879456](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50901285784) reproduced the same 15 findings and three timing breaches. The [first replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50903234177) and [repeat verification at bb37e56b1](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50903967259) used the same 170 executions, target limits and recordings. All three measured 31/34 paths matching, 22/34 cells clear, zero new findings and zero errors.

| Measure | Before | First | Repeat |
|---|---:|---:|---:|
| Performance budget breaches | 3 | 4 | 0 |
| Cloud recall model setup p50, ms | 16 | 17 | 13 |
| Cloud planning model setup p50, ms | 16 | 16 | 14 |
| VS Code child directives p50, ms | 16 | 16 | 13 |
| VS Code child kernel p50, ms | 67 | 66 | 50 |
| Duplicate groups across measured packages | 101 | 101 | 101 |
| Touched groups / clones | 0 / 0 | 0 / 0 | 0 / 0 |

Cloud starts the price lookup, cost session and learned routing together after admission. VS Code reads the folder directives during discovery and checks the checkout marker alongside the cached directory versions. A new marker takes precedence. The API and editor passed both type checks and 45 focused tests. Runner load varies, so a single comparison cannot establish the size of a repeatable speedup.

### Concurrent workspace reads

The [previous main replay](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50905728166) and [five-repeat verification](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50907190638) each measured 34 cells. Both found 3 path differences and 12 unmet targets. All 15 remain visible in the baseline. No finding or timing allowance changed.

| Measure | 48f6705f7 | c2afeac16 |
|---|---:|---:|
| VS Code child directives p50, ms | 17 | 9 |
| VS Code child kernel p50, ms | 75 | 54 |
| VS Code child dispatch p50, ms | 46 | 24 |
| Budget breaches | 2 | 0 |
| Duplicate groups in measured packages | 101 | 101 |
| Touched groups / clones | 0 / 0 | 0 / 0 |

VS Code 2026.11.319 shares an outstanding read of the same workspace across siblings and drops it on completion or error. Sibling hook authorization stays separate. The same helper serves indexing in an independent map. The regression checks one shared result, two trust decisions and a fresh read after edits. All 32 focused tests and the editor type check passed. Timing depends on runner load.
