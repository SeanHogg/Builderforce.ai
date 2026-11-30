# WC — WebContainers

**Priority: P0.** The universal execution environment. The WebContainer evolves from an in-browser development runtime into a portable application and agent execution environment, and the common substrate for applications, agents, AI models and workforces.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## Universal application manifest

WC-02 expands PRD 31 W11 into the canonical infrastructure-as-code contract (`builderforce.json`). An environment declares: applications and services, runtime and language requirements, databases, queues and storage, agents and agent factories, AI models and inference providers, MCP servers and tool permissions, ingress and external API access, scheduled and event-driven jobs, security policies, resource budgets, state persistence policies and deployment targets.

The agent-facing `ai` resource, `app_manifest.schema` and `.validate` already shipped (see [DONE.md](../../DONE.md), 2026-11-25). WebContainers Core's runtime capability registry owns `capabilities.agents` and `capabilities.state`. State settings cover `source`, `transcripts`, `checkpoints` and `tempFiles`. The schema refuses secrets in state because they are secure references. The browser run target validates a workspace v1 manifest through the same runtime parser as the VS Code extension. SEC-03 tracks the network controls needed for the manifest security section.

## State management

State is configurable per resource, never a whole-VM snapshot. A terminated environment must be recoverable from its manifest, persisted resources and execution checkpoints.

| State | Persistence strategy |
|---|---|
| Application source | VFS snapshot and journal |
| Agent conversations | Durable transcript |
| Agent execution | Checkpoint and event journal |
| Agent memory | Evermind / builderforce-memory |
| Database | Database-native persistence |
| Scheduled jobs | Durable scheduler records |
| Queue | Durable message storage |
| Running processes | Recreate from manifest |
| Secrets | Secure references, never raw snapshots |
| Temporary files | Ephemeral by default |
| AI model weights | Content-addressed cache |
| Network connections | Re-establish on restart |

## Execution tiers

| Capability | Browser | Desktop / IDE | Cloud | On-prem |
|---|---|---|---|---|
| Interactive execution | Yes | Yes | Yes | Yes |
| Local AI inference | Yes | Yes | Host-dependent | Yes |
| Offline execution | Supported target | Supported target | No | Supported target |
| Persistent jobs | Session-bound | Host-dependent | Yes | Yes |
| Public hosting | Requires gateway | Requires gateway | Yes | Configurable |
| Native processes | Restricted | Yes | Host-dependent | Yes |
| Agent workforce | Yes | Yes | Yes | Yes |

These are target capabilities. Browser execution cannot guarantee operation after the browser closes, and Cloudflare Workers cannot execute arbitrary native binaries. The runtime exposes the constraint through capability detection.

## Definition of done

- All supported application types use the same manifest parser.
- Browser and IDE execute the same reference application.
- Frontend, API and database communicate through the service graph.
- Environment recovery passes forced-termination tests.
- Every runtime exposes resource usage and security events.
- Unsupported runtime capabilities fail explicitly rather than silently.

## Entries

### WC-01 — Current performance and regression baseline

```yaml roadmap
id: WC-01
program: webcontainers
priority: P0
status: in-progress
arc: make
source: PRD-31
dependencies: []
objective: Current performance and regression baseline.
acceptance:
  - `docs/roadmap/BASELINE-<date>.md` records pass/fail and duration for every workspace test suite.
  - Record browser boot wall time from immediately before `startPreviewRuntime` until relay attachment succeeds. Use a fixed local fixture and a fresh browser context per sample, include the runtime and browser versions, report the sample count and median, and verify a page can load through the completed boot.
evidence:
  - `docs/roadmap/BASELINE-2026-11-30.md` records regression runs. The MCP workspace rerun built and passed all five package tests. The API guard and focused suite results are recorded in the baseline reruns.
  - Local relay boot on 2026-11-30 measured a median of 1514.9 ms across 7 fresh Chromium 156.0.8078.4 contexts. The published runtime was 2026.11.30 on Windows with Node v26.13.1 and an Intel Core Ultra 7 165H.
  - The local HTTPS harness bundled the runtime, served its own relay and worker assets with `previewHeaders`, timed `startPreviewRuntime` after loading the bundle, and verified an HTML fixture in the preview iframe for all 7 samples. Individual times in ms were 4404.5, 2929, 1514.9, 2800.9, 1458.3, 1367.3 and 1136.9.
blocker: null
```

### WC-02 — Application Manifest v1

```yaml roadmap
id: WC-02
program: webcontainers
priority: P0
status: in-progress
arc: make
source: PRD-31
dependencies:
  - WC-01
objective: Application Manifest v1.
acceptance:
  - Browser and IDE validate the same v1 files with the runtime's shared manifest parser. The browser validates before replacing the active runtime lease, and the canonical path takes precedence over legacy paths.
  - The manifest schema and validator use the runtime capability registry. A supported capability configuration passes and an unknown capability or unmet dependency returns an issue with the capability path. Legacy versionless blueprint overrides continue to work.
  - A v1 file with declared services runs through the shared application-spec converter. A browser environment's effective service commands, database dependencies and ingress routes reach the runtime. A file with only non-browser environments or an invalid route cannot replace an active browser run.
  - Network settings use the enforced ingress and egress policy from SEC-03. A manifest that requests unauthorized access is rejected before starting services.
evidence:
  - 2026-11-30 browser run-target and preview suites passed 182 tests in 11 files. The browser accepts a registered state capability, reports an unknown capability before taking over the runtime, and keeps legacy blueprint behavior.
  - 2026-11-30 VS Code manifest schema, contract, initialization and gate suites passed 65 tests in 4 files.
  - 2026-11-30 the focused frontend run-target, runtime and preview suites passed 341 tests in 33 files. The project preview uses the shared converter for manifests with declared services, and retains blueprint mapping for partial or versionless manifests. Cloud-only environments, invalid routes and unsupported resources are declined before lease replacement.
  - The preview's initial target selection still uses the stored blueprint. Network enforcement across deployed hosts remains open under SEC-03.
blocker: null
```

### WC-03 — Shared application detection

```yaml roadmap
id: WC-03
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-02
objective: Shared application detection.
acceptance:
  - Each registered detector has a fixture that asserts its own output. The newly covered config detectors also refuse lookalike paths.
  - The browser and IDE both call `detectApp` in packages/app-detect. The browser applies v1 overrides from the loaded workspace when present and keeps the stored blueprint for workspaces that do not declare a v1 manifest.
evidence:
  - 2026-11-30 `npm test` in packages/app-detect passed 153 tests in 13 files. Coverage includes 20 positive and lookalike-path cases for the 10 previously uncovered or incidental-only detectors and 3 Wrangler TOML cases covering repeated binding tables, legacy inline bindings and root-scope detection.
  - The frontend run-target and preview suites passed 182 tests in 11 files, including the browser start path consuming the canonical workspace manifest through `detectApp`. The VS Code manifest suites passed 65 tests in 4 files, including its manifest initialization path.
  - The API blueprint suites and override-hint regression passed 31 tests in 3 files.
  - HOST-G005 still needs the hired.video reference blueprint run. Its source configuration was unavailable in this checkout.
blocker: null
```

### WC-04 — Multi-service orchestration

```yaml roadmap
id: WC-04
program: webcontainers
priority: P0
status: in-progress
arc: make
source: PRD-31
dependencies:
  - WC-02
  - WC-03
objective: Multi-service orchestration.
acceptance:
  - A reference application with frontend, API and database services starts from one manifest, and its services communicate only through the service graph.
  - The same multi-service reference application runs in both the browser and the IDE.
evidence:
  - The project preview fixture passes an effective frontend, API and PGlite graph to the runtime. The override replaces the API command, and its database dependency remains in the graph.
  - WebContainers offline full-stack test passed. React on Vite reached a PHP API backed by PGlite in dependency order. A live browser and IDE run of the same reference manifest is pending.
blocker: null
```

### WC-05 — Virtual networking and ingress

```yaml roadmap
id: WC-05
program: webcontainers
priority: P0
status: in-progress
arc: make
source: PRD-31
dependencies:
  - WC-04
objective: Virtual networking and ingress.
acceptance:
  - Services reach each other through virtual networking and are exposed only through the manifest-declared ingress, verified by an ingress routing test.
  - An ingress or network capability the host cannot provide fails explicitly with a named capability error.
  - The browser Run action passes the manifest's root frontend route and relative API route to the runtime, with local Postgres available only through the declared service graph.
evidence:
  - Frontend tests confirm the Run action passes manifest routes to the runtime and declines an invalid route without replacing the active run.
  - Nine WebContainers browser runtime tests passed, including offline routing from the frontend's relative /api path to the API backed by PGlite. Hosted browser and IDE ingress and SEC-03 enforcement still need verification.
blocker: null
```

### WC-06 — Live application preview

```yaml roadmap
id: WC-06
program: webcontainers
priority: P0
status: planned
arc: make
source: PRD-31
dependencies:
  - WC-05
  - SEC-03
objective: Live application preview.
acceptance:
  - A running application shows a live preview in both the browser and the IDE from the same manifest.
  - Preview exposure obeys the SEC-03 security policy, and a preview the host cannot serve fails explicitly rather than showing a blank frame.
evidence:
  - CI acceptance results
blocker: null
```

### WC-07 — Python and PHP runtime completion

```yaml roadmap
id: WC-07
program: webcontainers
priority: P0
status: planned
arc: make
source: PRD-31
dependencies:
  - WC-02
objective: Python and PHP runtime completion.
acceptance:
  - Python and PHP reference applications run from the manifest in both the browser and the IDE, with a test per runtime.
  - A Python or PHP capability a host cannot provide (for example native extensions in the browser) fails explicitly with a named capability error.
evidence:
  - CI acceptance results
blocker: null
```

### WC-08 — .NET and Rust runtimes

```yaml roadmap
id: WC-08
program: webcontainers
priority: P1
status: planned
arc: make
source: PRD-31
dependencies: []
objective: .NET and Rust runtimes.
acceptance:
  - .NET and Rust reference applications run from the manifest on every host that supports them, with a test per runtime.
  - A host that cannot run .NET or Rust reports the capability as unsupported and fails explicitly rather than silently.
evidence:
  - CI acceptance results
blocker: null
```

### WC-09 — Database and storage providers

```yaml roadmap
id: WC-09
program: webcontainers
priority: P0
status: planned
arc: make
source: PRD-31
dependencies:
  - WC-04
objective: Database and storage providers.
acceptance:
  - Manifest-declared databases and storage are provisioned by a provider and reached by the API through the service graph.
  - Database and storage state survives a forced-termination recovery test using database-native persistence.
evidence:
  - CI acceptance results
blocker: null
```

### WC-10 — Redis and queue providers

```yaml roadmap
id: WC-10
program: webcontainers
priority: P1
status: planned
arc: make
source: PRD-31
dependencies: []
objective: Redis and queue providers.
acceptance:
  - Manifest-declared Redis and queue resources are provisioned by a provider and reachable through the service graph.
  - Queued messages survive a forced-termination recovery test (durable message storage), and an unsupported provider fails explicitly.
evidence:
  - CI acceptance results
blocker: null
```

### WC-11 — Scheduled jobs and background workers

```yaml roadmap
id: WC-11
program: webcontainers
priority: P0
status: planned
arc: make
source: PRD-31
dependencies:
  - WC-04
objective: Scheduled jobs and background workers.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### WC-12 — Environment lifecycle management

```yaml roadmap
id: WC-12
program: webcontainers
priority: P0
status: planned
arc: make
source: PRD-31
dependencies:
  - WC-02
objective: Environment lifecycle management.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### WC-13 — State persistence and recovery

```yaml roadmap
id: WC-13
program: webcontainers
priority: P0
status: planned
arc: make
source: PRD-31
dependencies:
  - WC-12
objective: State persistence and recovery.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### WC-14 — Nested execution environments

```yaml roadmap
id: WC-14
program: webcontainers
priority: P1
status: in-progress
arc: make
source: PRD-31
dependencies: []
objective: Nested execution environments.
acceptance:
  - A child environment starts from an authorized child manifest and uses independent files, workers, routing and resource accounting.
  - Parent budget, nesting depth and capability ceilings are enforced. Child cleanup also runs when the parent terminates.
evidence:
  - The sibling WebContainers Core child-runtime capability suite passed 9 tests. The sibling browser behavior suite stopped at the missing builderforce-memory idb export. Product integration on browser and IDE remains open.
blocker: null
```

**Design.** Drive the existing child runtime registry through a parent-owned lease and policy intersection. Use the normal environment teardown path and attach source mounts with scoped handles.

### WC-15 — Runtime observability

```yaml roadmap
id: WC-15
program: webcontainers
priority: P0
status: planned
arc: make
source: PRD-31
dependencies:
  - WC-04
objective: Runtime observability.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### WC-16 — Cross-host execution portability

```yaml roadmap
id: WC-16
program: webcontainers
priority: P1
status: planned
arc: make
source: PRD-31
dependencies: []
objective: Cross-host execution portability.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### WC-17 — Starter kit registry

```yaml roadmap
id: WC-17
program: webcontainers
priority: P1
status: planned
arc: make
source: PRD-31
dependencies: []
objective: Starter kit registry.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - CI acceptance results
blocker: null
```

### WC-18 — Resource scheduling and quotas

```yaml roadmap
id: WC-18
program: webcontainers
priority: P0
status: planned
arc: make
source: PRD-31
dependencies:
  - WC-12
objective: Resource scheduling and quotas.
design: Reserve declared CPU, memory, time and persistent storage at admission and reconcile leases after termination.
acceptance:
  - Show a request at quota is admitted, a concurrent excess request is denied, and a recovered lease releases or restores the same reservation exactly once.
evidence:
  - CI acceptance results
blocker: null
```

### WC-19 — Multi-tenant runtime virtualization

```yaml roadmap
id: WC-19
program: webcontainers
priority: P1
status: planned
arc: make
source: PRD-31
dependencies: []
objective: Multi-tenant runtime virtualization.
design: Place tenant environments behind distinct runtime identities and scoped state and network bindings while sharing scheduler capacity.
acceptance:
  - Co-locate synthetic tenants on one scheduler. Verify denied access across identities, noisy-neighbor quotas and zero lost acknowledged writes after one tenant restarts.
evidence:
  - CI acceptance results
blocker: null
```

### WC-20 — AI training and inference services

```yaml roadmap
id: WC-20
program: webcontainers
priority: P1
status: in-progress
arc: make
source: PRD-31
dependencies: []
objective: AI training and inference services.
acceptance:
  - A browser manifest admits a local inference service and a bounded training service, exposing only the declared host model and storage resources.
  - A reference training job saves a checkpoint and reloads its adapter for inference. Stop or quota exhaustion releases the slot and leaves a recoverable checkpoint.
evidence:
  - The browser LoRA trainer passed 12 tests. The run-target and live preview suites passed 182 tests in 11 files, including registering the Python training provider. A real training checkpoint-to-adapter inference round trip remains open.
blocker: null
```

**Design.** Use the current app runtime providers, training channel and host model relay with manifest admission and scoped capabilities. Bind checkpoints to environment and model revision.
