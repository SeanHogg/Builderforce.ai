# Gap Register

> The detailed outstanding technical work carried over from the previous `ROADMAP.md`, updated as individual gaps are resolved. Each entry gains an ID `<program>-Gnnn`, where the program is one of the ten in [ROADMAP.md](../../ROADMAP.md) or `MAINT` / `DEFER` ([Maintenance](./DISPOSITIONS.md#maintenance), [Deferred](./DISPOSITIONS.md#deferred)). Nothing was dropped. IDs are checked by `scripts/check-roadmap-entries.mjs`.
>
> `api/scripts/check-pinned-defects.mjs` reads this file: every `it.fails` test file must be named here, and fixing it moves the entry to [DONE.md](../../DONE.md).

## Accuracy review — 2026-12-02

**Method.** Each entry was checked against the code for the file, symbol or line it names. Verdicts rest on `file:line` evidence, and the evidence for every move is in [DONE.md](../../DONE.md#-resolved-2026-12-02--gap-register-accuracy-review).

**Result.** At the December 2 review, sampled claims such as `sandboxOpenSpec.ts` cloning one repo, `ceremonyMinutesToCanvas.ts` returning null without a session, the `tenantAssetStore.ts` allow-list lacking `audio/mp4`, and `providerKeyRoutes.ts` having no role check were all confirmed. It was not accurate as a list of what is open:

| Finding | Entries |
|---|---|
| Fixed but still listed → moved to DONE.md | AE-G016, AE-G040, AVR-G006, AVR-G018, SECP-G008, the MCP table (MCP-G001–G024) |
| Partly fixed, entry narrowed to what is left | AE-G029, AE-G030, AE-G036, WC-G005 |
| Stale reference corrected in place | AE-G026, AE-G028, AE-G042, WC-G004, WC-G011, CIX-G012, CIX-G031 |
| Duplicate folded into the surviving ID | WC-G001 → AE-G007, MAINT-G030 → MAINT-G028 |
| Blocked on operator, secret, entitlement or measurement | about a third of entries; labelled, and left as they are |

**Rules applied.** FIXED → moved to DONE.md. STALE-REF → corrected in place. DUPLICATE → folded into the surviving ID as `Merged into <ID>.`, keeping the stub so links and `check-roadmap-entries.mjs` still resolve. Blocked entries are not inaccurate and were not touched.

## Consolidated Gap Register — by stage of the arc

| Stage | Holds | Next milestone |
|---|---|---|
| [💡 Idea](#-idea--read--prove) | Sessions, briefs, choosing and running a cheap proof | Experiment verdicts; validate by asking the market |
| [🔨 Make](#-make--build) | Agents and people building: runs, boards, canvas runtimes, previews, hosting | One execution core; live preview on |
| [⚙️ Run](#️-run--operate-the-company) | Finance, hiring, people, governance, phone, investor | SOC 2 Type I |
| [📊 Measure](#-measure--grade-the-proof) | Grading proofs and seats: metrics, experiments, OKRs, sessions | `experiment` cards measured |
| [📣 Reach](#-reach--sell-be-found-grow) | Billing, marketplace, marketing, SEO, distribution | First paying tenant; first customer proof |
| [🧰 OTHER](#-other--enabling-work-outside-the-arc) | CI, gateway, Evermind, runtime, data model, code health, infrastructure | $0 platform plan |

---

## 💡 Idea — Read · Prove

- `UX-G004` **[canvas] Ideas surface reads unfinished.** Lede and empty body repeat "the prompt below", Capture misses request-shaped text, Brain's "no data" reply asks for an object ID. Mockup: https://claude.ai/artifact/KcEJGhrZaQMQWEMSHNJjyE. *Blocker: operator approves the Ideas surface copy, Capture criteria and no-data reply changes.*
- `UX-G005` **[canvas] Experiment templates and verdict.** Smoke test and wizard-of-oz exist. Add A/B and concierge templates, a decision-rule field, and a pursue / pivot / kill verdict (`revealIdea` grades met/missed only). Build as proof-form registry data.
- `UX-G006` **[canvas] Survey delivery gaps.** `CampaignTransport` has no `twilio` or `scheduledAt` though the server supports both; clicks record no link (a per-link registry also closes the `?u=` open redirect); the CSAT/NPS widget has no renderer.
- `UX-G007` **[canvas] Idea-born survey defaults** (recommended): anonymous yes; 14-day close; Ask + Publish for any editor, Send keeps the `manager` gate; state suppression before send. *Blocker: operator selects the anonymity, close window, publish and send role, and suppression defaults.*

---

## 🔨 Make — Build

### Cloud and IDE agent runs `[agents]`

- `AE-G001` **Capture PRD 50 evidence from the updated host builds (MK-50-PIPELINE).** Rule revised 2026-12-17: one **Copy diagnostics** paste from a current Web or VSIX build is enough, because both run the one `openRun → runAgent → runAgentLoop` path. The capture's `pipeline.acceptance` section must report `accepted: true` (build, route, stages, child, nestedSpawn all `pass`), and the run must spawn at least one sub-agent. On-prem and cloud are covered by the same `openRun` path plus their conformance suites, so they no longer need separate reconstructed runs. [make.md › PRD 50](../../docs/specs/make.md#prd-50--one-pipeline-validation-and-diagnostic-gaps)

- `AE-G076` **One-pipeline audit 2026-12-02: policy copies still beside `openRun` (in flight).** No surface runs a second agent loop; every surface reaches `openRun → runAgent → runAgentLoop`. Run policy is still duplicated beside it:
  - **On-prem session layer** (`agent-runtime/src/agents/embedded-runner/*`) keeps its own tool-result trimmer (`tool-result-context-guard.ts`, 1.0 vs the shared 1.2 chars per window token), context pruner (`agent-extensions/context-pruning`), staged compaction (`agents/compaction.ts`, `agent-session.compact`, the overflow retry loop) and auto-continue loop (`continuation-policy.ts`).
  - **On-prem subagents and dead code:** two local subagent transports (`infra/local-agent-transport.ts`, `transport/local-adapter.ts`), `maxSpawnDepth` read in four places that disagree, and the dead `agents/claude-cli-runner.ts`.
  - **Shared packages:** the latency-guard duplication was resolved 2026-12-17. `packages/model-router` re-exports the ratio from `packages/run-policy` and calls its budget and sampling rules. The router owns the mutable store, role selection and sort key.
  - **Cloud:** a dead `MAX_PLACEHOLDER_FINISH_BLOCKS` copy (resolved 2026-12-17: only the `packages/agent-run` constant remains), the `cloudRunRole` forwarder, a vestigial `'worker'` engine surface, test-only re-exports, two gateway-choice parsers, verify-then-remember written twice (`cloudRunTail.ts`, `agentReplyRun.ts`), a no-op steering dedupe, a silent catch in `cloudLiveOrchestration.ts` (resolved 2026-12-17: every catch returns or reports the error), and stale `runCloudToolLoop` comments (resolved 2026-12-17).
  - **Editor/browser:**
    - The Brain's `windowFit/*` packer duplicates agent-run `policy/compaction/modelHandOff.ts`.
    - Placeholder detectors exist twice, as `packages/brain-embedded/src/placeholderGuard.ts` and `api/.../repos/scanForPlaceholders.ts`, with different patterns. The editor binds no `scanPlaceholders` finish port.
    - Restated-reply detectors exist twice: `restatedReply.ts` and the canvas `echoesEarlierAnswer`.
    - The canvas `requestsCanvasMutation` duplicates agent-stall `classifyRequest`.
    - Child "done requires evidence" exists only in VSIX (`childDoneEvidence.ts`).
    - `hostPickFallback.isFallbackFailure` re-derives the transport failure class.
    - Five Brain forwarder files only re-export shared functions.
  - Fix: delete each copy, port any missing behaviour into the shared owner, and add a `regression:` test per behaviour.
- `AE-G002` **Empty server chats left by the old bind race (chat #165961 follow-up).** Before the chat bind lease, a bind racing the chat's own import left an empty server chat (e.g. 281, tenant 1) beside the real one (282). New ones can no longer be created; the existing orphans remain. Clean up empty, unmapped chats that a later chat with the same client id superseded. *Blocker: operator reviews the tenant-scoped orphan candidate list and explicitly authorizes deletion.*
- `AE-G007` **The PreFetch cache-hit and latency done-checks are unmeasured.** Add the turn-2 cache-hit probe (at least 90%) and the gate latency measurement (at most 30 ms p50 without tier 3, at most 300 ms p95 with it). [make.md › PreFetch](../../docs/specs/make.md#done-checks--remaining-prefetch)
- `AE-G008` **Desktop `bf-index` search is still brute force.** Only the shared comparator was ported. Bring full graph-index parity to `builderforce-inference/crates/bf-index`. [make.md › Knowledge index](../../docs/specs/make.md#open-decision-2-follow-up)
- `AE-G009` **The knowledge index's speed and recall are unproven.** Add a 50k-card benchmark (p50 at most 20 ms, p95 at most 60 ms) and labelled recall@10 fixtures for code and for docs `expand`. [make.md › Knowledge index](../../docs/specs/make.md#done-checks--remaining)
- `AE-G010` **`memory_recall` ignores the knowledge index.** builderforce-memory `memory-mcp` never consults it. Make project- and root-scoped recall query the index with expansion before text recall. [make.md › Knowledge index](../../docs/specs/make.md#consumers--memory-recall)
- `AE-G011` **The graph hand-off to the knowledge worker is unmeasured (PRD 43 Part A).** Measure the structured clone (`compute/client.ts`) and the `useKnowledgeGraph` JSON parse on the harness graph. If either is over 50 ms, send pack bytes instead of objects. [make.md › PRD 43](../../docs/specs/make.md#part-a--still-open)
- `AE-G012` **Knowledge graph opens and act-on-finding are not instrumented (PRD 38 §7).** Emit the open, entry-point and act-on-finding events, so the eight-week kill condition can be read. [make.md › PRD 38](../../docs/specs/make.md#7-measure)
- `AE-G013` **No knowledge data pack for json, yaml and csv (PRD 38, later).** Add it beside `docs.ts` in builderforce-memory `knowledge/packs/`. [make.md › PRD 38](../../docs/specs/make.md#the-data-pack-later)
- `AE-G014` **No automated check for the visualizer's acceptance (PRD 38 Option B+).** Over a reviewed graph, measure the 'No partition' share (at most 5%) and compare the server source count with the local one. [make.md › PRD 38](../../docs/specs/make.md#the-visualizer-option-b-acceptance)
- `AE-G015` **No recorded pass of the `agentic` knowledge review (PRD 38).** Read it from the review telemetry (`reviewTimings.ts` and the output channel). Done when a review of the workspace finishes and the graph opens. [make.md › PRD 38](../../docs/specs/make.md#a-knowledge-review-of-the-agentic-workspace-fails--acceptance)
- `AE-G017` **People scores have no DPIA notice, export or erasure (PRD 41 §D14, WS22).** Add the DPIA notice on enable, the person's own access/export path, and erasure with run-role pseudonymisation. Done when the D14.7 checks pass. [make.md › PRD 41](../../docs/specs/make.md#d14-people-scores-for-managers--d146-data-subject-rights-and-d147-done-checks)
- `AE-G018` **The run delta has no narrative summary (PRD 41 §C13, optional).** Add one model call per `digest`, cached, labelled with the model and post-checked against the delta rows; omit it when there is no route. [make.md › PRD 41](../../docs/specs/make.md#c13-narrative-optional)
- `AE-G019` **No PREFETCH answer action reads L1–L2 facts (PRD 41 §B10).** Register 'where is X defined', 'who calls X' and 'what layer' as deterministic answer actions in `packages/prefetch`. [make.md › PRD 41](../../docs/specs/make.md#b10-who-reads-it)
- `AE-G020` **The determinism oracle runs on one OS only (PRD 41 §B8).** Add a CI job that compares `canonicalDump` across Windows (autocrlf) and Linux over 500 seeded edit sequences. It gates every Part B workstream. [make.md › PRD 41](../../docs/specs/make.md#b8-determinism-rules--rule-6-the-oracle-test)
- `AE-G021` **No incremental tree-sitter parse of open documents (PRD 41 §B3).** Keep trees for open documents and apply `tree.edit()` on each change, so re-extracting a typed-in file costs only the edited region. [make.md › PRD 41](../../docs/specs/make.md#b3-extraction-one-extractor-per-language-tree-sitter-in-node-hosts)
- `AE-G022` **Knowledge change detection has no perf test (PRD 41 §B2).** Assert a warm plan of the `agentic` tree under 3 s and a cold plan in git under 30 s. [make.md › PRD 41](../../docs/specs/make.md#b2-change-detection--targets)
- `AE-G023` **No network-denied map-digest test (PRD 41 §A7).** Add a drawn-model digest test on a linked workspace of about 2,000 files: the offline map equals the online map, is unchanged against an older API, and opens after a review that hits 429 on every sync. [make.md › PRD 41](../../docs/specs/make.md#a7-the-visualizer-draws-from-the-local-projection--acceptance-only)
- `AE-G024` **No golden-path cloud-agent E2E (PRD 09 §5),** so the §3 validation matrix is unproven. Add the scripted `qa-e2e` run (dispatch, clone, file change, steering, finalize or `pr_skipped`, telemetry reconstruction, teardown). Done when `pnpm qa:cloud-agents` passes three times in a row. [make.md › PRD 09](../../docs/specs/make.md#5-golden-path-e2e-the-operators-self-validation-button)
- `AE-G025` **Cloud-run hardening and acceptance (PRD 09).** Open rows cover the dispatch → `CloudRunnerDO` handoff (D2), the agent budget ceiling (B1), mergeability (W6), the repo-size ceiling (W9), branch collisions (W10), and model entitlement (E6). Local verification for W5, W7, W12 and D4 is recorded in [DONE.md](../../DONE.md). [make.md › PRD 09](../../docs/specs/make.md#4-open-gaps)
  - The Brain host forces the finish as a menu with `tools: []` (the progress guard's finish shape is now `packages/brain-embedded/src/runStore/progressFinishFacts.ts`, with run state in `packages/brain-embedded/src/runStore/brainRunContext.ts` and `packages/brain-embedded/src/run/brainProgressPorts.ts`; `progressGuard.ts` no longer exists), while agent-run's A3 lever stays off on the Brain. So `selection.final` and `PolicyContext.finalTurn` are never set there.
  - The model still comes from the run when one is held. Only the role's token cap differs, and the report is still written.
  - Fix: mark the Brain's forced finish turn as `final` so role resolution keeps the prior role, the way `packages/agent-run/src/policy/model/index.ts` already does for the cloud. This makes both hosts behave the same.

- `AE-G027` **VS Code runs pay a full prompt per tool call ([PRD 45](../../docs/specs/make.md) §4.7 loop economics).** The deterministic gates shipped 2026-11-10 (see DONE.md), and the §4.7 loop-economics items are now shipped too — outline-first reads (lever c10), edit-file batching, the readiness steer, batching nudge, folded stale reads, the host progress line, the tools-advertised counter, and the ticket re-title pass are all wired and tested (B1–B9). Chat #216's 2.08M prompt tokens motivated them; what remains is only the measurement: G4 (halve prompt tokens per unit of work) has no post-gate outcome scoring — a replay re-derives the pre-gate baseline only, so the §8 targets need a fresh run of the same task (PRD §W9, tracked open there).
- `AE-G028` **A2A extension (`agent-runtime/extensions/a2a`) — concrete defects fixed; direction still open.** The shippability blockers are now closed: `inbound.ts` passes `runEmbeddedAgent`'s required `runId`/`timeoutMs`, the wire format is the shared A2A transport (`packages/agent-tools/src/a2a/server.ts`), `spawn("claude")` resolves on Windows (locates `claude.cmd` explicitly and spawns it shell-free with cmd-verbatim quoting), the dead `spawnSync` import and the phantom stdio bridge are gone, and `inbound.test.ts` covers the handler. What remains is a product decision, not a defect: the current wire contract is the simple `message.parts[]` envelope, not full A2A **JSON-RPC + Agent Card**, and the Claude Code spawn passes no **permission mode**. A security finding is tracked out of source control in SECURITY-FINDINGS.local.md. *Blocker: operator decision — rebuild on real A2A (JSON-RPC + Agent Card, Agent SDK for Claude Code, MCP for the inbound direction) or keep the current lightweight bridge.*

- `AE-G029` **No source of recorded runtime values for the knowledge view (PRD 38).** Several features are wired and tested but have nothing to show yet: [make.md › PRD 38 Predicted measures](../../docs/specs/make.md#predicted-measures-deterministic-ml-over-the-graph)
  - The Simulate drawer's recorded and editable values, which use the optional `recordedValues` source port.
  - Path-hop payload sizes ("PUT 1.4 MB"), which need a `payloadBytes` file badge.
  - The Sync drawer's "Traces" row.

  Each one stays honestly empty and never shows a guess. Hop labels show the route only. Static extraction (`codeFileBadges`) cannot see these values. A runtime recorder now exists (DONE.md, "run delta" recorder entries of 2026-11-10), so what fixing it still needs is:
  - a traces source that serves its output to `recordedValues`;
  - a `payloadBytes` badge.

  *Blocker: the recorder's output is not yet wired to a traces source for the knowledge view.*
- `AE-G030` **Predicted measures over the knowledge graph: the P1/P4/P7 view work is committed; P2 is blocked.** The memory maths, git history and cache keys are done (DONE.md, 2026-11-10). The view work (P1 placement fixes, P4 partner surfaces, Hidden coupling, P7 Simulate) landed in `7674bbd64` (2026-11-10, "Improvements") with the perf baseline redone in `0196e5683`; `EXTRACTOR_VERSION` 7 shipped in memory v2026.10.81/82 and consumers are on ^2026.10.82. Still open ([PRD 38 › Predicted measures](../../docs/specs/make.md#prd-38--the-knowledge-graph-any-directory-code-and-docs-first)):
  - **`7674bbd64` has no recorded review.** Run one Opus review over the knowledge-graph-view part of that commit.
  - ~~`FixStepRequest.partnerTests` is read by no host.~~ Fixed: `knowledgeFixSession.ts:192` reads it for the tests check (2026-12-02 review).
  - **The builderforce-memory CHANGELOG still lists `EXTRACTOR_VERSION` 7 under "Unreleased".** Move it under v2026.10.81.
  - **P7 has no trace rows.** `transitionTableOf(graph, model, sequences?)` accepts run traces, but no caller passes any, so every hop reads from reference weights. *Blocker: there is no station-level source of recorded run traces. `RecordedRun` is fetched for one path, along that path, so feeding it in would turn each hop into an invented 1-of-1 trace.*
  - **P4 acceptance (recall@8 ≥ 0.5) has not been measured.** Run memory's `coChangeRecallAtK` on the `agentic` repo history.
  - ~~`runDeltaPorts.churnAt` drops history warnings.~~ Fixed: `churnAt` takes `onWarn` and passes it to `gitHistoryPort` (`clients/vscode/src/runDelta/runDeltaPorts.ts:39,46`; 2026-12-02 review).
  - **P2 is blocked.** *Blocker: PRD 41 Part D has produced no `risk`, `ownerEntropy` or `busFactor` result yet.*
  - **The shared maths stays in the builderforce-memory `stats` module** (D13).
- `AE-G031` **Large local-first store: open and drain times not yet confirmed on an idle machine (2026-11-10).**
  - **What shipped (ad02c2efe):** receipt pruning. The compacted base went from 221.8 MB to 199.8 MB.
  - **What is unconfirmed:**
    - The re-measure ran with the CPU at 100% from parallel agents.
    - Reopen took 11.7–16.2 s, against 8.3–9.4 s before.
    - The drain took 1,665 s, against 232 s before.
    - Bind, which this change did not touch, also slowed by 4–6×, so this is probably machine load. A regression from pruning inside drain-triggered compactions is not ruled out.
  - **Blocker:** an idle machine to re-run `scratchpad/drain-probe` on the 263 MB store copy.
  - **Fix:** if the drain is still slow when idle, prune only at heartbeat compactions, not at drain-triggered ones.
  - The open-time part (the VSIX's ~35 s load) is resolved: partitioned chat history, see DONE.md 2026-11-27.
- `AE-G032` **Knowledge view: one stage, cameras are placements, semantic zoom ([PRD 43](../../docs/specs/make.md) B1a, operator 2026-11-10).** Today every camera re-renders the same data on its own stack: SVG transit/tower/mind map, canvas Graph2D and R3F 3D. The result is flicker, inconsistent shapes, slow switches and no zoom path from system to code.
  - **Done and committed:** P0b, P0c, P1a, the P1 stage, the P2–P5 placements and the 4+1 Physical view (see DONE.md 2026-11-10).
  - **Every camera except List runs on the stage and the `kg.stage` flag is gone** (verified 2026-11-17). Left (PRD 43 B8): delete `Graph2D`, `MindMap`/`MindBranches`, the TransitMap SVG and transit marks, `useCardAnchor`, `usePanZoom`, `useSvgScale` and the `PathStrip` SVG sequence, migrating their tests per B8; `compileAsync` and the three.js prefetch; the `labelPlacement` grid; worker task priority; `failIfMajorPerformanceCaveat` plus a telemetry event; the Playwright perf done-checks. Full list: [make.md › PRD 43](../../docs/specs/make.md#prd-43--one-3d-stage-for-every-knowledge-camera).
  - **Re-extraction after a config change — unblocked, not started.** Memory 2026.10.72 carries the caller `extractorKey` (commit 45db29c). Wire `moduleAliasesDigest()` (`packages/agent-tools/src/knowledge/moduleAliases.ts`) as the key on every run, including Continue (empty string = no key). The extract pool must echo the key it extracted under through `extractJob(job, packs, workerKey)` (`clients/vscode/src/knowledge/review/extractJobHandler.ts`); a mismatch is rejected and the file stays owed. Bump consumers to ^2026.10.72 and refresh every lockfile.
  - **Floorplan-inspired visualizer features — not started (reviewed 2026-11-24).** P1: request ↔ endpoint edges across repos (FP1), start from a screen (FP2), ask answers as a numbered mini-map walkthrough (FP3). P2: AI-app health rules (FP4), per-node "why" in recent work (FP5), plain names with a developer toggle (FP6). P3: tour, single-file export, PRD blueprint, context menu (FP7–FP10). [make.md › Floorplan review](../../docs/specs/make.md#design--floorplan-review-features-for-the-visualizer)
  - **Descriptor redaction (decision).** Deploy-descriptor section text uses an allow-list blank-out, not `@builderforce/secret-redaction`. Layer the package's patterns on top once agent-tools resolves it as a source package.
  - **Ship.** After the above: rebuild the brain-embedded dist, package VSIX 2026.10.155 (bumped in `clients/vscode/package.json`, never packaged), install it by absolute path, and verify with `--list-extensions`.
- `AE-G033` **Run delta: follow-ups from the 2026-11-10 pass ([PRD 41](../../docs/specs/make.md) §7, WS7).** The VS Code run delta, the §12.5 hold/release and C9 shipped (see DONE.md, 2026-11-10). Open:
  - **The server does not normalise repository identity on write.** The client strips credentials and hashes local paths before sync (590728fb1), but an older VSIX still sends raw remotes. Fix: move `clients/vscode/src/repoIdentity.ts` into one shared source-only package, and normalise `repository`, lifecycle `root` and `repos[]` in the API sync-apply path for the run-delta, change-set and lifecycle kinds. The user decided on 2026-11-10 that this covers the write path only, with no rewrite of stored rows.
  - **The VSIX with the run delta is not packaged or installed yet.**
    - Bump clients/vscode, package it and install it by absolute path.
    - Check that `out/runDeltaWorker.js` is inside the .vsix.
    - Release note migration `1341_release_note_run_delta_card.sql` names version 2026.10.144; make it match the packaged version.
    - The blog post `know-what-an-agent-run-did` has no OG image.
  - **Verification gaps.**
    - 209c2b835 and f5a82a41f were never typechecked in a clean export of the committed tree; the local tree is missing `packages/brain-embedded/dist/*.d.ts`.
    - `knowledge-graph-view` `RunDeltaCardStates.test.tsx` did not run (jsdom not found).
    - `runDelta.test.ts` is `skipIf(!node:sqlite)`, so confirm CI runs it (`NODE_OPTIONS=--experimental-sqlite`).
  - **Release authority treats every board as managed.** The device has no lifecycle-managed flag, so `runDelta/releaseAuthority.ts` asks for approver authority on any board. Fix: sync the board's managed flag to the device and use it.
  - **Nothing lists local audit runs.** `listLocalAuditRuns` has no consumers, so a held audit shows only through the `auditExecution` warning. Fix: wire an audit-runs view, or delete the function if nothing should list them.
  - **Binary sniffing still disagrees in four places.** `changedExcerpt.ts`, `contextPack/buildContextPack.ts` and two agent-runtime files scan the whole buffer with `includes(0)`, and `webview/src/chat/attachmentUpload.ts` sniffs 8,000 bytes. Moving them to memory's `isBinaryBytes` changes their behaviour, so decide per caller.
- `AE-G034` **Run delta: the rest of PRD 41 ([PRD 41](../../docs/specs/make.md) §7); paused 2026-11-10 by the operator, mid-pass.**
  - **Shipped:** WS3, WS15, the memory 2026.10.77–.80 primitives and the pin bump; see DONE.md 2026-11-10.
  - **Everything below went to main in the operator's sweep commit 7674bbd64 ("Improvements", 2026-11-10).** It skipped the planned review gate and the full typecheck of the staged set, so main carries the WS4, WS8, WS9 and L3 code exactly as each agent was stopped. The next step is a Haiku typecheck and targeted tests over the run-delta family on main, then the review rounds below. The code spans:
    - `packages/run-delta`, `packages/agent-tools/src/{delta,knowledge/facts}`;
    - `clients/vscode/src/{runDelta,knowledge}`, `packages/knowledge-graph-view/src/delta`, `frontend/src/components/runDelta`;
    - `api/src/{application,domain}/runDelta`, migrations 1342/1344/1345 and transactional 0032/0033.
  - **Built, reviewed and on main:** WS10, WS11, WS12, WS16, WS19 and WS20; see DONE.md 2026-11-10. Open: the main typecheck below.
  - **WS4 (FileFacts v3, `FactIndex`, SQLite fact store):** three review rounds are closed. The agent was stopped while re-deciding restored mount candidates after `FactIndex.restore()` (`factIndex.restoreCandidates.test.ts`). Still to do:
    - finish that fix;
    - run `factFindings.test.ts` and the vscode tsc against memory .80;
    - an Opus re-review (storage).
  - **WS8 (security dimension):** the agent was stopped mid-round. Still open:
    - FileFacts route integration: `routeDelta.ts`, `entryAdded.ts` and `methodWidened.ts` move onto `entryPointsOf`; `guardsInferred` becomes heuristic confidence; guard rules use the change's confidence (in progress).
    - 3 taint fixes, 5 config false positives, 7 cleanups, `tagStride`, the `unsafeRegex` adjacent-quantifier case and the CORS test.
    - An Opus re-review.
  - **WS9 (perf, -ilities, quality; the C8.3 out-of-scope change):** the agent was stopped mid fix-round. Still open:
    - `namedPaths.ts` token caps (200 chars, 4 stars) and a pure `planSection(text)` (in progress);
    - H1, M2/M4, the M3 label, extracting `plannedPathsOfRun`, and the LOW findings;
    - a re-review.
  - **L3 analyzer tier (`l3Cache.ts`, `sarifTools.ts`, `l3Recovery.ts`, `l3Binding.ts`, `PendingAnalyzers.tsx`):** the agent was stopped at the start of targeted verification for round 3. Still open:
    - scope jscpd to the packages that hold changed files, and measure it;
    - a tree-hash equality test;
    - the `interrupted` label;
    - check the CodeQL flags against the docs;
    - a re-review.
  - **L3 revision contract (agreed with agentic-2c, 2026-11-10):** a superseding revision keeps the same `runId` and `at`, and never sets `blocked`, because hold state comes only from `runHoldState.ts`. L3 codes can block only when they land inside the L3 hold extension, before the verdict. Later findings are advisory.
  - **After WS4, WS8, WS9 and L3 pass review:**
    - run a full typecheck of main's run-delta family;
    - split `packages/run-delta/src/contract.ts` (~490 lines);
    - apply the RunDeltaPanel `PANEL_WIDTH` one-liner (agentic-2c pushed 209c2b835 and 590728fb1, so this is unblocked);
    - ship: a `release_notes` row (`new`), the Idea-to-Real post (Measure act), and DONE.md moves.
  - **Not started:** WS5 consolidation (`kind: 'consolidation'` has no producer; `scan.json` and `versionToken` still live in `codebaseScan.ts`).
  - **Built but unwired (wire or retire):** `persistCloudRunDelta.ts` has no caller (cloud/on-prem delta, C14); the WS17 calibration, SPC and reliability-growth models and the rule-precision demotion have no consumer; no host produces the WS21 similar-runs prediction. WS13 has the packaged egress test but no CI job runs it (A6). WS22 audits score views in `admin_audit_log`, not the planned `person_score_views` table.
  - **WS18 (run risk model):** *Blocker: needs at least 500 final WS16 labels, which accrue as runs finish.*
- `AE-G035` **Cloud run isolation (G1, [make.md › PRD 09](../../docs/specs/make.md#prd-09--cloud-agent-validation--hardening)): the egress allowlist is built but off.** (G2 secret containment is done — DONE.md, 2026-11-17.)
  - G1 egress: the outbound allowlist and its lifecycle shipped (`sandboxEgressLifecycle.ts`, b55198fc0 / adc99aa42 / e867b3bd1) behind `SANDBOX_EGRESS_ENFORCE`, which stays off. *Blocker: a live probe in a deployed container (raw TCP/DNS blocked, HTTPS through the proxy to an allowed registry, interception installed before start, `ctx.exports.ContainerProxy` resolves) before the flag is turned on.*
- `AE-G036` **Cloud dispatch admission: review fixes in progress (2026-11-08).** Admission and the early draft PR are on main (3a2c752db). An Opus review found the deferred-dispatch sweep reads the wrong database (parked dispatches are never retried), the audit table cannot serve as a queue, and the orphan-draft sweep judges the wrong run and can close a draft a new run just adopted. The rework has landed in the tree (the `deferred_dispatches` table in `schema/agents.ts`, `deferredDispatchSweep.ts`, `openOrAdoptRunPr.ts`). Remaining: confirm the orphan-draft sweep retires by compare-and-set on `platform_draft_execution_id`, then review and push.
- `AE-G037` **A failed run's branch residue is never swept,** and cancelled-run teardown can delete a live parent's or earlier run's work, because `runCommitMarker` is per task. Needs per-execution attribution. *Blocker: operator decision on deleting run branches.*
- `AE-G038` **VS Code chat history doesn't follow the person.** `isOwnRecord` filters other devices' records and `openableLocalChat` doesn't pull the transcript. Fix: re-key on arrival, hydrate from `GET /api/brain/chats/:id/messages`. *Blocker: operator decision; changes what "local first" promises.* [make.md › Design Gaps and required changes](../../docs/specs/make.md#gaps-and-required-changes--still-open)
- `AE-G039` **Autonomous trigger errors.** 282 `auto_run_error` in 30 days to 2026-10-25 (`autoRunSkipLedger.ts`). Group by reason, fix the top causes. Classification shipped: each row carries `errorClass` and the grouping read is `triggers.byErrorClass` on `/api/insights/autonomy`. Fixing the top causes needs production data.
- `AE-G041` **IDE agent calls tools one at a time** (chat #115: 63 turns, 82 calls). *Blocker: an A/B over real runs.* [make.md › PRD 45 §8](../../docs/specs/make.md#8-success-measures-open-targets)
- `AE-G042` **Multi-repo sandbox.** Per-task repo sets route and open PRs, but `sandboxOpenSpec.ts:28` clones one repo.
- `AE-G043` **Architect runs:** `AnalysisRunnerDO` has no per-tool timeline or steering; no commit-webhook re-analysis.
- `DEFER-G018` **The pipeline bench cannot run `spawn-child` on the cloud surface (2026-12-16).** A cloud sub-agent is its own durable execution started on the `CLOUD_RUNNER` Durable Object; the bench ticks one execution in-process, so the cloud run never offers a spawn tool and `suite/spawn-child.json` lists only vscode and on-prem. Fixing it unblocks cloud child-lane timings in the baseline. *Blocker: a bench runner that ticks child executions through the real CLOUD_RUNNER tick path (not a copy of it).*
- `DEFER-G020` **Three string-returning `truncateText` copies in the agent runtime (2026-12-16).** `agent-runtime/src/agents/tools/cron-tool.ts:66` (reminder context lines, `...` suffix), `agent-runtime/src/cron/service/normalize.ts:24` (derived cron job names, `…` suffix) and `agent-runtime/src/security/channel-metadata.ts:10` (untrusted channel metadata, `...` suffix, plain slice) each cut to a cap and append an ellipsis inside it. Their contract differs from the shared head cut `agent-runtime/src/shared/truncate-text.ts`, which returns `{ text, truncated, total }`, appends nothing, does not trim, and slices without keeping UTF-16 surrogate pairs whole (the first two use `truncateUtf16Safe`). A thin adapter over the shared cut cannot reproduce their output byte for byte, and all three feed text the model reads: the cron tool's reminder context, the job names the cron tool lists, and the untrusted metadata block added to channel prompts. Fixing it gives the runtime one ellipsis-truncation helper over the shared cut and removes the three copies. Migrate them as one measured bench fix after Phase 0. *Blocker: the pipeline-bench Phase 0 rule that no change alters pipeline behaviour before the baseline lands ([pipeline-bench.md › Phase 0](../../docs/specs/pipeline-bench.md#phase-0-telemetry--baseline)).*
- `DEFER-G021` **The VSIX native tool runner refuses a governance-gated call in its own shape (2026-12-16).** `clients/vscode/src/native/nativeRunTool.ts:186-189` answers a policy block with `{ ok: false, error: "Blocked by a governance gate: …" }` and no `gate` field, while the kernel's `gateCall` (`packages/agent-run/src/policy/tools/gates.ts`) answers `{ ok: false, gate, error }`. The bench reads a call as blocked from its own result (`isBlockedResult`, `packages/pipeline-bench/src/driverKitResults.ts`), so a native governance refusal is recorded as an ordinary failed call; `driverKitResults.success.test.ts` pins that today. The kit is deliberately not taught the VSIX string, which would hide the divergence. Fixing it (the native runner answers with the kernel's refusal shape, or goes through `gateCall`) gives every surface the same blocked fingerprint for the same gated call, and the pinned test flips on purpose. Scheduled in the pipeline-bench fix plan under the governance/gates divergence. *Blocker: the pipeline-bench Phase 0 rule that no change alters pipeline behaviour before the baseline lands ([pipeline-bench.md › Phase 0](../../docs/specs/pipeline-bench.md#phase-0-telemetry--baseline)).*
- `DEFER-G025` **The gateway `/llm` base is built by hand in six places (found 2026-12-16 while fixing the bench's 404).** `packages/pipeline-bench/src/realModel.ts`, `clients/vscode/src/gateway/gateway.ts`, `packages/brain-embedded/src/streamChatCompletion.ts`, `agent-runtime/src/infra/builderforce-relay.ts:502`, `agent-runtime/src/agents/models-config.providers.ts:659` and `agent-runtime/src/cli/usage-cli.ts:43` each append `/llm` to a gateway root, and the bench's copy was missing it, which made every record run 404. Fix: one exported `gatewayLlmBase(root)` in `@builderforce/device-auth` next to `EDITOR_GATEWAY_BASE`, every site migrated. Fixing it means no surface can build a different gateway route than the others. *Blocker: pipeline-bench Phase 0 — the migration touches the VSIX and runtime model paths, which stay unchanged until the baseline lands.*
- `DEFER-G027` **Two time-budget helpers (found 2026-12-16 in the G023 review).** `packages/agent-tools/src/knowledge/timeBudgetedYield.ts` `createTimeBudget` (`due()`/`pause()`, injectable clock and yield) has the same shape as memory's `cooperativeBudget()`/`CooperativeBudget`; the duplicate check does not flag it because memory exports only the type. Fix: memory exports `cooperativeBudget` with the injectable `now`/`yieldNow` options, agent-tools re-exports it, and its own copy is deleted. Fixing it leaves one cooperative budget for every host loop. *The repo now pins `^2026.10.105`, which still exports only the type. Remaining: a later memory release exports `cooperativeBudget` with injectable `now`/`yieldNow`, then agent-tools re-exports it and deletes `createTimeBudget`.*
- `DEFER-G031` **An API key whose creator is not a live member of its tenant keeps a cached superadmin exemption (found 2026-12-17 in the G030 review).** `api/src/application/llm/gatewayAccess.ts` (~141) gives a `bfk_*` key with no live creator membership `limitsExempt = keyIsSuperadmin`, a flag cached on the key that can be stale for up to a year (a demoted superadmin's key stays exempt). Such keys come mainly from the superadmin mint-on-behalf flow (`/api/admin/tenants/:tenantId/api-keys`). Since G030 an exempt caller also gets the funded model pool, so the stale flag now reaches premium models at platform cost. Fix: a creator-less key is not exempt by plan exemption (it stays unmetered only via a tenant `-1` override), with a regression test. *Blocker: operator decision — that change meters existing partner keys minted on behalf of tenants; confirm no live integration relies on them being exempt (count active keys whose superadmin creator has no membership in the key's tenant).*
- `DEFER-G028` **`openFactStoreNode` has no production caller (found 2026-12-16 in the G023 review).** `clients/vscode/src/knowledge/factStoreNode.ts` `openFactStoreNode` (the Node adapter binding memory's `FactStorePort` to a per-root `index.sqlite`) is imported only by its own test, `factStoreNode.test.ts`; the extension's knowledge store is `nodeKnowledgeStore` (`packages/agent-tools/src/node-knowledge-store.ts`). It still prepares a fresh statement per call, the G023 cost the agent-tools row modules no longer pay (`node-knowledge/statementCache.ts`); that change was taken back out of it, because a dead module should not grow an export for itself. Fix: a wire-or-retire decision. Wire it (a host path opens it, and it moves onto `cachedStatement`) or retire it (the module and its test are deleted after checking that nothing loads it by name). Either way, no unwired fact-store adapter stays beside the live one. *Blocker: the wire-or-retire decision.*

### Local-first `[agents]` `[platform]`

- `WC-G001` Merged into AE-G007.
- `WC-G002` **The API chatter inventory and per-surface request budget are not built** (delivery step 6 of the local-first review): no inventory of what each surface calls on open, no budget enforced. [make.md › Web, Rovr, and VSIX local-first review](../../docs/specs/make.md#design--web-rovr-and-vsix-local-first-architecture-and-batch-sync-review).
- `WC-G003` **The platform transport policy is not re-verified for the webview realm and sockets (G02).** Confirm that the shared policy covers the webview realm, WebSockets, `vscode` request APIs and child-process network, or log each gap. [make.md › Local-first review](../../docs/specs/make.md#gaps-and-required-changes--still-open)
- `WC-G004` **Offline memory, in builderforce-memory.** Open: M07 cache persistence, M08 asset resolver, M10 router, M11 mutation guard. Partial: M03–M05, M09. `clients/vscode/src/memory/cognition.ts` is still server-bound. Done when the review's acceptance 5–7 pass. [make.md › Design Shared offline memory scope](../../docs/specs/make.md#shared-offline-memory-scope--still-open)
Source: [offline-first review](../../docs/specs/make.md#design--web-rovr-and-vsix-local-first-architecture-and-batch-sync-review).

- `WC-G007` **Studio offline release verification.** Chromium passed the cold device-shell load, Canvas-lens reload and HTTP 503 fallback using the actual service worker in a local fixture. Playwright lists the ten deployed scenarios, including in-context model preparation. Full closure needs a deployment of this revision to the QA workspace, a WebGPU-capable browser run with `BF_E2E_PREPARED_MODEL=1`, and an isolated environment for live database-outage testing. [Make › Studio local-first](../../docs/specs/make.md#design--studio-local-first)
- `WC-G011` **G27: no offline agent run in the packaged suites.** The packaged VSIX, Rovr and Web denial suites now run in `release.yml`. What remains is an offline **agent run** on a local model (a fake OpenAI-compatible server on loopback inside the namespace) asserting run completion and a run delta. Unblocks claiming offline agent behaviour. [make.md › Design 3. G27](../../docs/specs/make.md#3-g27-one-scenario-three-packaged-drivers-the-network-denied-at-the-os)
- `WC-G013` **The methodology's Read and Prove acts have no offline path (review 2026-11-25).** Read is `POST /api/challenges`, and its only caller is `frontend/src/lib/builderforceApi.ts`. No local-first or VSIX path exists for reading a brief into a specification or for ranking the eight `PROOF_FORMS` (`frontend/src/lib/methodology.ts`), so with no BuilderForce API connection the Idea→Make crossing stops at the first step. Fix: run Read/Prove as a local use case over the proof-form registry (data plus a build function per target), with a local model when the request needs generation, and keep the server path behind sync. This unblocks an offline Idea→Real journey on the canvas.
- `WC-G012` **Legacy-migrated root: the first host to pack it can drop another host's sources.** On a root with a generation but no leaves yet, api `planSources`/`reconcileLegacyRows` (knowledge pack apply) treat every legacy source the first pack does not name as removed — the same "less-complete host deletes" pattern the client reconcile no longer has. Fix: on that one-time migration, keep unnamed legacy sources (tombstone only explicit `pack.deletes`). Fixing it makes the leaf migration safe when the less-complete machine syncs first.

### Autonomous delivery `[delivery]`

- `AE-G044` **`SwimlaneCoordinator` / `ticket_runs` is still a second engine (PRD 37 Phase 5).** Converge the task-status flow onto the manifest as the single source of truth. [make.md › PRD 37](../../docs/specs/make.md#13-phase-5--convergence)
- `AE-G046` **No cross-incident accountability read model (PRD 37 §5.10).** Per-ticket gaps and incident links exist. Aggregate them by stage over the quality/DORA lenses, and feed durable findings into Evermind lessons. [make.md › PRD 37](../../docs/specs/make.md#510-incident-management-linkage--process-improvement-loop)
- `AE-G048` **PRD 23: a PRD- or docs-only run still opens a PR, and shared-infrastructure and credential failures are journal entries, not incidents (found by the 2026-11-17 PRD verification).** The circuit breaker does not show `blocked_reason` / `next_retry_at`. [make.md › PRD 23](../../docs/specs/make.md#prd-23--manager-pr-review-acceptance-evidence-and-ticket-recovery).
Last measured 2026-07-26: 6 of 767 tickets fully autonomous; 69% of 6,195 runs failed. The manager's census tracks this.

- `AE-G049` **PRD 23 dispositions and canary are built but not live** ([PRD 23](../../docs/specs/make.md)). Turn on the Manager canary for a project and apply a reviewed disposition batch; done when the census shows the backlog shrinking. *Blocker: operator decision to go live (the operator chose build + dry-run for this pass).*

### Ceremonies and meetings `[delivery]`

- `MAINT-G001` **Ceremony presence** is set at connect, not re-verified per frame.
- `MAINT-G002` **Retros:** no theme clusters, sentiment trend or action carry-forward.
- `MAINT-G003` **Mesh WebRTC caps at ~4–5 cameras.** *Blocker: a Cloudflare Calls app.*
- `MAINT-G004` **TURN not provisioned** (~10–15% of symmetric-NAT pairs fail). *Blocker: `CLOUDFLARE_TURN_KEY_ID` / `CLOUDFLARE_TURN_API_TOKEN`.*
- `MAINT-G005` **Meeting agent voice is browser `speechSynthesis`.** *Blocker: product decision.*

### Canvas runtimes and studio `[canvas]`

- `DEFER-G001` **Export and publish parity (PRD 18 §8.9).** Still missing: output-profile gating, the audio and animation profiles, publish history and republish, the destination adapters, the brand watermark, and export cancellation. [make.md › PRD 18](../../docs/specs/make.md#89-export-publish-and-lifecycle-parity)
- `DEFER-G002` **Only 27 of 90 Hired template-catalog entries are ported (PRD 18 §8.8).** Register every family in the canonical template service. Each entry needs localized copy, a thumbnail, filters, a preview, an editable seed, tests and its export. [make.md › PRD 18](../../docs/specs/make.md#88-full-hired-template-catalog-inventory)
- `DEFER-G003` **Runtime-by-runtime parity (PRD 18 §8.7).** Still open: video overlays, multicam and H.264; image brushes and layers; game authoring; the animation, comic and CAD tail rows. [make.md › PRD 18](../../docs/specs/make.md#87-runtime-by-runtime-parity-re-verified-2026-11-17)
- `DEFER-G004` **Recording, media and AI action parity (PRD 18 §8.6).** About 24 rows are MISSING (stock-media picker, music, ducking, dubbing, video forms, brand kits and more) and 10 are PARTIAL. [make.md › PRD 18](../../docs/specs/make.md#86-recording-media-ai-engagement-and-advisory-actions)
- `DEFER-G005` **Studio landing and template chrome parity (PRD 18 §8.4).** 4 rows are MISSING (deep-links, template preview, template apply, published-destination list) and 9 are PARTIAL. [make.md › PRD 18](../../docs/specs/make.md#84-studio-landing-template-discovery-and-project-chrome)
- `DEFER-G006` **No shared Canvas runtime shell (PRD 18 T4, §8.5, gate 4).** Build editor tabs, layers, positioned widgets, the properties inspector and a capability-driven save menu. Then add image layers/PSD and the game authoring stage. [make.md › PRD 18](../../docs/specs/make.md#t4--canvas-runtimes)
- `DEFER-G007` **The creative capability contract disagrees with the exporters (PRD 18 §1.3).** Re-derive the `creativeCapabilities.ts` rows for cad, comic, animation, image and model3d from the frontend exporters, and add a test that keeps them in step. This unblocks X-002. [make.md › PRD 18](../../docs/specs/make.md#13-canvas-fill-the-declared-kinds)
- `DEFER-G008` **Video engine models:** no learned interpolation, ControlNet or inpainting. The WebM fallback and GPU `advanceState` shipped. *Blocker: trained weights.*
- `DEFER-G009` **3 WebDiT models `available: false`** (wan2.5, mochi-1, ltx2-distilled). *Blocker: ONNX exports on R2.*
- `DEFER-G010` **One build-file write took 35.7s vs 38ms median.** `client.build_file_write` spans now ship. *Blocker: a telemetry sample from a real build turn with preview running.*
- `DEFER-G011` **Canvas runtimes verification gaps (2026-11-08).**
  - The 2026-11-08 canvas runtimes pass wasn't fully verified. The full API test list was never run.
  - `frontend/src/lib/markdownPipeline.test.tsx` hung during load. The `React.lazy` fix in `DocumentMarkdown.tsx` is unconfirmed.
  - `voiceEmbeddingStore.test.ts` has a `vi.hoisted` fix that hasn't been rerun.
  - The VS Code webview build and VSIX package are blocked by another session's `packages/brain-ui` `ChatTicketsPanel.tsx` type errors, and by the missing `AnalyzerProgress` export from builderforce-memory.
  - The release notes and marketing for the six editors, the drawing block, Room voice and video, and the voice marketplace and provenance are not written yet.
- `DEFER-G012` **Canvas/Studio crash ~5 min in: `ChunkLoadError (timeout)` (found 2026-12-06).**
  - Chunks answered in <0.3s from production, but the browser waited webpack's full 120s. The stall is client-side. The suspect is unbounded Cache Storage ops in `public/sw.js`, which also hung `recoverFromChunkError`'s purge, so the page never reloaded.
  - Mitigated in the 2026-12-06 pass: bounded cache lookups in `sw.js`, `Response.error()` on a miss, recovery that always reloads, and `app/global-error.tsx`.
  - Still open:
    - Confirm what stalls Cache Storage. *Blocker: a browser trace of a live occurrence (Network panel "(ServiceWorker)" pending + `chrome://serviceworker-internals`).*
    - A missing `/_next/static/*` file returns **200 text/plain "Not Found"** instead of 404, from the next-on-pages asset fall-through, not our code. `sw.js` no longer caches it. *Blocker: there is no seam in our code: it needs a `not_found_handling` / next-on-pages change.*
- `DEFER-G015` **Canvas "improve the UI" turn left a broken, unstyled preview (found 2026-12-08, studio session `57b74926`).** On `nvidia/nemotron-3.5-super-vl:free`, after two truncated writes and one write of 5 files, `canvas_run_build_command` exited 1 four times; the run was stopped, and the preview served the app as unstyled HTML while "Block preview on failed checks" was on. The rest of the run is being fixed in the 2026-12-08 canvas-parity pass: the activity row stuck on "Starting…", raw-JSON error rows for recovered truncations, and reasoning that spends the output ceiling. **The capture now exists (2026-12-08):** a failed `canvas_run_build_command` records its command, exit code, output tail (200 lines / 16 KB) and the Problems rows (`canvasBuildEvidence.ts`, last 5 per workspace), and every preview-gate decision (allowed/blocked, reason, checks seen, build failures seen) is recorded in `useWorkspaceRun`; both land in a "Build failures & preview gate" section of the Canvas "Copy diagnostics" report. **The gate bug is fixed (2026-12-08):** "Block preview on failed checks" now also blocks on a failed agent build (`canvas_run_build_command` exiting non-zero) recorded after the last success of the same command, through the one pure `evaluatePreviewGate` (via `usePreviewGate`, for both Run and agent launch) (`lib/previewGate.ts`) that the run gate, the agent launch gate and the recorded decision all use; a later exit-0 run of that command, or a clean check run, clears it. The failed build's output (the shell's combined `stdout`, tail-bounded at 16 KB at the source) reaches the evidence store. Still open: only why that specific build failed. *Blocker: a fresh reproduction; the next failing run's copied diagnostics carry the output.*
- `DEFER-G017` **`sessionScheduleRoutes.ts` `sessionFor` (:73-79) still hand-rolls the session access gate** (`resolveSessionAccess` + a manual `SESSION_ROLE_RANK` compare, `isLocalId` instead of the UUID check). The frontier, timeline-batch and creation-session routes now share `requireRouteSession` (`api/src/presentation/routes/sessionRouteAccess.ts`, 2026-12-16). Moving it changes its local-id behaviour and breaks `sessionScheduleRoutes.approval.test.ts`, which mocks the module-internal `resolveSessionAccess`. *Blocker: that HEAD test must be rewritten to mock `requireSessionRole` (needs a planning-model approval entry) before the gate can move.*

### Mobile `[canvas]`

- `DEFER-G013` **Device simulator is in-browser.** The native path (Metro/Expo) waits on live preview; no Expo build service. [make.md › PRD 31 §4](../../docs/specs/make.md#4-w7-marketplace-repo-connected-own-auth-mobile)
- `DEFER-G014` **Native apps:** no Evermind recall or agent invite in phone chat; no Approvals screen.

### Previews, repos and hosting `[canvas]` `[integrations]`

- `HOST-G001` **The browser run tier is incomplete (PRD 31 W9).** No detector writes `kind: 'python'` or `'php'`. The phase 5, FastAPI and Slim exit tests are not recorded. .NET (6c) and Rust (6d) are unreleased, and no `kind: 'training'` service runs Python. *Blocker: D7, free-plan gating, for phase 5.* [make.md › PRD 31 W9](../../docs/specs/make.md#4-w9-browser-run-tier-full-stack-apps-on-our-webcontainers-runtime)
- `HOST-G002` **Browser-run apps need the mandatory Security Shield.** Build PRD 31 W10: runtime-minted identity, origin separation, ingress and service-graph decisions at the page-side chokepoints, an authenticated database gateway, egress CSP, quotas and VFS scoping, with incidents flowing into `security_incidents` and the SIEM export. Done when every gap fixture (inventory tracked out of source control in `SECURITY-FINDINGS.local.md`) is green across Node, Python and PHP. [make.md › PRD 31 W10](../../docs/specs/make.md#4-w10-security-shield-mandatory-protection-for-every-browser-run-app).
  - Phases 1–4 are shipped (see DONE.md, 2026-11-18). Still open:
    - **Contract push:** drop `uq_security_incidents_finding_ref` and fold it into the ledger. *Blocker: migration 1354 must be deployed first.*
    - **ApplicationSpec has no `name`:** the origin key hashes the service ids and roots instead. Two apps in one project with identical services would share an origin. Add `name` to core `ApplicationSpec` and key on it.
    - **Container-ingress answers on the shared preview host** carry only `nosniff` and `Origin-Agent-Cluster`, not the document CSP. Move container ingress off the runtime host so the full CSP can apply.
    - **Phases 5, 6 and 8:** the signature engine, automated response, and adversarial and scale validation, plus the Phase 0 baseline latency fixtures.
- `HOST-G003` **Apps cannot declare external APIs, so worker egress is the default allowlist only (W10 control 6, found 2026-11-18).** *Deferred 2026-11-25: needs a make.md manifest-shape revision (an `egress` field) before code.* `POST /api/runtime/worker-policy` mints signed per-app policies, but neither `AppBlueprint` nor `builderforce.json` has an external-API field, so `declaredExternalApiOrigins` (`api/src/application/runtime/workerEgressDeclarations.ts`) returns none. Add the declaration (read-only origins; write-capable APIs never default), read it through `getOrSetCached` per project, and invalidate on its write path. [make.md › PRD 31 W10](../../docs/specs/make.md#4-w10-security-shield-mandatory-protection-for-every-browser-run-app)
- `HOST-G004` **`builderforce.json` cannot declare scheduled jobs, background workers or a Redis/queue resource, and an invalid file used to be ignored without a word (found 2026-11-19).** `builderforceJsonDetector.ts` now returns a `manifest-invalid-json` warning on bad JSON (covered by `builderforceJsonDetector.test.ts`). The file is an unversioned, unvalidated `Partial<AppBlueprint>`. The blueprint has one `database`, its `AppServiceReadiness` has no `started`, and the wrangler `cron`/`queue` bindings run on no target. At discovery, each run target lasted only as long as a session: the browser tab, or a preview container with 3-minute idle eviction. Done when manifest v1 (one parser with typed issues), `jobs`/`resources`, the webcontainers job scheduler and the Redis provider ship as designed. Designed as [make.md › PRD 31 W11](../../docs/specs/make.md#4-w11-the-app-manifest--infrastructure-as-code-environments-diagnostics-and-starter-kits). It covers manifest v1 with production/non-production tiers and debug, diagnostics in the badge, starter kits with `/` actions and `/help`, manifest init, jobs, Redis and `DeploymentTarget`. In flight (2026-11-19): the manifest, kits, `/` commands, the launcher (HTTPS from a local CA), ingress, and `packages/app-detect` (the detectors moved there). Detection `warnings` reach the `detectBlueprintForProject` result and the `app_blueprint.detect` tool, but nothing stores them, so the blueprint card (W2, unbuilt) cannot show them. They land with that card. *2026-12-09 operator decision: scheduled runs beyond the session are a paid, metered capability (per-session Durable Object alarm starting a headless web container), without platform cron. WC-G023 added approved per-object schedules to `SessionScheduleDO` ([DONE.md](../../DONE.md)). See [zero-cost-platform.md](../specs/zero-cost-platform.md).*
  - **The frontend Worker has almost no size headroom (found 2026-11-20).** `check-worker-size` read 9.99 MiB of Cloudflare's 10.00 MiB limit at fb5bc3a11. About 40 KB more source from app-detect pushed it to 100% and blocked the frontend deploy. `"sideEffects": false` on `packages/app-detect` won back ~16 KB compressed, leaving it at ~99.8%. The 7.13 MiB edge chunk carries embedded English message strings and KaTeX font metrics. Done when those move out of the Worker (client-only or lazily loaded), and check-worker-size reads under 90%.
  - **Detection misses backends outside the repo root (found 2026-11-20 W11 review).** `packages/app-detect` reads `package.json` only at the root, so an express/fastify backend in `api/` or `server/` is never a service and `/manifest init` emits no `/api` ingress for it. The ingress detector follows backend entry files only under the root, `api`, `backend` and `server`, so the API also misses `services/api` compose contexts and nested `src/Shop.Api/Program.cs`. That limit keeps the API's per-webhook read budget (`MAX_PROVIDER_CALLS - FOLLOW_READ_RESERVE`) intact. Done when the package.json detector reads each compose/workspace service root, and follow reads target the detected services' roots inside the existing budget test.
  - **A regenerated launcher CA stays trusted.** When `loadOrCreateLocalCa` (builderforce-webcontainers `packages/browser/src/launcher/server/tls/localCa.ts`) replaces a stored CA that fails its checks, the old root stays in the user's Root store/keychain, and nothing removes the trust. Name-constrained to localhost/127.0.0.1, so the exposure is small, but the store only grows. Done when regeneration removes the previous root by thumbprint (`certutil -user -delstore Root`, `security delete-certificate -Z`) and the VSIX offers an untrust action (found by the 2026-11-20 W11 review).
  - **Browser ingress from v1 manifests.** The web run target now passes declared services and routes through the shared `toApplicationSpec` converter. The frontend run and port-policy tests and the offline WebContainers full-stack test passed. Verify the relative `/api` route from the live browser and IDE reference app. Blueprint-only runs still use the legacy mapper.
- `HOST-G005` **Wrangler detector still needs the hired.video reference proof.** Local detector tests now cover Wrangler table arrays for KV, R2 and Durable Objects and require an explicit AI binding. Run detection against the authorized hired.video reference workspace and verify its expected bindings. [make.md](../../docs/specs/make.md#prd-31--build-run-and-ship-a-real-app-on-builderforce).
- `HOST-G035` **Cloudflare Web Analytics beacon blocked on `preview.builderforce.ai` (found 2026-12-02 in the browser console).** The zone auto-injects `static.cloudflareinsights.com/beacon.min.js` into HTML, and the strict relay CSP (`script-src 'unsafe-inline'`) refuses it. Fixed in `@seanhogg/builderforce-webcontainers` `previewHeaders.ts`: the relay set now sends `Cache-Control: no-store, no-transform`, so the edge leaves `relay.html` alone, with a `regression:` test. Published in 2026.11.33; every consumer pins it and the API's relay header test expects `no-store, no-transform`. Remaining: confirm the beacon loads on the deployed `preview.builderforce.ai`.
- `HOST-G034` **Studio previews can retain a service worker installed under an older CSP.** The API includes authorized CDN origins in the service worker's CSP and puts the policy in the script body so a browser update check can replace the installed worker. Production verification is pending. Reload a Studio project in a browser with the older worker, confirm the replacement worker allows `https://esm.sh` in `connect-src`, and check that React renders without CDN CSP errors.
- `HOST-G008` **Customer app platform ([PRD 31](../../docs/specs/make.md)).** W1 preview tools, W3 customer cloud connections, W4 infrastructure providers, W6 PR previews and W7 repo-connected listings remain. W5 handler conversion is [complete](../../DONE.md). Per-app databases await the Neon provisioning and metering decision (D3).
- `HOST-G009` **Repo-backed Designer: no auto two-way sync, and the worker and api R2 prefixes diverge.** `worker/src/routes/files.ts` reads and writes project files in `STORAGE` under `${projectId}/`, while the api uses `IDE_PREFIX`, so the two sides see different trees. *Blocker: a product decision on which side's prefix wins (and therefore which store migrates).* (`last_synced_sha` and the merge guard landed — DONE.md 2026-12-02; `createRemoteRepo` creates GitLab repos — `DEP-G004`, DONE.md 2026-12-02.)
- `HOST-G010` **GitHub App not registered;** the code is wired and calls use the tenant PAT. *Blocker: `GITHUB_APP_ID` / `GITHUB_APP_PRIVATE_KEY`.* [make.md › PRD 31 §2](../../docs/specs/make.md#2-operator-decisions-binding-and-decisions-still-owed)
- `HOST-G011` **Multi-provider PR loop:** Bitbucket Server can't revert; `getPullRequestDiffSummary.ts:163` is GitHub-only. *Blocker: live GitLab/Bitbucket credentials to test against.*
- `HOST-G012` **Drive as primary storage isn't wired.** `workspaceStore.ts` needs a `StorageProvider` port. *Blocker: a live Google OAuth app.*
- `HOST-G013` **Post-merge validation** needs a `merge_sha`; Bitbucket has no log tails.
- `HOST-G014` **QA and security findings have no `{path, line}`,** so no inline PR comments.
- `HOST-G016` **Custom domains via an own-account proxy.** *Decision (user, 2026-12-18): no Cloudflare for SaaS.* The coming-soon screen and tracked demand shipped (see DONE.md, 2026-12-18); demand is counted under Admin › Growth › Feature demand (`platform:custom-domain`). Remaining: when demand warrants it, a generated proxy Worker the user deploys to their own Cloudflare account, forwarding to `<sub>.builderforce.ai`, with TLS issued in that account (HOST-05). Blocked on demand: build it once the feature-demand count justifies it.
- `HOST-G045` **Drop the retired custom-domain columns (contract step).** `project_sites.custom_domain`, `custom_domain_status`, `_token`, `_verified_at`, `_hostname_id`, `_error` and index `uq_project_sites_custom_domain` (main + apps DBs) have no writer since HOST-G016; migrations 1416 / apps 0003 cleared every row. With them go the read paths that can now resolve nothing: `lookupSiteByCustomDomain` and the custom branch of `resolveSiteForHost`, `customDomainCacheKey`, `invalidateCustomDomainAfterDelete`, `SiteHosts.customDomain`, the sibling-cascade drop, `liveCustomDomain` (then `liveSiteHost` is just the subdomain), and `dnsVerification` `resolveCnameTargets` / the `site` purpose. Must ship in a push after 1416 has run (expand/contract); its tests change with it under approval.

### QA `[canvas]`

- `AE-G050` **Agentic Tester:** no network sandbox; single persona login; Chromium only; no workflow step starts a run.

---

## ⚙️ Run — operate the company

- `MAINT-G006` **[hiring] Résumé renderer parity: 7 rows open** in `canvasResumeRenderer.ts`: `hired-default` split hero, RR-007 facing pages, RR-010/011/013 palette drag and detach, RR-014 empty sections, RR-024 360px test. [run.md › PRD 18](../../docs/specs/run.md#83-résumé-template-and-renderer-inventory).
- `MAINT-G007` **[hiring] Résumé journey: 11 rows PARTIAL (release blocker).** R-007, R-016, R-026, R-028–R-030, R-044, R-047 (tailor returns cited changes and a score delta), R-049, R-053, R-054. Done when each row meets its done-when. [run.md › PRD 18](../../docs/specs/run.md#82-required-résumé-user-journey--release-blocker).
- `MAINT-G008` **[hiring] The HR agent has tools but no surface.** Career 360 has no UI and no `activity_log` score history, there is no `origin='hr'` coaching chat, and `hr.org_review`/`hr.headcount_plan` read neither objectives nor the delivery signal and render no Canvas report. *Blocker (reduction artifact only): operator decides whether `orgReview` may recommend a reduction.* [run.md › PRD 18](../../docs/specs/run.md#t3--hr-agent--career-360-coaching-org-design).
- `MAINT-G009` **[hiring] No `namely` HRMS manifest** in `connectors/defaults/`. Add it read-only, like the other HRMS manifests. [run.md › PRD 18](../../docs/specs/run.md#14-hrms-integrations--connector-manifests).
- `SEC-G001` **[governance] SOC 2 written policies don't exist** (G-07–G-15): ITGC, change management, general incident response, external communications, fraud risk, board charter, ISMS and vulnerability management. Write them under `docs/compliance/` and name the four control owners. [run.md › SOC 2](../../docs/specs/run.md#4-remediation-plan-open-phases).
- `MAINT-G011` **[advisors] #2545 has no spec, and `/advisory` may break PRD 26 §9.** `frontend/src/app/advisory/page.tsx` is a dedicated advisor destination labelled #2545. Write #2545's spec, then keep or remove the page. [run.md › PRD 26](../../docs/specs/run.md#10-follow-ons).
- `MAINT-G012` **[platform] BurnRateOS runtime rows have no verdict.** The daily churn/digest/coach cron, the `SupportChatRoom` DO and the `burnrateos-attachments` R2 bucket are neither ported nor retired; record build-or-retire for each in `burnrateCutoverPolicy.json` before shutdown. [run.md › PRD 19](../../docs/specs/run.md#runtime-and-integration-gaps-remaining-rows).
- `MAINT-G013` **Merged-product behaviour missing:** the ATS funnel and growth workflows. [run.md › PRD 18 T2 · Recruiting / ATS](../../docs/specs/run.md#t2--recruiting--ats)
- `SEC-G002` **Governance rule-audit endpoints need their review and tests.** 767cd3e2b (`governanceRuleAudits.ts`, `governanceRuleAuditRoutes.ts`) shipped without route or service tests or a security review. Still to check: tenant isolation, role gates, the 409 on a retried finalize, atomicity of finalize, and whether to cache the resolve read. The review agent was stopped before it reported. [run.md › PRD 08 §7](../../docs/specs/run.md#7-acceptance-criteria)
- `MAINT-G014` **[advisors] Advisory minutes never reach a board (found by the 2026-11-17 PRD verification).** `syncMinutesForMeeting` (`api/src/application/ceremony/ceremonyMinutesToCanvas.ts:185`) returns null for a meeting with no ceremony session, and advisory meetings never have one, so DONE.md's #2538 minutes-to-tasks claim does not hold for advisors. `ScheduleMeetingPanel` also lacks the `advisory` kind. [run.md › PRD 26](../../docs/specs/run.md#prd-26--advisor-platform-epic-2522).
- `MAINT-G015` **Advisors ([PRD 26 §12](../../docs/specs/run.md)).** Notetaker default-on, action items on the visitor's board, follow-up slot, guest claim link, token isolation test, P2 filters, location and stage filters.
- `SEC-G003` **[governance] Policy packs cannot be authored (found by the 2026-11-17 PRD verification).** The migration-1336 tables are read-only, so the governance auditor resolves an empty ruleset; the new authoring routes would collide with the 0348 wire-gate packs already served at `/api/governance/policy-packs`; there is no API or UI to list audits or triage findings; the registered tool runs pre-filters only (no LLM step); audits don't run on agent PRs or feed the merge gate; passing runs write no CC8.1/CC7.1 evidence. [run.md › PRD 08](../../docs/specs/run.md#prd-08--agentic-security--governance-policy-packs--governance-auditor-agent).
- `SEC-G004` **[governance] SOC 2 Type I,** the enterprise gate (epic #3062). The automation side is built: control baseline, automated evidence and the governance-auditor sweep. *Blocker: a CPA firm must be engaged to issue the Type I report.* [run.md › SOC 2 Type I Compliance](../../docs/specs/run.md#soc-2-type-i-compliance--checklist--remediation-epic-3062)
- `SEC-G005` **[governance] Rule-audit gaps (PRD 08).** The `governance_audit` endpoints (767cd3e2b, `governanceRuleAudits.ts`) record runs and findings, but (1) a critical governance finding does not open a security incident (§4.4) — `openIncidentsForCriticalFindings` only accepts vulnerability findings, so it needs a finding-kind seam; (2) in-repo `.builderforce/policies` overrides are not merged into the resolved ruleset (DB packs only). Fixing both makes the auditor's gate match the PRD. [run.md › PRD 08 §3](../../docs/specs/run.md#3-rule-resolution--in-repo-override-precedence)
- `SEC-G006` **[governance] DSR erasure skips non-segment stores.** `dsrExecution.ts` erases segment-scoped rows, but `marketing_audience_members` and `candidate_records` hold the same person outside the segment tier. *Blocker: operator decision on whether erasure reaches marketing audiences and hiring records, which carry their own retention duties.* [run.md › PRD 08 §10](../../docs/specs/run.md#10-agentic-devsecops-layer--named-limits)
- `SEC-G007` **[hiring] Candidate-ref hashing needs a deployment pepper.** The per-tenant salt in `hiring_ref_salts` should be combined with a secret that never rotates, and none exists yet. *Blocker: operator provisions a `HIRING_REF_PEPPER` Worker secret.* (Detail in `SECURITY-FINDINGS.local.md`.)
- `MAINT-G016` **[hiring] Board API shapes unproven live.** LinkedIn's `ids=List(...)` encoding and Ashby's `jobPosting.info` → `jobId` are coded from the vendors' docs, not proven with a live call. *Blocker: a tenant's LinkedIn and Ashby credentials to probe with.*
- `MAINT-G017` **[integrations] Business Phone is Twilio CPaaS,** no port-in or SIM. `burnrateCutoverPolicy.json` says `retire_port_out`. *Blocker: operator confirms.* [run.md › PRD 19 §2](../../docs/specs/run.md#2-capability-ownership-register-governs-prd-18-and-prd-19)
- `MAINT-G018` **[integrations] No A2P 10DLC registration.** *Blocker: operator decision on fees.*

---

## 📊 Measure — grade the proof

- `UX-G009` **[finance] An installed vertical dashboard shows nowhere else.** `FinanceLens.tsx` never reads the preset, and `toPublicProfile` carries no benchmark band for the marketplace company profile. [measure.md › PRD 25](../../docs/specs/measure.md#66-where-it-appears).
- `UX-G010` **Cost per creation outcome is permanently "Not measured" (found by the 2026-11-17 PRD verification).** Nothing sends `costUsdMillicents`; there is also no sales-brief presentation export. [measure.md › Creation outcome metrics](../../docs/specs/measure.md#metric-definitions--cost-per-delivered-outcome).
- `UX-G011` **[growth] `experiment` cards are never measured.** `builtin_canvas_bind_ab_test` doesn't exist and `experiment` isn't in `CONNECTED_CANVAS_ACTIONS`. Bind to `ab_tests` (the Insights traffic split exists), enforce `ab_test_segments` at serve time, cover external sites. [measure.md › Design Instrumentation rollout](../../docs/specs/measure.md#instrumentation-rollout)
- `UX-G012` **[platform] Three metric families have no writer:** `channel_performance`, `arr_projections`, `quota_attainment`. All 17 seats have rollups.
- `UX-G013` **[finance] Vertical KPIs ([PRD 25](../../docs/specs/measure.md)).** Slice B `growth.*`, LTV tranches, benchmark seeds; C exit waterfall; D remaining eight verticals' KPIs.
- `UX-G014` **[finance] `companies.sector` is written free-form** (`investorRoutes.ts:167` → `companyWorkspace.ts:368`). Route through `validateListingPatch`. [measure.md › PRD 25 §8](../../docs/specs/measure.md#8-open-items)
- `UX-G015` **[growth] Insights (PRD 33) not provisioned.** *Blocker: Stripe, published disclosure, `NEXT_PUBLIC_REPLAY_SITE_KEY`, QA image-size check.* [measure.md › PRD 33 §11](../../docs/specs/measure.md#11-production-provisioning-operator)
- `UX-G016` **[growth] Insights event lake (D18)** for exact funnels. *Blocker: operator provisions the pipeline.* [measure.md › PRD 33 §2](../../docs/specs/measure.md#2-d18--event-lake-deferred-scale-up)

---

## 📣 Reach — sell, be found, grow

### Billing and commerce `[finance]` `[commerce]`

- `COM-G001` **Stripe tenant upgrade still needs deployed evidence.** Billing reads Stripe Worker bindings. Repository and production environment Actions secret-name checks and workflow searches found no Stripe wiring. *Blocker: operator confirms Worker binding names and webhook registration, then supplies a Stripe test-mode tenant and verified upgrade evidence.*
- `COM-G002` **Monetization:** personas install free; confirm a paid template install charges. Agent, skill and knowledge checkout exist and need the Stripe secrets above.
- `COM-G003` **Enterprise license:** Docker files and `enterpriseSso.ts` exist, but nothing licenses on-prem (no key or verification code). *Blocker: operator defines what GA means.*
- `COM-G004` **Buyer can't drive a listing first.** The Stage sandbox exists; no buyer route. *Blocker: decision on the throwaway tenant and who pays.*
- `COM-G005` **Affiliates:** PRD 18 says port, PRD 19 §2 and `burnrateCutoverPolicy.json` say retire. *Blocker: operator decision.* [reach.md › PRD 18 T6 · Affiliates (from the T6 verdict tab](../../docs/specs/reach.md#t6--affiliates-from-the-t6-verdict-table-and-5a1)
- `COM-G006` **Company directory inert.** `companies` has no owner or verification column, so the "claimed a company" rung can't be enforced. *Blocker: PRD 19 B0 + PRD 21 §7 decision 4.* [reach.md › PRD 21 §11.5.1](../../docs/specs/reach.md#1151-a-company-listing-is-not-a-new-concept)
- `COM-G007` **PRD 21 storefront domain (§11.9.5).** *Blocker: operator decision.* [reach.md › PRD 21 §11.9](../../docs/specs/reach.md#119-open-decisions--operator-not-engineering)
- `COM-G008` **`projects` marketplace category** needs a visibility decision.
- `COM-G009` **Gigs:** proposal eval scores aren't on an insights lens.
- `COM-G010` **Upwork parity:** no payment-verified badge, bid economy or packages.
- `COM-G011` **Freelance:** avatars are served full-size.
- `COM-G012` **[integrations] Canvas packs and prompts can't be listed.** *Blocker: decide what a purchased pack becomes.*
- `COM-G013` **[integrations] Developer Portal:** hyperscaler listings need seller accounts.
- `COM-G035` **Zero-cost rollout: the remaining console steps (found 2026-12-06).** The cutover date is set to 2026-12-06, Stripe Tax is on and the Stripe prices match (operator, 2026-12-06). The webhook step is now one operation (2026-12-09). Still to do:
  - run the `stripe-webhook-events` operation once (Operations → Billing). It adds `invoice.paid`, `charge.refunded` and `charge.dispute.closed` to the endpoint and verifies the saved set;
  - verify the Cloudflare Email Sending domain; Neon core Launch → Free at 0.25 CU on all three projects;
  - run the `plan-change-notice` operation after deploy.
  *Blocker: Stripe, Cloudflare and Neon console access, and the deploy.* [zero-cost-platform §5](../specs/zero-cost-platform.md#5-rollout)
- `COM-G036` **`billing-reconcile` has no OpenRouter management key (found 2026-12-06, narrowed 2026-12-09).** The spend read now follows the documented `GET /api/v1/activity` contract (`application/billing/apiWallet/openRouterSpend.ts`, completed UTC days only, via `reconcilePeriod.ts`). Without `OPENROUTER_MANAGEMENT_KEY` the OpenRouter line reports "not configured". *Blocker: the operator sets the `OPENROUTER_MANAGEMENT_KEY` Worker secret.*
- `COM-G037` **`mediaCost` and the embedding prices are list prices, not invoice-calibrated (found 2026-12-06, narrowed 2026-12-09)** (`application/credits/mediaCost.ts`). As of 2026-12-09 they match the vendors' published prices, so image, video, voice and embedding debits may still drift from what vendors actually bill; `billing-reconcile` reports that drift. *Blocker: one month of vendor invoices to calibrate against.*

### Marketing and campaigns `[growth]`

- `MAINT-G019` **A revoked mailbox fails its campaigns for good.** `failCampaign` writes off every queued row and a failed email campaign cannot restart, so one unknown 403 loses the audience. *Blocker: operator decision to hold rows queued until the mailbox is reconnected instead.*
- `MAINT-G020` **Prompt-driven campaign ([PRD 30](../../docs/specs/reach.md)).** C1 `canvas_connect_mailbox`, C2 catalog use-case, C3 ICP on canvas, C4 ROI writer.
- `MAINT-G021` **Sales deck has zero customer proof.** *Blocker: one design partner, one measured result.*
- `MAINT-G022` **Ad and social accounts connect by pasted token,** except YouTube. *Blocker: a developer app and review per network.*

### Public surfaces, copy and SEO `[growth]`

- `COM-G014` **[growth] hired.video's `/jobs` and `/articles` have no Builderforce route,** so the cutover 301 map has no target for its two largest SEO groups; its other SSR/OG entities also lack edge routes. Confirm events, feed and community resources are retired before porting. [reach.md › PRD 18](../../docs/specs/reach.md#t5--marketing-campaigns-content-social).
- `COM-G015` **[growth] No CI gate ties a blog claim to a test.** Give each material claim a capability ID in frontmatter and fail CI on an ID with no passing, current evidence test. [reach.md › Blog gap register](../../docs/specs/reach.md#ci-policy-to-add).
- `COM-G016` **[growth] Blog claims outrun their evidence.** Canvas deliverable tests cover 9 kinds (no chart, dashboard, task, agent, voice, MCP or sales), VS Code meetings lack web's relay disclosure, the semantic cache has no embedding-version key, and 135 of 194 posts were never audited. [reach.md › Blog gap register](../../docs/specs/reach.md#open-implementation-gaps).
- `COM-G017` **Free-site badge removal isn't on pricing.** The entitlement is `removeBranding` (`api/src/domain/tenant/PlanLimits.ts`: Free false, Pro and Teams true). The pricing bullets come from the published JSONB document in `platform_pricing_configuration` (`key = 'public'`), not from code. *Blocker: add the line to Free, Pro and Teams in the admin Pricing panel (`PricingPanel.tsx`), then publish.*
- `COM-G018` **Chat/canvas merge (VSIX `2026.9.36`) has no `release_notes` row.** *Blocker: a superadmin session in `ReleaseNotesPanel`.*
- `COM-G019` **SEO pages have no public renderer.** `marketing_seo_pages` rows hold a title, meta, params and structured data, but no body or template, and no frontend route reads them. So `POST /api/public/web/:owner/seo/impression` has no caller. The counter is ready: KV-buffered `seo.impression`, published rows only. *Blocker: a content model (a template per `pattern`) for what an SEO page renders.*
- `COM-G024` **[growth] The Daily AI Brief can't track feed-less sources.** Artificial Analysis, LM Arena, SWE-bench, MLCommons and Anthropic Engineering publish no RSS, Atom or JSON feed, so they are not in the source registry (`api/src/application/aiBrief/briefSources.ts`). Adding them needs a scraping fetcher kind that runs through the platform web-fetch backing (`platformWebSearchBacking`). Fixing this would let the brief carry benchmark-leaderboard movements, not only papers and posts. Spec: [daily-ai-brief.md](../specs/daily-ai-brief.md). *Blocker: an operator decision on whether scraping those sites is acceptable under their terms of service.*
- `COM-G020` **Website pages can only be managed through the API.** `POST /api/web/website` (create, update, and since 2026-11-08 publish and unpublish) has no frontend client, so a tenant can't author or publish a `/w/<owner>/…` page from the product. Platform (NULL-tenant) pages are seed-only. Fix: a website-page editor and a publish control on the typed client. This is new authoring scope, not a regression.

### Distribution `[growth]`

- `COM-G021` **Rovr isn't in the Chrome Web Store.** *Blocker: developer account + listing.*
- `COM-G022` **Hugging Face push, reviewer test tenant, cloud marketplaces.** *Blocker: accounts, legal entity, partner programs, `ACTION_MIRROR_*`.*
- `COM-G023` **[integrations] Miro uses a personal token.** *Blocker: a registered app.*
- `COM-G038` **Synapse installers and the bfi CLI ship unsigned (found 2026-12-23).** The macOS .dmg shows Gatekeeper's "unidentified developer" warning, and the Windows setup shows SmartScreen. `builderforce-inference/.github/workflows/synapse.yml` and `release.yml` have the signing steps but no secrets. *Blocker: an Apple Developer ID cert + notarization credentials and a Windows code-signing cert, added as repo secrets by the owner.*
- `COM-G039` **Synapse has no auto-update (found 2026-12-23).** Users must re-download from /download for each release. Tauri's updater needs a signing keypair whose private key lives in CI. *Blocker: the owner chooses and stores the updater key (same secret set as COM-G038).*
- `COM-G040` **`@seanhogg/bfi-node` and `@seanhogg/bfi-web` are not on npm (found 2026-12-23).** The README's developer path (`npm i @seanhogg/bfi-node`) fails. CI's NPM_TOKEN cannot create new package names. *Blocker: the owner's first manual `npm publish` of each name; CI publishes after that.*
- `COM-G041` **The Builderforce extension is not on Open VSX (found 2026-12-23).** Synapse bundles it, so Synapse users are fine, but VSCodium/Cursor users can't install it. *Blocker: an Open VSX publisher namespace + `OVSX_PAT` secret.*
- `COM-G042` **bfi loads only qwen3 and qwen35 (Bonsai) architectures (found 2026-12-23).** Llama, Gemma, Mistral, Phi and GLM GGUFs are refused, which limits what "pick a model" can offer. No blocker: engineering work tracked under AI-16 in `docs/roadmap/07-LOCAL-AI-RUNTIME.md`.

---

## 🧰 OTHER — enabling work outside the arc

### Deterministic tools review — 2026-12-17 `[platform]` `[agents]`

A review of every deterministic tool, command, prefetch row, analyzer and guard across Builderforce.ai, builderforce-memory, builderforce-webcontainers, builderforce-inference, builderforce-spawn and growth-workforce, starting from commit `1e17271c0`. The fixes are in progress in the same pass; each entry moves to DONE.md when it lands.

- `SEC-G023` **Remove the bfk v3 rollback delete after one release.** SEC-G022 raised the key-cache schema to `bfk` v4. `invalidateKeyCache` (`api/src/infrastructure/auth/keyResolutionCache.ts`, `PREVIOUS_BFK_SCHEMA = 3`) also deletes the v3 entry, so a Worker rollback cannot serve a revoked key. Once one release after SEC-G022 is live and no rollback is possible, delete `PREVIOUS_BFK_SCHEMA`, the second `keyCacheKeyAt` call, and `keyResolutionCache.bfkRollback.test.ts`. Blocker: it can only be removed after the next release ships.
- `REL-G028` **Guard precision — what remains.** The silent-catch rule (`// error-logging:` marker, `.ok`-checked fetch catches), its three real defects, the tenant-scope pragma and global-table exemptions, and the react-hooks `--prune` landed 2026-12-18 (DONE.md). Remaining: `set-state-in-effect` still fires on fetch-on-mount (`frontend/scripts/check-react-hooks-ratchet.mjs:81`), and `frontend/scripts/check-root-closure.mjs` still counts every module equally.
- `AE-G110` **Deterministic-tool modules over 400 lines.** Examples: `api/src/application/tools/toolDefinitions.ts` (997), `ToolService.ts` (624), `auditScanners.ts` (531), `clients/vscode/src/extension.ts` (1809, about 60 inline command registrations), `packages/agent-tools/src/capabilities.ts` (952) and `core-tools.ts` (757), `run-policy/policy.ts` (620), `run-guards/progressDetector.ts` (576), and about 17 frontend `lib/canvas*.ts` engines (462–776). Fix: split each by responsibility, with tools as registry data.
- `AE-G111` **Tool results come back in three error shapes.** Built-in tools throw, agent replies wrap the error as `{data:{error},isError}`, some catalog rows return `{ok:false,error}` (for example `runtimeToolCatalog.ts`), and the core tools in `agent-tools` use a fourth shape. Fix: one tool-result envelope in `packages/agent-tools`, adopted by every dispatcher. Caches are also invalidated by tool-name prefix (`builtinMcpService.ts`, `tasks.`/`specs.`), which a new tool can silently miss.
- `UX-G018` **Deterministic canvas engines are web-only.** About 119 `canvas_*` tools (formula, money, geo, QA, tabular data, equity) live in `frontend/src/lib`, not `packages/*`, so the VSIX and cloud agent cannot reach them. Fix: move the pure engines into a package and leave only the BrainAction adapter in the frontend.
- `MEM-G117` **Memory tool naming still diverges.** The parameter contract is one everywhere (`limit`, `ttlMs`, `scope`; `topK`, `k` and `ttl_days` rejected) and shipped as the breaking memory 2026.10.106 (DONE.md, 2026-12-18). Remaining: tool *names* — the editor's internal `recall_facts`/`remember_fact` (`clients/vscode/src/memory/cognition.ts:113,144`, advertised as `memory__recall`/`memory__remember`), `memory_recall` in the cloud and agent-tools, unprefixed `run_*`, bare workspace-mcp names and dotted platform ids. *Decision (user, 2026-12-18): one contract everywhere with no aliases, as a breaking bump with old-to-new release notes.*
- `REL-G023` **Guard skip lists diverge — four private lists left.** `scripts/lib/skipDirs.mjs` now covers `__pycache__`, `.wrangler`, `.turbo`, Cargo `target` and venvs, and about 30 scripts import it (2026-12-18). Still private: `frontend/scripts/check-destinations.mjs:76`, `frontend/scripts/check-primitive-duplication.mjs:306`, `frontend/scripts/test-brain.mjs:33`, `api/scripts/check-burnrate-parity.mjs:117`. (`scripts/lib/workspacePackages.mjs` `NEVER_WALK` is a documented exception; minified bundles are under REL-G027.)
- `REL-G025` **One guard still uses the TypeScript compiler JS API.** All `loadTypeScript` users and the direct `import ts` guards moved to `scripts/lib/oxcParse.mjs` (2026-12-18). Left: `api/scripts/gen-container-shared.mjs:117` imports `typescript`, and its `flatten` uses `ts.transpileModule` (`:87-89`).
- `REL-G026` **Untested deterministic code — guards and `bfi` left.** `secret-redaction`, `score-math`, `workspace-mcp` and `builderforce-mcp` now have tests (2026-12-18). Left: about 28 of 30 frontend `check-*.mjs` and most of 36 api `check-*.mjs` have no rule test; builderforce-inference `crates/bfi/src/commands.rs` has no `#[test]`.
- `REL-G027` **Deterministic analysis has no single home.** There are about 198 guard scripts across `scripts/`, `api/scripts/` and `frontend/scripts/`, with two manifests and three runners (`run-checks`, `pre-push-check`, the Claude hooks). The product analyzers live apart in `packages/run-delta`, `packages/code-shield` and `packages/run-guards`, plus the knowledge rules in builderforce-memory. Each set has its own file walker, parser use, finding shape, baseline format and reporter, so a CI guard cannot run in the VSIX or cloud gate, a product rule cannot run in CI, and there is no single whole-repo scan. The end state is one engine package with one walker, one oxc parse, one `Finding` type, one baseline/ratchet format and one reporter. Rules are registry data tagged with scope (repo, diff or product), and every runner (CI, pre-push, hooks, VSIX, cloud, scan-codebase) consumes the same registry. Repo-specific rules (api schema, frontend i18n) stay next to their code as registered rules, not loose scripts. The engine must also run as an agent action (user, 2026-12-17). It registers one row in the existing action registry (`packages/agent-tools/src/prefetch`, the same rows that carry `slash:` such as `/review` and `/graph`), named `/scan` because `/review` is taken. It takes optional `scope`, `rules` and `paths` arguments, is read-only, and covers the vscode, onprem and cloud surfaces. It returns the shared `Finding` list through the one tool-result envelope (AE-G111), and the composer shows the command in chat history and then runs it. The run-delta gate in the agent pipeline calls the same engine, not a copy. The first whole-repo scan (2026-12-17: `scripts/scan-codebase.mjs`, 17,818 findings) measured the rule precision the engine must fix:
  - **About 100% false positive:** floating-promise flags `.then()` that is returned or awaited; process-exit fires in CLI scripts; node-only-import is driven by the folder name; secret rules fire on test fixtures; rm-rf fires on Dockerfile cleanup; sast.shell-injection fires on SQLite `db.exec`.
  - **About 80% false positive:** sync-io and taint-path fire in CLI scripts; sast.eval fires on comments; unbounded-query fires on selects already filtered with IN; weak-hash fires on sha1 cache keys.
  - **The whole-tree run takes more than 10 minutes in one process.**
  - **Minified bundles** (`clients/vscode/media/webview`, `frontend/public/runtime-assets`) are not in `skipDirs.mjs`.
  - **god-file-growth** has no line number.
  - **The knowledge rules cannot run** without a built index.

  Fixing this unblocks REL-G022–G026 landing in one place and makes the "findings plus false positives" scan one command.

### CI and release `[platform]`

- `REL-G001` **The API Worker deploys without source maps.** Wrangler 4.157 uploads source maps by default, and `builderforce-api`'s (58 MB raw, 15.0 MiB gzipped with `sourcesContent`) passed Cloudflare's 15 MiB cap on 2026-11-20, so Deploy API was refused (code 10021). `api/wrangler.toml` sets `upload_source_maps = false` to unblock deploys, so Workers Logs show bundled line numbers. Fix: bundle the API ourselves (esbuild `sourcemap: true, sourcesContent: false`, deploy `--no-bundle`) or otherwise shrink the maps under the cap, then turn upload back on. Unblocks source-mapped stack traces in production errors.
- `REL-G002` **The repo's `.github` files claim gates nothing enforces** (found by the 2026-11-18 merge-process fold): `main` has no branch protection, yet `CODEOWNERS` says code-owner approval is required; the PR template asks for coverage and CVE attestations no workflow checks; CodeQL has a config but no workflow; these files and `SECURITY.md` cite FR/AC numbers from a PRD that isn't in the repo. Either enforce them or make the files say what actually gates a change. *Blocker: operator decision on branch protection, a coverage gate and a CodeQL workflow.* [platform.md › Merge process](../../docs/specs/platform.md#reference--merge-process).
- `REL-G004` **`replicaPump.delta.test.ts` times out under machine load.** `packages/agent-tools/src/knowledge/replicaPump.delta.test.ts` exceeds its timeout on a busy machine. Fix: shrink its fixture or raise the per-test timeout to fit its work. Fixing it removes a flaky red from the agent-tools suite.

- `REL-G007` **Verify never bundles the Worker.** Add `wrangler deploy --dry-run`; make `deploy-frontend` and VS Code wait for `deploy-api`.
- `REL-G008` **A red commit still publishes to the CDN.** *Blocker: operator decision; release order is deliberate.*
- `REL-G009` **Flaky or heap-bound tests:** `CreationCanvas.test.tsx`, `agents/sandbox/registry.test.ts:207`, `useBrainConversation.test.tsx`, `harness/scenarios.test.ts`.
- `REL-G010` **CI safety:** no ephemeral-DB migrate dry-run; `production` reviewer rule unset; `qa-e2e` in no workflow; no CodeQL workflow.
- `REL-G011` **`packages/repo-map` (now `packages/code` `/graph`) did not declare `agent-tools`.**
- `REL-G012` **builderforce-inference console builds only when nested.** *Blocker: operator decision on checkout layout.*
- `REL-G013` **Open VSX has deactivated `builderforce.builderforce-ai`, so every VS Code release goes red.** Since 629942b30 (2026-12-01) `ovsx publish` answers "2026.11.244 is already published, but currently isn't active and therefore not visible"; `GET /api/builderforce` shows the namespace `verified:false` and no extensions, and the last green publish was 6efc787ae. The Marketplace publish is unaffected. *Blocker: the operator must sign in at open-vsx.org with the account behind `OVSX_PAT` and (1) re-sign the Eclipse Publisher Agreement under Settings → Profile, (2) claim/verify the `builderforce` namespace, then re-run the Release job. No code change can reactivate it.*
- `REL-G015` **Verify a clean install and sibling-service request on the pinned runtime.** The Worker, binding, callers and deployment order are implemented. Verify the clean install and the end-to-end sibling request on the pinned runtime. [Remaining acceptance](../specs/documents-service.md).

- `REL-G016` **One-time steps are declared as services in `.builderforce/builderforce.json`.** `install-web`, `install-api` and `migrate` are services that end once they succeed (`readiness.exitZero`, `restart: "never"`). So they show in the service list under "Starting services…" and take part in readiness and restart rules. The manifest's `setup: string[]` can't replace them: an entry can't name a folder, entries run strictly in order, and there are no dependencies. Decision (user, 2026-12-06): builderforce-webcontainers gains a first-class `tasks` kind (root, command, dependsOn, uses, env), which runs once and in parallel where dependencies allow. Services can `dependsOn` a task. The panel shows tasks as setup progress. `setup` becomes simple tasks, and the three steps above move to `tasks`. Sequenced after the `/launch` is green. Open.

- `REL-G019` **Typecheck and test-load failures outside PRD 51, found by its 2026-12-08 verify run.**
  - `@seanhogg/builderforce-webcontainers` has no `./source-guard` export, and the frontend `tsconfig.json` and `clients/vscode/webview/tsconfig.canvas.json` have no `paths` alias for it. `agent-workforce/src/sourceHosts.ts` imports it, so `check-source-package-graph.mjs` fails, and 6 test files fail to load (frontend: `workforceRunSnapshots`, `workforceRunTails`, `workforceTools`, `CreationCanvas`; vscode: `plugin`, `sourceFetch`).
  - `api` typecheck reports 8 errors: `adminNewsletter.test`, `runAlertSweep`, `runAnomalyNotify`, `builtinSegmentScope`, `planHistoryRetention`, `hostApiClient.test`, `adminRoutesSecurity`.
  - `agent-run` `test/compaction/foldHook.test.ts`: HandoffMessage vs RunMessage.
  - frontend `usageModelDescriptor.test.tsx`.
  - Release run 48231313130 (origin `43f82ef1b`, 2026-12-09) also fails `check:canvas-tools`. `canvas_add_agent_team` is classified in `packages/creation-canvas-contract/src/canvasTools.ts`, but the committed canvas no longer declares it, and the agent-team declaration (`frontend/src/lib/canvasAgentTeamTool.ts` and the other related files) is uncommitted. The same run's `local_id_is_server_reference` and stage3d `paths` failures were fixed by committing their sitting fixes on 2026-12-09.
  - Fixing these turns the repo-wide typecheck and the source-package-graph guard green. *Blocker: each is another session's in-flight work, with uncommitted edits in the shared checkout; fixing them here would overwrite that work.*
- `REL-G017` **The WebContainer's page holds the whole VFS in memory (builderforce-webcontainers).** The page is the single owner of the in-browser file system and keeps every file's content in memory. After three `pnpm install`s that is about 1.4 GB, and the `/` compile ran out of memory (`DataCloneError … out of memory`). Short-term fix (2026-12-06, in progress): store contents as UTF-8 bytes instead of JS strings. That takes them off the V8 heap (no 4 GB cap), but the renderer's process memory is unchanged. End state (open): move the VFS owner off the page into a dedicated owner Worker, where FileReaderSync and OPFS sync handles work. File contents then live in Blob/OPFS-backed append-only packs with compaction, and only metadata stays in memory, so memory is about the hot set. Every synchronous page-side reader talks to the owner: VfsSnapshots, FsSync, viewSupply, writeScan, linkedPackages, the php/python/rust/dotnet providers, check/, recovery/ and agents. Storage format plus cross-package architecture, so it needs an Opus review. Open.
- `REL-G018` **Historical starting point.** Before the OpenNext migration the frontend deployed through the deprecated `@cloudflare/next-on-pages` adapter. It was pinned at 1.13.16, which supports Next only up to 15.5.2 (we run 15.5.29). It also requires `export const runtime = 'edge'` in 173 route files, and the build depends on four post-build worker patches (`strip-worker-assets.js`, `patch-worker-fetch.mjs`, `stamp-sw-version.js`, `check-worker-size.mjs`) plus the `.vercel/output/static` layout that `wrangler.toml` and `release.yml` read. Decision (user, 2026-12-06): move to OpenNext (`@opennextjs/cloudflare`) on Workers, keeping Next 15.5.29, in phase 1. Then upgrade to Next 16 in phase 2, pinned to the newest minor version the adapter release supports. This unblocks a supported Next and drops the edge-only runtime and the worker patches. Phase 1 code is written but not yet run or reviewed:
  - `@opennextjs/cloudflare@1.20.20`, whose peer range is `next >=15.5.29 <16 || >=16.4.5`;
  - `wrangler ^4.157.0`;
  - 170 edge exports removed, and the `check:edge-runtime` guard inverted;
  - `publishedAsset.ts` reads `getCloudflareContext`;
  - the `.open-next` output wired into `wrangler.toml` and `release.yml`;
  - `patch-worker-fetch.mjs` and `strip-worker-assets.js` deleted, with the ORT size pruning kept as `prune-oversize-assets.cjs`.

  `frontend/pnpm-lock.yaml` was refreshed on 2026-12-06: no next-on-pages, and OpenNext resolved.

  Review fixes (Opus review, 2026-12-06):
  - `[assets]` sets `html_handling`/`not_found_handling = "none"`, as OpenNext's build requires;
  - the deploy job ships the exact dry-run bundle (`.wrangler/bundle`) with `--no-bundle` and the lockfile's wrangler;
  - the offline `wrangler dev` smoke asserts the 404 status for unknown root slugs and that `/health` returns 200 with the passed `GIT_SHA`;
  - `[token]` pages are `force-dynamic`, with a guard (`secretRouteDynamic.mjs`) so a revoked link can never be served from cache;
  - `marketplace` is `force-dynamic`;
  - `publishedAsset` reports unexpected context failures at error level;
  - the catalog alias is re-pointed at the Node server compile;
  - the empty `legal/layout.tsx` is deleted.

- `REL-G020` **`packages/agent-workforce` is never typechecked in CI (found 2026-12-09).** No workflow names the package. Its `src/` tests run through the API suite's source-package roots, but nothing runs its `typecheck` script, and the package has no lockfile or local install. A type error in the workforce budget code would therefore reach `main` unseen. Fix: add it to `release.yml`'s `verify-kernel` matrix with a lockfile and a typecheck step, after the workforce budget change lands.

  Open: the first green `opennextjs-cloudflare build` and offline smoke in CI (the first local build failed on the `[assets]` check, now fixed). Phase 2 (Next 16) must target `>=16.4.5`.

### LLM gateway and routing `[agents]`

- `AI-G001` **BYO 429s are never cooled across turns (chat #168571, found 2026-11-21).** `proxyDispatcher` drops owner-served attempts from `recordFailures` and `proxySeed` filters them from cooldown reads, so the same 429'd BYO head (`direct/moonshot/kimi-k3`) was tried first for 13 turns; the earlier "fixed 2026-11-21" claim was wrong — no fix was ever committed. Fix underway (chat #289 W4): tenant-scoped `byoCooldown` store (shared cache helpers), demote-not-drop incl. the auto-ladder head, `cooled` response metadata. Same pass: `cooldownStore` raw kv violates the shared-cache rule, `Retry-After` is parsed nowhere, and the `proxyFunding` comment falsely calls vendorHealth tenant-scoped.

- `AI-G002` **Kimi Code `k3` sends no response headers for 240s on large prompts.** Seen four times: 2026-11-04 in chat #46121, and twice on 2026-11-06 in chat #46169. Each time the editor called `api.kimi.ai/coding/v1` directly with a prompt of about 75K tokens, and the request was dropped at the header deadline in `streamChatCompletion.ts`. One failure was step 0 of a fresh run with a fresh token. The 2026-11-06 pass makes the failure diagnosable (destination, phase, request size and credential state on the failed step, plus an output-channel line) and offers "Choose another model". A live probe on 2026-11-06 with the CLI token found the following. Kimi holds response headers until the first token, so time-to-headers equals queue plus prefill time. A ~75K-token `k3` prompt with 67 tools and `max_tokens: 4096` answered in 11–27s. So prompt size and tool count do not reproduce the stall. Still open are the workspace-connection token (which the failing runs used), the real multi-turn tool history, and a transient Kimi-side stall. **Blocker:** the original request bodies were not recorded, so there is nothing to replay. The new failure detail records request bytes, message and tool counts, and credential state. The next occurrence will narrow the cause down, then replay it against both tokens.
- `AI-G003` **Kimi K3 leads a Kimi Code subscription only when the tenant selects it (found 2026-11-18).** The server cannot read Kimi Code's `/models`, because Kimi's edge refuses the Worker's egress (`providerModelCatalog.ts` `loadAccountModels` returns null). Its only entitlement signal is the tenant's model selection (`tenant_llm_provider_models`), so plan-gated coders (`k3`, `k3-256k`) never seed on their own. The editor does hold the account's live model list (`connectedAccounts` credential `models`). Fix: the editor reports that list to the server as the account's entitlement, and `byoAutoSeedModels` seeds a gated coder the list contains. **Blocker:** an operator decision on whether the editor should report the account's model list to the server.
- `AI-G004` **Rovr's Test still checks a Kimi Code account through the server (found 2026-11-19).** VS Code and its composer now test accounts the editor calls itself from the person's machine (`packages/provider-connect/src/accountTest.ts` `testAccountFromThisMachine`, passed to `createProviderConnectionsClient` as `testLocally`). Rovr (`clients/chrome/src/host/panelServices.ts`) does not pass `testLocally`, so its Test reports `local_egress_required` unless an agent host is online. Fix: pass the same probe to Rovr's connections client. It has to be gated on Rovr's origin permission for the Kimi host.
- `AI-G005` **iOS has no workspace picker.** `CloudAccount.swift` builds `CloudSession` without a `workspaceID` and nothing calls `setWorkspace`, so the shared kit's workspace switch (and its `workspaceSignInNeeded` flag + `chat.workspace.signInNeeded` string) never runs on iOS. Next: add a switcher to the iOS account screen that lists `workspaces()`, calls `setWorkspace`, and shows the sign-in-needed message — parity with Android `CloudAccountSettings`.
- `AI-G006` **Who may replace workspace subscriptions.** `/llm/provider-keys` and subscription OAuth routes check membership, not role, including PUT and DELETE. *Blocker: operator role policy.*
- `AI-G007` **Code turns resolved to MiniMax Flash with Grok and Kimi connected (chat #6).** Read the recorded `failovers` + `gateway.byo_seed`, then fix the account or the seed rule.
- `AI-G008` **The context-fold summary is capped, not cheap.** Since VSIX 2026.10.153, `packages/brain-embedded/src/run/brainFold.ts` stops the history summary after 15s and the turn continues on the most recent messages. Without that cap, a very large chat (#56654: 1,311 steps after a 323-step run) hung in startup on every message. But `summarizeTranscript` (builderforce-memory `working/summary.ts`) still runs in sequential 48k-token chunks, each sent to the on-device model first (`onDevice/utilitySummary.ts`, which has no time limit of its own). So a huge chat loses its oldest context on each timed-out run instead of getting a summary note. Next: summarize incrementally (fold only what has arrived since the saved summary), keep a partial summary when time runs out, and give the device step its own time limit.
- `AI-G009` **Latency failover has no history from earlier runs.** `run-policy/latencyGuard.ts` only measures turn times within the current run, and `RunPolicyOptions.latencySeed` has no caller. So a run's first failover can still pick a slow model that hasn't been measured, as MiniMax Flash took 97s per turn in chat #60338. Next: record a p50 latency per model in learned routing (`ActionModelRankStat`, added in two steps: the new column first, removals later), and seed `latencySeed` from it when the run starts.
- `AI-G010` **Cloud runs have no C8 compression.** *Blocker: an ONNX image build.*
- `AI-G011` **Drift guard reads only OpenRouter, NIM, Cerebras;** pools are hardcoded. *Blocker: credentialed refresh inside the Worker.*
- `AI-G012` **Only Qwen and Kimi offer a model choice.** *Blocker: one live key per other vendor.*
- `AI-G013` **No per-user spend limit;** `usageAttribution.ts` only reports. [platform.md › PRD 05 §6](../../docs/specs/platform.md#6-llm-gateway--per-segment-credit)
- `AI-G014` **Image generation has no BYO path.**
- `AI-G015` **`llm` workflow nodes use the host key** (`orchestrator.ts:832`).
- `AI-G016` **Decide `tenant_model` presets:** retire or rename.
- `AI-G017` **Codex OAuth races a local CLI on port 1455.** *Blocker: an OpenAI client registration.*
- `AI-G018` **Kimi from cloud agents** is refused at Kimi's edge. *Blocker: Kimi's approval + a non-Cloudflare egress host.*
- `AI-G019` **SDK long tail:** split `connectTimeoutMs`/`streamTimeoutMs`; date the `coderclawllm/` prefix removal; register `vision.describe` and `ocr.extract`; move hired.video's own client and cascade onto the SDK.
- `AI-G020` **Rovr has no BYO pool pin.** The row is hidden; add a typed pin read by `inference/route.ts`.
- `AI-G021` **No on-device model has answered a turn in a real browser.** Add a Playwright + WebGPU run recording telemetry.
- `AI-G026` **Routing decisions are hand-written rules, not a trained model (found 2026-12-06).** `classifyTask.ts`, the specialist registry (`specialists/registry.ts`) and `difficultyGate.ts` decide task kind, specialist and difficulty from rules. Unsloth's "train your own decision model" recipe (a LoRA plus a scoring head trained on state, question and correct-answer rows) could learn these from our recorded routing outcomes (learned-routing stats, run failovers). Fix: export the training rows, train a small decision model, serve it, and shadow-score it against the rules before switching. *Blocker: operator decision to start (user, 2026-12-06: "don't start the unsloth"), and serving needs a GPU host.*
- `AI-G027` **Qwen4-35B-A3B has no free path (found 2026-12-06).** It runs only as a paid OpenRouter coder (`qwen/qwen4-35b-a3b`, in the coding pool, the premium fallback chain and `WEAK_FLASH_CODERS`). It has no `:free` variant, and Cloudflare Workers AI doesn't list it, so it can't replace `@cf/qwen/qwen3-30b-a3b-fp8` in the free coding pool. `bfi` rejects MoE (`crates/bfi-models/src/qwen3.rs`), so Synapse can't run it locally either. Fix: swap the `@cf` Qwen coder once Workers AI lists Qwen4, and add MoE support to `bfi` for the local path. *Blocker: Cloudflare's model listing.*

### Brain chat `[agents]`

- `AE-G051` **Prior-research reuse is prompt guidance only** (`priorResearch.ts`). Add an enforced guard with a staleness rule.
- `AE-G052` **Ask-the-Manager zero tool calls.** Log the payload shape in `buildResponsesBody`.
- `AE-G053` **Duplicate label tables:** audit each host.
- `AE-G054` **`DEFAULT_CHAT_TITLE` has two homes.** Give the Brain chat contract one shared home.
- `AE-G055` **Project #11 still carries a placeholder key, so every ticket key reads `1-UNTITLED-1773010025035-N`** (found 2026-11-19, chats #273/#275). The key was stored before `buildProjectKey` stopped generating placeholders; `tickets.from_delta` and normal creation both build keys correctly from it. Fix: rename the project key, which re-keys every ticket on the board via `rekeyProject`. *Blocker: operator decision to re-key project #11's tickets.*
- `AE-G056` **The god-module restructure preview cannot be checked against what the codemod moves (PRD 43 Part C, C6).** `compute/compare/restructure.ts` splits a god module into connected components of its members' internal calls/uses; `surface/codemods.ts` only names the `god-module → splitByCommand` row (kind, label, `builtin`) and exposes no split plan, so a test can only assert the row exists. Fix: give the codemod a pure planner (`planSplit(graph, finding, symbols) → { moves: Map<memberRef, newModuleRef> }`) that both the codemod and the preview call, then delete the proposer's own grouping. *Blocker: the `splitByCommand` codemod's grouping rule lives in the host fix flow and is not specified anywhere this repo can read; it needs its owner to state the rule.* [make.md › PRD 43 Part C](../../docs/specs/make.md)
- `AE-G057` **The live knowledge view does not match the design prototype (`.builderforce/design/code-visualizer.html`)** (user, 2026-11-26: "needs to look exactly like the mockup"). The existing view is updated in place; there is no adapter and no parallel view. **Superseded in scope on 2026-11-27:** the prototype now leads with three questions (look / clean up / fundamentals), an explicit review loop and a chat that drives the picture. The full, itemised change list with today's files and done-checks is [visualizer-three-questions.md](../specs/visualizer-three-questions.md); the regions below remain valid for the parts it keeps. Gaps by region:
  - (1) **Header.** It is 56px with an inline ask field and a separate Review button. The mockup has a 38px bar: an ↑ out button, a mono spine, then a search icon, a status button, theme and panels.
  - (2) **Toolbar.** There are two rows (cameras plus panel toggles, then text question pills). The mockup has one row: a views segment (icons, with the active one labelled), a 3D | Flat segment, and a question segment (icons, active labelled) plus More.
  - (3) **Drawer.** The ActPanel, PanelDrawer and SimulatePanel are separate and the right rail is always open. The mockup has ONE tabbed drawer (Act · Coverage · Patterns · API · Simulate · Fix · Review), closed by default.
  - (4) **Bottom strip.** The PathStrip is 150px. The mockup has a single-row Journey bar: title, ‹ ›, numbered steps, Copy as Mermaid.
  - (5) **Code pane.** It shows a flat station list with icon columns, and the ScaleLine overlaps it. The mockup has a level tree (ancestors plus children), a file bar, source with lens rows, and an "In plain words" box.
  - (6) **Level control.** Systems/Classes/Methods/Code tabs sit top-left on the Map only. The mockup has a vertical level rail at the top-right with a zoom hint, in every view.
  - (7) **Selection card.** The station card is anchored to its slot. The mockup docks a note card at the top-left: facts, Go inside / Callers / Restructure, and the answer.
  - (8) **Colour-by.** It is in the toolbar. The mockup has a Colour by Risk/Tests/Activity/Owner legend at the bottom-left with folding shapes.
  - (9) **Camera controls.** There is a 40px arrow pad. The mockup has a vertical ghost-icon column.
  - (10) **Stage.** It is an orthographic, top-down, flat-shaded instanced map of every station. The mockup is perspective, lit, with a room floor plate per level, solid capped boxes, store drums, method pucks, dashed interfaces, roof miniatures, raised lit halls with pulses, a selection ring and chip labels.
  - (11) **Responsive.** The view must match the mockup at every width (user, 2026-11-26). At ≤900px container width it is a single column, with a Code | Picture switch in the header. The spine gets its own row, the drawer becomes a bottom sheet at 55% height, and the toolbar wraps. The 3D fit follows the stage's aspect, and touch can rotate, pinch and pan. Nothing overflows at 360px.
  - Done-check: harness screenshots next to the mockup at 1366, 900, 600 and 360px wide, in dark and light.
  - Fixing this unblocks the PRD 43 Part C harness visual check.
- `AE-G058` **The knowledge view misidentifies application entry points, so lines and journeys start in the wrong place** (user, 2026-11-26, on hired.video).
  - `codeLayers.ts` `ENTRY_GLOBS` and the manifest `entry` badge miss Vite HTML module entries (`index.html` → `./App.tsx`) and `wrangler.toml` `main`.
  - They count a workspace-root `package.json` `"main": "eslint.config.js"` as an entry.
  - The journey then starts at `frontend/lib/data-manager.ts` and lists it twice.
  - Fix: extend the one manifest seam (HTML module script, wrangler main, literal Vite input), ignore config-file targets, de-duplicate path stops, and add a regression test per case.
  - Fixing this makes every line start where the app really starts. [make.md › PRD 43](../../docs/specs/make.md)
  - Bundled into `AE-G079` §9 (the dossier's triggers and flows start from entry points).
- `AE-G079` **Code dossier: Who / What / Where / When / Why / How, deterministic, on the VS Code extension and the web** (user, 2026-12-04).
  - Non-technical readers need the six answers (Zachman interrogatives) with sources. Today only What/Where/How are covered; Who is CODEOWNERS only (the commit author is dropped by `HistoryPort`), When has churn only, Why has nothing deterministic.
  - Build: contract + algorithms + extractor registry in `agent-tools/knowledge/dossier`, history with author/sha/subject/added on every host (git locally, provider APIs in the cloud), `code_dossier` + `visualizer_show` tools (and MCP), `/explain`, the ViewSpec input, a card-section registry with the six-questions section, real "In plain words".
  - Spec: [code-dossier.md](../specs/code-dossier.md). In implementation 2026-12-04.
  - Built (AE-G081 pass, see DONE.md): the `agent-tools` engine (contract, algorithms, extractor rows, ViewSpec), the `code_dossier` / `visualizer_show` tools, git history with sha/author/subject/added.
  - Still open: verify or finish the cloud history port, the `/knowledge-dossier` API and the built-in MCP `code.dossier`; the web `/explain` and `DossierCard`; the knowledge-graph-view ViewSpec reducer, card-section registry, plain words and labels; the AE-G058 entry-point fixes and deleting run-delta's route scanner.
- `AE-G077` **Visualizer Review kills the extension host: whole-repository state on the main JS heap** (user, 2026-12-02, "Review started and never finished; extensions reloaded").
  - Evidence: two V8 heap OOMs on the host's main thread (12:57 and 21:01), 2.2–2.5 GB retained. Run `mx6wock3-xf9vzy` stayed in `analyse` at 0/1 for 150 s with 0 changed files (the AE-G074 symptom, on a root with no git sha), with a 26 s host stall. The restarted host idles at 3.87 GB, holding about 4.5 million `src:` keys of 15 deleted repo clones. `index.sqlite` `extracted` holds 3.5 GB and is never collected.
  - 2026-12-08: composer `/scan` on the multi-repo folder `c:\code\agentic` was refused by the heap gate (`composer.scan`, 2144 MB in use of the 1600 MB budget) before the Visualizer step began. The gate worked as designed. What holds 2.1 GB at idle is not known yet. In flight: the first refusal in each session now writes a heap snapshot automatically to `<globalStorage>/heap/`, and every refusal is written to the persisted `knowledge.log` (setting `builderforce.diagnostics.snapshotOnHeapRefusal`, default on). The next step is to read the top retainers from that snapshot and fix them under the existing six-phase plan.
  - Plan: [knowledge-host-memory-plan.md](../specs/knowledge-host-memory-plan.md), in six phases: measure per operation, heap admission and crash outcome, retire deleted paths and collect `extracted`, an unchanged review in O(1), incremental fact graph and view, and chat-store partitions.
  - Fixing this lets Review and the Visualizer run on large or multi-clone workspaces without taking every chat down with the host.
- `AE-G078` **The shared `run-learning` local-first partition is never bounded** (found in the AE-G077 Phase 5 review, 2026-12-03).
  - `clients/vscode/src/localFirst/projectDataSnapshots.ts` writes every run's learning receipt into one partition, keyed `["run-learning", runId, policy]` with no project, so it cannot be split per project or retired with one.
  - Fix: add the project to the receipt id and to every caller of `claimProjectRunLearning`, give the partition a per-project home, and fold receipts older than the usage retention window the way `usageFold` does. This must go out expand/contract, because older builds read the current id.
  - Fixing this keeps the local-first store's footprint flat on long-lived installs, the same goal as AE-G077 Phase 5.
- `AE-G066` **The Visualizer takes down VS Code's GPU process after a graph paints** (user, 2026-11-26, "still crashing" on `.226`).
  - Evidence: 8 gpu-process minidumps since 11:02, the first one 4 minutes after `.223` was installed and none before it. Each is `0xC00000FD` (stack overflow) at `D3DCompiler_47.dll`+0x335C8, which is ANGLE's Direct3D 11 shader compile. The extension host stays up: the knowledge log shows the run finishing and `lastSeen` written.
  - So the `.224` payload bound (AE-G063) was needed, but it was not the crash.
  - Suspects: the `.223` shader changes (`1958de654..e56a790e6`):
    - the marks fragment shader gained palette lookups through `capOf`/`shaded`/`toneOf` and runs `sdPolygon` in two branches;
    - the hall fragment shader gained a dynamic `uDash` index, and the ball fragment shader a palette lookup.
  - Reproduced: Playwright Chromium 148, ANGLE D3D11, the same AMD 0x1681 GPU.
    - With the `.223` source, the **marks fragment program** loses the context for prism, box and slab.
    - With the pre-`.223` source (`1958de654`), every stage program compiles. The repro is in the session scratchpad at `shader-repro/run.mjs`.
  - Fix in `.227`:
    - The new `stage/fixedColours.ts` resolves the theme colours on the CPU into `vec3` uniforms. `renderer.setPalette` fills them on each theme flip.
    - The marks fragment no longer reads `uPalette`, and it runs `sdPolygon` once per fragment.
    - The hall pulse ball reads the CPU-resolved `uBall` uniform. Halls and links resolve the dash pattern in their vertex shaders.
    - The stage renderer test guards against palette and dash arrays in the fragment programs.
  - Blocker: a live Visualizer load under `.227` on the affected VS Code instance.
  - The user paused Visualizer work after `.227`. If `.227` still crashes, the remaining blocker is the user's go-ahead to resume. The diagnosis steps are in the `vscode-host-crash-diagnosis-minidumps` memory.
- `AE-G067` **A bounded hired.video load still stalls the extension host for 8.3 s** (knowledge log, 2026-11-27T00:58Z: `build=23614ms … payload~8583KB lagMax=8284ms`).
  - The 2,763-node / 12,000-edge result is still about 8.6 MB of JSON. It is posted to the webview and written as a 6.7 MB `lastSeen`, and something on the host thread runs for seconds.
  - Diagnosed (2026-11-26): not the load itself.
    - Bounding runs in the worker (`graphBuildJob` → `postBounded`), and the host spends about 58 ms of the 24 s load outside the worker phases.
    - The stall overlaps work running at the same time in the same window: `syncStatus` 5.9 s, `symbols` 12.2 s, or the request clone into the worker.
  - Instrumented (ships in `.227`): the load line gains `send`, `assemble`, `migrate`, `hostState` and `nearDuplicates=<pairs>`. Regression test: `graphWorker.bounded.test.ts`.
  - Named on `.227` (2026-11-26 21:16–21:35): 7 VS Code "UNRESPONSIVE extension host" CPU profiles (`%TEMP%\exthost-*.cpuprofile`).
    - Live `extractAndApply` takes 14.7 s, of which 10.4 s is self time in the import-candidate expander (`Zy`). The resolver has no memo and is called per import, per candidate, per alias.
    - The idle-pass badge `extract` takes 10.9 s. Within it, the code-shield secret scan (`tie`) takes 6.4 s per file on the host thread, and is likely worse since the rules were derived from all `SECRET_SHAPES`.
  - Fixed (ships in `.228`, Opus review running):
    - **Secret scan.** The seed passes `content.text=''`, so code-shield had been scanning empty text for 6,315 files. Now:
      - `scanText('')` returns `[]`;
      - each secret rule has a literal-prefix `requiresContext` hint (`secretRules.ts`).
    - **Import resolution.** `moduleFileCandidates` is memoised, and `importResolver` memoises per (directory, language, specifier).
    - **Index seed.** It yields every 500 files (`seedCode.ts`, `extractFromSymbolsYielding`).
    - **Tests.** 229 pass, including new `secretPrefilter`, `importResolver.memo` and `seedCode.yield` tests.
  - Shipping in `.229`; `.228` was taken by another session's build.
  - Opus review: no blockers. Every hint is a literal that every match must contain, with the same case rules.
  - Review follow-ups are done in the tree, for the next build:
    - hints live on `SecretShape.hint` in secret-redaction, and `SHAPE_HINTS` is deleted;
    - a sample-per-hinted-shape test plus a `re`/`hint` snapshot;
    - the candidate memo holds 4,000 entries with FIFO eviction;
    - `mapFit` skips non-finite points;
    - the yield test asserts only that the timer got a turn.
    - 124 code-shield, 11 agent-tools and 3 mapFit tests pass, and tsc is clean.
  - Remaining blocker: confirmation on `.229` that VS Code no longer reports the extension as unresponsive during Run.
- `AE-G068` **`.227` draws nothing on the 3D stage** (user, 2026-11-26).
  - Symptoms: the diagnostics report 1497 nodes drawn, yet the screen shows an empty canvas with a small ring. There are no GPU crash dumps.
  - The shader is cleared. The GPU repro shows every stage program compiling on this machine with no context loss, and marks drawing pixels in both themes. The guard test `stage/fixedColours.test.ts` passes 2/2, so AE-G066 is verified in the repro.
  - Real cause: the view was on a **line** (`hired.video › index.ts`) with ONE stop (`stops=1 · stop=no-references`). The camera fit does not frame a 1-mark placement, so the stage looks empty apart from a tiny ring.
  - Precise cause: the perspective Map orbit (`compute/tasks/placement/map.ts`) always framed the full 960-unit plate.
  - Fixed, ships in `.228`:
    - The new `placement/mapFit.ts` frames the drawn stations and route points, padded, clamped to the plate, with a floor of 180 units. One stop goes from radius ~500 to ~124, and full levels are unchanged.
    - New `mapFit.test.ts` (3 cases).
    - `renderer.layers.test.ts` updated: it was stale since `1958de654`, when Map labels moved to DOM chips.
  - Blocker: none for the code. The perspective view is confirmed by the user's reload, since the pixel harness is orthographic.
  - The 1-stop line itself is `AE-G058` (entry detection). It is queued after AE-G067, because both touch `agent-tools` knowledge extraction.
- `AE-G064` **Six knowledge-view tests are still stale after the Visualizer redesign** (`1958de654`, 2026-11-26). The fixed part and the two product fixes are in DONE.md. Paused by the user after `.227`.
  - `KnowledgeGraphView.surface.test.tsx`, 4 failing:
    - transit-map legend/path lookup returns null;
    - the pinpoint path strip no longer reads `['API','repositories']`;
    - `getByRole('region','Findings')` matches several regions;
    - the "1cron" case. Verdict: stale. `surface/PathStrip.tsx:60` renders the step number in the chip, so the test should match `/cron$/`.
  - `KnowledgeGraphView.views.test.tsx`, 1 failing: "opens on the 2D graph, not the list" (a null lookup).
  - `stage/host/StageHost.regenerate.test.tsx`, 1 failing: drill level `undefined`, expected `'package'`. No verdict yet on whether this is stale or real.
  - `KnowledgeGraphView.lenses.test.tsx`: last edited after its final run, so it is unverified.
  - The edited test files and `testPicks.ts` have not been typechecked since the last edits.
- `AE-G070` **The Map/3D level scene (VSIX .237, 2026-11-27) shipped with parts skipped for speed.** Map/3D now draws one hierarchy level, system → app → area → file → symbol, with the mockup geometry. These pieces are still open:
  - The nothing-selected level-summary card ("N systems · F files") and its `levelSummary` label in the en/zh/es/fr/de catalogs.
  - Selecting a `dir:` (system/app) mark opens no card; only entering it works.
  - `useStageWiring`: the focus-return key after popping a system or app frame.
  - Tests for the skip rule, `toRung` (now in `stage/drill/useLevelSteps.ts`) and `levelChildren` drills. vitest has not been run since the change; `level.test.ts` may assert the old `TIER_Z` sign and `dir:` keys.
  - The Map/3D scene no longer draws the describes-links to docs or the HTTP walls. Re-add them as level links if they are wanted.
  - In the other 3D cameras, source/system/unit marks now stand on the square outline instead of their silhouettes.
- `AE-G072` **Traces "Turn on" cannot record Jest projects (VSIX .241, 2026-11-28).** The host recorder runs node-loader runners (`node --test`, mocha, tsx) and vitest via a wrapper config; Jest (incl. `react-scripts`/`craco test`) is detected and the row says it is not supported yet. Also not covered: vitest `test.projects`/workspace configs (root plugins aren't inherited) and an indirect test script (`"test": "npm run test:unit"`), which record nothing. Fix: a Jest `transform` wrapper that chains the project's transformer then `instrumentSource`, plus following one level of `npm run` indirection. Unblocks traces for Jest/CRA codebases.
- `AE-G071` **Visualizer mockup update (`.builderforce/design/code-visualizer.src.html`, 2026-11-27) is not yet in the live view.** This is in flight on 2026-11-28.
  - **Being built:**
    - collapsible stage card (`NoteCard`)
    - three columns, Code | Picture | Answer, with a Code/Picture/Answer pane switch on narrow screens
    - City height picker: Lines / Parts / Changes
    - Colour by: Needs a look / Changes / Owner / Fundamental
  - **Queued, view side:**
    - first-run "Review this project" card with phases and "Open the last review"
    - review chip "N files changed since HH:MM", plus a separate Run button (Review this project / Update review / Review again / Stop)
    - an "as of" line at the top of the Answer
    - a changed-since-review set that applying a fix or restructure adds to
  - **Queued, host side:**
    - a review schedule: after every commit / every night / only when asked. None exists; it would sit next to `knowledgeSourceWatcher.ts`.
    - a maintainability score and missing-fundamentals count stored per run, for Past reviews
    - a per-review switch to skip 90-day history
    - the Reviews tab's "Changed since then" and "Keep it current" sections
  - **Blocked: "Fundamental" colouring.** The live view has no "What are the basics?" question and no per-node fundamentals data: no finding kind or badge marks a fundamental as failed, and there is no list of the 22 checks. The mockup offers the option only on that question. Blocker: the fundamentals check (its checks and a per-node pass/fail result) must exist in the review first. Then add a `fund` preset to `surface/overlays.ts`.
- `AE-G059` **The 3D view is copied per surface, the canvas Room is a separate scene, and app components and agents are not drawn in 3D** (user, 2026-11-26).
  - The canvas room, model viewer and knowledge stage now use the shared stage and camera rig. Agent World draws run activity on that stage.
  - Still open: an `AppBlueprint` content source and end-to-end coverage of the same application in the starter, canvas, Studio and VS Code. [Design](../specs/tasks/one-stage-one-editor.md).
- `AE-G060` **Code is shown by two different editors**: Monaco (`CodeEditor.tsx`, `FileChangeViewer.tsx`) and the KG custom reader and diff (`drill/CodeLayer`, `codeDiff.ts`).
  - Fix: one `@builderforce/code-editor` `CodeSurface` (Monaco; edit/read/diff modes) that carries the KG reader's symbol rails and lenses as decorations. Migrate the three editors and delete the old copies.
  - Design: [one-stage-one-editor.md](../specs/tasks/one-stage-one-editor.md).
- `AE-G061` **`npm run package` for the VSIX takes about 9.5 minutes.**
  - The webview vite build emits 43 MB: a 14.3 MB `index.js` with no `manualChunks`, then three.js, Monaco, pdfjs and mermaid.
  - The `webview-build-if-changed` stamp is likely invalidated by every version bump.
  - `ensure-linked-builds` hashes every linked source file even when nothing changed.
  - Fix: measure the per-step `[prepublish]` timings first, then split the entry, keep the stamp independent of the version, and cache the hash.
  - Fixing this unblocks faster ship loops.
- `AE-G082` **Agent World: the Visualizer, the old Agent World and the Canvas room are three separate pictures of the same project** (user, 2026-12-12).
  - P6 brings the room designer, board cards, kiosks, sources, creations and game portal into the World and verifies room-file round trips. Broken into P6.1–P6.4 ([agent-world.md §5.1](../specs/agent-world.md#51-remaining-work-brief-by-brief)).
  - P7 brings reviewer questions, findings, clean-ups and proposed-commit replay into the World. Broken into P7.1–P7.4 ([agent-world.md §5.1](../specs/agent-world.md#51-remaining-work-brief-by-brief)).
  - P8 retires the remaining renderers and diff copies, consolidates the code editor and measures bundle size, rendering and heap use. Broken into P8.1–P8.4 ([agent-world.md §5.1](../specs/agent-world.md#51-remaining-work-brief-by-brief)).
  - P2–P5 are recorded in [DONE.md](../../DONE.md). The outstanding work overlaps `AE-G059`, `AE-G060` and `AE-G057` §10.
  - Design: [agent-world.md](../specs/agent-world.md). Mockup: `.builderforce/design/agent-world.html`.
- `AE-G087` **There is no single design system across the VSIX webview, the web app, the 3D packages and the Agent World mockup** (review, 2026-12-12; user: "review the overall Design System").
  - Tokens are defined in 11 places with 5 naming dialects. Two incompatible `--bf-*` vocabularies exist (`-text-muted/-success/-warning/-danger` against `-muted/-ok/-warn/-error/-bg`). `--stage-*` is read but never defined, including the `--stage-focus` that spec §4.8 needs. Packages read the app's legacy `--surface`/`--text-primary` tokens, which mis-theme in the VSIX.
  - Other gaps:
    - There is one Icon component, but it lives in the frontend app; about 10 per-feature SVG icon modules duplicate it, along with 279 inline SVGs.
    - There are two `ChipLayer.tsx` copies, about 50 chip, pill and badge components, and no Tooltip or Toolbar primitive.
    - Type sizes range from 6 to 9 px in 289 places, with 47 distinct font sizes.
    - Focus styling is inconsistent, with 116 `outline:none`.
    - There are no breakpoint, motion or z-index tokens, and about 636 hard-coded colours in the world, 3D and canvas code.
  - Fix: create a source-only `packages/design-system` (`@builderforce/design-system`) holding one token file (dark and light, `--bf-*` plus `--stage-*`), the token tables and reader moved from `stage3d/kit/tokens.ts` and `KG_TOKENS`, one framework-free icon registry, a `ds.css` class contract, and the React primitives moved from `frontend/src/components/ui`.
  - Order of work: one vocabulary, `--stage-*`, legacy reads, icons, then Plate, Badge, Tooltip, Toolbar and the state contract, then Tabs, the type scale, motion, z-index and breakpoints, then canvas CSS literals, and last the drawers onto SlideOutPanel and raw `<button>` onto Button.
  - Fixing this unblocks the §4.8 object handles and action bars, and makes Agent World one UI on both hosts.
- `AE-G092` **A `collect` file walker is copied across nine `frontend/scripts/check-*.mjs` guards** (duplicate check, 2026-12-13).
  - `check-duplicate-implementations.mjs --base 3d7735de2` reports one near group still touching a changed file. The files are `check-api-transport.mjs:106`, `check-edge-runtime.mjs:35`, `check-error-fallbacks.mjs:60`, `check-frontend-architecture.mjs:1047`, `check-native-dialogs.mjs:30`, `check-raw-storage.mjs:26`, `check-redundant-use-client.mjs:35`, `check-route-exports.mjs:60` and `check-worker-size.mjs:62`.
  - Blocker: `check-api-transport.mjs` has another session's uncommitted edit in flight. Merging now would collide with it.
  - Fix: one `collect` in a shared `frontend/scripts` helper, imported by all nine, once that edit lands.
  - Fixing this brings the touched-scope duplicate count to 0.
- `AE-G088` **Workforce events reach the Agent World hub through the launcher's diagnostic report channel** (P1, 2026-12-12).
  - The launcher agents plugin runs in the launcher page and can only reach the extension host through `context.report`. So `plugin.ts` reports each `mapWorkforceEvent(event)` under `AGENT_WORLD_REPORT_SUBJECT`, and `workforceReportSink` feeds the hub.
  - Side effect: every workforce event is also written to the launcher's diagnostics folder.
  - Fix: add a typed message channel to `LauncherPluginContext` in the `builderforce-webcontainers` package (release it), have the plugin post world events on it, and drop the report-subject path.
  - Fixing this unblocks clean diagnostics, and lets the launcher be one more hub source like the others.
- `AE-G073` **The knowledge view's perf baseline gate still fails with 12 regressions** (2026-11-29).
  - Fixed: all 8 `view:*:main.reads.settle` (0→7186). `StageCard` rebuilt `nodeIndex` and the findings map that `useStageWiring` already builds, so it now takes both as props. Regression test: `StageCard.reads.test.tsx`.
  - Deliberate, and the baseline needs re-approving: `worker:insights:*` (generator yields, folded-finding weighting), `wire:*:placement`/`markPaint` (level descriptor, height, hidden stations), and `worker:stage:*` (Map/3D level scene).
  - Not root-caused:
    - `view:list:main.reads.mount` +13495.
    - `view:style:main.reads.mount` +4116.
    - `view:graph:tasks.worker` 0→1.
  - Candidate causes (DRY too):
    - `useCodeDock.ts:102` and `FindingsPanel.tsx:97` rebuild `nodeIndex` instead of sharing the wiring's.
    - `useCodeDock` runs `stationTypes` on the main thread with no `outlined` gate (since 02915e219).
    - `useStageWiring.tsx:279` builds the findings map unconditionally.
  - Blocker: the user's review of this batch, and a call on whether to re-ratchet the deliberate deltas.

### Evermind / SSM `[agents]`


- `MEM-G002` **Per-run faithfulness is relevance-only:** `scoreRunOutcome` passes no context to `lexicalEval`.
- `MEM-G003` **Coding gate (≥90% of frontier) closed.** *Blocker: a trained checkpoint.*
- `MEM-G004` **GPU backward pass unvalidated;** no LoRA in kernels. *Blocker: a WebGPU device.*
- `MEM-G005` **Knowledge pipeline:** review queue, extraction, KRs.
- `MEM-G006` **Two canonical-JSON serialisers.** *Blocker: a `v2:` hash + backfill.*
- `MEM-G007` **Foreign-checkpoint weight port.** *Blocker: real checkpoints.*
- `MEM-G008` **Auto-routing eval gate;** Evermind is pin-only. *Blocker: gate criteria.*
- `MEM-G009` **Teach:** confirm the console polls the status channel and the provenance backfill ran.
- `MEM-G010` **builderforce-memory import:** Markdown auto-memory isn't importable. *Blocker: a live MCP stdio host.*
- `MEM-G011` **Tool turn costs one forward pass per candidate.** Needs a prefix cache.
- `MEM-G012` **Video/image codebooks untrained.** *Blocker: GPU training.*
- `MEM-G014` **External:** transformers.js `model_type`, llama.cpp GGUF, HF push.
- `MEM-G119` **The recall vector floor (0.3) is unmeasured on the production embedder.** `api/src/application/memory/recallRelevance.ts` `RECALL_RELEVANCE_FLOORS.vector` was set conservatively on the bag-of-words fixture embedder, where it lets unrelated facts through (combined no-answer 0.375 vs lexical 0.75). Fixing it unblocks a tuned combined recall. *Blocker: Bonsai 4B scores for the recallEval fixture — a CI capture job that embeds the fixture with the production embedder.*
- `MEM-G120` **The L3 worker runs one job per thread, so the held RepoMap is reused across jobs only on the main thread.** `clients/vscode/src/knowledge/l3WorkerJob.ts`. Needs a long-lived per-folder worker or a persisted repo-map index; unblocks incremental RepoMap in production.
- `MEM-G121` **Web search keeps a second BM25 tokenizer** (`textIndex.ts`) beside the shared `contentTokens`.
- `MEM-G123` **The browser has no offline memory write path;** only the IDE journals offline writes (MEM-03 covers browser restart + recall).
- `MEM-G124` **The IDE `rememberProjectFact` POST carries no idempotency key;** a retried write relies on server-side key dedup.
- `MEM-G125` **Offline VS Code recall has no relevance floor;** the floor lives in the API (`recallRelevance.ts`), so offline recall still returns irrelevant facts.
- `MEM-G126` **MEM-02 knowledge arm in `memory_recall`: Opus review findings open (code uncommitted).**
  - **Cost:** every recall, including a cache hit, runs the arm's `open()`, which does a DB repo and credential lookup plus a provider head-sha call. Hits must cost one KV read: cache the opened plan by (tenant, project, knowledge version).
  - **Freshness:**
    - A failed `search()` is cached as `unavailable` under the healthy key. Fix with one `getOrSetCachedWhen` in `readThroughCache.ts`, migrating the four private copies in `brain/chatCacheVersions.ts` and `llm/deployStatusToolCatalog.ts`.
    - Graph `fact` nodes can serve lapsed facts for up to 24h.
    - The knowledge version is missing from the recall key.
  - **Correctness:**
    - `dedupeBySource` drops a fact for a knowledge hit about the same file.
    - On a miss, every root reads the full graph and runs `toCards`; this needs a ref→text map per digest. Roots are not merged best-first, and `Promise.all` lets one root fail the whole arm.
  - **Smaller items:**
    - stale and revision labels are wrong;
    - the `memory_recall` description does not mention knowledge entries;
    - the `termFrequencies`/`tokenCounts` duplicate group;
    - `errorMessageOf` copies across `api/src`;
    - a lone 0x97 byte in `domain/shared/errors.ts`.
  - **Unblocks:** MEM-02 acceptance, and closing MEM-G121 and MEM-G124, whose code ships with it.
- `MEM-G127` **MEM-07/08 learning from verified outcomes and incidents: Opus review findings open (code uncommitted).**
  - **Lost or repeated lessons:**
    - A post-mortem published before resolution queues nothing (a regression).
    - The replay guard dies after the 90-day `evermind_learning_runs` sweep, so a rejected candidate can re-queue.
    - Find-then-insert can double-queue. This needs a partial unique index on `evermind_learning_candidates` (expand migration).
  - **Redaction gaps:** bare hostnames, unseparated E.164 numbers and compressed IPv6 get through. Extract one shared private-data redactor with `marketing/campaign/send.ts`. MEM-07 summaries and `check:` lines also need it.
  - **Metrics:** incident runs inflate `learningPipelineReport`; this needs a `producer` column.
  - **Coverage:**
    - MEM-07 projects cloud completions only (the synced-outcome import is missing).
    - Approved incident learnings never expire.
    - MEM-07 is keyed on the execution, not the logical run.
    - Execution failures are not queued. MEM-08's Design requires it; the plan is to queue resolved failures after a verified completion of the same task.
  - **Unblocks:** MEM-07 and MEM-08 acceptance.
- `MEM-G129` **MEM-04/13 project, environment and portable knowledge packs: reviewed and green, uncommitted, five findings open.**
  - Review state (2026-12-18, Opus): tests pass (agent-tools 187/187, api 175/175, knowledge-browser 119/119, vscode packs 40 passed + 1 skipped), and no duplicate group touches these files.
  - Already fixed in the tree:
    - `installablePack` now redacts credentials;
    - `packCredentials` masks home-directory paths;
    - the shared `knowledgePackPlatform.mocks.test-util.ts`;
    - a host-path fixture.
  - Commit the tree, then fix:
    - **(High)** The BFKP SCOPE section has no provenance slot, so `reviewedBy`/`judgeModel` never reach the platform; only `uploadedBy` is recorded. Fix: a PROV section in builderforce-memory `pack/sections`, released, and the server storing it. The install test (`projectKnowledgePacks.install.test.ts:~56`) carries a comment naming this gap.
    - **(Medium)** A replace is delete-then-push (`clients/vscode/src/knowledge/packs/packUpload.ts:~69`): a push failure after the delete leaves no pack. Fix: a server-side atomic replace, i.e. accept a full generation-0 pack onto an existing root in one transaction in `applyKnowledgePack`.
    - **(Low)** `knowledgePackCommands.ts:~135`, "Load Knowledge Pack", skips `assertPackAdmissible`.
    - **(Low)** `packAdmission.ts:~40` `fileOf` splits at `#`, so `x#/../../y` is judged as `x`. Harmless today, but check the full path.
    - **(Low)** Re-export shims to delete: `clients/vscode/src/knowledge/safePath.ts` (4 importers to migrate to agent-tools) and the `PACK_TRANSIENT_STREAK` re-export in `packs/packPush.ts`.
- `MEM-G130` **MEM-14 knowledge-graph explorer: coded, unreviewed, never run (uncommitted).**
  - In `packages/knowledge-graph-view/src/explorer/*`: one node query drives both the list and the graph, plus a roving-focus list, a source and revision inspector, and missing and withheld nodes that cannot be inspected. 20 `knowledgeGraph.explorer*` keys are added in five locales.
  - Needs its first test run and a review.
  - The `explorerFixture.ts` / `surface/transit/testFixtures.ts` duplicate group must be merged.
  - Check that the frontend and VS Code hosts pass the translated labels; otherwise the view shows English defaults.
  - Unblocks MEM-14 acceptance.

### Agent runtime, desktop and VS Code `[agents]` `[platform]`

- `AE-G097` **[vscode] Verify commit latency on the original incident workload.** Release .287 compared warmed 32-frame and 7,212-frame (156,499,668-byte) journals with identical 11 KB checkpoints and production message and usage partitions. Across 300 transactions each appended 883,304 bytes and issued 60 main and 120 partition fsyncs. Durable batch p99 was 9.69 ms on the small journal and 8.33 ms on the large journal. The large journal measured 1 ms maximum serialization, 3 ms maximum fsync and 1.85 ms maximum event-loop delay. The remaining blocker is a trace from the original workload and filesystem where fsync reached 1,311 ms. [CI benchmark](https://github.com/SeanHogg/Builderforce.ai/actions/runs/49221513344/job/151427908864)
- `AE-G102` **[vscode] codex ACP logs `unknown variant 'max'` on every model refresh.** The codex binary's own models endpoint now returns reasoning effort `max`, which its parser rejects; we launch `npx -y @agentclientprotocol/codex-acp` (latest) and never send `max`. Our side is fixed (repeated stderr lines are logged once, clipped, then counted). *Blocker: an upstream codex release that accepts `max`.*
- `AVR-G001` **[vscode] PRD 49: what is left of methodology personas** (opened 2026-11-21, `docs/specs/make.md` PRD 49; the rest shipped 2026-11-24, see DONE.md). The shared gate, chat persona state, the host `personaRun`, the `models.policy` setting, `.gz` packs and `search_code` over `.gz` are done. Open:
  - **Composer role picker and run wiring (sequence 3.1).** The composer has no role picker, and `run.start` (`WebviewRunStart`) carries no role. Remaining work: a role picker beside `PersonaPicker` (`webview/src/chat/VsCodeComposer.tsx`) showing `ChatPersonaState.hints`; a `role` field on `run.start`, checked against the registry; the host calling `startPersonaRun` before `startRun` (`brainRunHost.ts`), saving through `saveChatPersona`, and passing `RoleWriteScope` to `writeAllowed`; the Continue button sending `{ text, role }`; `gateBlocked`/`gatePassed`/`unknownRole` copy in `brainChatLabels.ts` with all five `l10n/bundle.l10n*.json`; and `--bf-persona-*` tokens in `webview/src/index.css` for both themes.
  - **Methodology pack (done-check 4).** No pack builder reads plain Markdown: `packOfRoot` needs a reviewed knowledge root, and `.builderforce/` is a dot folder the indexer skips. A builder over `workspacePaths().methodology`, attached when `methodologyPackActive` holds, plus `methodologyPack.test.ts`, are still to do.
  - **ONNX routing (done-check 6).** `local-inference/src/catalog.ts:171-177` holds the ONNX rows back because no registered runtime loads ONNX. Routing to an engine that cannot run would offer downloads nothing can serve. *Blocker: an ONNX-capable runtime.*
  - **Manifest `locate` contract and starters (done-check 8).** The `locate` contract shipped with builderforce-webcontainers item 28 in 2026.11.11 (`locateManifest`, `packages/browser/src/manifest/locate.ts`; see its `DONE.md`): `.builderforce/builderforce.json` is canonical, a root manifest is read with a notice and never written, and bad `paths` fall back to defaults. Still to check: that the starters write their manifest to `.builderforce/`, and that this item can close.

- `AVR-G002` **The editor can act in a tenant where the person has no connections.** One VS Code session ran in tenant #1 as `contributor`, while its Kimi, Anthropic, MiniMax, Moonshot and xAI accounts and chats #195/#198 belonged to another workspace. *Blocker: which tenant the key is bound to and why it was selected needs the live membership and key rows.*
- `AVR-G003` **Direct calls for xAI, MiniMax, Moonshot and Anthropic accounts are not built.** The half-built attempt in a6937d561 was removed: only Kimi has a server credential source (`localCredential.ts`). Add a source per provider, then its runtime entry, to let these accounts run from the person's machine.
- `AVR-G004` **Shipped VSIX webview still calls `GET /api/boards/:boardId/swimlanes/:laneId/agents`.** The committed bundle `clients/vscode/media/webview/index.js` predates the board's move to `/lane-agents`. The route is kept as a cached compatibility shim in `boardRoutes.ts`; delete it once a rebuilt VSIX ships. *Blocker: VSIX rebuild and release is owned by the VS Code session.*
- `AVR-G005` **The chat journal rewrites whole rows.** `local-first-v3.journal` reached 226 MB, with a 1.25 MB chat row and 1.3 MB message rows rewritten by routine commits. Opening it is not slow (2.6 s fold), but commits take up to 1.5 s. Store large row payloads apart so a commit stays small.


RESOLVED 2026-11-01: length-prefixed frames make a torn tail detectable; the journal now carries a base-generation id minted per compaction (`mintJournalGeneration`), replacing `(ino, birthtimeMs)` identity; the EPERM-on-rename retry is bounded and falls through to keep the last-good copy; `storeContract.ts` documents that `read`/`scan` return live committed Maps. (Package-side changes shipped in this commit; verified by local-first `tsc` + 559/559 tests.)
- `AVR-G007` **A damaged journal is slow and quiet.** A refused open repeats its full load on every call (`durableLocalFirstStore.ts:251`), and a read-only window rescans the whole journal on every read (`:294`): remember the corrupt load by identity and size. A rebuild reaches only the host log, so show one notice that names the `.corrupt-` copy. The sidecar lists every row and event id and is parsed on each open: put size and mtime in a small header file. When both windows edit one row, the higher `version` wins silently: create a `SyncConflict`. *Blocker: operator cut this pass to data-loss fixes (weekly limit, 2026-11-01).*
- `AVR-G008` **Unattributed event-loop gaps.** 1028 ms during the first v3 import and 487 ms across 100 commits, with single commits at 19–34 ms. Instrument the stages. *Blocker: as above.*
- `AVR-G009` **Scans with no early exit.** `Transaction.scan` walks every type; `sendMessages`, `dropPending`, `chatSyncHost` and `chatSync.ts` repeat it, and `localAuditStore.ts` still lists whole types. A per-type index and a stop-returning visitor remove them. A 13,970-message transcript read takes about 400 ms. *Blocker: as above.*

RESOLVED 2026-11-01 (commit 67f461953): the identity bind in `brainRunHost.run` is now bounded (a documented upper bound in ms), so a slow/unreachable identity endpoint cannot stall the run indefinitely; on timeout the run proceeds on the local/unbound path.

RESOLVED 2026-11-01 (commit 67f461953): the pending-turn wiring and `servedBy` are colocated with `usePendingTurns`; `UNUSED_STORE` is now a single shared export (`composer/unusedDraftStore.ts`) imported by all three consumers; the two `clone` definitions were folded into one shared module.
- `AVR-G010` **The creation canvas shows no immediate bubble and no live model.** `creation-canvas/BrainSurface.tsx` takes `messages`, `trace` and `running` from the run store, so `pendingTurn` and `servedBy` never reach it. The run store needs to carry both. *Blocker: operator cut this pass to data-loss fixes (weekly limit, 2026-11-01).*
- `AVR-G011` **The pre-v3 store files stay on disk after import.** `local-first-v2.journal` and `local-first-v1.json.pre-v3` are the rollback copy (about 230 MB on one machine). Delete them on open once v3 has shipped. *Blocker: one release of v3 in the field.*
- `AVR-G012` **`createIndexedDbLocalFirstStore` reads and rewrites the whole snapshot per call.** `packages/local-first/src/indexedDb.ts`: web work management and Rovr scale with store size, as the VSIX did. Needs per-row persistence or a delta frame. *Blocker: not started; needs an IndexedDB schema change outside the VSIX fix, and an operator call on when.*
- `AVR-G013` **Local tool turns answered in prose are accepted.** `answered` in `localFirstTransport.ts`; the 0-tool case scores healthy. *Blocker: product decision on holding the first delta.*
- `AVR-G014` **Ollama loaded at a larger `num_ctx` overstates our window.** *Blocker: move to `/api/chat` or an upstream route.*
- `AVR-G015` **Windows command routed to bash loses backslashes** (`packages/agent-tools/src/node-posix-shell.ts`). *Blocker: a trace of the routing decision.*
- `AVR-G017` **Spawn's installers are unsigned and have no updater.** Windows and macOS signing are wired through the shared composite actions in builderforce-inference. Tauri updater signing isn't. *Blocker: signing secrets in builderforce-spawn.*
- `AVR-G019` **Phase 3 browser/VM host.** *Blocker: prompt-injection defence first.*
- `AVR-G020` **pi-tui is the last `@mariozechner/pi-*` dep.** 23 importers left; migrate to Ink.
- `AVR-G021` **Engine convergence:** sandbox-aware provider; `read`, `exec`, `process` stay native; `RelayTaskEngine`.
- `AVR-G022` **Portal channel config flows up only;** `channel.configure` doesn't exist. *Blocker: a running on-prem host.*
- `AVR-G023` **`@builderforce` participant forgets tool work after restart;** native sessions tab needs the proposed API; sign-in untested. The credential exists now (2026-12-16): the QA account (`BF_QA_EMAIL` / `BF_QA_PASSWORD`) mints a workspace token through `qa-e2e` `bench:token`, which the harness probe (`clients/vscode/harness/probe.ts`) can read as `BF_EDITOR_KEY`. (*blocker: the native sessions tab needs the proposed `chatSessionsProvider` API, which a packaged stable VS Code refuses.*)

### Unified platform `[platform]`

Source: [unified-platform-gap-review.md](../specs/tasks/unified-platform-gap-review.md) (2026-11-26). Each entry below lists what is wrong, then the fix.

- `UP-G001` **Starter kit and `AppBlueprint` are two shapes, and the manifest has no model, knowledge or IDE-component sections.**
  - The shapes are `ide-templates` kits plus the `builderforce.json` v1 manifest on one side, and `creation-canvas-contract` `AppBlueprint` on the other, bridged by `manifestToBlueprintOverrides`.
  - Fix: one environment manifest, from which `AppBlueprint` is derived.
- `UP-G002` **The Create launcher and Canvas App surface share a starter-kit picker.** The picker and the editor's `/starter-kit` command take their choices from `ide-templates`. The selected kit composes the same files and manifest for browser workspaces, hosted workspaces and files in an editor folder. The shared project-type registry also offers Roblox in the editor and Movie or Video in the editor and Canvas. Movie or Video opens a new timeline.
- `UP-G003` **Shell logic is implemented twice.**
  - The web uses `browserRuntime/workspaceShell.ts`; VS Code uses `src/tools/localShell*.ts`.
  - Fix: one `ShellPort` with WebContainer and local adapters.
- `UP-G004` **The chat composer and view are implemented three times.**
  - Web: `ChatInput`, `CanvasChatSurface`. VS Code: `webview/chat/VsCodeChat*`. Chrome: `sidepanel/ChatView`.
  - Fix: move the composer and view into `brain-ui` and delete the copies.
  - In the web workspace the copies are `BuilderAgentPanel.tsx` and `CanvasChatSurface.tsx`. Converge them as one `AgentChatSurface` with a `ChatTransport` (HTTP or VS Code postMessage). This is the chat step of the workspace convergence (`UP-G019`–`UP-G021`).
- `UP-G005` **No code or runtime debugger, resource monitor or database explorer exists in any host.**
- `UP-G006` **The studios live only in `frontend/src/components`.**
  - These are AI Training, Finetune, Benchmark/Eval, Deployment and Security scan. VS Code mounts only Evermind.
  - Fix: extract them as packages and mount them in every host.
- `UP-G007` **Two security engines have no shared policy model.**
  - They are `packages/code-shield` and the webcontainers `src/security` Shield/egress.
- `UP-G008` **There is no host-adapter seam for UI or workspace services.**
  - VS Code reuses the frontend by compiling `creation-canvas/**` through Next shims.
  - Packages are source-only, so there is no runtime SDK.
  - Fix: a `workspace` port, an event bus and component contracts, following the pattern of `agent-run/surface.ts` `RunPorts`.
- `UP-G009` **Agents cannot reach what the UI can do.**
  - Canvas and build tools execute in the frontend (`canvasAiToolExecution.ts`), so MCP, REST and CLI cannot call them.
  - `/sdk` is an LLM gateway client only, and there is no event bus.
  - Deploy and operate slice is done: `site.*` MCP/REST tools. Canvas and build tools still execute only in the frontend.
- `UP-G010` **The Idea → Reach lifecycle exists only on the web.**
  - VS Code has no stage model.
- `UP-G011` **The run target registry is too narrow and lives in the wrong place.**
  - It has only `browser` and `container`, with no `cloudflare` or `native`.
  - It lives in `frontend/src/lib/runTarget`, not in a package.
- `UP-G012` **No runtime capability matrix is published to kits.**
  - Nuxt and SQLite are missing in webcontainers.
- `UP-G013` **There is no kernel interface over the existing runtime services.**
  - The services exist: the memory manager, scheduler, Shield, snapshots, recovery and manifest capabilities.
  - Missing: a unified capability manager, hard per-process limits and a hibernate lifecycle state.
  - There are no runtime benchmarks; the webcontainers `scripts/benchmark` time only the repo's tests and build.
- `UP-G014` **Four local-inference stacks exist.**
  - They are Rust `bfi-*`, `bfi-web`/`bfi-node` (copied into Builderforce.ai/packages), webcontainers `src/inference` + `kvcache`, and `packages/local-inference` + `model-catalog`.
  - KV/prefix-cache logic exists in both TS and Rust.
  - Fix: one engine and one catalog.
- `UP-G015` **Synapse Code-OSS rollout is open.** The Tauri Synapse app was removed on 2026-11-27. The build recipe is in `builderforce-inference/app`. The replacement targets these capabilities.
  - runs the unchanged Builderforce VSIX (agent runtime and code visualizer), with the proposed API `chatSessionsProvider` enabled for it;
  - ships the Spawn extension (`UP-G017`);
  - offers three AI-model project types: Scratch, Existing model and Knowledge pack (as starter kits, `UP-G002`);
  - takes extensions from Open VSX and from manually installed VSIX files (the Microsoft marketplace is not licensed for forks).
  - Downloads: there is ONE desktop download (2026-11-29). Spawn is a project type of Synapse, not a separate app.
    - The `@builderforce/desktop-installers` contract (`pickDesktopInstallers`, `SYNAPSE_REPO` = `builderforce-inference`) feeds `/api/spawn/downloads`.
    - That route feeds the one `DesktopDownload` component, used on the Spawn and marketing pages. Its fallback is `builderforce-inference` `releases/latest`.
    - Headless `bfi`/`bf-context` releases stay `--latest=false`.
    - The product name and copy stay "Synapse".
  - Design: [synapse-vscode-fork.md](../specs/tasks/synapse-vscode-fork.md). Repo `builderforce-inference/app` (user, 2026-11-27).
  - Shipped: batch 1 (the extension API, the Spawn extension and the runtime-id rename) and batch 2 (the AI project types). See DONE.md.
  - CI built Apple Silicon and Intel macOS DMGs, a Linux Debian package and a Windows installer, each with both extensions. The public release is gated on the production API migration. [Four-platform verification](https://github.com/SeanHogg/builderforce-inference/actions/runs/46077559263)
- `UP-G017` **The editor registers Roblox projects when the Spawn extension is installed.** The Spawn VSIX builds successfully. Public distribution through Synapse and retirement of the standalone app follow the installer rollout. The `builderforce-spawn` repo owns `bf-roblox` and keeps `bf-cloud`, `bf-vault`, and the Tauri shell during the transition.
- `UP-G018` **The rebuilt Teach-once, Self-Directed Agents and phone approvals are not yet in users' hands.** The code is shipped (see DONE.md). Nothing reaches users until three steps happen, all release steps rather than code:
  1. A `builderforce-inference` headless release publishes the three `bf-teach-helper` binaries. The workflow signs and verifies the macOS helpers before publishing the draft. *Blocker: the Apple Developer ID signing secrets and the release tag.*
  2. The VSIX packaging job runs `node packages/bf-teach-helper/fetch.mjs` to vendor the published helpers into `clients/vscode`.
  3. A VSIX release.

  Without the binaries the Skills view shows "Not available on this system". The macOS binaries also need signing for the Accessibility and Input Monitoring permissions.
- `UP-G020` **The Web IDE is a separate route from the Canvas and Studio sessions.**
  - Done 2026-12-02: the Media lens ships as `/media/<sessionId>` (one row in `lib/canvasLens.ts`), so Canvas, Studio and Media are three lenses over one mounted board. `/p/` is the public poll route, so lenses keep one path per lens (`/create`, `/studio`, `/media`) rather than one `/p/[id]?lens=` route.
  - Done 2026-12-02: a plain `/studio/project/<id>` link opens the project's board in the Studio lens (`StudioProjectRoute` → `BuildCanvasRedirect` with `lens="studio"`). The session ↔ project link already existed (`ensureIdeProjectForStorage` then `creationSessionsApi.openIdeProject`), so no data-model change was needed. The IDE page is still the fallback when the board can't be resolved.
  - Open (narrower): chat (`?chat`/`?ticket`) and Publish (`?panel`/`?prescription`) deep links still render the IDE page until the board reads them.
- `UP-G021` **The VS Code webview cannot host the web workspace.**
  - Done 2026-12-02: the webview already mounts the web `CreationCanvas` (`clients/vscode/webview/src/WorkspaceApp.tsx`) with every surface, so no new adapter was needed. `builderforce.openAppWorkspace` (BuilderForce: Open App Workspace) opens the `app` surface (files, run, Publish).
  - The runtime needs no COOP/COEP (`builderforce-webcontainers/packages/browser/src/host.ts:58`: no cross-origin isolation headers, no SharedArrayBuffer), so the earlier risk does not apply.
  - Decision: `VsCodeChatSurface` stays on purpose, because its runs live in the extension host. This is not a gap.

### MCP consolidation `[platform]` `[agents]`

Source: [platform duplication audit §1](../specs/tasks/platform-duplication-audit.md#1-mcp).

**Closed 2026-11-27 — see [DONE.md](../../DONE.md#-resolved-2026-12-02--gap-register-accuracy-review).** All 24 MCP consolidation findings (MCP-G001–G024) are accounted for; the per-gap table moved there.

The agent-runtime docs command queries the published documentation sitemap through the shared in-process MCP transport. Its interactive ACP client can forward explicitly selected VS Code MCP configurations to supporting peers. The built-in ACP bridge uses Gateway-managed tools and rejects session-supplied server definitions.

Browser preview tools and the WebContainer environment agent host now run tool calls through a tab-local MCP transport. Platform MCP serves the gateway catalog, including the `runtime.agents.*` declarations. Model function calling at the native inference boundary carries the MCP-derived schemas into the model and returns proposed calls to the host.

### Code index consolidation `[platform]` `[agents]`

Source: [platform-duplication-audit.md §2](../specs/tasks/platform-duplication-audit.md) (2026-11-26).

The audit found 13 implementations. On a single machine, three hosts could index the same repository.

The TypeScript `@builderforce/agent-tools/node-code-index` combines the following components.
  - agent-tools WASM tree-sitter, extended to 11 languages;
  - a port of the bf-index chunk rules;
  - packages/code `/graph` as the graph and map;
  - the memory knowledge-index as the store and search.

  It runs on every host, with a benchmark gate before bf-index is retired.

Gaps:

- `CIX-G004` **5 symbol parsers exist**: native tree-sitter (11 languages), WASM tree-sitter (7), regex, the TS compiler API and regex relations.
  - Done in code 2026-11-29: one parser remains, `packages/code` `/parse` (WASM tree-sitter, 11 grammars, plus the regex fallback). `ast-parser.ts` and the agent-tools native copy were already gone. The pass split the modules: `symbolTypes.ts` holds the vocabulary, `node/grammars.ts` is the grammar registry as data, `node/wasmLoader.ts` holds the loaders, and `node-tree-sitter.ts` shrank from 372 to about 140 lines. The manifest consumers (`copy-tree-sitter-wasm.ts`, vscode `esbuild.mjs`) were repointed. Rust `lang.rs` stays (CIX-G016); fixture parity with it is not added.
- `CIX-G005` **3 chunkers exist, and only the native `bf-index` embeds code bodies.** The editor index holds cards only.
  - Coded 2026-11-29, not yet verified or released: `packages/code` `/chunk` is the one code chunker (the `chunk.rs` rules ported: symbol-less `code` gap windows, `text` for a file with no definitions, members of an oversized container chunked even inside its header, a member-less oversized container windowed). Memory `knowledge-index/chunkRecord.ts` owns the chunk doc id and text (no storage format change), and `node-code-index` uses it. Layout fixture: `packages/code/src/chunk/chunk.fixture.json`.
  - Open: memory must be released before the Builderforce.ai consumers can import `chunkRecord*`. The editor card index (`hostKnowledgeIndex`) does not ingest chunk records; the approved design keeps cards and chunks in separate files (audit §2.5.6), so that wiring belongs to the index step. Rust `chunk.rs` does not read the fixture (the two repos cannot read each other's files in CI): hard-code its cases in a `chunk.rs` test, as `rrf_matches_shared_fixture` does. `extractSpans` cannot tell "grammar, zero definitions" from "no grammar", so a short zero-definition source file is still windowed where `chunk.rs` would drop it.
- `CIX-G007` **6 lexical engines and 5 tokenizers exist.**
  - Coded 2026-11-29, not yet verified or released: `codeTokenize` (memory knowledge-index) is the one TS tokenizer; the repo-map `searchTerms`/`splitIdentifier` are deleted and `searchRepoSymbols` ranks with memory `LexicalIndex` (BM25). Left by design: Rust `terms.rs` + FTS5 (CIX-G016), `packages/prefetch/lexical.ts` (intent tokenizer), ripgrep and provider search. Behaviour change: a repo-map query now also tokenizes non-ASCII identifiers and digit-leading words, and a name hit is BM25-weighted, not a fixed +2/+1.
- `CIX-G008` **4 RRF/fusion copies exist.**
  - Found 2026-11-29: no TS copy remains outside memory `fusion.ts` (`cloudRepoMap`, `searchService` and `agent-tools` already import it); shared fixture `rrf-fusion.json` added, and Rust `search.rs` mirrors it in `rrf_matches_shared_fixture`. The fixture lives in the memory repo and the Rust test hard-codes the same case, because the two repos cannot read each other's files in CI.
- `CIX-G012` **4 embedding models are in use, with no shared fingerprint policy.** The never-offered Synapse embedder slot was removed on 2026-11-27.
  - Push 2 is held at `c:/code/agentic/held-migrations/1372_*` (outside the repo; `check-migrations` rejects stray `.sql`). Name collision: `api/migrations/1372_preview_resource_leases.sql` already exists, so the held file needs the next free number. Apply it once 1371 and this Worker are live and the KV flags `mem:backfill:fp:drained:{agent_memory,project_facts}` are true. Move it into `api/migrations` with its Drizzle patch.
  - Done in code 2026-11-29, not yet compiled or run: the one model is Bonsai 4B on `bfi` (decision 2026-11-29). `bfi` had no hidden-state call — `bfi serve`'s `/v1/embeddings` mean-pooled the token-embedding table, with a hash fallback — so the engine gained one recipe (`bfi_models::embed`: tokens plus end token, last token's state after the output norm, L2; width read from the GGUF) behind `Model::embed_last`, `Session::embed`, `BfiEngine.embed` in `bfi-node` and `bfi-web` (CPU backend only), and `Engine::embed`. One fingerprint (`emb1|vendor|model|revision|dimension|pooling|l2`) and one stale rule live in builderforce-memory (`fingerprint.ts`); the declared chain is data there too (`embedderChain.ts`: Bonsai, then the Worker's Workers AI bge-m3 failover with its own fingerprint). The editor, the workspace code index and the on-prem index take the chain's warm source (`bonsaiEmbedderSource`); the Worker API uses the declared failover. Deleted: the Evermind, Ollama and BGE embedders, `onPremCodeEmbedder`, `batchEmbedder`, local-inference `embed.ts`, `bf-index`'s fastembed `LocalEmbedder`, and `scripts/benchmark-code-index-dense.mjs` (it measured the removed BGE paths; re-run its comparison against Bonsai on a live model).
  - Open, found while doing it: (1) the vendored `packages/bfi-node` addon predates `embed`; run `node scripts/vendor-bfi-node.mjs` after building, or the editor reports `bfi_embed_unsupported`. (2) Memory and Builderforce.ai consume memory by version, so the new exports need a memory release and a bump in api, agent-tools, the editor and agent-runtime. (3) The GPU-resident engine reads back logits only, so embedding runs on the CPU backend; Bonsai 4B is 2560-wide f32 (about 10 KB a chunk) and a 1-bit 4B CPU forward is slow per chunk — measure first-index time before leaving it on by default. (4) Bonsai is a chat model, not a contrastively trained embedder: retrieval quality is unmeasured. (5) Push 2 of the fingerprint move is HELD (see the next bullet): apply `1372` only after the deploy is live and the sweep has drained. (6) The Worker's general `/v1/embeddings` gateway catalogs (OpenRouter, Voyage, the other Workers AI BGE sizes) still name hosted models: a pass-through product catalog, not a store of ours. (7) `agent-runtime` `embeddings.ts` still offers `provider: "local"` (node-llama-cpp over a user-supplied GGUF path, `embeddinggemma` by default): its memory index records a fingerprint, but it is not a chain link. `builderforce-inference/Cargo.lock` still lists `fastembed` until the next `cargo` run. The new memory exports (the hosted-provider chain data) and a released `@seanhogg/builderforce-brain-embedded` with `createBfiEmbedder` must ship before `agent-runtime` and `memory-lancedb` can build (item 2).
  - Done in code 2026-11-30, not yet compiled or run, outside the api:
    - `builderforce-spawn`: the `fastembed` workspace dependency was declared and used nowhere (no Rust source, no `Cargo.lock` entry) and Spawn has no vector store, so it is deleted and there is nothing to route. `bf-compress` no longer reads `FASTEMBED_CACHE_DIR` or defaults to `.fastembed_cache` (now `BF_COMPRESS_CACHE_DIR`, else `.bf_cache`).
    - One shared bfi host in `agent-tools` (`knowledge/index/hostEmbedder.ts`, node-only `node-bfi-host`): the addon resolver, the model file store (moved from the editor's `hostBfi/modelFiles.ts`), the embedding host and the embedder entry (`configureHostEmbedder`, `hostEmbedder`). The editor's `nativeEngine.ts`, `modelFiles.ts` and `embedderPort.ts` are deleted and the editor and `agent-runtime` both use it. The addon copy step is one script (`scripts/lib/copyBfiAddons.mjs`) for the editor's `out/` and the agent runtime's `dist/bfi-node/`.
    - `agent-runtime` has the Bonsai embedder by default: the first request configures it, the addon ships in `dist/bfi-node/`, and the model downloads once to `~/.builderforce/models/bfi` (`BUILDERFORCE_EMBED_MODEL_DOWNLOAD=0` opts out). No addon or model degrades to exact + lexical and is logged once (`embedder_no_native_bfi`, `embedder_model_not_cached`, `embedder_model_download_failed`).
    - brain-embedded `createBfiEmbedder` is kept: the editor and `agent-runtime` consume it through the shared host. No browser-side semantic search embeds today (frontend, webview, studio and brain-embedded were searched), so no browser consumer exists to migrate.
    - The hosted embedders (`openai`, `gemini`, `voyage`) are chain data in memory (`HOSTED_EMBEDDER_PROVIDERS`, `hostedEmbedderLink`). `agent-runtime`'s three per-provider files are one wire-format file (`embeddings-hosted.ts`) that names no model, its memory index records the chain fingerprint (`embedding-fingerprint.ts`) and rebuilds on a missing or non-current one, and `memory-lancedb` records and checks it beside its table (`fingerprint.ts`) and re-embeds from the stored text on a mismatch.
  - Done in code 2026-11-29 (push 1 of the pgvector move), not yet compiled or run: `agent_memory`, `project_facts` and `run_delta_findings` keep ONE vector (`embedding_1024`, the width of the chain's cloud link) and ONE fingerprint column (`embedding_1024_fingerprint`, `embedding_fingerprint` on the findings), added by expand migration `1371_embedding_fingerprint_expand.sql`. Writes go only through `knowledgeEmbedder.embedCloudTexts` (the chain's api link) and stamp the fingerprint; recall reads a row only when its fingerprint is current (`isFingerprintCurrent`), so a NULL or foreign stamp is stale and left to the lexical arm. The bounded, resumable sweep (`memoryEmbeddingBackfill`: keyset claim of stale rows, 8 batches of 64 per store per run, KV cursor and drained flag under new `mem:backfill:fp:*` keys) re-embeds every stale row, including every row that exists today, through the chain. Deleted: the 1536 paid space (`MEMORY_EMBEDDING_MODEL`, the OpenRouter pin, `MemoryVectorSpace`, `embedInFirstSpace`, the dual-read, `annAcrossSpaces`, the paid sweep), the `e3_free_embeddings` cost lever, and the model strings in `embeddingVendors/cloudflare.ts` (its default model and width are now read from the chain). The repo-vector R2 object and the semantic chat cache key now carry the fingerprint, not a model name. Held contract migration `1372` (drops `embedding`, `embedding_model`, `embedded_at`, `embedding_1024_model`, `run_delta_findings.embedding_model` and their indexes; refuses to run while any embedded row has no fingerprint) waits in the scratchpad `held-migrations/` with its Drizzle patch, because `api/migrations` is the only applied track.
- `CIX-G016` **Verification complete. Keep the native index.** The full lexical comparisons matched all 5,385 hired.video files and all 19,383 Builderforce.ai files. Native used less memory in both runs and found 12 of 15 low-overlap judgments in the top eight to TypeScript hybrid's 9. The headless TypeScript path uses the cached BGE checkpoint from the judged harness. [Audit §2.5](../specs/tasks/platform-duplication-audit.md#25-target-design-one-code-index-every-host)
- `CIX-G017` **API `knowledge.search` searches SOPs and docs (`recallSops.ts`), but its name suggests code search.**
  - Done in code 2026-11-29: renamed `docs.search`. The old name resolves through the `toolAliases.ts` table (`knowledge_search`, `builtin_knowledge_search`), read by the last tier of `resolveAdvertisedToolName`. `knowledge.create` keeps its name. No i18n label exists for the tool.
- `CIX-G024` **Hand-written path normalizers.** Queued after step 5. [Audit §2.6](../specs/tasks/platform-duplication-audit.md#26-gaps)
- `CIX-G025` **Hand-written containment checks.** Includes the private `resolveToCwd` in `agent-runtime/src/agents/sandbox-paths.ts`.
- `CIX-G026` **Hand-written directory walkers.** Queued after step 5.
- `CIX-G027` **Split dot-directory policy.** Queued after step 5.
- `CIX-G030` **In flight 2026-11-28: review follow-ups to the G018–G023 batch.**
  - Native `write` probes the whole existing file for its line endings (`native-file-tools.ts` `providerFor` passes the read cap of `WHOLE_FILE`).
  - The `fileCategory.ts` fold dropped `third_party` from generated segments.
  - The native image branch ignores staged writes.
  - A non-image binary file is read twice.
  - The `sandboxWorkspaceFs` header comment is stale.
- `CIX-G031` **In flight 2026-11-28: agent-runtime e2e tool-schema tests fail on main.** These failures predate the G018 batch.
  - Failing tests: "avoids anyOf/oneOf/allOf in tool schemas" and "removes unsupported JSON Schema keywords for Cloud Code Assist API compatibility". The `ask_human` `kind` source is fixed: `builderforce/tools/ask-human-tool.ts:21` now uses `optionalStringEnum`, not a `Type.Union` (2026-12-02 review; re-run the two tests to confirm).
  - Also: `sandbox/registry.test.ts` "keeps both container updates under concurrent writes" fails on Windows.

### Inference, catalog and routing consolidation `[platform]` `[agents]`

Source: [platform-duplication-audit.md §3](../specs/tasks/platform-duplication-audit.md) (2026-11-26).

Target survivors, one per job:

| Job | Survivor |
|---|---|
| Engine | Rust `bfi-*`, vendored into Builderforce.ai |
| Local catalog, fit and plan | `local-inference` |
| Cloud catalog | one generated `model-catalog` |
| Routing | `model-router` |
| Prefix cache | Rust `prefix.rs` |
| Weight store | one machine store, `~/.builderforce/models` |

Gaps:

- `INF-G022` **The duplicate-implementation check cannot measure builderforce-inference (found 2026-12-23).** `scripts/check-duplicate-implementations.mjs` resolves `REPO` to Builderforce.ai (cwd ignored, so `--base` is looked up in the wrong repo) and parses only JS/TS (oxc). Rust work in builderforce-inference therefore has no measured before → after duplicate counts, which the working agreement requires. Fix: a `--repo` flag plus a Rust parse port (e.g. tree-sitter-rust or `syn` via a small helper binary) feeding the same grouping.
- `INF-G024` **The macOS `bf-teach-helper` has never compiled (found 2026-12-23).** `builderforce-inference/crates/bf-teach/src/mac/mod.rs` has 21 errors against `accessibility` 0.2 (missing `element_at_position` / `focused_uielement`, `ok_or_else` on a Result), so the bfi CLI release ships the helper for Windows only. Fix after the duplicate consolidation touching `bf-teach/src/{mac,win}` lands; prove it with the release workflow's `dry_run` macOS legs.
- `INF-G001` **The vendored `bfi-web` is stale**: 2026.10.10, while the crate is 2026.10.12. It has no drift guard.
- `INF-G003` **Three prefix-KV caches; one Rust owner chosen (user, 2026-11-29).** `bfi-runtime/src/engine/prefix.rs` (multi-entry, native only), `bfi-engine/src/chat.rs` (single slot, web and node) and brain-embedded `execution/kvcache` (TypeScript, no engine feeds it). In progress: prefix.rs moves to one shared crate, `chat.rs` is rewired onto it with a budget option and a reuse signal, and the TypeScript prefix path is deleted. The other kvcache modules (quant, compatibility, runtime, paged, advanced) are kept and wired into engine load and reuse decisions; any Rust API they still need is added in the same pass. **TS side done (2026-11-29):** the prefix path is deleted, `pageEngines/bfiKvPlan.ts` sets the compatibility key (the reuse-or-reload decision) and the paged/quant prefix budget, and the perf harness reads `usage.reused_prefix_tokens`. **Rust side done (2026-11-29, bfi 2026.10.13):** the one owner is `crates/bfi-prefix`; bfi-engine `chat.rs` runs on it; it adds `prefixCacheBudgetBytes`, `reusedPrefixTokens` and `kvDtype`. No GPU device check has been run for KV export/import, and the bfi-node and wasm builds have not been built. TS now passes the planned `kvDtype` (`bfiKvPlan.ts`). Its `BfiLoadOptions` is a local copy because the vendored `packages/bfi-web` is still at 2026.10.10. After the bfi release (builderforce-inference tag), re-vendor with `scripts/vendor-bfi-web.mjs` and import the type in place of the copy. Paged block KV is done in Rust (bfi 2026.10.14, uncommitted): `kvPageTokens`, a page store in `bfi-prefix/src/paged.rs`, a shared page stored once, LRU over leaf pages. The GPU page path has not run on a device. Still to do: TS passes `kvPageTokens` from `paged.ts` (an agent launch was refused by the permission check; waiting on the user). Speculative decoding is done in Rust (`draftModel` load option, `speculative.draftLen`, result `speculative {proposed, accepted}`, tested on CPU only). It gives no speedup on WebGPU until there is an all-rows verify kernel. The bfi-web and bfi-node glue has not been built. TS `advanced.ts` still has to pass `draftModel` and `draftLen` (waiting on the user, like `kvPageTokens`). Still to build after that, with no blocker: batched chat (`chat_batch`) and a sparsity toggle. `paged.ts`, `advanced.ts` and `runtime.ts` stay simulation-only until those exist. `lru.ts` stays because `paged.ts` uses it.
- `INF-G020` **God files found in the restructure review (2026-11-28):** `packages/studio/src/react/components/StudioPanel.tsx` (1253 lines) and `frontend/src/lib/browserRuntime/workspaceShell.ts` (429). Split each into a container, hooks and a typed client. `bfiEngine.ts` (430) is being split with INF-G003.
- `INF-G005` **About 9 model catalogs exist**, and agent-runtime hard-codes context windows and prices (`models-config.providers.ts`, `*-models.ts`).
- `INF-G007` **3 fit/hardware-budget implementations exist** (Rust `bfi-runtime` fit and `kv_plan`, TS `local-inference/fit.ts`, webcontainers `adaptive/`). The `bf-local` copy was deleted with Synapse.
- `INF-G008` **About 10 model pickers exist.** The api pickers (`pickCloudModel`, `byo*`, `poolRouting`, `proxySeed`) sit outside `model-router`.
- `INF-G009` **3 response-cache implementations exist**: the api `*Cache.ts` files, and the memory `ResponseCache`/`SemanticCache`.
- `INF-G010` **6 Ollama clients exist.**
- `INF-G011` **8 weight stores exist on one machine.**
  - The same Bonsai GGUF can be stored up to 3×.
  - VS Code `globalStorage/local-models` duplicates the machine store `~/.builderforce/models`.
- `INF-G013` **Model ids and context defaults drift.**
  - Bonsai is `bonsai-1.7b-q1_0` in one place and `Bonsai-1.7B-q4-ONNX` in another.
  - Context-window defaults are 128000, 32768, and 1024–4096 in different places.
- `INF-G014` **agent-runtime uses node-llama-cpp as a second native GGUF engine**, beside `bfi-node`.
- `INF-G016` **The memory-engine GGUF export cannot be run by llama.cpp**, and the docs may imply that it can.
- `INF-G019` **Contract step: drop the `synapse` runtime-id aliases** (normalizer branch, deprecated setting, Chrome old-key read, API accept) one release after push 1.
  - The production API health check on 2026-11-27 returned `e56a790e6`, which predates the migration in `b549e4563`. The deploy was skipped in the main release workflow. The VSIX, embedded Brain package and Synapse publishing jobs now check that the production API includes the migration. [Release workflow](https://github.com/SeanHogg/Builderforce.ai/actions/runs/46043101453)
  - **Accepted rollout risk:** new clients write `bfi-serve`, so shared or synced data (model refs, telemetry, stored engine names) is unreadable by clients one release behind. Ship order is API first (it deploys on push to main, together with the frontend); release the VSIX, Chrome and the npm `brain-embedded` only after the API is live.

### Own-model continuity review — 2026-12-23 `[platform]` `[agents]`

Review of knowledge → dataset → train → eval → register → serve → agent use across the Web, the API, the VSIX, Synapse and `bfi`. The one working chain is: browser Evermind LoRA → merged `.evermind` → `tenant_model:<slug>` → explicit pin through the cloud gateway. Most entries below wait on one decision (OWN-G001).

- `OWN-G001` **There are three separate "own model" paths, and none of them is canonical.** They are project Evermind (`project_evermind:`), the Studio publish (`tenant_model:`) and the LoRA job that feeds a workforce agent (`r2_artifact_key`). Evermind is a TS architecture that `bfi` cannot load: `bfi` reads only qwen3/qwen35 GGUF (`builderforce-inference/crates/bfi-models/src/arch.rs:106`). bfi's `docs/PRD-native-engine.md:75-76` lists training and our own model registry as non-goals. **Decided by the user on 2026-12-23:** unify all of it, and enterprises fine-tune every format (Evermind, ONNX, LoRA, GGUF and others). The end-state design is [own-model.md](../specs/own-model.md). In progress: phase 1 (the contract package, artifact storage and registry) and phase 4a (one model store, and bfi-serve as a provider).
- `OWN-G002` **Knowledge never becomes a training dataset.** BFKP packs, `agent_knowledge_chunks` and project facts feed retrieval only. `ideDatasets` rows come only from `/datasets/import` and `/datasets/generate` (`api/src/presentation/routes/ideRoutes.ts:945,986`). `GET /api/dataset/sft|dpo` (`api/src/application/dataset/trainingDataset.ts`) emits `{prompt,completion}`, has no UI, and doesn't match the `{instruction,input,output}` JSONL the browser trainer reads (`frontend/src/lib/training/browserLoRATrainer.ts:85`). No train/held-out split exists anywhere. Fixing it unblocks AI-11 and AI-12.
- `OWN-G003` **Fine-tune evaluation never runs the trained model.** `POST /api/ide/training/:id/evaluate` (`ideRoutes.ts:1281-1312`) prompts a generic gateway model "as a fine-tuned agent for <base>". It ignores `r2_artifact_key`, scores the first 10 training rows, and returns a neutral 0.5 when there is no judge key (`application/finetune/evaluateFinetune.ts:53,90`). The publish gate is sent `maxPerplexity:1000, minTop1Accuracy:0`, and its held-out corpus is a placeholder i18n sentence (`frontend/src/components/AITrainingPanel.tsx:305`). `GET /api/eval/variant-compare` has no caller.
- `OWN-G004` **A LoRA adapter is stored but never loaded.** `ideAgents.r2ArtifactKey` and `inferenceMode='lora'` are only a label (`api/src/application/agent/agentPrompt.ts:72`). The gateway workforce expansion uses the base model plus a persona (`gatewayChatSupport.ts:107-111`). agent-runtime stores `loraArtifactKey` (`agent-runtime/src/commands/workforce-agent.ts:153`) and never reads it. `bfi` has no adapter loading.
- `OWN-G005` **A tenant's own model can't run on the device.** The local catalog is fixed HF rows (`packages/local-inference/src/catalog.ts:105-200`). `bfi serve /v1/models` lists only GGUFs in its store. Evermind GGUF exports carry an architecture that bfi rejects. `model-catalog` has no `bfi-serve` BYO provider (`packages/model-catalog/src/providers.ts:18-20`), and `model-router`/`learned-routing` don't know `tenant_model`, so published models are reachable only by explicit pin, never by routing.
- `OWN-G006` **The VSIX and `bfi` use different model stores.** The VSIX uses `globalStorage/local-models/bfi` (`clients/vscode/src/hostBfi/runtime.ts:110`); `bfi` uses `~/.builderforce/models` (`crates/bfi-runtime/src/store.rs:8`). A model downloaded by one is invisible to the other. Fix: one store path owned by `local-inference`.
- `OWN-G007` **Synapse/VSIX project types don't run the model journey in the editor.** `ai-existing` opens the external browser (`packages/ide-templates/src/projectTypes.ts:97`) even though the webview already compiles `AITrainingPanel`. `ai-scratch` only focuses `builderforce.evermind`, which is hidden without `capability.evermind`. On the web, only `movie` has a `canvasStarter`, so AI project types can't be started there either (`frontend/src/lib/useCanvasProjectStarters.ts:7`). The in-webview training worker has no `blob:` wrapper like `pageEngines.ts:41-56`; this is unverified at runtime.
- `OWN-G008` **"Train Private Model" (VSIX) is a dead end.** `trainPrivateModel.ts:27-39` trains on Teach recordings against a user-supplied `builderforce.agents.modelFile`. Nothing produces that file, and nothing in routing reads the output. The command is gated on the Teach helper binary (`package.json` `when: builderforce.agents.supported`), so Linux loses it.
- `OWN-G009` **Missing ladder rungs: continued pretraining (CPT), Kaggle/Colab notebook export, and hardware-fit on the web.** There is no CPT code anywhere. "Notebook" is only the canvas kernel. The web probes WebGPU only; `local-inference/src/fit.ts` is not used by the frontend. Base models are limited to three tiny Evermind sizes (`frontend/src/lib/types.ts:168-172`).
- `OWN-G010` **The run ContextPack `recall` slot is empty on every host.** See `api/src/application/runtime/cloudAdapter.ts:98`, `packages/brain-embedded/src/run/contextSource.ts:14-18` and `agent-runtime/src/run/onPremRunPorts.ts:18`. Tenant knowledge reaches runs only through tools, plus a lexical `agent_knowledge_chunks` recall for workforce models. That is a second knowledge store beside BFKP.
- `OWN-G011` **On-prem ticket runs never use local models.** `agent-runtime/src/run/onPremAdapter.ts:186-193` always uses `gatewayModelTransport`. agent-runtime's embedded runner still dispatches Ollama and node-llama-cpp (`embedded-runner/run/attempt.ts:871-894`) beside the bfi-serve path (`builderforce/agent-loop/stream.ts:118`). This duplicates INF-G014. `check-one-execution.mjs:76` can't see that second stack.
- `OWN-G012` **Drift and dead code found in the review.**
  - The `worker/` copy of datasets, training and agents has no governance gate and an untenanted `agents.get('/')` (`worker/src/routes/agents.ts:16-21`). Confirm it isn't deployed, then delete it.
  - `platformActions.ts:71` still links the retired `/training`.
  - `teachProjectEvermindFromText` (`frontend/src/lib/projectEvermindApi.ts:47`) has no callers.
  - The stale "future seam" comment at `api/src/infrastructure/database/schema/agents.ts:3170`.
  - `bfi-server` `handlers/constraint.rs:8` says the sampler doesn't constrain tokens, yet the README advertises grammar-constrained decode.
  - `PRD-native-engine.md` §6–7 still describes the removed Tauri sidecar and a `/v1/synapse/catalog` route.
  - A tenant model is spelled four ways: `evermind/`, `evermind/project/…`, `project_evermind:` (defined twice) and `tenant_model:`.

- `OWN-G013` **LoRA adapters load on CPU only.** bfi merges an adapter into dequantized f32 weights on the CPU loaders (`crates/bfi-models/src/weights.rs` `adapted_weight`). The WebGPU path refuses with `adapter_refused:` (`crates/bfi-engine`), so a tenant adapter can't run in the browser or webview GPU engine. **Written on 2026-12-24 (not yet compiled):** the GPU loader now merges on the CPU first, through the shared `merged_values`, then re-encodes to f16 and uploads. It refuses only when one merged tensor exceeds the device's `maxBufferSize`. *Remaining blocker: a WebGPU device to validate the GPU path. Total device memory isn't checked either, because the adapter only reports a per-buffer limit.*
- `OWN-G014` **Agents with no project keep a second knowledge store.** Agent knowledge moved into BFKP as scope `agent:<id>` (migration 1424, `api/src/application/knowledge/agentKnowledgeScope.ts`). But `project_facts.project_id` is NOT NULL, so agents with no project stay on `agent_knowledge_chunks`. That keeps a second store alive and blocks dropping the table. Fix: give the knowledge store a tenant-level scope with no project (a nullable `project_id` plus a tenant-scope check, through the knowledge sync and recall paths), then backfill and contract. *Blocker: a data-model design for tenant-scoped knowledge across BFKP sync. It is the next design item for this program.*
- `OWN-G015` **The editor and the engine disagree on how a tenant model is stored.** The editor host (`packages/agent-tools/src/bfi-host/tenantSidecar.ts`) writes `tenant/<id>/row.json`. bfi (`crates/bfi-runtime/src/store/tenant.rs`) recognises a tenant artifact only as a folder holding the §2 `manifest.json`. So `bfi ls` and `bfi serve`, and with them Synapse and the CLI, never see a model the VSIX downloaded. Fix in flight: `manifest.json` becomes the only metadata file, the row is derived from it, and row.json is deleted. *In progress, 2026-12-24.*
- `OWN-G017` **The training tables still live in the agents schema module.** `ide_datasets`, `ide_training_jobs` and `ide_training_logs` belong to the model bounded context, but they stay in `api/src/infrastructure/database/schema/agents.ts`. Their NOT NULL `project_id … ON DELETE CASCADE` Drizzle references are what `check-tenant-column.mjs` reads to treat them as tenant-scoped. Moving them now would add one cross-module edge (models → delivery). Making them plain ids would add three tenant-column findings. Fix: an expand migration adds `tenant_id` (backfilled from `projects.tenant_id`) to `ide_datasets` and `ide_training_jobs`. The contract push makes it NOT NULL and moves the tables into the models schema module, where their project link becomes a plain id. *Sequenced with the own-model contract push: migrations ship expand/contract across two pushes.*
- `OWN-G016` **Downloaded artifacts are not digest-checked.** `tenantCatalog.ts` drops sha256. `modelStore/download.ts` and `bfi-host/modelFiles.ts` check size only, and model-studio `artifactsApi.ts` checks nothing. bfi parses sha256 but never verifies it, and does not understand the chunked `sha256-parts-32MiB` digest. Fix in flight: one shared `verifyArtifactFile` helper on every TS download path, and in bfi a streaming digest module, `digestAlg` parsing and a `bfi verify` command. *In progress, 2026-12-24.*

### Chat consolidation `[platform]`

Details, paths and migration order: `docs/specs/tasks/platform-duplication-audit.md` §5. The web, canvas, VS Code and Chrome chats already share brain-ui and brain-embedded. These gaps are the copies that remain.

- `CHAT-G001` **The web has a second markdown renderer** (`ChatMessageContent.tsx`). Extend brain-ui `Markdown` with the mermaid, save-fence, apply and link hooks, then delete it.
- `CHAT-G002` **Web `ChatMessageBubble` and `ChatMessageActions` duplicate brain-ui `MessageRows` and `MessageActions`.**
- `CHAT-G003` **The manager, guest and agent-execution panels draw their own transcript** instead of `BrainTimeline`.
- `CHAT-G004` **The transcript serializer exists only in VS Code** (`webview/src/diagnostics/transcript*.ts`). Move it to brain-embedded.
- `CHAT-G005` **The Chrome side panel has no Copy diagnostics.**
- `CHAT-G006` **There are four chat diagnostics report builders:** manager, `diagnosticsCapture`/`diagnosticsReport`, canvas, and Evermind.
- `CHAT-G007` **Model pickers are rendered in three hosts** (Chrome, VS Code, web). Keep only data adapters feeding `ModelPane`.
- `CHAT-G008` **Starter and work-mode tiles are built per host.** Make them data for `StarterTiles`, with modes from `chatMode.ts`.
- `CHAT-G009` **There are six label paths, plus hand-written key-mapping tables.** Use one brain-ui `labelCatalog` with a `t()` adapter per host.
- `CHAT-G010` **Attachment upload and download limits now share `packages/asset-limits`.** Review the remaining chat budgets.
- `CHAT-G011` **The TUI's `commands.ts` and `auto-reply/commands-registry.ts` are a third and fourth slash-command registry,** with hand-written help.
- `CHAT-G012` **There is no shared run-event vocabulary** across the gateway WebSocket, Tauri, SSE and the VS Code bridge. Define `RunEvent` with one adapter per transport.
- `CHAT-G013` **The Control UI (Lit) has its own message normalizer, tool cards and copy-as-markdown.**
- `CHAT-G014` **Agent-host chat (`chatRoutes.ts`) uses a second message store.** Fold it into `brain_chat_*` with an expand/contract migration.
- `CHAT-G016` **`useVoiceDictation` is copied into Spawn** (`builderforce-spawn/spawn/ui/js/dictation.js`). The Tauri Synapse copy is gone. It is deleted when Spawn becomes an extension in Synapse (`UP-G017`).
- `CHAT-G018` **Chrome diagnostics and the remaining chat budgets need tests.** The attachment limits have focused API, VS Code and web coverage.

### Shell and file tools consolidation `[platform]`

See `docs/specs/tasks/platform-duplication-audit.md` §6 for the 17 closed findings and the remaining release step.

- `SHELL-G016` **WebContainers 2026.11.30 is published.** The frontend pins the released packages. Verify the deployed Canvas uses them for process-tree cancellation.

### Auth and cloud client consolidation `[platform]`

See `docs/specs/tasks/platform-duplication-audit.md` §7 for the 19 closed findings and the remaining compatibility cutover.

- `AUTH-G021` **15-minute web and workspace tokens write about 2 `auth_tokens` rows every 11 minutes per active session,** each kept 7 days by the expired-credential sweep. Neon core storage was last noted at 504/512 MB.

  - The API deployed the revised sweep on November 28, 2026. It uses a one-day grace for superseded rows attached to sessions that can no longer renew and keeps the seven-day grace for all other rows. Verify token row counts on the production storage dashboard after a scheduled sweep.

  - The sweep uses a one-day grace for superseded rows attached to sessions that can no longer renew. It keeps the seven-day grace for all other rows. Deploy the sweep and verify token row counts on the production storage dashboard.

- `AUTH-G020` **Spawn 2026.10.4 and VS Code 2026.11.241 ship the neutral workspace-switch client.** Verify production request counts for `POST /api/vscode/tenants/:id/token` before retiring it.

### Security policy consolidation `[platform]`

Details, paths and order: `docs/specs/tasks/platform-duplication-audit.md` §8. The shared cores are `code-shield`, `secret-redaction`, `sarif` and the single incident writer `findingIncidentKinds.ts`.

- `SECP-G002` **There are about 8 severity scales and no shared mapper.** Put one in `sarif`.
- `SECP-G003` **The API mirrors W's Shield reason codes by hand** (`runtimeShieldEvent.ts`). Generate them, or add a drift test.
- `SECP-G004` **Memory has no secret redaction before facts are stored.** Details are in the local security findings file.
- `SECP-G005` **There is no single dangerous-command ruleset** (exec approvals, run-delta `rmRf`, `policyGateCallKey`, `dangerous-tools`, `node-command-policy`). Joins `SHELL-G009`.
- `SECP-G006` **The run-delta security rules re-implement code-shield SAST** (`tlsVerifyDisabled`, `weakCrypto`, `corsPermissive`, `cspPermissive`, `cookieInsecure`).
- `SECP-G007` **There are three prompt-injection pattern sets** (`external-content.ts`, `instruction-firewall.ts`, M `cognition/sanitize.ts`).
- `SECP-G009` **Egress has six mechanisms and no single registry.**
- `SECP-G010` **The inference host (builderforce-inference) has no scanner or egress policy.** The Tauri Synapse app's source left this repo on 2026-11-27. The remaining `bfi serve` and `bf-context serve` binaries bind to loopback with a token. Decide whether they need a scanner or egress policy of their own.
- `SECP-G013` **Security-sensitive defaults and coverage gaps.** The local security findings file also covers `SECP-G014` and `SECP-G015`.

### Data model — PRD 20 `[platform]`

- `MAINT-G023` **LinkedIn rows retired by 1102** need a reconciler or a drop.
- `MAINT-G024` **[data] `tasks.tenant_id` is NOT NULL in the database but nullable in Drizzle** (`schema/delivery.ts:228`, filled by `trg_tasks_tenant`, migration 0944). `TaskRepository.toDomain` has to map `null` to `undefined`. Marking it `.notNull()` lets the mapper pass it straight through.
- `MAINT-G025` **Voice embedding plaintext column** (pre-1326 `embedding` jsonb) is still read and resealed. *Blocker: drop it in push 2, after push 1 has deployed (expand/contract).*
- `MAINT-G026` **[canvas] Four contact stores** (`sales_contacts`, `ri_prospects`, `lists`, `marketing_audience_members`) need one identity. *Blocker: operator picks the canonical store.*
- `MAINT-G027` **[canvas] Survey stores.** Move `pulse_surveys` onto `question_sets` `kind='pulse'` keeping anonymity, port DevEx eNPS logic, route `newsletter_subscribers` through the campaign rail or retire it.
- `MAINT-G028` **The coverage map and the schema disagree (found by the 2026-11-17 PRD verification).** `brain_chat_trace` is still `keep` though migration 1212 dropped it; `site_traffic_daily`, `rd_financials_quarterly`, `agent_host_projects`, `team_projects` and `sales_campaigns` are mapped as gone but still declared; the schema-presence check is not a hard gate (`api/scripts/check-model-coverage.mjs:98`); `drive_connections`/`mailbox_connections` were never folded into kernel `connections`. Ratchets: 109 adoption, 22 boundary, 3 polymorphic, 1 duplicate pair (`initiatives`/`portfolios`). [platform.md › PRD 20 §4](../../docs/specs/platform.md#4-validation--six-machine-checks)
- `MAINT-G029` **Primitive adoption:** `runs` and `work_items` have no feature writer. [platform.md › PRD 20 §2](../../docs/specs/platform.md#2-the-kernel--25-tables-owned-by-no-domain)
- `MAINT-G030` Merged into MAINT-G028.
- `MAINT-G031` **Legacy shape tables hold live rows.** Backfill, cut over, drop per family. [platform.md › PRD 20 §5](../../docs/specs/platform.md#5-step-5--migrate-the-collapsible-families-in-this-order)
- `MAINT-G032` **`sessions` and `ai_usage_records` have no writer.** `table-adoption.mjs` rules them superseded. Drop them. [platform.md › PRD 20 §5](../../docs/specs/platform.md#5-step-5--migrate-the-collapsible-families-in-this-order)
- `MAINT-G033` **Steps 6–7 moving the wrong way:** 155 application folders (target 16), 286 route files, 204 `page.tsx`. Needs an owning lane. [platform.md › PRD 20 §5](../../docs/specs/platform.md#5-step-6--collapse-the-middle-layers-onto-the-domain-modules)
- `MAINT-G034` **Three representations of a message's author.** `brain_chat_messages.author_user_id` (PRD 42, human turns), kernel threads' `authorKind`/`authorRef`, and meeting lines' `metadata.authoredBy`. One fact, three shapes. Consolidate onto one author reference so translation, attribution and audit read the same field.
- `MAINT-G035` **Legacy routes register into `objects` only on the sweep.** [platform.md › PRD 20 §6.3](../../docs/specs/platform.md#63-the-api-surface-falls-out-of-the-roster)
- `MAINT-G036` **Table families straddle modules;** needs an ownership manifest. [platform.md › PRD 20 §6](../../docs/specs/platform.md#6-the-stack--one-domain-four-layers-one-seat)
- `MAINT-G037` **Migration numbering:** 8 collisions, five ledger rows with no file, 78 drift-allowlist entries. [platform.md › PRD 20 §5](../../docs/specs/platform.md#5-step-4--convert)

### Code health `[platform]`


- `MAINT-G038` **The API has no await-in-loop check and no per-route latency or query instrumentation.** Add both; add cursors and `pg_trgm` only where those measurements show the need. [platform.md › PRD 22](../../docs/specs/platform.md#12-backend-speed-and-execution-controls).
- `MAINT-G039` **No reuse census of frontend interaction patterns** (async state, dialogs, forms, filters, tables). Check one in, then extend `components/ui` one feature slice at a time. [platform.md › PRD 22](../../docs/specs/platform.md#118-reusable-frontend-component-program).
- `MAINT-G040` **Canvas collaboration still sends graph snapshots.** `broadcastableCanvasChange` is used only by its own test; broadcast domain events from `useSharedCanvasRoom`/`guestRoomGateway` and add H-21's divergence test. [platform.md › PRD 22](../../docs/specs/platform.md#44-where-this-document-is-and-is-not-domain-driven--b-events-on-the-wire).
- `MAINT-G041` **No `BrowserCapabilities` service;** worker, WebGPU, WebNN, WASM and storage checks are scattered. Add one facts-only infrastructure service and route the checks through it. [platform.md › PRD 22](../../docs/specs/platform.md#43-capability-routing-contract).
- `MAINT-G042` **Three components construct engines directly** (`AITrainingPanel`, `AgentPublishPanel`, `AgentStateViewer`), and `creationObjectRegistry` is not yet the only `CreationFlowNode` factory. Move construction into infrastructure factories. [platform.md › PRD 22](../../docs/specs/platform.md#119-creational-pattern-program).
- `MAINT-G043` **21 client-rooted pages remain** (`useClientPages`), and per-route first-load JS was never recorded. Convert the highest-traffic pages first and record first-load JS and hydration. [platform.md › PRD 22](../../docs/specs/platform.md#314-p0--the-application-is-a-client-side-spa-wearing-an-app-router).
- `MAINT-G044` **Images ship unoptimized:** `images: { unoptimized: true }` and a 1.9 MB priority hero PNG (`BrainBackdrop.tsx`). Pre-generate AVIF/WebP variants or use Cloudflare resizing. [platform.md › PRD 22](../../docs/specs/platform.md#311-p2--static-image-delivery-leaves-an-avoidable-initial-load-cost).
- `MAINT-G045` **Every canvas edit stringifies the whole graph twice** (`useCanvasHistoryCheckpoint.ts`; the undo stack is `string[]` snapshots). Move history to `domains/canvas/domain/history.ts` as commands with periodic worker checkpoints. [platform.md › PRD 22](../../docs/specs/platform.md#37-p1--full-graph-serialisation-repeats-after-ordinary-canvas-edits).
- `MAINT-G046` **No lint caps `--grad-brand` at two per page** (hero + CTA). Add it over `.mk-band` usage. [platform.md › PRD 21](../../docs/specs/platform.md#11104-what-this-adds-to-checkdesign-tokens-open-item).
- `MAINT-G047` **412 files hand-roll `border: 1px solid var(--border-subtle)`** instead of `<Surface>`. Sweep surface by surface, shell-touched surfaces first. [platform.md › PRD 21](../../docs/specs/platform.md#27--291-migrate-onto-the-primitives).
- `MAINT-G048` **3,240 off-scale font sizes** (`check-design-scale.mjs` `offScaleFontSizes`), including the `.ui-page-header__description` primitive at 14px. Sweep onto `--font-size-*` and lower the baseline each pass. [platform.md › PRD 21](../../docs/specs/platform.md#23-typography--all-sans-adoption).
- `MAINT-G049` **Typed ids, contract push still to come: `sync_entity_mappings.server_id` and the wire's `serverId` text are still dual-written beside `sync_id`.** The expand push (migration 1339, `docs/specs/platform.md` › Typed entity ids §4) added `sync_id bigint`. The api reader prefers `server_id` (`api/src/application/sync/syncIds.ts mappedServerKey`) because rows written by the old Worker leave `sync_id` stale. The contract push will: [platform.md › Design §4](../../docs/specs/platform.md#4-storage--server-contract-push-drop-server_id-on-mappings)
  - drop `server_id` from mappings, after a backfill re-run;
  - flip `mappedServerKey` to read `sync_id` first;
  - stop sending `serverId` text on receipts;
  - drop `ServerMapping.serverId` on the device.

  Blocker: the `/api/sync` push telemetry has to show no client below the version that reads `syncId`, and that takes a release in the field.
- `MAINT-G050` **`clearCommentPins` has no caller (found by the 2026-11-17 PRD verification).** `api/src/application/canvas/canvasComments.ts:274` carries the SET NULL obligation its header says is "called" when a canvas object is deleted; nothing calls it, so pins can point at deleted objects. Wire it into the object-delete path.
- `MAINT-G051` **Typed ids: the §7 api UUID sweep (26 allowlisted files) has no entry (found by the 2026-11-17 PRD verification).** Design: `docs/specs/platform.md` › Typed entity ids §7. [platform.md › Design §7](../../docs/specs/platform.md#7-not-in-scope-logged--api-non-sync-uuid-sweep)
- `MAINT-G052` **No guard enforces the read-through cache rule (found by the 2026-11-17 PRD verification)** (`getOrSetCached` for read-heavy paths, PRD 20). [platform.md › PRD 20](../../docs/specs/platform.md#prd-20--the-consolidated-data-model-the-api-on-it-and-the-experience-on-that).
- `MAINT-G053` **Layering ratchet at 96;** 81 presentation modules import the schema. Worst: `creationSessionRoutes`, `adminRoutes`, `qaRoutes`. [platform.md › PRD 22 §11.1](../../docs/specs/platform.md#111-presentation-depends-on-use-cases)
- `SEC-G008` **198 unscoped tenant queries in 87 files** (baseline `api/scripts/.tenant-scope-baseline.txt`, 2026-11-18). [run.md › SOC 2 Type I Compliance §3](../../docs/specs/run.md#3-identified-gaps-open)
- `MAINT-G054` **14 of 37 permissions advisory.**
- `MAINT-G055` **God modules:** `builtinMcpService` 4,607, `adminRoutes` 2,994, `creationSessionRoutes` 2,994, `TaskMgmtContent` 2,761, `agentHostRoutes` 2,173, `ManagerService` 2,126, `managerDiagnostics` 1,878, `boardsync/providers` 1,859, `extension.ts` 1,707, `api/src/index.ts` 1,536, `jobRoutes` 1,261, `MarketplacePageClient` 1,161, `marketplace/stageChecks` 845 (room-design sale checks added 2026-12-22; split per listing kind). [platform.md › PRD 22 §11.6](../../docs/specs/platform.md#116-behavioral-seam-reductions)
- `MAINT-G056` **QA blind spots:**
  - Coverage is configured only in `agent-runtime/vitest.config.ts`, and there with `all: false`, so files no test loads never count against the thresholds.
  - api, frontend, clients/vscode, packages and brain-embedded have tests (1,369, 699, 190, 409 and 196 files) but no coverage.
  - The API "OpenAPI" is `api/src/openapi/schema.ts`: TypeScript interfaces documenting 9 endpoints, against 2,554 route registrations in 280 modules under `presentation/routes`; only 12 modules have zod request schemas (`*.schemas.ts`). There is no machine-readable spec, so there is no contract testing and no Postman export.
  
  Fixing this unblocks the visualizer's Coverage lens and API view. *The visualizer's Coverage and API panels shipped on 2026-11-05 (VS Code 2026.10.130). They show coverage as "Not set up" and every route as undocumented until this is fixed in the repo: v8 coverage with `all: true` per package, and an OpenAPI 3.1 document generated from the routes.*
- `MAINT-G057` **[PRD 47](../../docs/specs/platform.md#prd-47--one-collection-view-card--list-selection-bulk-deletearchivemerge-server-paging-and-sort) One Collection view: W0 landed, nothing consumes it yet.**
  - Landed: contract types, `parsePageQuery`, `POST /api/collections/:entity/bulk` + `runBulkAction` (`api/src/index.ts:716`), the 16 `components/collection/*` modules, the `archived_at` expand migration 1352.
  - W0 remainder: register bulk ports (every entity 404s today); call `parsePageQuery` from list routes; the admin bulk route and the three guards; `PAGE_SIZE_OPTIONS` is still 50/100/200; `archivedAt` on the Drizzle `workflows`/`workflowDefinitions` tables; `collectionTypes.ts` duplicates the interaction-contract types; frontend component tests.
  - Then W1 (projects, tasks gains Card, workforce roles, creation library). Bulk actions still fan out one request per id (`useCreationLibraryActions.ts`, `TaskMgmtContent.tsx`), causing the 429s.
  - Done when the `check:collection-surfaces` and `check:bulk-fanout` allowlists are empty.
  - **In flight 2026-11-20 (operator report):** (a) List never switches on card-default surfaces — `useCollectionPreferences` returns `defaultView` whenever the stored view isn't `card`; (b) header/footer scroll away under a page title — the root's static `100dvh − topbar` cap ignores the content above it; (c) the `check:collection-surfaces` guard does not exist; (d) Workforce › Performance (metrics, EMP, contributors, audit) still renders private tables.
- `MAINT-G058` **`builderforceApi.ts` 9,965 lines.** Split to `lib/api/<domain>.ts`. Board rosters (`boardRostersApi.ts`) and Discovery (`discoveryApi.ts`) are out; their changes are uncommitted. [platform.md › PRD 22 §3.5](../../docs/specs/platform.md#35-p0--a-cross-domain-api-god-module-defeats-ownership-and-code-splitting)
- `MAINT-G059` **Unused primitives:** ~21 `fetchProjects()` callers, 128 raw storage sites, 76 `canEdit` guards, 55 `smoothstep` literals; `stage.connect` has no production caller.
- `MAINT-G060` **Canvas real-browser pass** misses the `+` command bar, bottom nav and Brain-not-covering.
- `MAINT-G061` **PRD 21 nav:** M3 seat workbench, M5 dimmed-row preview. [platform.md › PRD 21 §11.7](../../docs/specs/platform.md#117-sequence-open-milestones)
- `MAINT-G062` **[PRD 22](../../docs/specs/platform.md):** LoRA off the main thread, off-thread file and diff work, cache eviction, cyclomatic ratchet, Phase-0 baseline.
- `MAINT-G063` **i18n:** no CJK fallback; re-partition 349 namespaces by domain; measure the hardcoded remainder.
- `MAINT-G064` **Decide:** `BUILDERFORCE_MODELS` fallback.
- `MAINT-G065` **Code review 2026-11-09, god files still over size:** `builtinMcpService.ts` (4,665 lines), `importSyncedTicket.ts` (466), `packages/brain-embedded/src/streamChatCompletion.ts` (867). Everything else from that review is fixed (DONE.md 2026-11-10). *Blocker: other sessions are editing these files right now, so a split would collide with their uncommitted hunks.* [platform.md › PRD 22 §11.6](../../docs/specs/platform.md#116-behavioral-seam-reductions)
- `MAINT-G066` **Smaller:** 24 of 113 `recordActivity` calls pass `objectId`; `buildMimeMessage` extraction; no sweep for pre-OTP accounts.
- `MAINT-G071` **[gateway] The gateway code-size baseline was raised by 312 lines.** The baseline (`scripts/code-size.baseline.json`, scope `gateway`) went from 36,545 to 36,857 production lines on 2026-12-06, operator-approved, to unblock deploys. The growth is new feature code from 60c873bf2: `preDispatchGates.ts`, `sseUsageMeter.ts`, `anthropicErrors.ts`, `proxyCompletionOptions.ts`, `usageCostSource.ts` and `byoPassthroughTrace.ts`. To win it back, merge the Messages and Responses passthrough paths in `api/src/presentation/routes/llm/` and delete `parseAnthropicSseUsage` (`anthropicSseUsage.ts`, used only by its test), then lower the baseline with `--update`. That returns the scope to its pre-raise size.
- `MAINT-G072` **[billing/gateway/durableObjects/pricingUi] Four code-size baselines were raised by about 2,800 lines for the zero-cost platform program.** On 2026-12-07, operator-approved, to turn main's Release CI green after the program's phases landed. These are the `scripts/code-size.baseline.json` scopes and the production lines each was over its baseline:

  | Scope | Over baseline |
  |---|---|
  | `billing` | +1,674 |
  | `gateway` | +687 |
  | `durableObjects` | +28 |
  | `pricingUi` | +438 |

  The growth is new feature code: `domain/tenant/planLimitTable.ts`, prepaid packs, API wallet auto-reload / reconcile / charges, `apiWalletGate.ts` + `creditGate.ts`, `routerProduct.ts`, the managed-container Durable Objects, `PlanComparisonTable` and the billing panels, plus about 250 lines of `docs-site` pricing pages. To win the lines back:
  - Give `planLimitTable.ts` a base-plus-override shape per plan instead of repeated rows.
  - Merge the overlapping `docs-site` pricing pages (`llm-api/pricing.md` vs `link/pricing.md`).
  - Extract the shared hold/release shape of `apiWalletGate.ts` and `creditGate.ts` into one pre-dispatch gate primitive.

  Then lower each scope with `--update`.
- `MAINT-G073` **[D8] The stored standards ledger never carries the reviewer's answers, so its `review` standards always read `pending`.** `summarizeRunDelta` takes `review` (`RunDeltaSummaryMeta.review`), but no host has a `ReviewVerdict` where it stores the delta ([engineering-standards.md §2.5](../../docs/specs/engineering-standards.md#25-the-ledger-before-handback)):
  - VS Code: the verdict lives only in the Brain run's context (`packages/brain-embedded/src/runStore/shipReviewGate.ts:115`, `run.c.shipReviewRounds`); the delta is stored after the run by the host (`clients/vscode/src/runDelta/finalizeRunDelta.ts:272`, `storeRunDelta`), whose `RunDeltaRecordValue` (`runDeltaRecords.ts:28`) has no verdict field, and the history derives the ledger without one (`runDeltaHistory.ts` `summaryOf`, memoized per record version and registry).
  - Sync import (web history): the synced `run-delta` payload carries no verdict (`importSyncedRunDelta.ts:66`, `:111`).
  - Cloud: no cloud run produces a run-guards `ReviewVerdict`, and `persistCloudRunDelta` has no caller (the AE "built but unwired" entry above).

  The history says "none failing (N awaiting review)", never "all passing", so nothing is misreported. Fixing it unblocks a ledger whose `review` rows are decided. *Blocker: a decision on where the verdict is stored with the run — a new field on the synced `run-delta` record (schema version 1, read by VS Code, the sync importer and the cloud mirror) or a revision written after the ship review.*
- `MAINT-G074` **[D8] The on-prem relay ticket run ignores the cloned repository's `.builderforce/standards.md`.** `runOnPremAgent` (`agent-runtime/src/run/onPremAdapter.ts`) calls `ownerRunSystemPrompt` with no override, so a code-capable on-prem ticket run reads the registry's standards. The cloud (`prepareCloudRun`) and VS Code (`workspaceRunDirectives`) both hand the repository's file in, and before D8 this path read no standards at all, so nothing regressed. The fix: one shared Node reader, with the realpath containment check that `clients/vscode/src/hooks/workspaceDirectives.ts` `readWorkspaceStandards` holds today (the VS Code host migrates to it); `runOnPremAgent` reads `params.cwd` with it, and `onPremSubagents.ts` passes it to `spawnChild`. Fixing it unblocks one standards text per repository on every surface. *Blocker: a decision on whether a relay ticket clone, an arbitrary repository the host clones unattended, may supply repository-tier prompt text to an on-prem run.* Re-checked on 2026-12-18: the on-prem run has no existing trusted repo/workspace boundary (`OnPremRunParams` carries only `cwd`), so the override stays unimplemented rather than adding one.
- `MAINT-G075` **[D8] A cloud run hands back no standards ledger.** VS Code (`runDeltaRecords.ts` `cardOf`) and the web run card (`RunDeltaForRun`, the stored `run_deltas.standards`) show the ledger at handback. The cloud has no run-level `RunDelta` when it finishes. Its only measurement is the code-health stop's per-stop session report (`api/src/application/runtime/cloudCodeHealth.ts`, wired through `cloudAdapterHooks.ts:116`), which drives the fix loop and is not kept. `persistCloudRunDelta` (`api/src/application/runDelta/persistCloudRunDelta.ts`) would store one, but no cloud finish path calls it (the AE "built but unwired" entry above). Building a ledger from the last stop report would show a partial measurement as the run's result, so nothing is shown. The review answers are missing as well (`MAINT-G073`); spec §2.5 "Verdict availability" allows that, since a missing verdict reads `pending`. Fixing it unblocks the ledger on the cloud run's card. *Blocker: the cloud finish path must produce and persist a run-level delta (call `persistCloudRunDelta` with a before/after `RunDelta`), which is the C14 wiring.*

### Identity `[identity]`

- `SEC-G009` **Password login has no lockout or per-account attempt throttling** (only OTP is throttled); `login_attempts` and `bot_block_events` are mapped with no feature path. Add both to Builderforce auth. [run.md › PRD 19](../../docs/specs/run.md#35-auth-reconciliation).
- `SEC-G010` **[integrations] Drive / OneDrive can't complete consent.** *Blocker: enable the Drive API and `drive.readonly`, `Files.Read`, register both `/api/drive/callback/*`.*
- `SEC-G011` **OAuth consent name; Google apps test-only.** *Blocker: console field, verification.*
- `SEC-G012` **OAuth over `/gateway/*` builds the wrong callback.** *Blocker: register in all four consoles.*
- `SEC-G013` **A canvas turn once sent no tenant token.** *Blocker: a repro.*
- `SEC-G014` **Segmented mode unusable:** inserts on `segment_id` tables lack `segmentId` (trigger 0056 raises); no RLS, segment roles or no-bleed test. [platform.md › PRD 05 §2.2](../../docs/specs/platform.md#22-tenancy-enforcement-the-no-bleed-guarantee)
- `SEC-G015` **[PRD 05](../../docs/specs/platform.md#prd-05--integration-embed-back--identity-federation) identity federation:** the inbound host OIDC verifier exists (`hostOidc.ts`) but reads only `acct`/`co`; `role`, `persona` and `plan` are ignored, a segment's stored plan is never read (no per-segment gating, credit tier or ledger), repo access is not confined to a segment, and there is no cross-segment no-bleed test. Host-side work is obsolete under PRD 19's burnrateos.com deprecation.
- `SEC-G016` **`tenant_modules` never created** (`platform_modules` and `tenant_member_modules` exist). *Blocker: operator confirms intent.*

### Infrastructure and cost `[platform]`

- `HOST-G018` **Internet search is lexical only.** Phase 3 (embedding worker, Vectorize adapter behind `SemanticIndex`, rank fusion, relevance fixtures) is unbuilt, and no crawl cron or Queue consumer runs. [platform.md › Internet search](../../docs/specs/platform.md#delivery-phases-open).
- `HOST-G019` **CORS still accepts localhost in production.** Return URLs are now gated. *Blocker: operator decision on whether local development against the production API is supported.*
- `HOST-G020` **🔴 $0 platform: the console half.** The code half is the zero-cost platform program (crons replaced by manual Operations, hibernating DOs, per-tenant caps, `CACHE_L2_KV=true`; see DONE.md 2026-12-06). What remains is the console work listed in COM-G035 (Neon core Launch → Free at 0.25 CU on all three projects, Email Sending domain), then a month of the Operations margin strip to confirm the ≥70% target. *Blocker: Neon and Cloudflare console access.*
- `HOST-G022` **Core's stale site tables** (`project_sites`, `site_*`) still sit on core since the apps split. Dropping them is irreversible. *Blocker: a live row comparison of core against apps, which needs database access this session was refused.*
- `HOST-G023` **Fleet failover (PRD 39 §4b) never re-dispatches a run.** The server side is built (`tool_intents`, the reaper), but `recordWriteAheadAck` and `recordIntentAck` have no caller and no host sends intents. Wire a host to send intents and acks. Design: [platform.md › PRD 39](../../docs/specs/platform.md#prd-39--platform-close-out).
- `HOST-G025` **🟡 Legacy `agents` table (PRD 39 §3): push 1 shipped.** Push 2: drop the table and remove the declaration (`schema/agents.ts`); remove the alias routes after their 31 Dec Sunset. [platform.md › PRD 39 §3](../../docs/specs/platform.md#3-retire-the-agents-table)
- `HOST-G026` **Monitors and board-sync run on the 30-minute floor on an idle platform,** so a 5-minute heartbeat can page up to about 30 minutes late. Prompt checks keep Neon awake permanently. *Blocker: operator decision, paging latency against the Neon cost ceiling.*
- `HOST-G027` **Neon's quota text over WebSocket is unobserved.** `neonAvailability.ts` matches the published wording. *Blocker: a capture from a quota-exhausted branch.*
- `HOST-G028` **Cloudflare serves a managed challenge to every datacenter caller.** `POST api.builderforce.ai/mcp` is challenged, so `release.yml` skips the MCP registry publish. Apply `scripts/cloudflare-bot-exception.mjs`. *Blocker: a zone token with Zone Settings:Edit + WAF:Edit.*
- `HOST-G029` **Strategy content in public git history.** Purge built. *Blocker: a quiet 30-minute window, then GitHub Support for `refs/pull/*`.*
- `HOST-G030` **Provider credit:** disconnect Moonshot on tenant 1; Together, FluxAPI, HF out. *Blocker: operator.*
- `HOST-G031` **`http://www` redirect** targets `http://`. *Blocker: a zone-edit credential.*
- `HOST-G032` **API Worker ~21 MB (PRD 39 §1): push 1 shipped.** Before push 2, `measure-gateway-bundle.mjs` puts the gateway at ~59% of the bundle, mostly pdfjs; per the PRD, cut that import first, then push 2 and the live proof. [platform.md › PRD 39 §1](../../docs/specs/platform.md#1-gateway-worker-split)
- `HOST-G033` **Brand residuals:** rotate `clk_` keys.
- `HOST-G044` **Whether the managed AgentHost image fits the `basic` 1 GiB instance is unmeasured (found 2026-12-06).** `ManagedAgentHostContainerDO` runs on `basic`; `node:24-bookworm-slim` plus git should fit at idle, but `run_command` builds may not. If it does not fit, re-cost spec §1.4 for `standard-1` with idle sleep. *Blocker: building the image and measuring memory on a live container.*
- `HOST-G041` **The import graph is `not_measured` on cloud runs (found 2026-12-06).** HOST-G040 replaced dependency-cruiser with the in-house `import-graph`, which has no npm form. Cloud `analyze_codebase` launches analyzers in the sandbox container through `npm exec`, so on cloud the dependency graph, `/cycles` and `/boundaries` report not measured, never a false clean graph. Fix: the sandbox image (`api/container/Dockerfile`) installs `clients/vscode/analyzers/package.json`'s pins plus the bundled `import-graph.mjs`, and the worker registers those in-container entries with `setBundledAnalyzers`. *Blocker: an image rebuild and deploy, then a live cloud run to prove the entries start.*
- `HOST-G042` **Run delta across agent surfaces.** Repository-bound cloud runs now use the static run delta for a bounded repair turn before finish. The comparison uses the ticket branch at run start and the files the run wrote. Cloud reads the optional `runDelta.fixRounds` tenant setting (0–2, default 2).

  **Remaining:** expose the session delta and analyzer tier from the on-prem workspace MCP. The cloud repair pass evaluates static findings. Live cloud validation is pending.

