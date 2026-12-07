# WC — WebContainers

**Priority: P0.** The universal execution environment. The WebContainer evolves from an in-browser development runtime into a portable application and agent execution environment, and the common substrate for applications, agents, AI models and workforces.

**Runtime.** Every consumer (`api`, `frontend`, `studio`) pins `@seanhogg/builderforce-webcontainers@2026.11.33` from npm, with no local patches.

Part of the [strategic roadmap](../../ROADMAP.md). Entry fields are defined in [00-STRATEGY.md](./00-STRATEGY.md#entry-format).


## Universal application manifest

WC-02 expands PRD 31 W11 into the canonical infrastructure-as-code contract (`builderforce.json`). An environment declares: applications and services, runtime and language requirements, databases, queues and storage, agents and agent factories, AI models and inference providers, MCP servers and tool permissions, ingress and external API access, scheduled and event-driven jobs, security policies, resource budgets, state persistence policies and deployment targets.

The agent-facing `ai` resource, `app_manifest.schema` and `.validate` already shipped (see [DONE.md](../../DONE.md), 2026-11-25). WebContainers Core's runtime capability registry owns `capabilities.agents` and `capabilities.state`. State settings cover `durability`, `source`, `transcripts`, `checkpoints` and `tempFiles`. State management is opt-out: `durability` defaults to `durable`. The schema refuses secrets in state because they are secure references. The browser run target validates a workspace v1 manifest through the same runtime parser as the VS Code extension. SEC-03 tracks the network controls needed for the manifest security section.

## State management

State is configurable per resource, never a whole-VM snapshot. A terminated environment must be recoverable from its manifest, persisted resources and execution checkpoints.

**State management is opt-out.** Every environment is `durable` unless its manifest says `"capabilities": { "state": { "durability": "ephemeral" } }`. The same setting is read by WebContainers Core (`resolveStatePolicy`), the IDE launcher and the browser run target (`frontend/src/lib/runTarget/browserRunTarget.ts`, through the same `resolveStatePolicy`). A Postgres or Redis resource follows it unless it sets `persistent` itself. State lives in the browser's IndexedDB on the host origin. Nothing uses `localStorage`. Every write happens when state changes, never when the page closes, because a closing page cannot wait for IndexedDB.

| State | Persistence strategy | Browser default | Browser implementation |
|---|---|---|---|
| Application source | VFS snapshot and journal | Kept (`durable`) | Run target overlay (`previewState.ts`): changed and deleted source files, saved 100 ms after each change and at once when the page is hidden; restored before any service starts |
| Agent conversations | Durable transcript | Policy `durable` | `transcripts` is validated; the runtime does not read it yet |
| Agent execution | Checkpoint and event journal | Policy `durable` | `checkpoints` is validated; resume lives in `agent-env` and does not read it yet |
| Agent memory | Evermind / builderforce-memory | Outside this policy | builderforce-memory |
| Database | Database-native persistence | Kept unless `persistent: false` | PGlite on `idb://`, flushed before each commit is acknowledged |
| Scheduled jobs | Durable scheduler records | Session-bound in the browser | `createJobScheduler` under the runtime lease |
| Queue | Durable message storage | Always kept | Valkey AOF in IndexedDB |
| Object storage | Durable objects | Always kept | IndexedDB, strict durability per `PUT`/`DELETE` |
| Installed packages | Install snapshot | Kept | `installSnapshots.ts`, keyed by `package.json` and lockfile |
| Running processes | Recreate from manifest | Not kept | Services start again from the spec |
| Secrets | Secure references, never raw snapshots | Never kept | Excluded from the overlay; issued again by the host |
| Temporary files | Ephemeral by default | Not kept | `tempFiles: "durable"` keeps each service's `TMPDIR` scratch folder |
| AI model weights | Content-addressed cache | Cached | Model store; the residency spill tier evicts within its budget |
| Network connections | Re-establish on restart | Not kept | — |

**Behaviour the browser run target guarantees:**

- **One tab saves.** The tab holding the project's runtime lease saves its state. A second tab runs the app without saving and tells the user so in the preview. It never takes over the lease, so it cannot overwrite the first tab's work.
- **State never blocks a preview.** If the browser keeps nothing (a private window, or site data blocked), or a saved checkpoint cannot be read, the app runs on the workspace without saving. The preview says so (`unavailable`), and an unreadable checkpoint is left as it is rather than overwritten.
- **Failed saves are visible.** A failed save (a full disk, say) is retried with backoff from 1 s up to 30 s until one succeeds. The preview shows an alert while it is failing, and `RunSession.persistence()` reports it to the workspace and agent tools.
- **Storage is protected.** The run asks the browser to keep the origin's storage (`navigator.storage.persist()`). The result (`persisted`, `best-effort` or `unavailable`) is reported in `RunSession.persistence().storage`.
- **No stale copies pile up.** A checkpoint is keyed by the source revision, so checkpoints of older revisions are deleted once the current one is restored. An `ephemeral` environment deletes the overlay an earlier durable run saved.
- **The IDE launcher** reads files from disk on every launch, so it keeps no overlay. Its databases follow `durability`, and it asks for persistent storage when any database is persistent.

**Known limits:** private windows and browsers with site data disabled keep nothing. `best-effort` storage can still be evicted under disk pressure. Turning an environment `ephemeral` does not delete a database that an earlier durable run created. Its IndexedDB store stays until the user clears site data.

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
| Mobile apps | Web preview (phase 1) | Not planned here | Device QR via the container (phase 2); native build (phase 3) | Not planned here |

Mobile phases: (1) browser web preview of Expo and Capacitor apps in a phone frame. The `expo` and `capacitor` providers ship in runtime 2026.11.38 and the frontend registers them; the Expo and Capacitor starter kits pair each with every API backend. Whether Metro bundles in the browser runtime is unverified. (2) The app on a real phone through an `exp://` tunnel from the container. (3) Native binaries from a cloud build (EAS or a Gradle container), a deploy step.

These are target capabilities. Browser execution cannot guarantee operation after the browser closes, and Cloudflare Workers cannot execute arbitrary native binaries. The runtime exposes the constraint through capability detection.

## Definition of done

- All supported application types use the same manifest parser.
- Browser and IDE execute the same reference application.
- Frontend, API and database communicate through the service graph.
- Environment recovery passes forced-termination tests.
- Every runtime exposes resource usage and security events.
- Unsupported runtime capabilities fail explicitly rather than silently.

## Completion status

Seventeen of the twenty entries meet their acceptance criteria. WC-02, WC-05 and WC-06 remain blocked on the SEC-03 deployed security check. On 2026-12-02 the operator approved ingress and egress verification for the authenticated harness in tenant 1, project 11 (`builderforce.ai`). Deployed preview and egress enforcement results are pending. The manifest, networking and live-preview sections below record the checks already completed.

## Hosted verification

On 2026-12-02 the authenticated harness verified its account, tenant and project through the deployed API. A project 11 application with zero network grants received HTTP 200 from its process-worker bootstrap. Its effective CSP `connect-src` matched all 14 default source expressions, including their paths. The initial project preview request returned HTTP 404 with live ingress disabled. The operator selected a dedicated QA ticket (7056) for the protected container preview and egress checks. The ticket was created in backlog. The test session expired and automatic approval review rejected creating the combined cloud-dispatch and signed-preview helper before it ran. On 2026-12-02 the deployed API identified commit `643dc2056`. An unsigned GET on the preview host returned HTTP 404 under the scoped rollout. A signed container response and egress isolation results for this ticket are pending.

The [WebContainer acceptance run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/46853315140) passed on the scoped rollout commit. It exercises Chromium with the browser project run target and the IDE launcher. The [combined Chromium run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/46863539372) also passed with Studio and Canvas management enabled.

## Agent surface verification

| Entry point | Verified operations |
|---|---|
| Canvas agent | Account-board tests create designer, mobile, webmobile, Evermind, fine-tuning and voice projects through the agent. Guests can create the three local code modes. A real Chromium MCP session read status, logs and public URL, denied a private service URL, verified command output and exit status in the backend directory, restarted the service, and received a healthy Node and PostgreSQL response. |
| Studio workspace Brain | Chromium authored and persisted the manifest, started a React frontend, Node API and private PostgreSQL resource, reached the API through ingress, requested service status, restarted a service and stopped the app. The same session reported an unsupported always-on job. The Studio workspace (`frontend/src/components/studio/StudioProject.tsx`) mounts `BuilderWorkspace` and so runs on the frontend's shared runtime (`frontend/src/lib/browserRuntime`, via `useWorkspaceRun` and `useProjectRuntime`); the `studio` package's residency code (`studio/src/engine/residency`) imports only the `@seanhogg/builderforce-webcontainers/ml` entry. |
| Installed VSIX | In Windows VS Code 1.140.0, the packaged extension authored the manifest through the confirmed composer command, started its HTTPS launcher, stopped the listener and declined an unsupported scheduled job. All eight existing extension-host tests passed as well. |
| Cloud agent pipeline | Ordinary and chat-originated runs advertise manifest schema discovery and validation alongside preview status, URL, logs, restart and verify. The runtime still applies the host capability and grant checks. |

## Local acceptance tests

From `qa-e2e`, run `pnpm exec playwright test -c playwright.offline.config.ts tests/webcontainer-manifest.spec.ts tests/webcontainer-agent-recovery.spec.ts` with Chromium installed. The suite composes starter kits from the registry and launches them on loopback HTTPS. Project Run tests use the frontend run-target registry with the launcher's local origin template and host worker URL. Launcher tests use the runtime package installed by the VS Code extension. The GitHub Actions WebContainer manifest workflow builds the pinned repaired .NET bundle before launching Chromium. To include .NET locally, set BFWC_DOTNET_BUNDLE to the extracted bundle directory. The crash test waits for an HTTP 201 acknowledgement before terminating the renderer and reads the item back in a replacement page.

## Entries

### WC-01 — Current performance and regression baseline

```yaml roadmap
id: WC-01
program: webcontainers
priority: P0
status: done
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
status: blocked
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
  - On 2026-12-01 the project preview selected a v1 manifest with no stored blueprint. The run-target, preview and worker policy suites passed 204 tests. Cross-project and superseded policy mints have regression coverage. Deployed network enforcement remains open under SEC-03.
  - Browser Run and the VS Code launcher admit the runtime CDN egress grant and reject an additional origin or an ungranted host proxy before service startup. The IDE pins the admitted v1 bytes. A local Chromium project Run rejected an ungranted origin and then served the authorized React/Node/Postgres project.
blocker: SEC-03 still requires deployed host enforcement evidence.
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
status: done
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
  - WebContainers offline full-stack test passed. React on Vite reached a PHP API backed by PGlite in dependency order.
  - 2026-12-01 the react-node starter with the postgres extra served /api/health from its React preview with storage=postgres. The browser probe called the frontend startInBrowser entry with the kit files. The launcher probe used the same generated manifest and the createLocalLauncher entry used by the VS Code extension. Both ran in Chromium on local HTTPS origins.
blocker: null
```

### WC-05 — Virtual networking and ingress

```yaml roadmap
id: WC-05
program: webcontainers
priority: P0
status: blocked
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
  - 2026-12-01 local browser and IDE launcher probes reached the Node API from the rendered frontend through its relative route. A browser host missing registerIngress now declines a routed app. Verification of hosted ingress grants remains open.
  - The project Run Chromium case started a private HTTP service alongside the reference app. Neither the service list nor the session URL lookup published its URL.
blocker: Protected ingress grants still require verification on a deployed host under SEC-03.
```

### WC-06 — Live application preview

```yaml roadmap
id: WC-06
program: webcontainers
priority: P0
status: blocked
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
  - 2026-12-01 live local Chromium runs rendered starter previews using the browser Run and IDE launcher entry points. Frontend tests cover failed dependencies with no previewable service. Hosted SEC-03 enforcement remains open.
blocker: The live preview paths pass locally. Hosted preview exposure still depends on SEC-03.
```

### WC-07 — Python and PHP runtime completion

```yaml roadmap
id: WC-07
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-02
objective: Python and PHP runtime completion.
acceptance:
  - Python and PHP reference applications run from the manifest in both the browser and the IDE, with a test per runtime.
  - A Python or PHP capability a host cannot provide (for example native extensions in the browser) fails explicitly with a named capability error.
evidence:
  - 2026-12-01 the react-fastapi and react-laravel manifests each returned their language from /api/health through a rendered Chromium preview on both the browser Run and VS Code launcher paths. The launcher regression cases are in qa-e2e/tests/webcontainer-manifest.spec.ts. Browser provider tests reject an unavailable Python package or PHP extension by name.
blocker: null
```

### WC-08 — .NET and Rust runtimes

```yaml roadmap
id: WC-08
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: .NET and Rust runtimes.
acceptance:
  - .NET and Rust reference applications run from the manifest on every host that supports them, with a test per runtime.
  - A host that cannot run .NET or Rust reports the capability as unsupported and fails explicitly rather than silently.
evidence:
  - Chromium reached the ASP.NET and Rust/WASI manifest applications through Browser Run and the IDE launcher. The ASP.NET browser probe loaded 319 distinct paths from the immutable 2026.11.30-bf7d037 preview bundle and observed dotnet at /api/health. The IDE probe used the packaged VSIX launcher and its offline bundle. The build verifies every file against the runtime manifest.
blocker: null
```

### WC-09 — Database and storage providers

```yaml roadmap
id: WC-09
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-04
objective: Database and storage providers.
acceptance:
  - Manifest-declared databases and storage are provisioned by a provider and reached by the API through the service graph.
  - Database and storage state survives a forced-termination recovery test using database-native persistence.
evidence:
  - PostgreSQL returned an acknowledged row after forced renderer termination. On both Browser Run and the installed IDE launcher the manifest API wrote a private S3 object, denied access to an undeclared bucket and recovered the original bytes after forced renderer termination. The pinned provider uses IndexedDB transactions for acknowledged writes.
blocker: null
```

### WC-10 — Redis and queue providers

```yaml roadmap
id: WC-10
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: Redis and queue providers.
acceptance:
  - Manifest-declared Redis and queue resources are provisioned by a provider and reachable through the service graph.
  - Queued messages survive a forced-termination recovery test (durable message storage), and an unsupported provider fails explicitly.
evidence:
  - The pinned Valkey provider exposes authenticated Redis and Redis-backed queues through the service graph. Browser Run and IDE launcher Chromium tests waited for an acknowledged RPUSH, terminated the renderer and recovered the job with LPOP. Native queues and volatile Redis are rejected explicitly. Upstream compatibility tests exercised ioredis, redis-py and an RQ worker.
blocker: null
```

### WC-11 — Scheduled jobs and background workers

```yaml roadmap
id: WC-11
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-04
objective: Scheduled jobs and background workers.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - Browser Run starts session-bound Node jobs on the runtime cron scheduler under a project/environment Web Lock. Each job uses the service identity, root and environment, and records its scheduled instant before dispatch. A Chromium case observed both a command job and an HTTP job reaching the declared service. Always-on scheduling requires another host. The IDE launcher explicitly declines job manifests.
blocker: null
```

### WC-12 — Environment lifecycle management

```yaml roadmap
id: WC-12
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-02
objective: Environment lifecycle management.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - Browser start, replacement, revocation and expiry release runtime claims and reservations. Real Chromium IDE Stop and extension shutdown unloaded the guest. Reopening the project preserved the origin and recovered its acknowledged PostgreSQL row. Concurrent and stale handles are covered by lifecycle tests.
blocker: null
```

### WC-13 — State persistence and recovery

```yaml roadmap
id: WC-13
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-12
objective: State persistence and recovery.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - Forced Chromium termination tests recovered journaled and snapshotted source, the ordered Studio transcript, agent checkpoint and event journal, recall memory, and content-addressed weights with the network disabled. Durable scratch recovered and ephemeral scratch and session credential writes were excluded. Acknowledged PostgreSQL, S3 and Redis writes survived. The scheduler retained both command and HTTP cursors after a crash, skipped their previously executed minute and ran both on the next tick. Reopened services re-established their connections and stale owners lost their leases.
blocker: null
```

### WC-14 — Nested execution environments

```yaml roadmap
id: WC-14
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: Nested execution environments.
acceptance:
  - A child environment starts from an authorized child manifest and uses independent files, workers, routing and resource accounting.
  - Parent budget, nesting depth and capability ceilings are enforced. Child cleanup also runs when the parent terminates.
evidence:
  - The browser validates child manifests, permitted roots, aggregate reservations and depth before starting a fresh runtime per child. Chromium verified separate preview origins, file visibility and parent-driven cleanup. The IDE refuses children and managed reservations before launch.
blocker: null
```

**Design.** Drive the existing child runtime registry through a parent-owned lease and policy intersection. Use the normal environment teardown path and attach source mounts with scoped handles.

### WC-15 — Runtime observability

```yaml roadmap
id: WC-15
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-04
objective: Runtime observability.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - Browser sessions and project runtime tools expose active service, database and training counts and application-scoped security events. Focused session and tool tests passed. The packaged VS Code launcher reports active processes, ports and Shield events. Its Chromium Copy diagnostics case passed.
blocker: null
```

### WC-16 — Cross-host execution portability

```yaml roadmap
id: WC-16
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: Cross-host execution portability.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - The same registry manifest runs through Browser Run and the IDE launcher in Chromium for React/Node/Postgres. Both entry points also served manifests for FastAPI, Laravel, prebuilt WASI Rust and .NET. The .NET cases used the repaired bundle. The combined host suite ran on GitHub Actions.
blocker: null
```

### WC-17 — Starter kit registry

```yaml roadmap
id: WC-17
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: Starter kit registry.
acceptance:
  - Meets the program definition of done in this file.
evidence:
  - 2026-12-01 Chromium ran the registry's React/Node/Postgres, React/FastAPI and React/Laravel kits through manifest-declared ingress. The .NET kit returned a live API health response with a rebuilt runtime bundle. Chromium also served Angular/Node and Vue/Node through manifest ingress, completing the six named registry kits. All picker entries now pass the shared parser and the extension detection contract (58 tests).
blocker: null
```

### WC-18 — Resource scheduling and quotas

```yaml roadmap
id: WC-18
program: webcontainers
priority: P0
status: done
arc: make
source: PRD-31
dependencies:
  - WC-12
objective: Resource scheduling and quotas.
design: Reserve declared CPU, memory, time and persistent storage at admission and reconcile leases after termination.
acceptance:
  - Show a request at quota is admitted, a concurrent excess request is denied, and a recovered lease releases or restores the same reservation exactly once.
evidence:
  - The tenant-scoped reservation API and database migration reserve declared CPU, memory, storage and time. The PGlite suite reopened the database after termination and exercised admission at quota, concurrent over-capacity denial and fenced recovery. Browser client tests exercised heartbeat, expiry and release.
blocker: null
```

### WC-19 — Multi-tenant runtime virtualization

```yaml roadmap
id: WC-19
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: Multi-tenant runtime virtualization.
design: Place tenant environments behind distinct runtime identities and scoped state and network bindings while sharing scheduler capacity.
acceptance:
  - Co-locate synthetic tenants on one scheduler. Verify denied access across identities, noisy-neighbor quotas and zero lost acknowledged writes after one tenant restarts.
evidence:
  - 2026-12-01 switching project mounts clears installed dependencies along with source files. Shell and instant-preview tests verify same-project reuse and shell coverage verifies cross-project cleanup. Tenant-scoped database leases now fence stale owners. Changing projects disposes the browser runtime and rebinds the relay. A Chromium test ran two project runtimes in one browser context, crashed one renderer and confirmed acknowledged rows persisted while the other project kept writing. A combined Chromium case admitted both synthetic tenants against the same PostgreSQL scheduler, refused an excess reservation and a cross-tenant lease transfer, then fenced the original owner when the crashed project resumed. The neighboring project acknowledged another write during recovery.
blocker: null
```

### WC-20 — AI training and inference services

```yaml roadmap
id: WC-20
program: webcontainers
priority: P1
status: done
arc: make
source: PRD-31
dependencies: []
objective: AI training and inference services.
acceptance:
  - A browser manifest admits a local inference service and a bounded training service, exposing only the declared host model and storage resources.
  - A reference training job saves a checkpoint and reloads its adapter for inference. Stop or quota exhaustion releases the slot and leaves a recoverable checkpoint.
evidence:
  - The browser LoRA trainer passed 12 tests. The run-target and live preview suites passed 182 tests in 11 files, including registering the Python training provider. Chromium trained a PEFT adapter in a manifest-declared Python service, read it from IndexedDB and generated a token with the restored weights. Stop and checkpoint quota exhaustion each preserved the last good adapter. A further Chromium case served local inference via the manifest-declared backend, rejected an unlisted model and verified that a sibling without the grant received no model address.
blocker: null
```

**Design.** Use the current app runtime providers, training channel and host model relay with manifest admission and scoped capabilities. Bind checkpoints to environment and model revision.
