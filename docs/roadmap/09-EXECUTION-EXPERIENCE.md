# UX — Execution Experience

**Priority: P1.** Visualize and control environments. The experience is organized around environments and workforces; the 3D Room visualizes real execution state rather than being a standalone meeting space.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


Users can inspect an agent, see its objective, tools, cost and current task, change its model, pause it or intervene. Authenticated UI meets PRD 21.


## Entries

### UX-01 — Environment management console

```yaml roadmap
id: UX-01
program: execution-experience
priority: P0
status: planned
arc: measure
source: PRD-21
dependencies: []
objective: Environment management console.
acceptance:
  - Meets the program definition of done in this file.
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
  - Meets the program definition of done in this file.
evidence:
  - CanvasRunActivity.tsx renders run activity and packages/brain-ui/src/BrainTimeline.tsx renders the conversation timeline. Coverage of the complete environment execution timeline is still open.
blocker: null
```

### UX-03 — Application service topology

```yaml roadmap
id: UX-03
program: execution-experience
priority: P0
status: planned
arc: measure
source: PRD-21
dependencies: []
objective: Application service topology.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### UX-04 — Environment logs and diagnostics

```yaml roadmap
id: UX-04
program: execution-experience
priority: P0
status: planned
arc: measure
source: PRD-21
dependencies: []
objective: Environment logs and diagnostics.
acceptance:
  - Meets the program definition of done in this file.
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
  - Meets the program definition of done in this file.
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
  - Meets the program definition of done in this file.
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
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```
