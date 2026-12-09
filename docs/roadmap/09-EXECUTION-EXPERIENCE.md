# UX — Execution Experience

**Priority: P1.** Visualize and control environments. The experience is organized around environments and workforces; the 3D Room visualizes real execution state rather than being a standalone meeting space.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


Users can inspect an agent, see its objective, tools, cost and current task, change its model, pause it or intervene. Authenticated UI meets PRD 21.

## Design — end state (recorded 2026-12-08)

**Inventory finding.** The runtime (`@seanhogg/builderforce-webcontainers` `./app`: `ApplicationRuntime`, `serviceGraph`, `logs()`, `diagnostics()`, `onError`) and the run kernel (`RunEvent`, the brain-embedded run store, `tool_audit_events`, `llm_traces`) already carry the state this program needs. What is missing is one projection per concern. Today the same view is built twice in four places:

| View | Copy 1 | Copy 2 |
|---|---|---|
| Service list, state labels, Restart | launcher page `view/servicesPanel.ts`, `serviceCard.ts` | frontend `components/preview/LivePreviewPanel.tsx` (+ `browserRunSession.ts` state mapping) |
| Logs and Copy diagnostics | launcher `logBuffer.ts`, `logPanel.ts`, `diagnosticsReport.ts` | frontend `useRunLogs.ts`/`RunLogsView.tsx`; `lib/diagnosticsReport.ts`; brain-embedded `chatDiagnostics*`; Canvas `useCanvasDiagnostics.ts`; Manager; knowledge-graph `runDiagnostics.ts` |
| Tool and thinking timeline | brain-ui `BrainTimeline`/`ToolStep`/`StepRows` | `AgentExecutionPanel.tsx` tools/thinking tabs + `ExecutionTimelineChart.tsx` |
| Approval gate fetch + resolve | `AgentExecutionPanel.tsx` (~151) | `TaskMgmtContent.tsx` (~336); VSIX native QuickPick (`bfApi/approvals.ts`) |

**Rule.** Each concern gets ONE framework-free projection in the package that owns its data, and every host (web, VS Code webview, launcher page, desktop via the VSIX) renders that projection. Duplicates are deleted in the same pass that introduces the projection. Every console is a `SlideOutPanel` over the mounted board (PRD 21 §0); none is a page.

### The four projections

1. **Environment view** — owned by builderforce-webcontainers core, new export `./app/view`.
   - `projectEnvironment(runtime | snapshot) → EnvironmentView { id, name, environment, tier, services: ServiceView[], edges, issues, freshness }`, where `ServiceView = { id, role, state, port, url, restarts, lastError, dependsOn }`.
   - `topologyLayout(spec) → { layers, nodes, edges }` from `serviceGraph().startOrder` (UX-03).
   - `environmentReport(view, logs, errors) → DiagnosticsSection[]` (UX-04).
   - `ApplicationRuntime` gains `stopService(id)` / `startService(id)` beside `restart(id)`.
   - Consumers: the launcher page (replacing its own state mapping and report), frontend `browserRunSession.ts` and `LivePreviewPanel`, and the container target via the same shape.
   - Environments are listed by an `EnvironmentRegistry` port over live `RunSession`s (frontend) and `folderLaunchers` (VSIX). Browser runs stay client-side; no server table.
2. **Run timeline** — owned by `packages/brain-ui`.
   - `BrainTimeline` is the one timeline. A new adapter `executionToTimeline(trace, events)` maps an execution's `ExecutionTrace` + `RunEvent`s onto timeline rows, so `AgentExecutionPanel` renders `BrainTimeline` and its hand-rolled tools list is deleted.
   - `SubagentStrip` moves from the VSIX webview into brain-ui.
   - The "show execution steps" preference applies to executions too.
3. **Run controls** — owned by `packages/brain-ui` + `brain-embedded`.
   - One `RunControls` component (Stop, Steer, Pause, Resume, Approve/Reject) over a `RunControlPort` with two adapters: the brain run store (`stopRun`, `steerRun`, `resolveRunConfirm`) and platform executions (`runtimeApi.cancel/resume/postMessage`, `/api/approvals`).
   - `useApprovalGate(subject)` replaces the two copied fetch-then-`ApprovalResolveControl` blocks.
   - The VSIX gets platform-execution cancel/steer through the same port.
4. **Diagnostics report** — one builder, `diagnosticsReport(sections)`, where each surface contributes sections as registry data (environment, run, canvas build, manager, knowledge review). The four existing builders become section providers.

UX-07 keeps `packages/agent-world` as the single workforce projection: the Canvas room reads `createWorldStore` instead of its second projection path (`workforceRunSnapshots`). UX-10 reads Security Shield incidents through a new tenant-scoped read service; non-blocking decisions stay in the client ring and show in the environment diagnostics (UX-04).

### Sequence

| Wave | Entries | Why this order |
|---|---|---|
| W1 | UX-01, UX-03, UX-04 | WebContainers is 85% accepted; the environment view is what HOST-02 and AE-06 need to show. |
| W1c | UX-01, UX-04 remainder | VSIX launcher runs (`folderLaunchers`) in the Environments list; `LivePreviewPanel` renders `EnvironmentView` instead of `toRunService`/`SERVICE_STATE`; container runs controllable; the merged filterable log view in the launcher page; the other report builders (`lib/diagnosticsReport.ts` users, brain-embedded `chatDiagnostics*`, knowledge-graph `runDiagnostics`) become section providers of the one builder; build-evidence report lines localized; Builds tab "Fix with the Brain" inside the canvas (needs a docked-Brain provider there). |
| W2 | UX-02, UX-05 | One timeline + one control set unlocks the intervention flow AE needs. |
| W3 | UX-06 | Replay renders the W2 timeline from persisted events. |
| W4 | UX-07 | Freshness, workspace reset and the inspector link reuse W2. |
| W5 | UX-09 | Needs the AI-02 catalog and AI-07 cache fields. |
| W6 | UX-10 | Needs the Shield read service; enforcement evidence comes from SEC-03. |
| — | UX-11 | Acceptance criterion on every wave, not a wave of its own. |
| — | UX-08 | Blocked on AVR-10 and AVR-14. |

A hi-fi design of the Environment panel (services, topology, logs) and the run inspector (timeline + controls) precedes W1 and W2 UI work.

### Operator decisions (2026-12-08)

- **Pause = hold at the next turn.** The run finishes its current tool call, then waits before its next model call until Resume. It is built on the existing steer interrupt (`packages/agent-run/src/policy/steering`). No context is lost and no model cost accrues while paused.
- **Security Shield storage = incidents only.** Reject and quarantine incidents stay the only server-side Shield rows. UX-10 adds a tenant-scoped read API and an audit-event link per incident. Monitor, throttle and allow decisions stay in the client ring and appear in the environment diagnostics (UX-04).
- **Hi-fi design** of the Environments panel and run inspector is built in-session as a standalone HTML mockup (both themes, 360px) and reviewed before the W1/W2 UI work.


## Entries

### UX-01 — Environment management console

```yaml roadmap
id: UX-01
program: execution-experience
priority: P0
status: in-progress
arc: measure
source: PRD-21
dependencies: []
objective: Environment management console.
acceptance:
  - An Environments panel lists every live environment of the signed-in user in the current workspace (browser runs and VSIX launcher runs) with name, environment, tier and per-service state from projectEnvironment.
  - Start, stop and restart work for a whole environment and for one service; the state shown updates from runtime events without a reload.
  - The launcher page and the web panel render the same EnvironmentView; the launcher's own state mapping is deleted.
  - Localized in five locales, both themes, usable at 360px.
evidence:
  - CI acceptance results
blocker: null
```

### UX-02 — Live agent execution timeline

```yaml roadmap
id: UX-02
program: execution-experience
priority: P0
status: in-progress
arc: measure
source: PRD-21
dependencies: []
objective: Live agent execution timeline.
acceptance:
  - A Brain run and a platform execution render in the same BrainTimeline component, live, in web and the VS Code webview; AgentExecutionPanel's hand-rolled tools list is deleted.
  - Sub-agent rows (SubagentStrip, moved to brain-ui) show in web and VS Code.
  - The "show execution steps" preference hides and shows steps for both run kinds.
evidence:
  - CanvasRunActivity.tsx renders run activity and packages/brain-ui/src/BrainTimeline.tsx renders the conversation timeline. Coverage of the complete environment execution timeline is still open.
blocker: null
```

### UX-03 — Application service topology

```yaml roadmap
id: UX-03
program: execution-experience
priority: P0
status: in-progress
arc: measure
source: PRD-21
dependencies: []
objective: Application service topology.
acceptance:
  - The Environments panel shows the manifest's services as a layered graph from topologyLayout (start order, dependsOn edges, ports) with live state on each node.
  - A failed or queued service shows why (lastError, or the dependency it waits on); selecting a node opens its logs.
  - The graph has a keyboard-operable list equivalent and respects reduced motion.
evidence:
  - CI acceptance results
blocker: null
```

### UX-04 — Environment logs and diagnostics

```yaml roadmap
id: UX-04
program: execution-experience
priority: P0
status: in-progress
arc: measure
source: PRD-21
dependencies: []
objective: Environment logs and diagnostics.
acceptance:
  - A merged, filterable (service, source, text search) log view over ApplicationRuntime.logs() in web and the launcher page.
  - Copy diagnostics on an environment produces one report from the shared diagnosticsReport builder, including service states, last lines, ServiceErrors, preview errors and build/check failures; the launcher's and frontend's separate report builders are deleted.
  - The VSIX passes onLog/onError to createLocalLauncher and shows them in an Output channel.
evidence:
  - CI acceptance results
blocker: null
```

### UX-05 — Approval and intervention controls

```yaml roadmap
id: UX-05
program: execution-experience
priority: P0
status: in-progress
arc: measure
source: PRD-21
dependencies: []
objective: Approval and intervention controls.
acceptance:
  - One RunControls component (stop, steer, pause, resume, approve/reject) acts on a Brain run and on a platform execution through RunControlPort, in web and the VS Code webview.
  - useApprovalGate replaces the copied approval fetch in AgentExecutionPanel and TaskMgmtContent.
  - A pending approval, a pause and a steer each leave an attributable ledger entry; a member without the role sees the controls disabled with the reason.
evidence:
  - ApprovalResolveControl.tsx handles decisions and AE-19 covers the route and ledger. A combined environment-level intervention flow still needs verification.
blocker: null
```

### UX-06 — Execution replay and evidence

```yaml roadmap
id: UX-06
program: execution-experience
priority: P1
status: planned
arc: measure
source: PRD-21
dependencies: []
objective: Execution replay and evidence.
acceptance:
  - A finished run (Brain run or execution) reopens read-only in BrainTimeline from persisted events, with a step scrubber.
  - Export evidence produces one bundle per run: timeline, run delta, approvals ledger and the diagnostics report.
  - A superadmin can open the run's llm_traces from the execution drawer.
evidence:
  - CI acceptance results
blocker: null
```

### UX-07 — 3D workforce visualization

```yaml roadmap
id: UX-07
program: execution-experience
priority: P1
status: planned
arc: measure
source: PRD-21
dependencies: []
objective: 3D workforce visualization.
acceptance:
  - Using an authorized multi-agent fixture, inspect each agent's live state, handoff and outcome in the 3D view and the keyboard-operable workforce list.
  - Honor reduced motion and recover from a disconnected state with an explicit freshness indicator. Workspace changes clear the previous scope's events.
evidence:
  - CI acceptance results
blocker: null
```

Use the AVR-17 event projection in both the 3D stage and accessible list. Link selected agents to the existing execution inspector and expose lifecycle labels through the localization system.

### UX-08 — Agent Factory interface

```yaml roadmap
id: UX-08
program: execution-experience
priority: P1
status: blocked
arc: measure
source: PRD-21
dependencies: []
objective: Agent Factory interface.
acceptance:
  - An authorized reviewer can inspect a draft child template, limits and evaluation evidence, approve or reject it and observe its lifecycle.
  - An unauthorized user cannot promote or stop another tenant's child. Pending and failed actions remain attributable and can be recovered without duplicate publication.
evidence:
  - The factory draft-to-promotion interface has no verified product flow.
blocker: AVR-10 must supply provisioning and AVR-14 must supply evaluation and promotion results before wiring the interface.
```

**Design.** Build on agent manifests, AVR-10 provisioning and AVR-14 evidence and approval APIs. Render the state returned by those APIs and reuse existing intervention controls.

### UX-09 — Model and resource management

```yaml roadmap
id: UX-09
program: execution-experience
priority: P1
status: in-progress
arc: measure
source: PRD-21
dependencies: []
objective: Model and resource management.
acceptance:
  - The browser and IDE show actual model revision, availability, cache status and active resource quotas for the selected environment.
  - Download, cancellation and eviction update the displayed state. Permission-denied attempts preserve state and show an actionable localized reason.
evidence:
  - The model picker uses the shared Local Inference store, whose suite passed 174 tests in 16 files. A browser and IDE quota-management acceptance run remains open.
blocker: null
```

**Design.** Project the shared catalog of AI-02, the verified model cache of AI-07 and environment quota metrics into one scoped view model. Reuse existing model and device controls.

### UX-10 — Security Shield dashboard

```yaml roadmap
id: UX-10
program: execution-experience
priority: P1
status: planned
arc: measure
source: PRD-21
dependencies: []
objective: Security Shield dashboard.
design: Read typed Security Shield policy decisions and alerts through a tenant-scoped service. Reuse existing audit links and localized status labels.
acceptance:
  - A manager can filter decisions and open a matching audit event. A member outside the scope cannot view it, and errored or empty queries show localized states.
evidence:
  - CI acceptance results
blocker: null
```

### UX-11 — Browser, IDE and desktop parity

```yaml roadmap
id: UX-11
program: execution-experience
priority: P1
status: planned
arc: measure
source: PRD-21
dependencies: []
objective: Browser, IDE and desktop parity.
acceptance:
  - Each of the four projections (environment view, run timeline, run controls, diagnostics report) has exactly one implementation, rendered in web, the VS Code webview and the desktop app; a guard fails if a host adds its own copy.
  - A parity table in this file lists each UX entry per host with its evidence.
evidence:
  - CI acceptance results
blocker: null
```
