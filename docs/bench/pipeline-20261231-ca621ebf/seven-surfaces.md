# Pipeline bench (replay)

Distributions are p50 / p95. Waste = re-reads/retries/aborted turns/compactions/fallbacks/guard blocks. Standards fails = engineering standards failed in any repeat's ledger (informational, never gated).

| prompt | surface | n | end to end ms | overhead ms | first token ms | model turns | no model | prompt tokens/turn | cache read | tool calls | waste | stop ms | request drift | standards fails |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| greeting | browser-worker | 3 | 9 / 69 | 9 / 69 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| plan-only | browser-worker | 3 | 46 / 138 | 32 / 121 | 11 / 37 (stream) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 0 changed, 12 unrecorded | 0 |
| greeting | canvas | 3 | 18 / 188 | 18 / 188 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| memory-recall | canvas | 3 | 12 / 21 | 12 / 21 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| plan-only | canvas | 3 | 89 / 211 | 60 / 197 | 24 / 74 (stream) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 0 changed, 12 unrecorded | 0 |
| greeting | cloud | 3 | 83 / 301 | 83 / 301 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| memory-recall | cloud | 3 | 125 / 171 | 125 / 171 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| plan-only | cloud | 3 | 324 / 539 | 310 / 515 | 137 / 214 (completion) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 0 changed, 12 unrecorded | 0 |
| read-only | cloud | 3 | 205 / 216 | 197 / 207 | 113 / 125 (completion) | 2 / 2 | no | 17286 / 17286 | 50% | 1 / 1 | 0/0/0/0/0/0 | — | 0 changed, 6 unrecorded | 0 |
| single-edit | cloud | 3 | 344 / 347 | 324 / 326 | 108 / 118 (completion) | 6 / 6 | no | 19729 / 19729 | 84% | 8 / 8 | 0/0/0/0/0/0 | — | 0 changed, 18 unrecorded | 1 (tests-added) |
| stop-midrun | cloud | 3 | 204 / 225 | 199 / 219 | 139 / 151 (completion) | 2 / 2 | no | 10337 / 10337 | 100% | 1 / 1 | 0/0/2/0/0/0 | 18 / 27 | 0 changed, 3 unrecorded | 0 |
| greeting | on-prem | 3 | 35 / 152 | 35 / 152 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| multi-edit-test | on-prem | 3 | 628 / 693 | 619 / 668 | 14 / 56 (completion) | 2 / 2 | no | 21064 / 21064 | 98% | 3 / 3 | 0/0/0/0/0/0 | — | 0 changed, 6 unrecorded | 1 (tests-added) |
| plan-only | on-prem | 3 | 977 / 3903 | 949 / 3877 | 15 / 544 (completion) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 0 changed, 12 unrecorded | 0 |
| read-only | on-prem | 3 | 384 / 805 | 374 / 794 | 18 / 53 (completion) | 2 / 2 | no | 17286 / 17286 | 50% | 1 / 1 | 0/0/0/0/0/0 | — | 0 changed, 6 unrecorded | 0 |
| single-edit | on-prem | 3 | 1183 / 1197 | 1040 / 1153 | 24 / 166 (completion) | 6 / 6 | no | 19729 / 19729 | 84% | 8 / 8 | 0/0/0/0/0/4 | — | 0 changed, 18 unrecorded | 1 (tests-added) |
| spawn-child | on-prem | 3 | 792 / 1159 | 737 / 1100 | 36 / 95 (completion) | 8 / 8 | no | 18143 / 18143 | 78% | 6 / 6 | 0/0/0/0/0/0 | — | 0 changed, 24 unrecorded | 0 |
| stop-midrun | on-prem | 3 | 477 / 888 | 467 / 860 | 26 / 248 (completion) | 2 / 2 | no | 10337 / 10337 | 100% | 1 / 1 | 0/0/2/0/0/0 | 3 / 9 | 0 changed, 3 unrecorded | 0 |
| greeting | rovr | 3 | 13 / 133 | 13 / 133 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| memory-recall | rovr | 3 | 11 / 21 | 11 / 21 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| plan-only | rovr | 3 | 97 / 224 | 65 / 201 | 46 / 64 (stream) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 0 changed, 12 unrecorded | 0 |
| greeting | vscode | 3 | 27 / 166 | 27 / 166 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| memory-recall | vscode | 3 | 19 / 23 | 19 / 23 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| multi-edit-test | vscode | 3 | 800 / 1047 | 783 / 995 | 29 / 55 (stream) | 2 / 2 | no | 21064 / 21064 | 98% | 3 / 3 | 0/0/0/0/0/0 | — | 6 changed, 0 unrecorded | 1 (tests-added) |
| plan-only | vscode | 3 | 444 / 699 | 432 / 608 | 20 / 21 (stream) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 12 changed, 0 unrecorded | 0 |
| read-only | vscode | 3 | 41 / 73 | 29 / 39 | 19 / 29 (stream) | 2 / 2 | no | 17286 / 17286 | 50% | 1 / 1 | 0/0/0/0/0/0 | — | 6 changed, 0 unrecorded | 0 |
| single-edit | vscode | 3 | 1008 / 1307 | 955 / 1147 | 24 / 26 (stream) | 6 / 6 | no | 19729 / 19729 | 84% | 8 / 8 | 0/0/0/0/0/1 | — | 18 changed, 0 unrecorded | 1 (tests-added) |
| spawn-child | vscode | 3 | 133 / 358 | 86 / 172 | 15 / 18 (stream) | 8 / 8 | no | 18143 / 18143 | 78% | 6 / 6 | 0/0/0/0/0/0 | — | 24 changed, 0 unrecorded | 0 |
| stop-midrun | vscode | 3 | 38 / 44 | 29 / 30 | 25 / 26 (stream) | 2 / 2 | no | 10337 / 10337 | 100% | 1 / 1 | 0/0/2/0/0/0 | 3 / 5 | 3 changed, 0 unrecorded | 0 |
| greeting | workforce | 3 | 17 / 150 | 17 / 150 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| memory-recall | workforce | 3 | 16 / 33 | 16 / 33 | — | 0 / 0 | yes | 0 / 0 | 0% | 0 / 0 | 0/0/0/0/0/0 | — | 0 changed, 0 unrecorded | 0 |
| plan-only | workforce | 3 | 116 / 231 | 100 / 210 | 16 / 53 (completion) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 0 changed, 12 unrecorded | 0 |
| read-only | workforce | 3 | 68 / 105 | 62 / 97 | 18 / 74 (completion) | 2 / 2 | no | 17286 / 17286 | 50% | 1 / 1 | 0/0/0/0/0/0 | — | 0 changed, 6 unrecorded | 0 |
| stop-midrun | workforce | 3 | 39 / 59 | 36 / 53 | 13 / 29 (completion) | 2 / 2 | no | 10337 / 10337 | 100% | 1 / 1 | 0/0/2/0/0/0 | 6 / 11 | 0 changed, 3 unrecorded | 0 |

## Measured time per step

| Step | Status | n | p50 / p95 ms |
| --- | --- | --- | --- |
| surface | Measured | 102 | 3 / 73 |
| start | Measured | 102 | 0 / 1 |
| route | Measured | 102 | 1 / 44 |
| work | Measured | 102 | 0 / 2 |
| opening | Measured | 102 | 0 / 1 |
| compose | Measured | 102 | 0 / 1 |
| kernel | Measured | 66 | 182 / 1178 |
| dispatch | Measured | 66 | 41 / 1321 |
| spawn | Measured | 6 | 11 / 595 |
| ledger | Measured | 39 | 0 / 2 |
| finish | Measured | 6 | 1 / 11 |
| settle | Measured | 102 | 2 / 15 |
| grade | Measured | 102 | 0 / 2 |
| outcome | Measured | 102 | 0 / 29 |
| kernel:model_request | Measured | 66 | 25 / 99 |
| kernel:model_synthesis | Measured | 9 | 6 / 21 |
| kernel:tool_selection | Measured | 66 | 3 / 18 |
| kernel:turn_compaction | Measured | 66 | 1 / 6 |
| kernel:turn_decision | Measured | 66 | 1 / 4 |
| opening:context_pack | Measured | 81 | 1 / 17 |
| dispatch:governance_check | Measured | 66 | 0 / 1 |
| dispatch:guard_check | Not observed | 0 | n/a |
| dispatch:platform_preflight | Measured | 66 | 2 / 7 |
| dispatch:approval_wait | Not observed | 0 | n/a |
| dispatch:human_wait | Not observed | 0 | n/a |
| settle:store_save | Measured | 102 | 0 / 6 |
| settle:memory_consolidate | Measured | 102 | 0 / 2 |
| settle:memory_commit | Not observed | 0 | n/a |
| settle:host_settle | Measured | 102 | 0 / 1 |
| finish:close_out | Not observed | 0 | n/a |
| finish:verified_reply | Measured | 6 | 1 / 13 |
| finish:signoff_check | Measured | 45 | 0 / 1 |
| finish:live_children | Measured | 45 | 0 / 1 |
| finish:code_health | Not observed | 0 | n/a |
| surface:host_policy_gates | Measured | 42 | 1 / 11 |
| surface:host_directives | Measured | 24 | 6 / 39 |
| surface:host_grounding | Measured | 42 | 4 / 8 |
| surface:host_identity_bind | Measured | 42 | 2 / 14 |
| surface:host_tool_catalog | Measured | 42 | 0 / 2 |
| surface:host_model_setup | Measured | 42 | 1 / 74 |
| start:host_journal | Not observed | 0 | n/a |
| start:host_change_set | Not observed | 0 | n/a |
| outcome:answered_prefetch | Measured | 21 | 2 / 12 |
| outcome:answered_memory | Measured | 15 | 1 / 16 |
| outcome:answered_context_pack | Not observed | 0 | n/a |
| surface:acp_resolve | Not observed | 0 | n/a |
| work:acp_turn | Not observed | 0 | n/a |
| settle:acp_save_reply | Not observed | 0 | n/a |
| outcome:acp_outcome | Not observed | 0 | n/a |
| finish:user_stop | Measured | 3 | 3 / 5 |

## Consistency

| status | surface | prompt | field | expected | actual | diverges at |
| --- | --- | --- | --- | --- | --- | --- |
| known | browser-worker | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| known | canvas | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| known | cloud | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| known | on-prem | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| known | rovr | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| known | vscode | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| known | workforce | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |
| known | cloud | single-edit | accepted | true | false | packages/agent-run/src/runSettle.ts |
| known | on-prem | single-edit | accepted | true | false | packages/agent-run/src/runSettle.ts |
| known | vscode | single-edit | accepted | true | false | packages/agent-run/src/runSettle.ts |
| known | on-prem | spawn-child | accepted | true | false | packages/agent-run/src/runSettle.ts |
| known | vscode | spawn-child | accepted | true | false | packages/agent-run/src/runSettle.ts |

## Budget

| prompt | surface | metric | budget | measured |
| --- | --- | --- | --- | --- |
| greeting | cloud | surface:host_model_setup p50 ms | 15 | 20 |
| greeting | cloud | outcome p50 ms | 15 | 22 |
| memory-recall | cloud | surface:host_model_setup p50 ms | 15 | 47 |
| memory-recall | cloud | opening:context_pack p50 ms | 21 | 25 |
| memory-recall | cloud | outcome p50 ms | 15 | 27 |
| plan-only | cloud | surface:host_model_setup p50 ms | 15 | 61 |
| plan-only | cloud | outcome p50 ms | 15 | 25 |
| read-only | cloud | surface:host_model_setup p50 ms | 15 | 44 |
| read-only | cloud | outcome p50 ms | 15 | 28 |
| single-edit | cloud | surface:host_model_setup p50 ms | 15 | 44 |
| single-edit | cloud | outcome p50 ms | 15 | 32 |
| stop-midrun | cloud | surface:host_model_setup p50 ms | 15 | 67 |
| greeting | on-prem | surface p50 ms | 17 | 25 |
| multi-edit-test | on-prem | dispatch p50 ms | 118 | 583 |
| multi-edit-test | on-prem | kernel p50 ms | 213 | 618 |
| plan-only | on-prem | dispatch p50 ms | 50 | 1865 |
| plan-only | on-prem | kernel p50 ms | 187 | 967 |
| read-only | on-prem | dispatch p50 ms | 16 | 295 |
| read-only | on-prem | kernel p50 ms | 99 | 366 |
| single-edit | on-prem | dispatch p50 ms | 59 | 946 |
| single-edit | on-prem | kernel p50 ms | 189 | 1126 |
| spawn-child | on-prem | spawn p50 ms | 16 | 398 |
| spawn-child | on-prem | dispatch p50 ms | 49 | 1223 |
| spawn-child | on-prem | kernel p50 ms | 62 | 1108 |
| stop-midrun | on-prem | dispatch p50 ms | 16 | 445 |
| stop-midrun | on-prem | kernel p50 ms | 92 | 462 |
| multi-edit-test | vscode | dispatch p50 ms | 118 | 745 |
| multi-edit-test | vscode | kernel p50 ms | 213 | 784 |
| plan-only | vscode | dispatch p50 ms | 50 | 488 |
| plan-only | vscode | kernel p50 ms | 187 | 433 |
| single-edit | vscode | dispatch p50 ms | 59 | 906 |
| single-edit | vscode | kernel p50 ms | 189 | 997 |
| spawn-child | vscode | surface:host_directives p50 ms | 16 | 39 |
| spawn-child | vscode | dispatch p50 ms | 49 | 113 |
| spawn-child | vscode | kernel p50 ms | 62 | 208 |
| plan-only | workforce | settle:store_save p50 ms | 16 | 18 |
| plan-only | workforce | dispatch p50 ms | 50 | 64 |
| plan-only | workforce | settle p50 ms | 17 | 24 |

## greeting · browser-worker

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 5 | 44 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 2 | 31 | 3 |
| work |  | 1 | 1 | 3 |
| opening |  | 0 | 0 | 3 |
| compose |  | 0 | 0 | 3 |
| settle |  | 1 | 4 | 3 |
| settle | host_settle | 1 | 2 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 0 | 0 | 3 |
| outcome | answered_prefetch | 1 | 5 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## plan-only · browser-worker

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 2 | 5 | 3 |
| start |  | 0 | 0 | 3 |
| route |  | 0 | 2 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 0 | 1 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 37 | 122 | 3 |
| kernel | model_request | 15 | 21 | 3 |
| kernel | tool_selection | 4 | 14 | 3 |
| kernel | turn_compaction | 0 | 4 | 3 |
| kernel | turn_decision | 1 | 2 | 3 |
| dispatch |  | 5 | 22 | 3 |
| dispatch | governance_check | 0 | 1 | 3 |
| dispatch | platform_preflight | 2 | 3 | 3 |
| ledger |  | 1 | 6 | 3 |
| finish | live_children | 0 | 0 | 3 |
| finish | signoff_check | 0 | 0 | 3 |
| settle |  | 2 | 2 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 0 | 1 | 3 |

Differences from the first run over 2 repeats · requests 2 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## greeting · canvas

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 7 | 89 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 3 | 61 | 3 |
| work |  | 0 | 2 | 3 |
| opening |  | 0 | 0 | 3 |
| compose |  | 0 | 1 | 3 |
| settle |  | 1 | 10 | 3 |
| settle | host_settle | 1 | 5 | 3 |
| settle | memory_consolidate | 1 | 2 | 3 |
| settle | store_save | 0 | 1 | 3 |
| grade |  | 0 | 1 | 3 |
| outcome |  | 0 | 0 | 3 |
| outcome | answered_prefetch | 1 | 11 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## memory-recall · canvas

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 5 | 9 | 3 |
| start |  | 1 | 1 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 0 | 1 | 3 |
| compose |  | 0 | 0 | 3 |
| settle |  | 1 | 1 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 0 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 0 | 0 | 3 |
| outcome | answered_memory | 1 | 1 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## plan-only · canvas

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 3 | 3 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 0 | 1 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 67 | 165 | 3 |
| kernel | model_request | 22 | 34 | 3 |
| kernel | tool_selection | 5 | 19 | 3 |
| kernel | turn_compaction | 1 | 5 | 3 |
| kernel | turn_decision | 2 | 2 | 3 |
| dispatch |  | 6 | 31 | 3 |
| dispatch | governance_check | 0 | 0 | 3 |
| dispatch | platform_preflight | 2 | 7 | 3 |
| ledger |  | 0 | 2 | 3 |
| finish | live_children | 0 | 0 | 3 |
| finish | signoff_check | 0 | 0 | 3 |
| settle |  | 3 | 4 | 3 |
| settle | host_settle | 0 | 1 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 1 | 3 |
| outcome |  | 0 | 1 | 3 |

Differences from the first run over 2 repeats · requests 2 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## greeting · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 8 | 3 |
| surface | host_grounding | 4 | 7 | 3 |
| surface | host_identity_bind | 10 | 32 | 3 |
| surface | host_model_setup | 20 | 129 | 3 |
| surface | host_policy_gates | 10 | 36 | 3 |
| surface | host_tool_catalog | 1 | 4 | 3 |
| start |  | 0 | 2 | 3 |
| route |  | 3 | 27 | 3 |
| work |  | 0 | 2 | 3 |
| opening |  | 0 | 0 | 3 |
| compose |  | 0 | 1 | 3 |
| settle |  | 1 | 6 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 2 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 1 | 3 |
| outcome |  | 22 | 31 | 3 |
| outcome | answered_prefetch | 2 | 7 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## memory-recall · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 1 | 3 |
| surface | host_grounding | 2 | 3 | 3 |
| surface | host_identity_bind | 11 | 12 | 3 |
| surface | host_model_setup | 47 | 63 | 3 |
| surface | host_policy_gates | 9 | 10 | 3 |
| surface | host_tool_catalog | 0 | 0 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 0 | 0 | 3 |
| work |  | 0 | 1 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 25 | 43 | 3 |
| compose |  | 0 | 0 | 3 |
| settle |  | 1 | 1 | 3 |
| settle | host_settle | 0 | 1 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 1 | 3 |
| outcome |  | 27 | 31 | 3 |
| outcome | answered_memory | 1 | 1 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## plan-only · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 1 | 3 |
| surface | host_grounding | 4 | 4 | 3 |
| surface | host_identity_bind | 14 | 16 | 3 |
| surface | host_model_setup | 61 | 92 | 3 |
| surface | host_policy_gates | 9 | 9 | 3 |
| surface | host_tool_catalog | 0 | 1 | 3 |
| start |  | 1 | 3 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 15 | 19 | 3 |
| compose |  | 0 | 1 | 3 |
| kernel |  | 161 | 296 | 3 |
| kernel | model_request | 70 | 99 | 3 |
| kernel | tool_selection | 7 | 18 | 3 |
| kernel | turn_compaction | 2 | 4 | 3 |
| kernel | turn_decision | 2 | 4 | 3 |
| dispatch |  | 22 | 40 | 3 |
| dispatch | governance_check | 1 | 2 | 3 |
| dispatch | platform_preflight | 3 | 5 | 3 |
| ledger |  | 0 | 0 | 3 |
| finish | live_children | 0 | 0 | 3 |
| finish | signoff_check | 0 | 0 | 3 |
| settle |  | 3 | 4 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 25 | 26 | 3 |

Differences from the first run over 2 repeats · requests 1 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## read-only · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 1 | 3 |
| surface | host_grounding | 3 | 4 | 3 |
| surface | host_identity_bind | 10 | 14 | 3 |
| surface | host_model_setup | 44 | 54 | 3 |
| surface | host_policy_gates | 10 | 11 | 3 |
| surface | host_tool_catalog | 0 | 1 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 13 | 18 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 68 | 74 | 3 |
| kernel | model_request | 34 | 40 | 3 |
| kernel | tool_selection | 2 | 2 | 3 |
| kernel | turn_compaction | 0 | 1 | 3 |
| kernel | turn_decision | 1 | 1 | 3 |
| dispatch |  | 6 | 6 | 3 |
| dispatch | governance_check | 0 | 0 | 3 |
| dispatch | platform_preflight | 1 | 1 | 3 |
| ledger |  | 0 | 1 | 3 |
| finish | live_children | 0 | 0 | 3 |
| finish | signoff_check | 0 | 1 | 3 |
| settle |  | 1 | 1 | 3 |
| settle | host_settle | 0 | 1 | 3 |
| settle | memory_consolidate | 1 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 28 | 29 | 3 |

Differences from the first run over 2 repeats · requests 1 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## single-edit · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 1 | 3 |
| surface | host_grounding | 2 | 3 | 3 |
| surface | host_identity_bind | 10 | 11 | 3 |
| surface | host_model_setup | 44 | 61 | 3 |
| surface | host_policy_gates | 7 | 7 | 3 |
| surface | host_tool_catalog | 0 | 1 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 0 | 1 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 13 | 16 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 180 | 194 | 3 |
| kernel | model_request | 73 | 76 | 3 |
| kernel | model_synthesis | 15 | 19 | 3 |
| kernel | tool_selection | 6 | 7 | 3 |
| kernel | turn_compaction | 3 | 3 | 3 |
| kernel | turn_decision | 1 | 4 | 3 |
| dispatch |  | 21 | 30 | 3 |
| dispatch | governance_check | 0 | 1 | 3 |
| dispatch | platform_preflight | 3 | 5 | 3 |
| settle |  | 2 | 3 | 3 |
| settle | host_settle | 0 | 1 | 3 |
| settle | memory_consolidate | 0 | 0 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 1 | 3 |
| outcome |  | 32 | 35 | 3 |

Differences from the first run over 2 repeats · requests 2 · exact answer 0 · verification 0

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## stop-midrun · cloud

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 0 | 3 |
| surface | host_grounding | 3 | 4 | 3 |
| surface | host_identity_bind | 13 | 14 | 3 |
| surface | host_model_setup | 67 | 74 | 3 |
| surface | host_policy_gates | 11 | 11 | 3 |
| surface | host_tool_catalog | 0 | 1 | 3 |
| start |  | 0 | 0 | 3 |
| route |  | 0 | 1 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 16 | 17 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 58 | 61 | 3 |
| kernel | model_request | 25 | 27 | 3 |
| kernel | tool_selection | 3 | 3 | 3 |
| kernel | turn_compaction | 0 | 1 | 3 |
| kernel | turn_decision | 1 | 1 | 3 |
| dispatch |  | 6 | 7 | 3 |
| dispatch | governance_check | 0 | 1 | 3 |
| dispatch | platform_preflight | 1 | 1 | 3 |
| settle |  | 1 | 4 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 0 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 2 | 3 |
| outcome |  | 15 | 23 | 3 |

Differences from the first run over 2 repeats · requests 0 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## greeting · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 25 | 59 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 6 | 64 | 3 |
| work |  | 1 | 2 | 3 |
| opening |  | 0 | 1 | 3 |
| compose |  | 1 | 1 | 3 |
| settle |  | 2 | 9 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 2 | 3 |
| settle | store_save | 0 | 1 | 3 |
| grade |  | 0 | 1 | 3 |
| outcome |  | 0 | 0 | 3 |
| outcome | answered_prefetch | 2 | 9 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## multi-edit-test · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 4 | 5 | 3 |
| start |  | 0 | 0 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 0 | 1 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 0 | 3 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 618 | 665 | 3 |
| kernel | model_request | 9 | 28 | 3 |
| kernel | tool_selection | 2 | 6 | 3 |
| kernel | turn_compaction | 1 | 3 | 3 |
| kernel | turn_decision | 1 | 3 | 3 |
| dispatch |  | 583 | 595 | 3 |
| dispatch | governance_check | 0 | 0 | 3 |
| dispatch | platform_preflight | 2 | 3 | 3 |
| finish |  | 1 | 3 | 3 |
| finish | live_children | 0 | 1 | 3 |
| finish | signoff_check | 0 | 0 | 3 |
| finish | verified_reply | 1 | 5 | 3 |
| settle |  | 2 | 8 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 1 | 5 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 0 · exact answer 0 · verification 0

Model turns avoided at finish (p50 / p95) · 1 / 1

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## plan-only · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 4 | 248 | 3 |
| start |  | 0 | 0 | 3 |
| route |  | 2 | 4 | 3 |
| work |  | 0 | 1 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 1 | 1 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 967 | 3369 | 3 |
| kernel | model_request | 27 | 29 | 3 |
| kernel | tool_selection | 3 | 3 | 3 |
| kernel | turn_compaction | 1 | 2 | 3 |
| kernel | turn_decision | 3 | 3 | 3 |
| dispatch |  | 1865 | 7500 | 3 |
| dispatch | governance_check | 0 | 0 | 3 |
| dispatch | platform_preflight | 2 | 4 | 3 |
| ledger |  | 0 | 1 | 3 |
| finish | live_children | 0 | 0 | 3 |
| finish | signoff_check | 0 | 0 | 3 |
| settle |  | 2 | 2 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 0 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## read-only · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 7 | 24 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 1 | 8 | 3 |
| work |  | 0 | 1 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 1 | 2 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 366 | 791 | 3 |
| kernel | model_request | 11 | 18 | 3 |
| kernel | tool_selection | 2 | 2 | 3 |
| kernel | turn_compaction | 0 | 1 | 3 |
| kernel | turn_decision | 1 | 2 | 3 |
| dispatch |  | 295 | 771 | 3 |
| dispatch | governance_check | 0 | 0 | 3 |
| dispatch | platform_preflight | 0 | 1 | 3 |
| ledger |  | 0 | 1 | 3 |
| finish | live_children | 0 | 1 | 3 |
| finish | signoff_check | 0 | 0 | 3 |
| settle |  | 5 | 6 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 2 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 0 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## single-edit · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 7 | 12 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 1 | 25 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 1 | 10 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 1126 | 1178 | 3 |
| kernel | model_request | 41 | 140 | 3 |
| kernel | model_synthesis | 4 | 6 | 3 |
| kernel | tool_selection | 3 | 4 | 3 |
| kernel | turn_compaction | 4 | 16 | 3 |
| kernel | turn_decision | 2 | 2 | 3 |
| dispatch |  | 946 | 1086 | 3 |
| dispatch | governance_check | 0 | 1 | 3 |
| dispatch | platform_preflight | 5 | 6 | 3 |
| settle |  | 3 | 4 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 1 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 1 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 0 · exact answer 0 · verification 0

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## spawn-child · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 15 | 73 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 4 | 6 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 2 | 3 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 1108 | 1689 | 3 |
| kernel | model_request | 62 | 67 | 3 |
| kernel | tool_selection | 16 | 19 | 3 |
| kernel | turn_compaction | 3 | 7 | 3 |
| kernel | turn_decision | 4 | 6 | 3 |
| dispatch |  | 1223 | 1926 | 3 |
| dispatch | governance_check | 0 | 1 | 3 |
| dispatch | platform_preflight | 4 | 5 | 3 |
| spawn |  | 398 | 595 | 3 |
| ledger |  | 0 | 2 | 3 |
| finish | live_children | 1 | 1 | 3 |
| finish | signoff_check | 0 | 0 | 3 |
| settle |  | 5 | 24 | 3 |
| settle | host_settle | 0 | 1 | 3 |
| settle | memory_consolidate | 1 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 1 | 3 |
| outcome |  | 0 | 19 | 3 |

Differences from the first run over 2 repeats · requests 0 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## stop-midrun · on-prem

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 5 | 214 | 3 |
| start |  | 1 | 1 | 3 |
| route |  | 1 | 2 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 1 | 3 |
| opening | context_pack | 3 | 4 | 3 |
| compose |  | 0 | 1 | 3 |
| kernel |  | 462 | 655 | 3 |
| kernel | model_request | 10 | 29 | 3 |
| kernel | tool_selection | 1 | 3 | 3 |
| kernel | turn_compaction | 2 | 2 | 3 |
| kernel | turn_decision | 1 | 1 | 3 |
| dispatch |  | 445 | 601 | 3 |
| dispatch | governance_check | 0 | 0 | 3 |
| dispatch | platform_preflight | 0 | 6 | 3 |
| settle |  | 2 | 7 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 0 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 1 | 5 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 0 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## greeting · rovr

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 7 | 81 | 3 |
| start |  | 1 | 1 | 3 |
| route |  | 4 | 60 | 3 |
| work |  | 1 | 1 | 3 |
| opening |  | 0 | 1 | 3 |
| compose |  | 0 | 1 | 3 |
| settle |  | 1 | 11 | 3 |
| settle | host_settle | 1 | 3 | 3 |
| settle | memory_consolidate | 1 | 2 | 3 |
| settle | store_save | 0 | 1 | 3 |
| grade |  | 0 | 2 | 3 |
| outcome |  | 0 | 0 | 3 |
| outcome | answered_prefetch | 1 | 12 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## memory-recall · rovr

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 4 | 7 | 3 |
| start |  | 0 | 0 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 0 | 1 | 3 |
| compose |  | 0 | 0 | 3 |
| settle |  | 1 | 2 | 3 |
| settle | host_settle | 0 | 1 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 1 | 3 |
| outcome |  | 0 | 1 | 3 |
| outcome | answered_memory | 2 | 2 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## plan-only · rovr

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 3 | 6 | 3 |
| start |  | 0 | 0 | 3 |
| route |  | 1 | 2 | 3 |
| work |  | 1 | 1 | 3 |
| opening |  | 0 | 1 | 3 |
| opening | context_pack | 0 | 0 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 78 | 200 | 3 |
| kernel | model_request | 34 | 38 | 3 |
| kernel | tool_selection | 9 | 23 | 3 |
| kernel | turn_compaction | 4 | 6 | 3 |
| kernel | turn_decision | 2 | 4 | 3 |
| dispatch |  | 9 | 41 | 3 |
| dispatch | governance_check | 1 | 2 | 3 |
| dispatch | platform_preflight | 4 | 9 | 3 |
| ledger |  | 0 | 2 | 3 |
| finish | live_children | 0 | 0 | 3 |
| finish | signoff_check | 1 | 1 | 3 |
| settle |  | 2 | 2 | 3 |
| settle | host_settle | 1 | 1 | 3 |
| settle | memory_consolidate | 0 | 0 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 2 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## greeting · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 9 | 74 | 3 |
| surface | host_directives | 7 | 31 | 3 |
| surface | host_grounding | 6 | 38 | 3 |
| surface | host_identity_bind | 1 | 5 | 3 |
| surface | host_model_setup | 1 | 2 | 3 |
| surface | host_policy_gates | 1 | 1 | 3 |
| surface | host_tool_catalog | 1 | 6 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 4 | 52 | 3 |
| work |  | 0 | 2 | 3 |
| opening |  | 0 | 1 | 3 |
| compose |  | 0 | 1 | 3 |
| settle |  | 1 | 9 | 3 |
| settle | host_settle | 0 | 4 | 3 |
| settle | memory_consolidate | 0 | 2 | 3 |
| settle | store_save | 0 | 1 | 3 |
| grade |  | 0 | 2 | 3 |
| outcome |  | 0 | 1 | 3 |
| outcome | answered_prefetch | 2 | 10 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Tool catalog p50 / p95 ms · 2 hits (0 / 1) · 1 misses (6 / 6)

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## memory-recall · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 4 | 5 | 3 |
| surface | host_directives | 8 | 8 | 3 |
| surface | host_grounding | 7 | 7 | 3 |
| surface | host_identity_bind | 2 | 2 | 3 |
| surface | host_model_setup | 1 | 1 | 3 |
| surface | host_policy_gates | 0 | 0 | 3 |
| surface | host_tool_catalog | 1 | 2 | 3 |
| start |  | 0 | 0 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 0 | 0 | 3 |
| compose |  | 0 | 1 | 3 |
| settle |  | 1 | 2 | 3 |
| settle | host_settle | 1 | 1 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 0 | 0 | 3 |
| outcome | answered_memory | 1 | 2 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Tool catalog p50 / p95 ms · 3 hits (1 / 2) · 0 misses (—)

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## multi-edit-test · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 3 | 3 | 3 |
| surface | host_directives | 5 | 7 | 3 |
| surface | host_grounding | 6 | 7 | 3 |
| surface | host_identity_bind | 1 | 1 | 3 |
| surface | host_model_setup | 0 | 1 | 3 |
| surface | host_policy_gates | 0 | 0 | 3 |
| surface | host_tool_catalog | 0 | 1 | 3 |
| start |  | 0 | 0 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 0 | 1 | 3 |
| opening |  | 0 | 1 | 3 |
| opening | context_pack | 0 | 0 | 3 |
| compose |  | 0 | 1 | 3 |
| kernel |  | 784 | 1024 | 3 |
| kernel | model_request | 27 | 59 | 3 |
| kernel | tool_selection | 3 | 15 | 3 |
| kernel | turn_compaction | 1 | 3 | 3 |
| kernel | turn_decision | 1 | 2 | 3 |
| dispatch |  | 745 | 866 | 3 |
| dispatch | governance_check | 1 | 1 | 3 |
| dispatch | platform_preflight | 6 | 19 | 3 |
| finish |  | 1 | 11 | 3 |
| finish | live_children | 0 | 0 | 3 |
| finish | signoff_check | 0 | 0 | 3 |
| finish | verified_reply | 2 | 13 | 3 |
| settle |  | 2 | 2 | 3 |
| settle | host_settle | 1 | 1 | 3 |
| settle | memory_consolidate | 0 | 0 | 3 |
| settle | store_save | 0 | 1 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 2 · exact answer 0 · verification 0

Model turns avoided at finish (p50 / p95) · 1 / 1

Tool catalog p50 / p95 ms · 3 hits (0 / 1) · 0 misses (—)

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## plan-only · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 3 | 6 | 3 |
| surface | host_directives | 6 | 6 | 3 |
| surface | host_grounding | 5 | 5 | 3 |
| surface | host_identity_bind | 1 | 1 | 3 |
| surface | host_model_setup | 0 | 1 | 3 |
| surface | host_policy_gates | 0 | 0 | 3 |
| surface | host_tool_catalog | 0 | 1 | 3 |
| start |  | 0 | 0 | 3 |
| route |  | 1 | 2 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 0 | 0 | 3 |
| compose |  | 0 | 1 | 3 |
| kernel |  | 433 | 676 | 3 |
| kernel | model_request | 15 | 92 | 3 |
| kernel | tool_selection | 3 | 7 | 3 |
| kernel | turn_compaction | 1 | 1 | 3 |
| kernel | turn_decision | 1 | 2 | 3 |
| dispatch |  | 488 | 668 | 3 |
| dispatch | governance_check | 0 | 1 | 3 |
| dispatch | platform_preflight | 1 | 2 | 3 |
| ledger |  | 1 | 2 | 3 |
| finish | live_children | 0 | 0 | 3 |
| finish | signoff_check | 0 | 1 | 3 |
| settle |  | 1 | 3 | 3 |
| settle | host_settle | 1 | 1 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 0 | 1 | 3 |

Differences from the first run over 2 repeats · requests 2 · exact answer 0 · verification unmeasured

Tool catalog p50 / p95 ms · 3 hits (0 / 1) · 0 misses (—)

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## read-only · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 2 | 3 | 3 |
| surface | host_directives | 4 | 8 | 3 |
| surface | host_grounding | 4 | 9 | 3 |
| surface | host_identity_bind | 1 | 2 | 3 |
| surface | host_model_setup | 1 | 1 | 3 |
| surface | host_policy_gates | 0 | 0 | 3 |
| surface | host_tool_catalog | 0 | 1 | 3 |
| start |  | 0 | 0 | 3 |
| route |  | 0 | 0 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 0 | 0 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 30 | 56 | 3 |
| kernel | model_request | 14 | 34 | 3 |
| kernel | tool_selection | 5 | 7 | 3 |
| kernel | turn_compaction | 0 | 1 | 3 |
| kernel | turn_decision | 1 | 1 | 3 |
| dispatch |  | 4 | 5 | 3 |
| dispatch | governance_check | 0 | 1 | 3 |
| dispatch | platform_preflight | 1 | 1 | 3 |
| ledger |  | 0 | 0 | 3 |
| finish | live_children | 0 | 0 | 3 |
| finish | signoff_check | 0 | 0 | 3 |
| settle |  | 1 | 1 | 3 |
| settle | host_settle | 1 | 1 | 3 |
| settle | memory_consolidate | 0 | 0 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 2 · exact answer 0 · verification unmeasured

Tool catalog p50 / p95 ms · 3 hits (0 / 1) · 0 misses (—)

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## single-edit · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 2 | 2 | 3 |
| surface | host_directives | 4 | 5 | 3 |
| surface | host_grounding | 3 | 4 | 3 |
| surface | host_identity_bind | 0 | 1 | 3 |
| surface | host_model_setup | 0 | 1 | 3 |
| surface | host_policy_gates | 0 | 1 | 3 |
| surface | host_tool_catalog | 0 | 0 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 0 | 1 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 0 | 0 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 997 | 1298 | 3 |
| kernel | model_request | 53 | 142 | 3 |
| kernel | model_synthesis | 3 | 21 | 3 |
| kernel | tool_selection | 6 | 9 | 3 |
| kernel | turn_compaction | 0 | 1 | 3 |
| kernel | turn_decision | 1 | 1 | 3 |
| dispatch |  | 906 | 1102 | 3 |
| dispatch | governance_check | 0 | 1 | 3 |
| dispatch | platform_preflight | 7 | 7 | 3 |
| settle |  | 1 | 1 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 0 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 1 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 2 · exact answer 0 · verification 0

Tool catalog p50 / p95 ms · 3 hits (0 / 0) · 0 misses (—)

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## spawn-child · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 7 | 54 | 3 |
| surface | host_directives | 39 | 67 | 3 |
| surface | host_grounding | 5 | 8 | 3 |
| surface | host_identity_bind | 2 | 6 | 3 |
| surface | host_model_setup | 2 | 3 | 3 |
| surface | host_policy_gates | 1 | 2 | 3 |
| surface | host_tool_catalog | 0 | 2 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 0 | 44 | 3 |
| work |  | 0 | 1 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 0 | 1 | 3 |
| compose |  | 0 | 0 | 3 |
| kernel |  | 208 | 594 | 3 |
| kernel | model_request | 60 | 205 | 3 |
| kernel | tool_selection | 9 | 11 | 3 |
| kernel | turn_compaction | 2 | 2 | 3 |
| kernel | turn_decision | 0 | 1 | 3 |
| dispatch |  | 113 | 349 | 3 |
| dispatch | governance_check | 1 | 1 | 3 |
| dispatch | platform_preflight | 3 | 4 | 3 |
| spawn |  | 9 | 11 | 3 |
| ledger |  | 0 | 1 | 3 |
| finish | live_children | 1 | 1 | 3 |
| finish | signoff_check | 0 | 0 | 3 |
| settle |  | 2 | 2 | 3 |
| settle | host_settle | 0 | 1 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 0 | 1 | 3 |
| grade |  | 0 | 0 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 2 · exact answer 0 · verification unmeasured

Tool catalog p50 / p95 ms · 9 hits (0 / 1) · 0 misses (—)

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## stop-midrun · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 2 | 4 | 3 |
| surface | host_directives | 6 | 8 | 3 |
| surface | host_grounding | 6 | 7 | 3 |
| surface | host_identity_bind | 0 | 2 | 3 |
| surface | host_model_setup | 0 | 1 | 3 |
| surface | host_policy_gates | 0 | 1 | 3 |
| surface | host_tool_catalog | 0 | 0 | 3 |
| start |  | 0 | 0 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 0 | 0 | 3 |
| compose |  | 0 | 1 | 3 |
| kernel |  | 25 | 28 | 3 |
| kernel | model_request | 15 | 15 | 3 |
| kernel | tool_selection | 1 | 2 | 3 |
| kernel | turn_compaction | 0 | 0 | 3 |
| kernel | turn_decision | 0 | 0 | 3 |
| dispatch |  | 4 | 5 | 3 |
| dispatch | governance_check | 0 | 0 | 3 |
| dispatch | platform_preflight | 0 | 0 | 3 |
| finish | user_stop | 3 | 5 | 3 |
| settle |  | 1 | 2 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 0 | 3 |
| settle | store_save | 0 | 0 | 3 |
| grade |  | 0 | 2 | 3 |
| outcome |  | 0 | 1 | 3 |

Differences from the first run over 2 repeats · requests 2 · exact answer 0 · verification unmeasured

Tool catalog p50 / p95 ms · 3 hits (0 / 0) · 0 misses (—)

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## greeting · workforce

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 14 | 3 |
| start |  | 1 | 3 | 3 |
| route |  | 5 | 78 | 3 |
| work |  | 1 | 9 | 3 |
| opening |  | 1 | 1 | 3 |
| compose |  | 1 | 1 | 3 |
| settle |  | 4 | 23 | 3 |
| settle | host_settle | 0 | 1 | 3 |
| settle | memory_consolidate | 1 | 4 | 3 |
| settle | store_save | 1 | 2 | 3 |
| grade |  | 1 | 3 | 3 |
| outcome |  | 1 | 1 | 3 |
| outcome | answered_prefetch | 6 | 24 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## memory-recall · workforce

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 1 | 3 |
| start |  | 0 | 1 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 0 | 0 | 3 |
| opening |  | 0 | 1 | 3 |
| opening | context_pack | 1 | 2 | 3 |
| compose |  | 0 | 0 | 3 |
| settle |  | 5 | 15 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 2 | 12 | 3 |
| grade |  | 0 | 1 | 3 |
| outcome |  | 0 | 0 | 3 |
| outcome | answered_memory | 6 | 16 | 3 |

Differences from the first run over 2 repeats · requests unmeasured · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## plan-only · workforce

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 1 | 3 |
| start |  | 1 | 1 | 3 |
| route |  | 1 | 3 | 3 |
| work |  | 0 | 1 | 3 |
| opening |  | 0 | 1 | 3 |
| opening | context_pack | 0 | 1 | 3 |
| compose |  | 0 | 1 | 3 |
| kernel |  | 82 | 182 | 3 |
| kernel | model_request | 22 | 22 | 3 |
| kernel | tool_selection | 4 | 14 | 3 |
| kernel | turn_compaction | 5 | 7 | 3 |
| kernel | turn_decision | 2 | 3 | 3 |
| dispatch |  | 64 | 119 | 3 |
| dispatch | governance_check | 1 | 1 | 3 |
| dispatch | platform_preflight | 3 | 5 | 3 |
| ledger |  | 0 | 1 | 3 |
| finish | live_children | 0 | 0 | 3 |
| finish | signoff_check | 0 | 1 | 3 |
| settle |  | 24 | 31 | 3 |
| settle | host_settle | 0 | 1 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 18 | 20 | 3 |
| grade |  | 1 | 1 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 0 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## read-only · workforce

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 1 | 9 | 3 |
| start |  | 1 | 1 | 3 |
| route |  | 1 | 4 | 3 |
| work |  | 0 | 4 | 3 |
| opening |  | 1 | 1 | 3 |
| opening | context_pack | 1 | 2 | 3 |
| compose |  | 1 | 1 | 3 |
| kernel |  | 29 | 47 | 3 |
| kernel | model_request | 8 | 9 | 3 |
| kernel | tool_selection | 1 | 1 | 3 |
| kernel | turn_compaction | 2 | 3 | 3 |
| kernel | turn_decision | 2 | 2 | 3 |
| dispatch |  | 2 | 2 | 3 |
| dispatch | governance_check | 0 | 0 | 3 |
| dispatch | platform_preflight | 1 | 1 | 3 |
| ledger |  | 0 | 0 | 3 |
| finish | live_children | 0 | 0 | 3 |
| finish | signoff_check | 1 | 1 | 3 |
| settle |  | 8 | 9 | 3 |
| settle | host_settle | 0 | 1 | 3 |
| settle | memory_consolidate | 0 | 1 | 3 |
| settle | store_save | 5 | 5 | 3 |
| grade |  | 1 | 1 | 3 |
| outcome |  | 0 | 0 | 3 |

Differences from the first run over 2 repeats · requests 0 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured

## stop-midrun · workforce

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 0 | 1 | 3 |
| start |  | 1 | 1 | 3 |
| route |  | 1 | 1 | 3 |
| work |  | 1 | 1 | 3 |
| opening |  | 0 | 0 | 3 |
| opening | context_pack | 1 | 1 | 3 |
| compose |  | 1 | 1 | 3 |
| kernel |  | 22 | 29 | 3 |
| kernel | model_request | 5 | 6 | 3 |
| kernel | tool_selection | 3 | 4 | 3 |
| kernel | turn_compaction | 0 | 1 | 3 |
| kernel | turn_decision | 2 | 2 | 3 |
| dispatch |  | 5 | 6 | 3 |
| dispatch | governance_check | 0 | 1 | 3 |
| dispatch | platform_preflight | 1 | 1 | 3 |
| settle |  | 10 | 11 | 3 |
| settle | host_settle | 0 | 0 | 3 |
| settle | memory_consolidate | 0 | 0 | 3 |
| settle | store_save | 6 | 7 | 3 |
| grade |  | 0 | 2 | 3 |
| outcome |  | 0 | 1 | 3 |

Differences from the first run over 2 repeats · requests 0 · exact answer 0 · verification unmeasured

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured
