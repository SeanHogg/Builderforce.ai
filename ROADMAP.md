# Builderforce.ai — Roadmap

> **Outstanding work only.** Finished work moves to [DONE.md](./DONE.md). The detailed technical gaps from the previous roadmap are in [docs/roadmap/GAP-REGISTER.md](./docs/roadmap/GAP-REGISTER.md), word for word. The strategy behind this file is [00-STRATEGY.md](./docs/roadmap/00-STRATEGY.md); it is a proposal that still needs approval, and its allocations, schedule and targets are not forecasts.

## Direction

BuilderForce is an **autonomous creation, execution and hosting platform**. The WebContainer is the foundational execution environment; autonomous execution is its primary consumer.

> BuilderForce enables people and autonomous AI workforces to create, execute, test, secure, deploy and operate applications within portable, intelligent execution environments.

`Idea → Make → Run → Measure → Reach` remains the customer-facing methodology (`ARC_STAGES`, [navGroups.ts](./frontend/src/lib/navGroups.ts)) and is carried on each roadmap entry as its `arc:` tag. Vocabulary is spec data, ratcheted by `frontend/scripts/check-methodology.mjs`. The loop `Read → Prove → Build` and the proof forms (`PROOF_FORMS` in [methodology.ts](./frontend/src/lib/methodology.ts)) are unchanged.

## North-star metrics

- **Engineering:** the percentage of eligible autonomous objectives completed, independently verified and delivered within their authorized budget. A run that merely finishes, writes a ticket or generates code does not count.
- **Business:** the share of ideas reaching a graded proof. Contract: [measure.md › Creation outcome metrics](./docs/specs/measure.md#design--creation-outcome-metrics).

Enabling work never outranks a broken execution or Idea→Real journey.

## Programs

**Overall completion on 2026-12-07 is 18.2% (28 of 154 entries).** Each entry marked `done` counts once. The remaining 126 comprise 43 in progress, 19 blocked and 64 planned. The percentages below measure completed entries.

Capacity groups are the proposed 90-day allocation from the strategy, not existing staffing commitments. "Open P0" counts P0 entries not yet `done`.

| Program | Priority | Capacity group | Open P0 | Done / total | Complete | File |
|---|---|---|---|---|---|---|
| WC — WebContainers | P0 | WebContainers and execution infrastructure: 35% | 3 | 17 / 20 | 85.0% | [01](./docs/roadmap/01-WEBCONTAINERS.md) |
| AE — Autonomous Execution | P0 | Autonomous agents and delivery: 30% (with AVR) | 15 | 2 / 22 | 9.1% | [02](./docs/roadmap/02-AUTONOMOUS-EXECUTION.md) |
| AVR — Agent Virtualization | P0 | Autonomous agents and delivery: 30% (with AE) | 9 | 0 / 19 | 0.0% | [03](./docs/roadmap/03-AGENT-VIRTUALIZATION.md) |
| SEC — Security Shield | P0 | Security, reliability and release: 15% (with REL) | 11 | 0 / 15 | 0.0% | [04](./docs/roadmap/04-SECURITY-SHIELD.md) |
| REL — Reliability and Release | P0 | Security, reliability and release: 15% (with SEC) | 9 | 5 / 16 | 31.3% | [05](./docs/roadmap/05-RELIABILITY-RELEASE.md) |
| HOST — Application Hosting | P1 | Hosting, billing and commercialization: 7% (with COM) | 2 | 0 / 13 | 0.0% | [06](./docs/roadmap/06-APPLICATION-HOSTING.md) |
| AI — Local AI Runtime | P1 | Local AI, Evermind and knowledge: 10% (with MEM) | 2 | 3 / 14 | 21.4% | [07](./docs/roadmap/07-LOCAL-AI-RUNTIME.md) |
| MEM — Evermind and Knowledge | P1 | Local AI, Evermind and knowledge: 10% (with AI) | 3 | 0 / 14 | 0.0% | [08](./docs/roadmap/08-EVERMIND-KNOWLEDGE.md) |
| UX — Execution Experience | P1 | Other product capabilities: 3% | 5 | 0 / 11 | 0.0% | [09](./docs/roadmap/09-EXECUTION-EXPERIENCE.md) |
| COM — Commercialization | P1 | Hosting, billing and commercialization: 7% (with HOST) | 3 | 1 / 10 | 10.0% | [10](./docs/roadmap/10-COMMERCIALIZATION.md) |

Everything else is in [MAINTENANCE.md](./docs/roadmap/MAINTENANCE.md), [DEFERRED.md](./docs/roadmap/DEFERRED.md) or [RETIREMENT.md](./docs/roadmap/RETIREMENT.md). Other capabilities get no primary engineering time unless they enable execution, satisfy a contractual obligation or fix a critical security issue.

**Studio local-first — about 90% complete (2026-12-01).** Implementation is in place. All 344 focused tests and the local Chromium service-worker check passed. Release acceptance remains open for the authenticated QA suite, prepared-model generation on WebGPU, and a live database outage in an isolated environment (`WC-G007`). [Studio local-first status and acceptance](./docs/specs/make.md#design--studio-local-first)

**Growth Workforce — 0 of 2 related program entries done.** `AVR-16` and `AVR-17` are in progress. The launcher proof passed locally on published WebContainers `2026.11.53`. Starter-kit installation recovery and the 3D visualization acceptance criteria remain open. [December 7 assessment](./docs/roadmap/WORKFORCE-ASSESSMENT-2026-12-07.md#6-phase-1-status-2026-12-07)

## Immediate execution order

The first 20 items. Operator actions proceed in parallel. Stripe tenant provisioning needs verification. See [operator decisions](./docs/roadmap/OPERATOR-DECISIONS.md).

| Rank | Work item | Entries |
|---|---|---|
| 1 | Capture current benchmarks and complete the regression baseline | `REL-01` |
| 2 | Resolve Worker bundle and deployment failures | `REL-05` |
| 3 | Make CI and release gates fail closed | `REL-03`, `REL-04` |
| 4 | Fix critical tenant and runtime isolation gaps | `SEC-02`, `SEC-09` |
| 5 | Finalize Application Manifest v1 | `WC-02` |
| 6 | Enable secure live application preview | `WC-06`, `HOST-02` |
| 7 | Complete Security Shield enforcement | `SEC-01`, `SEC-03` |
| 8 | Validate full-stack WebContainer reference applications | `WC-04`, `WC-05` |
| 9 | Consolidate autonomous execution engines | `AE-02` |
| 10 | Fix autonomous trigger and dispatch failures | `AE-04`, `AE-05` |
| 11 | Implement deterministic progress and blocker reporting | `AE-07`, `AE-08` |
| 12 | Implement independent review and completion gates | `AE-09`, `AE-10` |
| 13 | Establish golden-path autonomous execution E2E | `AE-06` |
| 14 | Implement durable execution checkpoints and redispatch | `AE-12`, `WC-13` |
| 15 | Implement portable Brain execution host | `AVR-01`, `AVR-02` |
| 16 | Implement virtualized agent environments | `AVR-03`, `AVR-04` |
| 17 | Integrate agent memory and knowledge retrieval | `MEM-01`, `MEM-02` |
| 18 | Prove local browser AI execution | `AI-01` |
| 19 | Implement persistent hosting and resource metering | `HOST-06`, `COM-02` |
| 20 | Enable paid execution and tenant upgrades | `COM-01` |

## Delivery phases

Progression depends on exit gates, not calendar dates. Weeks are indicative. Security, reliability and commercialization continue throughout.

| Phase | Weeks | Scope | Exit gate |
|---|---|---|---|
| 0 — Baseline and stabilize | 1–2 | Inventory runtimes, run every suite, capture benchmarks, recompute autonomous rates, fix release gates and Worker size | A reproducible baseline exists, critical CI checks run, and changes can be measured against it |
| 1 — Universal WebContainer foundation | 3–6 | Manifest v1, orchestration, ingress, detection, Node/Python/PHP, live preview, identity, Security Shield enforcement | A reference full-stack application runs in the browser and IDE from one manifest with frontend, API, database, logs and security controls |
| 2 — Reliable autonomous execution | 5–10 | Converge engines, fix triggers, durable dispatch, independent review, completion gates, budgets, recovery | An agent takes a ticket to a pull request on the approved reference workload with no manual intervention |
| 3 — Virtualized agent workforces | 9–14 | Portable Brain host, VSIX adapters, agent manifests, MCP scoping, shared memory, checkpoints, starter kits | Multiple agents collaborate in one WebContainer and recover from a terminated environment |
| 4 — Persistent application hosting | 13–18 | Persistent cloud environments, routing, jobs, metering, custom domains, versioning, rollback | A customer application stays available without the browser session, with verified tenant isolation and measured cost |
| 5 — Agent Factory and intelligent execution | 17–22 | Agent-generated agents, bounded nested runtimes, local routing, knowledge packs, outcome learning | A parent workforce provisions a child, delegates, verifies and releases the resources |
| 6 — Scale and commercialization | 21–24 | Multi-tenant load, adversarial and failure-injection testing, cost optimization, billing validation | Commercially viable, secure, repeatable autonomous execution and hosting |

Status 2026-12-07. Phase membership follows the scope above. Each program entry is counted once. Each done entry scores 1, each in-progress entry scores 0.5, and planned and blocked entries score 0.

| Phase | Entries | Done | In progress | Blocked | Planned | Weighted | Entry IDs |
|---|---:|---:|---:|---:|---:|---:|---|
| 0 | 12 | 5 | 1 | 2 | 4 | 45.8% | `AE-01`, `REL-01..08`, `REL-10`, `REL-13..14` |
| 1 | 27 | 13 | 1 | 4 | 9 | 50.0% | `WC-01..13`, `WC-15..17`, `SEC-01..04`, `SEC-09`, `REL-11..12`, `HOST-02`, `UX-01`, `UX-03..04` |
| 2 | 25 | 2 | 9 | 0 | 14 | 26.0% | `AE-02..13`, `AE-15..17`, `AE-19..21`, `REL-09`, `SEC-07`, `SEC-12`, `UX-02`, `UX-05..06`, `UX-11` |
| 3 | 27 | 0 | 16 | 0 | 11 | 29.6% | `AVR-01..09`, `AVR-16..19`, `AE-14`, `MEM-01..06`, `MEM-09..10`, `MEM-12..14`, `UX-07`, `SEC-08` |
| 4 | 11 | 0 | 2 | 2 | 7 | 9.1% | `HOST-01`, `HOST-03..12` |
| 5 | 27 | 5 | 13 | 8 | 1 | 42.6% | `AVR-10..15`, `AI-01..13`, `MEM-07..08`, `MEM-11`, `WC-14`, `WC-20`, `AE-22`, `UX-08..09` |
| 6 | 25 | 3 | 1 | 3 | 18 | 14.0% | `COM-01..10`, `WC-18..19`, `HOST-13`, `AI-14`, `AE-18`, `SEC-05..06`, `SEC-10..11`, `SEC-13..15`, `REL-15..16`, `UX-10` |
| **Overall** | 154 | 28 | 43 | 19 | 64 | 32.1% |  |

- Phase 0. The November 26 release exercised all three order gates in REL-06. The November 30 Worker build passed the REL-05 size budget at 89.0%. REL-03 still needs a green post-deploy Playwright job. REL-02 passed the full local frontend suite, all four hosted unit shards and 30 frontend guards. The current versions need a fresh release run.
- Phase 1. 17 of the 20 WC entries are done, including WC-04, whose reference app ran in the browser and IDE launcher on 2026-12-01. WC-02, WC-05 and WC-06 are blocked: their local browser and IDE checks pass, but deployed enforcement for SEC-03 (in progress) is still unverified.
- Phase 2. AE-05, AE-07, AE-10 and AE-12 have focused evidence. AE-G004 through AE-G006 are closed. Cross-host acceptance workloads still need live verification.
- Phase 3. AVR-16 and AVR-17 have a working launcher proof of concept. AVR-18 and AVR-19 track the web composer and shared coding-agent catalog.
- Phases 3 through 6. Acceptance and designs are recorded in the program files. Hosted runtime and TLS evidence need provider and staging actions. COM-01 is in progress. Stripe is configured in GitHub Actions CI/CD, and a deployed test-mode upgrade is still needed. See [operator decisions](./docs/roadmap/OPERATOR-DECISIONS.md) and [completed gaps](./DONE.md).

## Idea → Deploy (2026-12-02)

Can someone take an idea from capture to a live deployment from any modality, on the shared WebContainers runtime and the agent pipeline? Today: yes for front-end and static apps in the Web IDE and Canvas (build, preview and typecheck in the tab, then one-click static publish); partly for full-stack apps, which run in the browser for the session and reach production only through a generated GitHub Actions workflow; not yet for the cloud agent pipeline (container preview off, `HOST-G007`). CLI/MCP/REST and the VSIX can now publish, list releases and roll back, but canvas and build tools still run only in the frontend (`UP-G009`).

**Method.** Each cell is a 0–100 readiness score for one modality at one stage, judged from the roadmap docs and checked against the code (≥ 75 works end to end, 40–74 partial, < 40 blocked or missing). A modality's score is the mean of its seven stages; the overall score is the mean of the six modality scores, rounded. Baseline is the 2026-12-02 readiness review, before that day's landings. Current re-scores only cells with landed code. A cell reads `baseline→current` where it changed.

| Modality | Idea | Plan | Make | Preview | Verify | Deploy | Operate | Baseline | Current |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Web IDE (frontend `BuilderWorkspace`) | 50 | 70 | 85 | 85 | 75 | 60→65 | 30→50 | 65 | 69 |
| Canvas (build object → `BuilderWorkspace`) | 70 | 65 | 80 | 80 | 70 | 55→65 | 30→50 | 64 | 69 |
| Studio (workspace Brain) | 30→70 | 40→65 | 70→85 | 70→85 | 40→75 | 20→60 | 20→50 | 41 | 70 |
| VSIX (local HTTPS launcher) | 10 | 40 | 70 | 70 | 45 | 35→60 | 20 | 41 | 45 |
| Cloud pipeline (`AgentContainerDO`) | 40 | 65 | 50 | 15 | 50 | 40 | 35 | 42 | 42 |
| CLI / MCP / REST (external agents) | 10 | 40 | 25 | 20 | 20 | 15→60 | 15→55 | 21 | 33 |
| **Stage average** | 35→42 | 53→58 | 63→66 | 57→59 | 50→56 | 38→58 | 25→43 | **46%** | **55%** |

- **Web IDE Deploy 60→65.** The deploy-target registry ([`DEP-G001`](./DONE.md)) says before the click why Publish is unavailable, and GitLab repo creation works ([`DEP-G004`](./DONE.md)). It stays partial: one-click publish hosts the built app with its datastore, sign-in and canvas-handler server code, but hand-written server code (Express/Hono, Postgres) cannot run on the hosted site ([`DEP-G002`](./docs/roadmap/GAP-REGISTER.md)).
- **Canvas Deploy 55→65.** Canvas inherits the IDE's deploy-target clarity, and Realize → Build now completes behind a human approval ([`DEP-G003`](./DONE.md)): `canvas_realize` leaves the website pending in the Approval desk, a person presses "Approve and build", and the gated `website.build` act builds the realization. It stays partial: a realization whose server code goes beyond canvas handlers still reaches production only through the generated workflow ([`DEP-G002`](./docs/roadmap/GAP-REGISTER.md)).
- **Hosting hardening (no re-score).** A project can no longer be linked to another tenant's company (`HOST-G006`), and repo sync now records the last synced commit and refuses a push that would overwrite remote changes (code half of `HOST-G009`). Both are in [DONE.md](./DONE.md). Automatic two-way sync and the R2 project-file location mismatch stay open in the [GAP-REGISTER](./docs/roadmap/GAP-REGISTER.md).
- Not re-scored: VSIX Verify stays 45. The webview typecheck is green (`AE-G069`, [DONE.md](./DONE.md)) and the Windows `node.cmd` guard is fixed, but the other `WC-G006` gate misfires are still open.
- **Operate 30→50 (Web IDE, Canvas).** `DEP-G005` landed after the baseline review but Operate was never re-scored: static release history and restore, Worker rollback, and live deploy-run steps all sit in the Publish panel.
- **Studio re-scored.** A signed-in Studio project mounts `LazyBuilderWorkspace` (`StudioProject.tsx:69`) with `publishPanel: 'site'`, and the Studio home opens a creation session on the canvas lens, so Idea, Plan, Make, Preview, Verify and Operate inherit the workspace. Deploy is 60, not 65, because local-first `/studio/local` has no publish.
- **VSIX Deploy 35→60.** The `builderforce.publishSite` command uploads the workspace `dist/` (or `build/`, `out/`) to the same publish route the Web IDE uses (`clients/vscode/src/projects/publishSite.ts`).
- **CLI / MCP / REST Deploy 15→60, Operate 15→55.** The `site.*` tools (`site.deploy_targets`, `site.status`, `site.publish`, `site.releases`, `site.restore_release`, `site.deploy_runs`, `site.redeploy_worker`) replay the real publish and rollback routes, so tenant and role checks are the routes' own. The three writers refuse an agent identity and hand off to the Approval desk (`api/src/application/llm/siteDeployToolCatalog.ts`).
- **Ceiling.** The December 2 readiness estimate moves 46% → 55% (rows 69 / 69 / 70 / 45 / 42 / 33). Going further is not reachable from code alone: it needs `HOST-G007` (operator secret), `HOST-G015` (Workers-for-Platforms), `HOST-G034` (the preview service worker response CSP), `UX-G008` and persistent jobs (product decisions), and canvas tools outside the frontend (the rest of `UP-G009`). The weakest stages are still Operate (43%) and Idea (42%).
- **Convergence (no re-score).** Canvas, Studio and the Web IDE already share one runtime, but they keep separate Publish, Files and chat panels and three entry routes. Status 2026-12-02: `UP-G019` is closed as not a duplicate (`CanvasAppWorkspace` already renders the shared `WorkspaceSidePanels`; `CanvasPublishPanel` is the marketplace listing and `CanvasFilesPanel` the board library, so merging them would mix two concepts). `UP-G022` is decided and shipped: the video engine is in the Media lens at `/media/<sessionId>`, with the timeline editor lazy-loaded (the `VideoBody` card path still imports `CanvasVideoEditor` eagerly), and `/studio/local` honours `?lens=media`. `UP-G020` is done except that chat and Publish deep links still render the IDE page (plain `/studio/project/<id>` links open the board's Studio lens), and `UP-G021` is done (the webview already mounts the web `CreationCanvas`; `builderforce.openAppWorkspace` opens the app surface). `UP-G004` (one agent chat) is still open. On its own, convergence moves the overall score only about 55% → 58%. Its value is that each later fix (for example `VER-G001`, `UX-G004`/`UX-G005`/`UX-G008`) lands in every web row at once. Design: `.universalcode/designs/mockup-4aab854e-4553-404b-bbb8-dc3e71018906.html`.

**Phases.** Ordered by how many Idea → Deploy paths each unblocks. Each phase has a measurable exit gate. Deploy work adds one entry to the deploy-target registry, not per-modality code.

| Phase | Scope | Status 2026-12-02 | Exit gate |
|---|---|---|---|
| R0 — Unblock live preview (Dec 2026) | Finish the `SEC-03` deployed security check (ticket 7056): signed container preview and egress isolation. Enable live container preview (`HOST-G007`). Accept the next webcontainers CSP in the `sw.js` gate (`HOST-G034`). Fix the Windows `node.cmd` guard (`WC-G006`) and the VSIX webview typecheck (`AE-G069`). Close the public `/queue` and `/pilot-report` contacts (`UX-G008`). | `AE-G069` done. `WC-G006`: Windows guard done, other misfires open. `SEC-03` in progress (deployed enforcement unverified). `HOST-G007` *blocked on an operator secret* (`PREVIEW_INGRESS_ENABLED`). `HOST-G034` needs the authorized CDN origins in the response CSP and deployed verification. `UX-G008` *blocked on a product-owner decision* (console location, auth or signed links). | WebContainers 20/20; the cloud pipeline preview URL is live; Cloud pipeline Preview ≥ 70% |
| R1 — Deploy becomes first-class (Jan 2027) | Deploy-target registry with `static-r2`, `cloudflare-workers` and `github-actions` (`DEP-G001`). One-click full-stack deploy: Worker plus managed Postgres from the manifest (`DEP-G002`). Canvas Realize → Build → Publish behind a human approval gate (`DEP-G003`). Repo creation for every provider (`DEP-G004`). | `DEP-G001`, `DEP-G003` and `DEP-G004` done ([DONE.md](./DONE.md)). `DEP-G002` open ([GAP-REGISTER](./docs/roadmap/GAP-REGISTER.md)). | A manifest app reaches a production URL from the Web IDE and Canvas with no manual workflow edits; Deploy ≥ 70% |
| R2 — Every modality, one core (Feb 2027) | Merge `SwimlaneCoordinator` / `ticket_runs` into one execution core (`AE-G044`). Parallel tool calls in the IDE agent (`AE-G041`). Arc stage model in the VSIX (`UP-G010`). Canvas tools over MCP/REST/CLI (`UP-G009`). Studio QA deploy and WebGPU release check (`WC-G007`), plus publish from Studio. Converge Canvas, Studio and the Web IDE into one workspace (`UP-G019`–`UP-G022`, plus the chat step of `UP-G004`). | Open. `UP-G019`, `UP-G021` and `UP-G022` are closed. Chat and Publish deep links remain under `UP-G020`, and the chat step of `UP-G004` is open. `WC-G007` needs the authenticated QA suite, WebGPU generation and an isolated live database-outage run. | Each modality ≥ 60%; the autonomous-ticket rate is measured again, with a target of ≥ 25% |
| R3 — Operate and close the loop (Mar 2027) | Persistent jobs through the gateway (browser runs end with the session). Rollback, versioned releases and log streaming on deployed targets (`DEP-G005`). Offline Read/Prove path (`WC-G013`). Experiment verdicts (pursue / pivot / kill) feed Measure (`UX-G005`). Optional Vercel/Netlify deploy entries. | `DEP-G005` done ([DONE.md](./DONE.md)): Worker rollback to a recorded commit and live deploy-run steps in the Publish panel. Persistent jobs, `WC-G013`, `UX-G005` and the Vercel/Netlify entries are open. | Operate ≥ 60%; overall Idea → Deploy ≥ 75% |

Projected overall from the review: 54% after R0, 64% after R1, 72% after R2, 79% after R3. These are projections, not measurements. The readiness scores are independent of the formal program completion counts.

## Key targets

Proposed engineering targets, not forecasts. The historical baselines are **not re-measured**; see [BASELINES.md](./docs/roadmap/BASELINES.md).

| Metric | Historical baseline | 90-day | 180-day |
|---|---|---|---|
| Fully autonomous ticket completion | 0.78% | ≥50% | ≥80% |
| Run failure rate | 69% | ≤20% | ≤10% |
| Autonomous trigger success | Re-baseline | ≥99% | ≥99.9% |
| Crash recovery success | Re-baseline | ≥95% | ≥99% |
| Verified completion evidence | Re-baseline | 100% | 100% |
| Cost per successful task | Re-baseline | −30% | −60% |
| Critical security fixture pass rate | Re-baseline | 100% | 100% |
| Cross-tenant isolation violations | Re-baseline | 0 | 0 |
| Frontend Worker bundle utilization | 108.2% recorded | ≤90% | ≤80% |
| Release gate compliance | Incomplete | 100% | 100% |

The full target list and the WebContainer scale targets (10,000 registered environments, warm provisioning ≤2 s, recovery ≤30 s, 0 lost acknowledged durable writes) are in [00-STRATEGY.md](./docs/roadmap/00-STRATEGY.md).

## Claim-to-Proof

Public copy states today's evidence. **Available** = shipped and repeatably verified · **Beta** = named limitation · **Planned** = never presented as current. These are the statuses in `MARKETING_CLAIMS` ([product.ts](./frontend/src/lib/content/product.ts)), which holds the reviewed wording; this table holds what each promise still needs and the entry that delivers it.

| P | Promise | Status | Proof still missing | Entry |
|---|---|---|---|---|
| P0 | One canvas from idea to real | Beta | A release check per marketed artifact. `qa-e2e` runs after deploy as an advisory check: a failure shows on the run and in its summary but does not fail the release. The QA secrets are present. The first green Playwright job is still pending | `REL-03` |
| P0 | People control agent work | Beta | AE-19 is done with route and ledger acceptance tests. Deployed release evidence for the public claim is still pending | `AE-19` |
| P0 | Complete agent auditability | Beta | The `mutationAudit` envelope exists and covers the governance and security writes. Still missing: coverage at every other mutation entry point | `AE-20` |
| P0 | Private, local AI work | Planned | A boundary manifest per action, shown before execution | `SEC-04` |
| P1 | Evermind stays current | Beta | Freshness budgets, stale-recall evals, contradiction detection beyond docs | `MEM-11` |
| P1 | Same work in VS Code | Beta | A web↔extension parity matrix; contract tests are partial | `UX-11` |
| P1 | Connected delivery, no sprawl | Beta | Health and recovery in `connectorManifest.ts`; board sync has them | `AE-16` |
| P1 | Costs connect to outcomes | Beta | Unattributed-spend coverage and reconciliation | `COM-03` |
| P2 | Create "anything" | Beta | Limits, exports and owner in `creationObjectRegistry` | `WC-17` |
| P2 | Model/provider freedom | Planned | Provider copy from the live catalog; "30+ providers" is hardcoded | `AI-02` |
| P2 | Fair comparisons | Planned | Sourced, dated, expiring vendor facts | `COM-10` |
| P2 | Value for CEOs/revenue leaders | Beta | Measured production values and one customer proof | `COM-09` |

## Absorption programs

No longer drive the main roadmap. Contractual obligations, security issues, data preservation and redirect requirements are still completed.

- **hired.video absorption** ([PRD 18](./docs/specs/platform.md#prd-18--hiredvideo--builderforceai-port-cutover-and-retirement)): maintenance and cutover to a redirect shell. See [MAINTENANCE.md](./docs/roadmap/MAINTENANCE.md).
- **burnrateos.com shutdown** ([PRD 19](./docs/specs/run.md)): retirement. Held by `check:burnrate-parity`, `check:no-burnrate-runtime`, `check:burnrate-policy`. See [RETIREMENT.md](./docs/roadmap/RETIREMENT.md).

## Files

| File | Holds |
|---|---|
| [DONE.md](./DONE.md) | Completed work with evidence |
| [docs/roadmap/00-STRATEGY.md](./docs/roadmap/00-STRATEGY.md) | Vision, principles, architecture, entry format, governance |
| `docs/roadmap/01`–`10` | One file per program, one `yaml roadmap` block per entry |
| [GAP-REGISTER.md](./docs/roadmap/GAP-REGISTER.md) | Detailed outstanding technical work, each line with a program ID |
| [BASELINES.md](./docs/roadmap/BASELINES.md), [ACCEPTANCE-GATES.md](./docs/roadmap/ACCEPTANCE-GATES.md), [DEPENDENCIES.md](./docs/roadmap/DEPENDENCIES.md), [OPERATOR-DECISIONS.md](./docs/roadmap/OPERATOR-DECISIONS.md) | Measurements, release gates, prerequisites, operator actions |
| [MAINTENANCE.md](./docs/roadmap/MAINTENANCE.md), [DEFERRED.md](./docs/roadmap/DEFERRED.md), [RETIREMENT.md](./docs/roadmap/RETIREMENT.md) | Everything outside the ten programs |

`scripts/check-roadmap-entries.mjs` (part of `npm test` in `api/`) checks ids, dependencies, blockers, the execution order and the gap-register prefixes.
