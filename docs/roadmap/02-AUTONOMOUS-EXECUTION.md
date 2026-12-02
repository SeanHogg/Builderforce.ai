# AE — Autonomous Execution

**Priority: P0.** Reliable, independent task completion: from conversational coding agents to autonomous, verifiable software delivery. Consolidates PRDs 09, 23, 37, 41, 45, 49 and 50.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## One autonomous execution engine

1. **Receive objective** — human, ticket, API, schedule or event.
2. **Read and understand** — repository, memory, dependencies, requirements.
3. **Plan and prove** — acceptance criteria, budget, risks and kill conditions.
4. **Provision environment** — WebContainer, services, tools, scoped credentials.
5. **Execute** — agents perform work and emit structured events.
6. **Verify independently** — build, tests, security, QA and independent review.
7. **Deliver** — commit, pull request, artifact or deployment.
8. **Measure and learn** — outcome, cost, evidence, reusable knowledge.

Failed verification returns to execution within a bounded retry and cost budget. Unrecoverable failures produce a typed blocker.

## Autonomous maturity model

| Level | Name | Meaning |
|---|---|---|
| L0 | Assist | Answers questions and recommends changes |
| L1 | Execute | Performs an explicitly requested task |
| L2 | Deliver | Completes, tests and prepares work for review |
| L3 | Autonomous delivery | Plans, implements, verifies and delivers within policy |
| L4 | Autonomous workforce | Coordinates agents, delegates and recovers independently |
| L5 | Autonomous operations | Continuously operates and improves applications within approved boundaries |

The first commercial milestone is reliable **L3**. Autonomy never bypasses security policy, financial limits or mandatory approval boundaries.


## Entries

### AE-01 — Re-baseline autonomous execution metrics

```yaml roadmap
id: AE-01
program: autonomous-execution
priority: P0
status: blocked
arc: make
source: PRD-37
dependencies: []
objective: Re-baseline autonomous execution metrics.
acceptance:
  - "`measure-autonomy-baseline.mjs` reports fully-autonomous % and trigger success for a 30-day window."
  - BASELINES.md rows re-measured with date and commit.
evidence:
  - Output of `node api/scripts/measure-autonomy-baseline.mjs --days 30`
blocker: Operator runs the script with a manager token for the production tenant.
```

### AE-02 — Converge `SwimlaneCoordinator` and `ticket_runs`

```yaml roadmap
id: AE-02
program: autonomous-execution
priority: P0
status: in-progress
arc: make
source: PRD-37
dependencies:
  - AE-01
objective: Converge `SwimlaneCoordinator` and `ticket_runs`.
acceptance:
  - Outside the coordinator's store port, no production module writes `ticket_runs`, `swimlane_transitions` or `agent_dispatches`, through Drizzle or raw SQL. A source scan in CI enforces this.
  - The park-age unpark, the browser pull claim and mark-running all go through the coordinator. A run that a concurrent writer moved first is skipped without a write or a transition row, and store failures propagate.
  - Every autonomous lane entry, including the one-agent cloud path, creates or re-enters its `ticket_runs` manifest through the coordinator. The coordinator records the run's execution, so a run can be reconstructed from the manifest alone.
evidence:
  - 2026-12-01 the coordinator is the only writer of `ticket_runs`, `swimlane_transitions` and `agent_dispatches`. The park-age sweep (`parkAgeTimeout.ts`) and `/claim` and `/:id/running` in `agentRuntimeRoutes.ts` were moved behind the existing `CoordinatorStore` port, which gained a compare-and-set `expectedLifecycle` and an optional `claimPendingDispatch`. 3 new test files passed 19 tests (`SwimlaneCoordinator.singleWriter`, `parkAgeTimeout.coordinator` and `agentRuntimeRoutes.coordinator`). The swimlane, maintenance and domain/execution suites passed 555 tests in 42 files with no existing test edited.
  - In-progress, not done. The third criterion is open in constrained files. The one-agent engine in `laneEntryTrigger.ts` (`dispatchCloudRunForTask`) still creates executions with no `ticket_runs` manifest. It should enter through `SwimlaneCoordinator.enterLaneForTask` and record the execution id on the run. `dispatchCloudRun.ts` writes `executions` directly (`cloudAgentRef`, `payload`) and should go through `RuntimeService.update`.
blocker: null
```

### AE-03 — Canonical execution manifest and lifecycle

```yaml roadmap
id: AE-03
program: autonomous-execution
priority: P0
status: in-progress
arc: make
source: PRD-37
dependencies:
  - AE-02
objective: Canonical execution manifest and lifecycle.
acceptance:
  - One run-manifest type and one lifecycle transition table are defined in the domain. The swimlane lifecycle names are aliases of them, not copies.
  - Every illegal lifecycle transition throws a typed error, and every legal one lands in its target state. The test iterates every pair of states in the table, and states outside the table have no edges.
  - Every persisted lifecycle change goes through the manifest's guard, including the one-agent cloud path. An illegal change is never written.
evidence:
  - 2026-12-01 `RunManifest`, `RUN_LIFECYCLE_TRANSITIONS` and `InvalidTicketTransitionError` live in `api/src/domain/execution/runManifest.ts`. `transitions.ts` aliases them and `TicketRunLite` is `RunManifestProps`. The coordinator's single lifecycle write validates through `RunManifest.transition`. `runManifest.test.ts` passed 84 tests in 1 file: 56 illegal and 25 legal pairs iterated from the table, plus path and unknown-state cases.
  - In-progress, not done. The third criterion is open while the one-agent cloud path writes `executions` without a manifest (see AE-02 evidence). `executions` still has its own state machine (`Execution.ts`), which has not been merged into the manifest.
blocker: null
```

### AE-04 — Fix autonomous trigger errors

```yaml roadmap
id: AE-04
program: autonomous-execution
priority: P0
status: in-progress
arc: make
source: PRD-37
dependencies:
  - AE-01
objective: Fix autonomous trigger errors.
acceptance:
  - Every `auto_run_error` carries an `errorClass`.
  - The top 3 classes by count have a fix and a regression test.
  - Trigger success is at least 99% over 30 days.
evidence:
  - 2026-12-01 local API verification passed 56 tests in 9 files. The only `auto_run_error` writer (`laneEntryTrigger.ts`) classifies through `classifyTriggerError`; a writer test asserts `detail.errorClass`, and the classifier returns a `TriggerErrorClass` member for Error, string, null, undefined, object, number and Symbol inputs.
  - Still open are the top 3 classes by production count, which need the AE-01 baseline, and 99% trigger success over 30 days.
blocker: null
```

### AE-05 — Dispatch admission and retry recovery

```yaml roadmap
id: AE-05
program: autonomous-execution
priority: P0
status: in-progress
arc: make
source: PRD-37
dependencies:
  - AE-02
objective: Dispatch admission and retry recovery.
acceptance:
  - Concurrent triggers for the same tenant and ticket admit at most one active execution and tell duplicate callers which execution owns the slot.
  - Saturation and retryable dispatch failures preserve queued work and its attempt count; a retry succeeds once capacity returns, or terminates at the retry limit with a recorded reason.
  - A failure after dispatch and before acknowledgement does not start duplicate work; exercise the admission, retry and recovery paths through both public triggers and the coordinator.
evidence:
  - 2026-11-30 local API verification passed 62 tests in 6 files and 90 tests in 9 files. Coverage includes lane admission, concurrent dispatcher deduplication and caps, deferred dispatch sweep, retries and failure audit.
  - 2026-12-01 local API verification passed 56 tests in 9 files, plus 85 tests in 6 lane-trigger consumer files. A replay after a lost acknowledgement through human dispatch and lane entry returns a stable 409 `execution_already_live` naming the owning execution and creates no second execution; the lane trigger no longer records a refused replay as dispatched.
  - The PRD is drafted only on a path that starts the run, and once when an offline pinned host falls back to the cloud. A host-bound run refused on the cloud fallback keeps the PRD drafted before host delivery, by design.
  - Still open is the coordinator-path replay through a live Worker.
blocker: null
```

### AE-06 — Golden-path cloud-agent E2E

```yaml roadmap
id: AE-06
program: autonomous-execution
priority: P0
status: planned
arc: make
source: PRD-37
dependencies:
  - WC-02
  - SEC-03
  - REL-03
objective: Golden-path cloud-agent E2E.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### AE-07 — Deterministic progress detection

```yaml roadmap
id: AE-07
program: autonomous-execution
priority: P0
status: in-progress
arc: make
source: PRD-37
dependencies:
  - AE-03
objective: Deterministic progress detection.
acceptance:
  - Cloud and IDE change requests reset the stall counter on a material workspace change or a child-delivered workspace change. Ticket writes cannot hide a stall before verification, and a sustained series of duplicate edits, empty diffs or read-only turns triggers a progress check.
  - Successful platform writes remain progress on platform-only work and while delivering a change that already passed verification. Verify these categories alongside restored counters on resume.
  - At the stall limit both loops record the reason and allow a structured blocker to end a forced change turn without an edit or an extra retry.
evidence:
  - 2026-11-30 the shared run-guards suite passed 361 tests in 25 files. The ticket-write regression covers the stall threshold across a saved snapshot, and the verified-wrap-up replay still passes.
  - Brain IDE progress and ship-gate tests passed 51 tests in 4 files.
  - The IDE binds platform-write classification. Cloud currently supplies no platform-write credit. The shared runner passed 138 tests across 15 files after adding typed blocker settlement, including both forced-menu paths, rejected no-change claims, redaction and late steering.
  - Brain host integration passed 54 tests in 5 files and cloud adapter and terminal settlement passed 34 in 4 files. A production cloud and IDE workload still needs to exercise the full progress timeline.
blocker: null
```

For `AE-G005`, the shared runner accepts a bounded `report_blocker` with a reason, evidence and next action on the IDE deferred change turn and the cloud equivalent for an assigned, repository-bound change. It redacts the report before recording an incomplete outcome. The cloud returns its leases and revokes the run principal without finalizing a pull request. A late steer or active child keeps the run open.

### AE-08 — Typed blocker reporting

```yaml roadmap
id: AE-08
program: autonomous-execution
priority: P0
status: in-progress
arc: make
source: PRD-37
dependencies:
  - AE-07
objective: Typed blocker reporting.
acceptance:
  - A blocker has one closed kind set, including `budget_exhausted`, plus a reason, evidence and a next action. The set is declared once in `@builderforce/run-guards`, and the blocker is redacted with the shared secret redactor before it is persisted.
  - Cloud and IDE runs persist the blocker as the run's incomplete (failed) outcome and expose it through the existing run read endpoint, `GET /api/runtime/executions/:id`.
  - Request validation rejects an unknown kind, and a blocker sent with any status other than failed.
evidence:
  - 2026-12-01 run-guards blocker tests passed 10 tests in 1 file. They cover the closed kind set with `budget_exhausted`, the agent-reportable subset, redaction of every text field, and refusal of an unknown kind or an empty or over-long field. The shared runner's forced-turn blocker tests passed 24 tests in 1 file, with the tool's kinds now taken from run-guards.
  - 2026-12-01 new API tests passed 18 tests in 2 files. On the cloud path, a settled agent report is landed through RuntimeService and ExecutionRepository and read back redacted from the run endpoint. The state-report door persists and reads back a blocker, and both doors reject an unknown kind or a blocker on a non-failed status. Adjacent runtime, repository, route and CloudRunnerDO tests passed 247 tests in 17 files.
  - "open: The IDE and host clients do not send a blocker yet: brain-embedded settles one locally, and the agent-runtime relay's state report has no blocker field. Migration 1373 (`executions.blocker`) has not been applied to a database. Typecheck and the full suite were not run."
blocker: null
```

### AE-09 — Independent agent review

```yaml roadmap
id: AE-09
program: autonomous-execution
priority: P0
status: done
arc: make
source: PRD-37
dependencies:
  - AE-03
objective: Independent agent review.
acceptance:
  - The reviewer identity must differ from every author identity; a self-review holds the ship.
  - Identities compare trimmed and case-insensitive, so a case or space variant of an author is still the author. An empty or whitespace-only reviewer is refused.
  - The review is bound to the hash of the exact diff it read.
  - A review of an earlier revision is stale and refused; a fresh review of the current diff clears it.
evidence:
  - 2026-12-01 the ship review gate (`reviewGate`, packages/run-guards/src/evidence/gates.ts) enforces all four. It reads identities through one `reviewerIdentity` helper. The new `independentReview.test.ts` hashes real diff text with the shared `contentHash` and passed 9 tests in 1 file. With the existing `gates.test.ts` and `ledger.test.ts`, 58 tests passed in 3 files.
blocker: null
```

### AE-10 — Deterministic completion gates

```yaml roadmap
id: AE-10
program: autonomous-execution
priority: P0
status: in-progress
arc: make
source: PRD-37
dependencies:
  - AE-07
  - AE-09
objective: Deterministic completion gates.
acceptance:
  - Cloud and IDE code delivery requires a current diff, successful checks for that diff and independent review under the configured policy.
  - Failed or stale checks, a self-review, and missing outgoing delivery evidence hold completion and expose a machine-readable reason.
  - Exercise both a held finish that recovers after new evidence and a verified finish that delivers once. Cover read-only objectives separately so they can finish without a fabricated diff.
evidence:
  - 2026-11-30 shared finish and progress tests passed 24 tests in 2 files. The 90-test API wave included cloud finish ports, branch CI and draft-PR tests and passed all 9 files.
  - The 51-test Brain IDE wave included outgoing ship-gate preflight coverage.
  - 2026-12-01 shared finish tests passed 38 tests in 3 files. The finish gate holds with `branch_ci_stale` when green branch CI belongs to a revision other than the current one, recovers once new evidence arrives, and lets read-only runs finish without a diff.
  - Still open is wiring the cloud adapter to supply the CI revision (`verdict.sha` in `cloudAgent/finishGates.ts`) and the current revision, so the stale-revision gate is inactive in production until then; plus an IDE delivery fixture and proof of independent review.
blocker: null
```

### AE-11 — Budget and resource enforcement

```yaml roadmap
id: AE-11
program: autonomous-execution
priority: P0
status: planned
arc: make
source: PRD-37
dependencies:
  - AE-03
objective: Budget and resource enforcement.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### AE-12 — Crash recovery and fleet redispatch

```yaml roadmap
id: AE-12
program: autonomous-execution
priority: P0
status: in-progress
arc: make
source: PRD-37
dependencies:
  - AE-05
  - WC-13
objective: Crash recovery and fleet redispatch.
acceptance:
  - Interrupt a cloud execution before and after an acknowledged write. Eligible redispatch resumes from the durable checkpoint, retries unfinished work once, reconciles acknowledged effects and records the original attempt history. An uncertain mutation requires explicit recovery review.
  - Concurrent redispatch claims have one owner and stranded work reaches an explicit recoverable or terminal state.
  - Interrupt an IDE-hosted run and reload the extension. The local journal remains recoverable after a server-list refresh with the same execution or sync identifier, while remote observations do not enter local recovery.
evidence:
  - 2026-11-30 the 62-test API wave passed write-ahead and reconstruction coverage. The 90-test API wave passed safe host redispatch, unsafe intent refusal and retry ceiling coverage.
  - VS Code recovery, chat rail and host lifecycle passed 44 tests in 3 files, including a journal whose SyncId collides with a platform execution id. Local-first ingestion passed 16 tests, including legacy mapping migration.
  - Still open is a crash injection through a live cloud Worker and runner that reconciles an acknowledged write and verifies single ownership of redispatch.
blocker: null
```

### AE-13 — Multi-repository execution

```yaml roadmap
id: AE-13
program: autonomous-execution
priority: P1
status: planned
arc: make
source: PRD-37
dependencies: []
objective: Multi-repository execution.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### AE-14 — Agent-to-agent handoffs

```yaml roadmap
id: AE-14
program: autonomous-execution
priority: P0
status: in-progress
arc: make
source: PRD-37
dependencies:
  - AVR-04
objective: Agent-to-agent handoffs.
acceptance:
  - A parent delegates a bounded task to a named agent; a handoff records the objective, acceptance criteria, authorized resources, budget and parent-run ID.
  - The child cannot exceed the grant, and replaying a handoff ID returns the same child. The parent sees a typed result or blocker even after either side restarts.
evidence:
  - Shared agent-run subagent tests passed in the 120-test group. The IDE child journal and child spawner cases passed in the 53-test VS Code run.
  - Stable replay across both hosts with membership, budget and result evidence remains unverified.
blocker: null
```

Persist the handoff under a stable parent-child ID in the run journal. Use AVR-04 to resolve roles and pass result evidence back through the run inbox.

### AE-15 — Parallel task execution

```yaml roadmap
id: AE-15
program: autonomous-execution
priority: P1
status: planned
arc: make
source: PRD-37
dependencies: []
objective: Parallel task execution.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### AE-16 — Event-driven autonomous execution

```yaml roadmap
id: AE-16
program: autonomous-execution
priority: P1
status: planned
arc: make
source: PRD-37
dependencies: []
objective: Event-driven autonomous execution.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### AE-17 — Continuous application maintenance

```yaml roadmap
id: AE-17
program: autonomous-execution
priority: P1
status: planned
arc: make
source: PRD-37
dependencies: []
objective: Continuous application maintenance.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### AE-18 — Autonomous incident remediation

```yaml roadmap
id: AE-18
program: autonomous-execution
priority: P1
status: planned
arc: make
source: PRD-37
dependencies: []
objective: Autonomous incident remediation.
design: Link synthetic incident events to a scoped run template with evidence collection and human approval for production mutations. Persist event identity and recovery state.
acceptance:
  - In staging, replay one synthetic incident twice and verify one run collects evidence, requests approval and executes only the approved remediation after authorization.
evidence:
  - CI acceptance results
blocker: null
```

### AE-19 — Human approval and steering

```yaml roadmap
id: AE-19
program: autonomous-execution
priority: P0
status: done
arc: make
source: PRD-37
dependencies:
  - AE-08
objective: Human approval and steering.
acceptance:
  - A run the approval gate refuses is held rather than dispatched, and the hold appears on the ticket ledger as `autorun_awaiting_approval`.
  - Approving through the existing `PATCH /api/approvals/:id` resumes the held run only for a MANAGER+ session holding `approval:approve`. The decider's user and role come from the authenticated session, so a body claiming `role`, `userId` or `isManager` changes nothing. Answering a run question steers the paused run exactly once.
  - Every approve or reject of a ticket's run gate is recorded on that ticket's ledger as `autorun_approval_decided`, naming the human decider, their role and the run the approval resumed.
evidence:
  - 2026-12-01 the new `approvalGateResume.test.ts` (route level, forged-body developer refused, manager resume, rejection) and `executionEvidence.ledger.test.ts` (hold and human release on the ledger) passed 7 tests in 2 files.
  - The surrounding wave passed 95 tests in 9 files, including `assignDispatchRun.integration.test.ts` (the gate holds instead of dispatching), `runDispatchAuthz.test.ts` (MANAGER gate), `decideApproval.test.ts` (an answered question resumes once; a losing concurrent decide does nothing) and `ticketLifecycleLedger.test.ts`. The frontend `TicketLifecyclePanel.test.tsx` passed 11 tests in 1 file.
  - The decision writer is `recordApprovalDecisionEvidence` (api/src/application/activity/executionEvidence.ts), called from `decideApproval`. It writes through the single tool-audit writer.
blocker: null
```

### AE-20 — Execution evidence and audit trail

```yaml roadmap
id: AE-20
program: autonomous-execution
priority: P0
status: in-progress
arc: make
source: PRD-37
dependencies:
  - AE-10
objective: Execution evidence and audit trail.
acceptance:
  - The ticket ledger (`buildTicketLifecycle`) returns each run's recorded dispatch, checks, review and delivery events as `execution_evidence`, tagged with the stage and the execution id.
  - The whole evidence trail of a ticket comes from one batched run-scoped query (`execution_id IN (…)`) on the existing ledger read path, whatever the number of runs or events. No query runs per event.
  - Every cloud, self-hosted and IDE run writes at least its dispatch, checks and delivery events under its execution id.
evidence:
  - 2026-12-01 the new `executionEvidence.ledger.test.ts` passed 4 tests in 1 file. It covers the stage registry, two runs with 8 evidence events across all four stages, and the query count (2 tool-audit reads and 8 reads in total) with the rendered SQL naming both runs and every evidence tool. The related API wave passed 95 tests in 9 files.
  - The stage registry `EXECUTION_EVIDENCE_STAGE_BY_TOOL` (api/src/application/activity/executionEvidence.ts) classifies events that existing writers already record (`runtime.dispatch`, `build.result`, `security_scan`, `finish.blocked`, `pr_ready_for_review`, `ci.draft_pr`, `pr_opened`, `pr_skipped`, `run.deliverable_evidence` and others). Independent review is also evidenced by `ticket_role_signoffs` as `signoff_recorded`.
  - open: criterion 3 is unproven. `runtime.dispatch` is written only by the cloud dispatcher, self-hosted and IDE runs push their own tool names, `build.result` exists only when CI is linked, and a task-scoped `pr_opened` with no execution id is not attributed to a run.
blocker: null
```

### AE-21 — Autonomous QA and browser testing

```yaml roadmap
id: AE-21
program: autonomous-execution
priority: P0
status: planned
arc: make
source: PRD-37
dependencies:
  - AE-06
objective: Autonomous QA and browser testing.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### AE-22 — Model failover and learned routing

```yaml roadmap
id: AE-22
program: autonomous-execution
priority: P0
status: in-progress
arc: make
source: PRD-37
dependencies: []
objective: Model failover and learned routing.
acceptance:
  - A transient model failure advances to a permitted candidate within the original policy and budget. A terminal data-policy or authorization decision stops the route.
  - Only verified, attributable execution outcomes update routing evidence. Reserved and duplicate outcome IDs cannot influence learnings, and a held-out replay compares the routing policy to a pinned baseline.
evidence:
  - The model router passed 36 tests in 4 files, the API learned-routing route tests passed within the 18-test focused run alongside semantic cache, and learned-routing passed 57 tests in 8 files after restoring its locked memory package versions. Replay against a pinned routing baseline and a complete allowed-failover matrix remain open.
blocker: null
```

**Design.** Apply failover classification and policy checks in the shared router on every candidate. Join route evidence to idempotent run outcomes scoped to tenant, task role and model revision.
