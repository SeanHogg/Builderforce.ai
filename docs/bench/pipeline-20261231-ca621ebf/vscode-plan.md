# Pipeline bench (replay)

Distributions are p50 / p95. Waste = re-reads/retries/aborted turns/compactions/fallbacks/guard blocks. Standards fails = engineering standards failed in any repeat's ledger (informational, never gated).

| prompt | surface | n | end to end ms | overhead ms | first token ms | model turns | no model | prompt tokens/turn | cache read | tool calls | waste | stop ms | request drift | standards fails |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| plan-only | vscode | 5 | 874 / 2211 | 861 / 2167 | 39 / 722 (stream) | 4 / 4 | no | 21217 / 21217 | 99% | 5 / 5 | 0/0/0/0/0/0 | — | 20 changed, 0 unrecorded | 0 |

## Measured time per step

| Step | Status | n | p50 / p95 ms |
| --- | --- | --- | --- |
| surface | Measured | 5 | 4 / 200 |
| start | Measured | 5 | 1 / 4 |
| route | Measured | 5 | 1 / 161 |
| work | Measured | 5 | 1 / 6 |
| opening | Measured | 5 | 0 / 3 |
| compose | Measured | 5 | 0 / 1 |
| kernel | Measured | 5 | 843 / 1590 |
| dispatch | Measured | 5 | 1189 / 2026 |
| spawn | Not observed | 0 | n/a |
| ledger | Measured | 5 | 1 / 17 |
| finish | Not observed | 0 | n/a |
| settle | Measured | 5 | 2 / 16 |
| grade | Measured | 5 | 0 / 1 |
| outcome | Measured | 5 | 0 / 1 |
| kernel:model_request | Measured | 5 | 20 / 68 |
| kernel:model_synthesis | Not observed | 0 | n/a |
| kernel:tool_selection | Measured | 5 | 6 / 87 |
| kernel:turn_compaction | Measured | 5 | 2 / 11 |
| kernel:turn_decision | Measured | 5 | 3 / 9 |
| opening:context_pack | Measured | 5 | 0 / 1 |
| dispatch:governance_check | Measured | 5 | 0 / 4 |
| dispatch:guard_check | Not observed | 0 | n/a |
| dispatch:platform_preflight | Measured | 5 | 4 / 17 |
| dispatch:approval_wait | Not observed | 0 | n/a |
| dispatch:human_wait | Not observed | 0 | n/a |
| settle:store_save | Measured | 5 | 0 / 1 |
| settle:memory_consolidate | Measured | 5 | 0 / 2 |
| settle:memory_commit | Not observed | 0 | n/a |
| settle:host_settle | Measured | 5 | 1 / 7 |
| finish:close_out | Not observed | 0 | n/a |
| finish:verified_reply | Not observed | 0 | n/a |
| finish:signoff_check | Measured | 5 | 0 / 0 |
| finish:live_children | Measured | 5 | 0 / 2 |
| finish:code_health | Not observed | 0 | n/a |
| surface:host_policy_gates | Measured | 5 | 0 / 2 |
| surface:host_directives | Measured | 5 | 11 / 197 |
| surface:host_grounding | Measured | 5 | 13 / 201 |
| surface:host_identity_bind | Measured | 5 | 2 / 25 |
| surface:host_tool_catalog | Measured | 5 | 1 / 8 |
| surface:host_model_setup | Measured | 5 | 0 / 20 |
| start:host_journal | Not observed | 0 | n/a |
| start:host_change_set | Not observed | 0 | n/a |
| outcome:answered_prefetch | Not observed | 0 | n/a |
| outcome:answered_memory | Not observed | 0 | n/a |
| outcome:answered_context_pack | Not observed | 0 | n/a |
| surface:acp_resolve | Not observed | 0 | n/a |
| work:acp_turn | Not observed | 0 | n/a |
| settle:acp_save_reply | Not observed | 0 | n/a |
| outcome:acp_outcome | Not observed | 0 | n/a |
| finish:user_stop | Not observed | 0 | n/a |

## Consistency

| status | surface | prompt | field | expected | actual | diverges at |
| --- | --- | --- | --- | --- | --- | --- |
| known | vscode | plan-only | accepted | true | false | packages/agent-run/src/runSettle.ts |

### Closed since the baseline

Drop them with `--update-baseline`.

- D4: plan-only | browser-worker | accepted | true | false
- D4: plan-only | canvas | accepted | true | false
- D4: plan-only | cloud | accepted | true | false
- D4: plan-only | on-prem | accepted | true | false
- D4: plan-only | rovr | accepted | true | false
- D4: plan-only | workforce | accepted | true | false
- D4: single-edit | cloud | accepted | true | false
- D4: single-edit | on-prem | accepted | true | false
- D4: single-edit | vscode | accepted | true | false
- D4: spawn-child | on-prem | accepted | true | false
- D4: spawn-child | vscode | accepted | true | false

## Budget

| prompt | surface | metric | budget | measured |
| --- | --- | --- | --- | --- |
| plan-only | vscode | dispatch p50 ms | 50 | 1189 |
| plan-only | vscode | kernel p50 ms | 187 | 843 |

## plan-only · vscode

| stage | operation | p50 ms | p95 ms | n |
| --- | --- | --- | --- | --- |
| surface |  | 4 | 200 | 5 |
| surface | host_directives | 11 | 197 | 5 |
| surface | host_grounding | 13 | 201 | 5 |
| surface | host_identity_bind | 2 | 25 | 5 |
| surface | host_model_setup | 0 | 20 | 5 |
| surface | host_policy_gates | 0 | 2 | 5 |
| surface | host_tool_catalog | 1 | 8 | 5 |
| start |  | 1 | 4 | 5 |
| route |  | 1 | 161 | 5 |
| work |  | 1 | 6 | 5 |
| opening |  | 0 | 3 | 5 |
| opening | context_pack | 0 | 1 | 5 |
| compose |  | 0 | 1 | 5 |
| kernel |  | 843 | 1590 | 5 |
| kernel | model_request | 20 | 68 | 5 |
| kernel | tool_selection | 6 | 87 | 5 |
| kernel | turn_compaction | 2 | 11 | 5 |
| kernel | turn_decision | 3 | 9 | 5 |
| dispatch |  | 1189 | 2026 | 5 |
| dispatch | governance_check | 0 | 4 | 5 |
| dispatch | platform_preflight | 4 | 17 | 5 |
| ledger |  | 1 | 17 | 5 |
| finish | live_children | 0 | 2 | 5 |
| finish | signoff_check | 0 | 0 | 5 |
| settle |  | 2 | 16 | 5 |
| settle | host_settle | 1 | 7 | 5 |
| settle | memory_consolidate | 0 | 2 | 5 |
| settle | store_save | 0 | 1 | 5 |
| grade |  | 0 | 1 | 5 |
| outcome |  | 0 | 1 | 5 |

Differences from the first run over 4 repeats · requests 4 · exact answer 0 · verification unmeasured

Tool catalog p50 / p95 ms · 4 hits (1 / 2) · 1 misses (8 / 8)

Efficiency findings (informational) · 0

Compute use (p50) · device unmeasured · gpuBusyShare unmeasured · gpuBusyMs unmeasured · layersOffloaded unmeasured · layersTotal unmeasured · peakVramBytes unmeasured · peakRamBytes unmeasured · prefillTokensPerSec unmeasured · decodeTokensPerSec unmeasured
