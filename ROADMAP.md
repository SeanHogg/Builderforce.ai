# Builderforce.ai — Roadmap

> The product strategy follows [Idea, Make, Run, Measure and Reach](./docs/specs/README.md). The ten engineering programs below support those stages. [DONE.md](./DONE.md) holds accepted entries and [the gap register](./docs/roadmap/GAP-REGISTER.md) tracks individual defects.

## Direction

BuilderForce is an **autonomous creation, execution and hosting platform**. The WebContainer is the foundational execution environment; autonomous execution is its primary consumer.

> BuilderForce enables people and autonomous AI workforces to create, execute, test, secure, deploy and operate applications within portable, intelligent execution environments.

`Idea → Make → Run → Measure → Reach` remains the customer-facing methodology (`ARC_STAGES`, [navGroups.ts](./frontend/src/lib/navGroups.ts)) and is carried on each roadmap entry as its `arc:` tag. Vocabulary is spec data, ratcheted by `frontend/scripts/check-methodology.mjs`. The loop `Read → Prove → Build` and the proof forms (`PROOF_FORMS` in [methodology.ts](./frontend/src/lib/methodology.ts)) are unchanged.

## North-star metrics

- **Engineering:** the percentage of eligible autonomous objectives completed, independently verified and delivered within their authorized budget. A run that merely finishes, writes a ticket or generates code does not count.
- **Business:** the share of ideas reaching a graded proof. Contract: [measure.md › Creation outcome metrics](./docs/specs/measure.md#design--creation-outcome-metrics).

Enabling work never outranks a broken execution or Idea→Real journey.

## Programs

**Engineering acceptance on 2026-12-17 is 20.1% (31 of 154 program entries).** Each entry counts once when its acceptance criteria are met. Of the 123 open entries, 53 are in progress, 21 are blocked and 49 are planned. Twenty-seven open entries still cite a generic program-level acceptance criterion. The table measures accepted entries. Product-stage coverage and production success rates have their own evidence.

Capacity groups are the proposed 90-day allocation from the strategy, not existing staffing commitments. "Open P0" counts P0 entries not yet `done`. The final column identifies work teams can take on concurrently and the specific prerequisites for integration or acceptance. See the [entry-level dependencies](./docs/roadmap/DEPENDENCIES.md) and [operator actions](./docs/roadmap/OPERATOR-DECISIONS.md).

| Program | Priority | Capacity group | Open P0 | Done / total | Complete | File | Parallel work and dependencies |
|---|---|---|---|---|---|---|---|
| WC — WebContainers | P0 | WebContainers and execution infrastructure: 35% | 3 | 17 / 20 | 85.0% | [01](./docs/roadmap/01-WEBCONTAINERS.md) | **Acceptance gated.** All three open entries (WC-02, WC-05, WC-06) need deployed enforcement evidence from SEC-03. Run their browser and IDE verification alongside Security. |
| AE — Autonomous Execution | P0 | Autonomous agents and delivery: 30% (with AVR) | 15 | 2 / 22 | 9.1% | [02](./docs/roadmap/02-AUTONOMOUS-EXECUTION.md) | **Parallel by task.** Multi-repository execution can proceed. The golden-path run (AE-06) needs WC-02, SEC-03 and REL-03. Agent handoffs (AE-14) need the AVR-04 manifest. |
| AVR — Agent Virtualization | P0 | Autonomous agents and delivery: 30% (with AE) | 9 | 0 / 19 | 0.0% | [03](./docs/roadmap/03-AGENT-VIRTUALIZATION.md) | **Parallel by task.** Start with the portable host (AVR-01). Agent memory (AVR-08) needs MEM-02. The factory (AVR-10) needs AVR-04 and scoped permissions from SEC-08. |
| SEC — Security Shield | P0 | Security, reliability and release: 15% (with REL) | 11 | 0 / 15 | 0.0% | [04](./docs/roadmap/04-SECURITY-SHIELD.md) | **Parallel by task.** Start W10 enforcement (SEC-01). Project 11 access is verified. Deployed ingress and egress (SEC-03) still need a live fixture preview. External API declarations (SEC-04) need WC-02. Agent permissions (SEC-08) need AVR-06. |
| REL — Reliability and Release | P0 | Security, reliability and release: 15% (with SEC) | 8 | 6 / 16 | 37.5% | [05](./docs/roadmap/05-RELIABILITY-RELEASE.md) | **Parallel by task.** Post-deploy QA (REL-03) awaits the BF_QA_* secrets pointing at the owner account (decision 2026-12-18). A green QA job is required for AE-06. Branch protection (REL-10) can proceed independently with an operator. |
| HOST — Application Hosting | P1 | Hosting, billing and commercialization: 7% (with COM) | 2 | 0 / 13 | 0.0% | [06](./docs/roadmap/06-APPLICATION-HOSTING.md) | **Parallel by task.** Gateway and domain work can proceed. Live preview (HOST-02) needs WC-06, SEC-03 and staged ingress. Persistent execution (HOST-06) needs HOST-03 and operator provisioning. Its WC-13 prerequisite is accepted. |
| AI — Local AI Runtime | P1 | Local AI, Evermind and knowledge: 10% (with MEM) | 2 | 3 / 14 | 21.4% | [07](./docs/roadmap/07-LOCAL-AI-RUNTIME.md) | **Parallel by task.** Provider and cache work can proceed. Task routing (AI-06) consumes AE-22 outcomes. Model evaluation (AI-12) needs AVR-14. For concurrent inference (AI-10), WC-18 is accepted but runtime limit enforcement still needs confirmation. |
| MEM — Evermind and Knowledge | P1 | Local AI, Evermind and knowledge: 10% (with AI) | 1 | 5 / 14 | 35.7% | [08](./docs/roadmap/08-EVERMIND-KNOWLEDGE.md) | **Parallel now.** Recall evaluation (MEM-01), offline persistence (MEM-03), incremental extraction (MEM-09), RepoMap (MEM-10) and transcript summarization (MEM-12) are accepted. The recall index integration (MEM-02) is next and supplies AVR-08. |
| UX — Execution Experience | P1 | Other product capabilities: 3% | 3 | 2 / 11 | 18.2% | [09](./docs/roadmap/09-EXECUTION-EXPERIENCE.md) | **Parallel by task.** Timeline and approval controls can proceed. Coordinate workforce views with AVR-17 and model controls with AI-02 and AI-07. The factory UI (UX-08) needs AVR-10 and AVR-14. |
| COM — Commercialization | P1 | Hosting, billing and commercialization: 7% (with HOST) | 3 | 1 / 10 | 10.0% | [10](./docs/roadmap/10-COMMERCIALIZATION.md) | **Parallel by task.** Checkout verification (COM-01) can proceed with a test tenant. Metering (COM-02) needs AE-11 budget enforcement, then outcome reporting (COM-03) can reconcile spend. |

Everything else is in [work outside the programs](./docs/roadmap/DISPOSITIONS.md). Other capabilities get no primary engineering time unless they enable execution, satisfy a contractual obligation or fix a critical security issue.

WebContainers has implementation evidence for all 20 entries. Three still need deployed ingress and isolation proof, giving **17/20 accepted (85%)**. That counts formal entries only. Measured against the code on 2026-12-13, including the Agent World workforce (phases A–F) and runtime breadth, WebContainers is about **93%** complete. The code gaps `WC-G019`–`WC-G024` are closed ([DONE.md](./DONE.md), 2026-12-13), and no code gap remains open. What is left is deployed evidence: SEC-03 enforcement for WC-02, WC-05 and WC-06, and runtime breadth. The remaining programs include entries with partial code or operational outcomes, so acceptance is the comparable measure across programs.

**Studio local-first assessment (2026-12-01).** Implementation is in place. All 344 focused tests and the local Chromium service-worker check passed. Release acceptance remains open for the authenticated QA suite, prepared-model generation on WebGPU, and a live database outage in an isolated environment (`WC-G007`). [Studio local-first status and acceptance](./docs/specs/make.md#design--studio-local-first)

**Growth Workforce — 0 of 2 related program entries accepted.** `AVR-16` and `AVR-17` are in progress. The launcher proof passed locally on published WebContainers `2026.11.53`. F1–F9 shipped on 2026-12-08 with WebContainers `2026.11.55` and VSIX `2026.11.256`, and are recorded in DONE.md: kit discovery, agent-team tools in both hosts, idempotent install, grant review, the 3D room in the web Studio, pricing, live Hacker News through the host relay, and keyboard and scope. Acceptance runs for installation recovery, grant review, and 3D and keyboard parity are still open. VSIX 2026.11.257 lets every chat surface (Canvas, Studio, web Brain, VS Code, and cloud agents through the allowlist) create the agent team and launch it, 4 of 4 surfaces. Two items stay open: a run held only by the preview panel cannot be restarted from a tool, and accepting grants stays a person's step by design. Against the whole brief (21 areas, partial counted as half) coverage is **62%**. [December 7 assessment](./docs/roadmap/WORKFORCE-ASSESSMENT-2026-12-07.md#7-reported-issues-and-completion-status-2026-12-08)

## Immediate execution order

Operator actions can proceed alongside engineering. [Operator decisions](./docs/roadmap/OPERATOR-DECISIONS.md)

| Rank | Work item | Entries |
|---|---|---|
| 1 | Record a green post-deploy QA run | `REL-03` |
| 2 | Fix critical tenant and runtime isolation gaps | `SEC-02`, `SEC-09` |
| 3 | Finalize Application Manifest v1 | `WC-02` |
| 4 | Enable secure live application preview | `WC-06`, `HOST-02` |
| 5 | Complete Security Shield enforcement | `SEC-01`, `SEC-03` |
| 6 | Verify deployed networking for the reference application | `WC-05` |
| 7 | Consolidate autonomous execution engines | `AE-02` |
| 8 | Fix autonomous trigger and dispatch failures | `AE-04`, `AE-05` |
| 9 | Implement deterministic progress and blocker reporting | `AE-07`, `AE-08` |
| 10 | Verify deterministic completion gates | `AE-10` |
| 11 | Establish golden-path autonomous execution E2E | `AE-06` |
| 12 | Verify durable execution checkpoints and redispatch | `AE-12` |
| 13 | Implement portable Brain execution host | `AVR-01`, `AVR-02` |
| 14 | Implement virtualized agent environments | `AVR-03`, `AVR-04` |
| 15 | Integrate agent memory and knowledge retrieval | `MEM-01`, `MEM-02` |
| 16 | Implement persistent hosting and resource metering | `HOST-06`, `COM-02` |
| 17 | Enable paid execution and tenant upgrades | `COM-01` |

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

Program acceptance is counted once in the table above. Delivery phases describe sequencing and their exit gates.

- Phase 0. The November 26 release exercised all three order gates in REL-06. The November 30 Worker build passed the REL-05 size budget at 89.0%. REL-03 still needs a green post-deploy Playwright job. REL-02 passed the full local frontend suite, all four hosted unit shards and 30 frontend guards. The current versions need a fresh release run.
- Phase 1. 17 of the 20 WC entries are done, including WC-04, whose reference app ran in the browser and IDE launcher on 2026-12-01. WC-02, WC-05 and WC-06 are blocked: their local browser and IDE checks pass, but deployed enforcement for SEC-03 (awaiting deployed fixture evidence) is still unverified.
- Phase 2. AE-05, AE-07, AE-10 and AE-12 have focused evidence. AE-G004 through AE-G006 are closed. Cross-host acceptance workloads still need live verification.
- Phase 3. AVR-16 and AVR-17 have a working launcher proof of concept. AVR-18 and AVR-19 track the web composer and shared coding-agent catalog.
- Phases 3 through 6. Acceptance and designs are recorded in the program files. Hosted runtime and TLS evidence need provider and staging actions. COM-01 is in progress. Stripe is configured in GitHub Actions CI/CD, and a deployed test-mode upgrade is still needed. See [operator decisions](./docs/roadmap/OPERATOR-DECISIONS.md) and [completed gaps](./DONE.md).

## Idea → Deploy assessment recorded 2026-12-02

Can someone take an idea from capture to a live deployment from any modality, on the shared WebContainers runtime and the agent pipeline? At the time of that review: yes for front-end and static apps in the Web IDE and Canvas (build, preview and typecheck in the tab, then one-click static publish); partly for full-stack apps, which run in the browser for the session and reach production only through a generated GitHub Actions workflow; not yet for the cloud agent pipeline (container preview off, `HOST-G007`). CLI/MCP/REST and the VSIX can now publish, list releases and roll back, but canvas and build tools still run only in the frontend (`UP-G009`).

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

- **Web IDE Deploy 60→65.** The deploy-target registry ([`DEP-G001`](./DONE.md)) says before the click why Publish is unavailable, and GitLab repo creation works ([`DEP-G004`](./DONE.md)). It stays partial: one-click publish hosts the built app with its datastore, sign-in and canvas-handler server code, but hand-written server code (Express/Hono, Postgres) cannot run on the hosted site ([`HOST-G015`](./docs/roadmap/GAP-REGISTER.md)).
- **Canvas Deploy 55→65.** Canvas inherits the IDE's deploy-target clarity, and Realize → Build now completes behind a human approval ([`DEP-G003`](./DONE.md)): `canvas_realize` leaves the website pending in the Approval desk, a person presses "Approve and build", and the gated `website.build` act builds the realization. It stays partial: a realization whose server code goes beyond canvas handlers still reaches production only through the generated workflow ([`HOST-G015`](./docs/roadmap/GAP-REGISTER.md)).
- **Hosting hardening (no re-score).** A project can no longer be linked to another tenant's company (`HOST-G006`), and repo sync now records the last synced commit and refuses a push that would overwrite remote changes (code half of `HOST-G009`). Both are in [DONE.md](./DONE.md). Automatic two-way sync and the R2 project-file location mismatch stay open in the [GAP-REGISTER](./docs/roadmap/GAP-REGISTER.md).
- Not re-scored: VSIX Verify stays 45. The webview typecheck is green (`AE-G069`) and every `WC-G006` gate misfire is fixed with a regression test ([DONE.md](./DONE.md), 2026-12-09), but nothing has been re-measured on a deployed build yet.
- **Operate 30→50 (Web IDE, Canvas).** `DEP-G005` landed after the baseline review but Operate was never re-scored: static release history and restore, Worker rollback, and live deploy-run steps all sit in the Publish panel.
- **Studio re-scored.** A signed-in Studio project mounts `LazyBuilderWorkspace` (`StudioProject.tsx:69`) with `publishPanel: 'site'`, and the Studio home opens a creation session on the canvas lens, so Idea, Plan, Make, Preview, Verify and Operate inherit the workspace. Deploy is 60, not 65, because local-first `/studio/local` has no publish.
- **VSIX Deploy 35→60.** The `builderforce.publishSite` command uploads the workspace `dist/` (or `build/`, `out/`) to the same publish route the Web IDE uses (`clients/vscode/src/projects/publishSite.ts`).
- **CLI / MCP / REST Deploy 15→60, Operate 15→55.** The `site.*` tools (`site.deploy_targets`, `site.status`, `site.publish`, `site.releases`, `site.restore_release`, `site.deploy_runs`, `site.redeploy_worker`) replay the real publish and rollback routes, so tenant and role checks are the routes' own. The three writers refuse an agent identity and hand off to the Approval desk (`api/src/application/llm/siteDeployToolCatalog.ts`).
- **Ceiling.** The December 2 readiness estimate moves 46% → 55% (rows 69 / 69 / 70 / 45 / 42 / 33). Going further is not reachable from code alone: it needs `HOST-G007` (operator secret), `HOST-G015` (server code auto-converted to handlers at publish), `HOST-G034` (the preview service worker response CSP), `UX-G008` and persistent jobs (product decisions), and canvas tools outside the frontend (the rest of `UP-G009`). The weakest stages are still Operate (43%) and Idea (42%).
- **Convergence (no re-score).** Canvas, Studio and the Web IDE already share one runtime, but they keep separate Publish, Files and chat panels and three entry routes. Status 2026-12-02: `UP-G019` is closed as not a duplicate (`CanvasAppWorkspace` already renders the shared `WorkspaceSidePanels`; `CanvasPublishPanel` is the marketplace listing and `CanvasFilesPanel` the board library, so merging them would mix two concepts). `UP-G022` is decided and shipped: the video engine is in the Media lens at `/media/<sessionId>`, with the timeline editor lazy-loaded (the `VideoBody` card path still imports `CanvasVideoEditor` eagerly), and `/studio/local` honours `?lens=media`. `UP-G020` is done except that chat and Publish deep links still render the IDE page (plain `/studio/project/<id>` links open the board's Studio lens), and `UP-G021` is done (the webview already mounts the web `CreationCanvas`; `builderforce.openAppWorkspace` opens the app surface). `UP-G004` (one agent chat) is still open. On its own, convergence moves the overall score only about 55% → 58%. Its value is that each later fix (for example `VER-G001`, `UX-G004`/`UX-G005`/`UX-G008`) lands in every web row at once. Design: `.universalcode/designs/mockup-4aab854e-4553-404b-bbb8-dc3e71018906.html`.

**Phases.** Ordered by how many Idea → Deploy paths each unblocks. Each phase has a measurable exit gate. Deploy work adds one entry to the deploy-target registry, not per-modality code.

| Phase | Scope | Status 2026-12-02 | Exit gate |
|---|---|---|---|
| R0 — Unblock live preview (Dec 2026) | Finish the `SEC-03` deployed security check (ticket 7056): signed container preview and egress isolation. Enable live container preview (`HOST-G007`). Accept the next webcontainers CSP in the `sw.js` gate (`HOST-G034`). Fix the Windows `node.cmd` guard (`WC-G006`) and the VSIX webview typecheck (`AE-G069`). Close the public `/queue` and `/pilot-report` contacts (`UX-G008`). | `AE-G069` done. `WC-G006` done (all gate misfires, 2026-12-09, [DONE.md](./DONE.md)). `SEC-03` in progress (deployed enforcement unverified). `HOST-G007` no longer waits on a global flag (retired 2026-12-18): live preview is allowed per execution once the project is published, with the QA allow-lists as override; deployed verification against a published project is outstanding. `HOST-G034` needs the authorized CDN origins in the response CSP and deployed verification. `UX-G008` *blocked on a product-owner decision* (console location, auth or signed links). | WebContainers 20/20; the cloud pipeline preview URL is live; Cloud pipeline Preview ≥ 70% |
| R1 — Deploy becomes first-class (Jan 2027) | Deploy-target registry with `static-r2`, `cloudflare-workers` and `github-actions` (`DEP-G001`). One-click full-stack deploy: hand-written server routes auto-converted to canvas handlers at publish ($0, `HOST-G015`). Canvas Realize → Build → Publish behind a human approval gate (`DEP-G003`). Repo creation for every provider (`DEP-G004`). | `DEP-G001`, `DEP-G003` and `DEP-G004` done ([DONE.md](./DONE.md)). `HOST-G015` open ([GAP-REGISTER](./docs/roadmap/GAP-REGISTER.md)). | A manifest app reaches a production URL from the Web IDE and Canvas with no manual workflow edits; Deploy ≥ 70% |
| R2 — Every modality, one core (Feb 2027) | Merge `SwimlaneCoordinator` / `ticket_runs` into one execution core (`AE-G044`). Parallel tool calls in the IDE agent (`AE-G041`). Arc stage model in the VSIX (`UP-G010`). Canvas tools over MCP/REST/CLI (`UP-G009`). Studio QA deploy and WebGPU release check (`WC-G007`), plus publish from Studio. Converge Canvas, Studio and the Web IDE into one workspace (`UP-G019`–`UP-G022`, plus the chat step of `UP-G004`). | Open. `UP-G019`, `UP-G021` and `UP-G022` are closed. Chat and Publish deep links remain under `UP-G020`, and the chat step of `UP-G004` is open. `WC-G007` needs the authenticated QA suite, WebGPU generation and an isolated live database-outage run. | Each modality ≥ 60%; the autonomous-ticket rate is measured again, with a target of ≥ 25% |
| R3 — Operate and close the loop (Mar 2027) | Persistent jobs through the gateway (browser runs end with the session). Rollback, versioned releases and log streaming on deployed targets (`DEP-G005`). Offline Read/Prove path (`WC-G013`). Experiment verdicts (pursue / pivot / kill) feed Measure (`UX-G005`). Optional Vercel/Netlify deploy entries. | `DEP-G005` done ([DONE.md](./DONE.md)): Worker rollback to a recorded commit and live deploy-run steps in the Publish panel. Persistent jobs, `WC-G013`, `UX-G005` and the Vercel/Netlify entries are open. | Operate ≥ 60%; overall Idea → Deploy ≥ 75% |

Projected overall from the review: 54% after R0, 64% after R1, 72% after R2, 79% after R3. These are projections, not measurements. The readiness scores are independent of the formal program completion counts.

## Key targets

Proposed engineering targets, not forecasts. Dated follow-up measurements for frontend tests and bundle size are recorded separately; see [BASELINES.md](./docs/roadmap/BASELINES.md).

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
| P2 | Fair comparisons | Planned | Source review and renewal of dated vendor facts (release guard implemented) | `COM-10` |
| P2 | Value for CEOs/revenue leaders | Beta | Measured production values and one customer proof | `COM-09` |

## Absorption programs

No longer drive the main roadmap. Contractual obligations, security issues, data preservation and redirect requirements are still completed.

- **hired.video absorption** ([PRD 18](./docs/specs/platform.md#prd-18--hiredvideo--builderforceai-port-cutover-and-retirement)): maintenance and cutover to a redirect shell. See [Maintenance](./docs/roadmap/DISPOSITIONS.md#maintenance).
- **burnrateos.com shutdown** ([PRD 19](./docs/specs/run.md)): retirement. Held by `check:burnrate-parity`, `check:no-burnrate-runtime`, `check:burnrate-policy`. See [Retirement](./docs/roadmap/DISPOSITIONS.md#retirement).

## Files

| File | Holds |
|---|---|
| [DONE.md](./DONE.md) | Completed work with evidence |
| [docs/roadmap/00-STRATEGY.md](./docs/roadmap/00-STRATEGY.md) | Vision, principles, architecture, entry format, governance |
| `docs/roadmap/01`–`10` | One file per program, one `yaml roadmap` block per open entry |
| [GAP-REGISTER.md](./docs/roadmap/GAP-REGISTER.md) | Detailed outstanding technical work, each line with a program ID |
| [BASELINES.md](./docs/roadmap/BASELINES.md), [ACCEPTANCE-GATES.md](./docs/roadmap/ACCEPTANCE-GATES.md), [DEPENDENCIES.md](./docs/roadmap/DEPENDENCIES.md), [OPERATOR-DECISIONS.md](./docs/roadmap/OPERATOR-DECISIONS.md) | Measurements, release gates, prerequisites, operator actions |
| [Dispositions](./docs/roadmap/DISPOSITIONS.md) | Everything outside the ten programs |

`scripts/check-roadmap-entries.mjs` (part of `npm test` in `api/`) checks IDs, dependencies, blockers, the open execution order, program totals, gap-register prefixes, the acceptance sentence in this file and README.md, and every entry's status against [STATUS-LEDGER.json](./docs/roadmap/STATUS-LEDGER.json). Run `node scripts/check-roadmap-entries.mjs` at the repository root to reproduce the counts. After an intended status change, run `node scripts/check-roadmap-entries.mjs --write-ledger` and commit the ledger with it.
