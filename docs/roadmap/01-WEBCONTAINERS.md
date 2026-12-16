# WC — WebContainers

**Priority: P0.** The universal execution environment. The WebContainer evolves from an in-browser development runtime into a portable application and agent execution environment, and the common substrate for applications, agents, AI models and workforces.

**Runtime.** Every consumer (`api`, `api/session-container`, `frontend`, `studio`, `agent-workforce`, `agent-world`, `clients/vscode`) pins `@seanhogg/builderforce-webcontainers@2026.11.71` from npm, with no local patches.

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
| Agent execution | Checkpoint and event journal | Policy `durable` | `checkpoints` is read: the web run target and the VS Code launcher pass it to the workforce runtime as `durable` |
| Agent memory | Evermind / builderforce-memory | Outside this policy | builderforce-memory |
| Database | Database-native persistence | Kept unless `persistent: false` | PGlite on `idb://`, flushed before each commit is acknowledged |
| Scheduled jobs | Durable scheduler records | Session-bound in the browser | `createManifestScheduler` under the runtime lease: manifest jobs and agent `cron` triggers |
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

**2026-12-09 operating model:** the Cloud column means this same web container running in a cloud container (launcher + headless Chromium in a Container DO), not a separate cloud runtime. The workforce, scheduler and runtime tools are to move inside the container so every host runs them the same way. Cloud persistent jobs are paid, metered schedules started by a per-session Durable Object alarm; free plans stay session-bound. Built since (Agent World phases A–F, runtime 2026.11.65): the workforce runtime and one scheduler live in the runtime, and paid sessions have a per-session alarm (`SessionScheduleDO`). Since 2026-12-13 the cloud container boots the pinned runtime and runs the manifest's agents itself (`WC-G019`). It accepts exactly the grant set the schedule owner pre-approved (`WC-G020`). See [AGENT-WORLD-CONVERGENCE-2026-12-09.md](./AGENT-WORLD-CONVERGENCE-2026-12-09.md) (phases B and F).

## Definition of done

- All supported application types use the same manifest parser.
- Browser and IDE execute the same reference application.
- Frontend, API and database communicate through the service graph.
- Environment recovery passes forced-termination tests.
- Every runtime exposes resource usage and security events.
- Unsupported runtime capabilities fail explicitly rather than silently.

## Completion status

All 20 entries have local implementation evidence. Seventeen (85%) meet their full acceptance criteria. Measured against the code on 2026-12-13, the program including the Agent World workforce is about 93% complete: formal entries 90 (50% weight), Agent World phases A–F 100 (35%), runtime breadth 85 (15%). The code gaps `WC-G019`–`WC-G024` are closed (see [DONE.md](../../DONE.md), 2026-12-13): cloud agents, grant pre-approval, per-agent memory, canvas tools for headless runs, per-object schedules, and resource usage with transcripts. WC-02, WC-05 and WC-06 remain blocked on the SEC-03 deployed security check. On 2026-12-02 the operator approved ingress and egress verification for the authenticated harness in tenant 1, project 11 (`builderforce.ai`). Deployed preview and egress enforcement results are pending. The manifest, networking and live-preview sections below record the checks already completed.

## Hosted verification

On December 8 the [browser and IDE manifest job](https://github.com/SeanHogg/Builderforce.ai/actions/runs/48014651037/job/147300650132) passed all 26 Chromium scenarios in 5.4 minutes at b8d255990b11. The job used the offline Playwright configuration. The separate deployed check for ticket 7056 stopped at project authorization (HTTP 428, current terms required), before it could verify protected preview or egress. On retry, project authorization passed. Fixture execution 32752 used the durable executor without a sandbox and had no live preview URL.

On 2026-12-02 the authenticated harness verified its account, tenant and project through the deployed API. A project 11 application with zero network grants received HTTP 200 from its process-worker bootstrap. Its effective CSP `connect-src` matched all 14 default source expressions, including their paths. The initial project preview request returned HTTP 404 with live ingress disabled. The operator selected a dedicated QA ticket (7056) for the protected container preview and egress checks. The ticket was created in backlog. The test session expired and automatic approval review rejected creating the combined cloud-dispatch and signed-preview helper before it ran. On 2026-12-02 the deployed API identified commit `643dc2056`. An unsigned GET on the preview host returned HTTP 404 under the scoped rollout. A signed container response and egress isolation results for this ticket are pending.

The [WebContainer acceptance run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/46853315140) passed on the scoped rollout commit. It exercises Chromium with the browser project run target and the IDE launcher. The [combined Chromium run](https://github.com/SeanHogg/Builderforce.ai/actions/runs/46863539372) also passed with Studio and Canvas management enabled.

## Agent surface verification

| Entry point | Verified operations |
|---|---|
| Canvas agent | Account-board tests create designer, mobile, webmobile, Evermind, fine-tuning and voice projects through the agent. Guests can create the three local code modes. A real Chromium MCP session read status, logs and public URL, denied a private service URL, verified command output and exit status in the backend directory, restarted the service, and received a healthy Node and PostgreSQL response. |
| Studio workspace Brain | Chromium authored and persisted the manifest, started a React frontend, Node API and private PostgreSQL resource, reached the API through ingress, requested service status, restarted a service and stopped the app. The same session reported an unsupported always-on job. The Studio workspace (`frontend/src/components/studio/StudioProject.tsx`) mounts `BuilderWorkspace` and so runs on the frontend's shared runtime (`frontend/src/lib/browserRuntime`, via `useWorkspaceRun` and `useProjectRuntime`); the `studio` package's residency code (`packages/studio/src/engine/residency`) imports only the `@seanhogg/builderforce-webcontainers/ml` entry. |
| Installed VSIX | In Windows VS Code 1.140.0, the packaged extension authored the manifest through the confirmed composer command, started its HTTPS launcher, stopped the listener and declined an unsupported scheduled job. All eight existing extension-host tests passed as well. |
| Cloud agent pipeline | Ordinary and chat-originated runs advertise manifest schema discovery and validation alongside preview status, URL, logs, restart and verify. The runtime still applies the host capability and grant checks. |

## Local acceptance tests

From `qa-e2e`, run `pnpm exec playwright test -c playwright.offline.config.ts tests/webcontainer-manifest.spec.ts tests/webcontainer-agent-recovery.spec.ts` with Chromium installed. The suite composes starter kits from the registry and launches them on loopback HTTPS. Project Run tests use the frontend run-target registry with the launcher's local origin template and host worker URL. Launcher tests use the runtime package installed by the VS Code extension. The GitHub Actions WebContainer manifest workflow builds the pinned repaired .NET bundle before launching Chromium. To include .NET locally, set BFWC_DOTNET_BUNDLE to the extracted bundle directory. The crash test waits for an HTTP 201 acknowledgement before terminating the renderer and reads the item back in a replacement page.

Completed entries and their acceptance evidence are in [DONE.md](../../DONE.md#engineering-program-entries-december-8-2026).

## Entries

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
