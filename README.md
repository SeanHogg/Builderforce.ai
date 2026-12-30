# Builderforce.ai

> **A human-in-the-loop, fully agentic cloud** — train your own AI agents and use them inside your own agent, manage your whole workforce on a Kanban board, and review and approve every action without ever leaving VS Code.

[![Deploy Status](https://img.shields.io/badge/deploy-Cloudflare%20Workers%20(OpenNext)-orange)](https://builderforce.ai)
[![Worker](https://img.shields.io/badge/api-Cloudflare%20Workers-blue)](https://workers.cloudflare.com)
[![DB](https://img.shields.io/badge/db-Neon%20Postgres-green)](https://neon.tech)

---

## Method and strategy

> BuilderForce enables people and autonomous AI workforces to create, execute, test, secure, deploy and operate applications within portable, intelligent execution environments.

The product strategy follows **Idea → Make → Run → Measure → Reach**. Platform supplies shared identity, data and interface contracts. Each stage has a specification describing its requirements and implementation evidence. [Stage specifications](./docs/specs/README.md)

| Stage | Question |
|---|---|
| Idea | What if? |
| Make | Build it. |
| Run | Run it as a company. |
| Measure | Is it working? |
| Reach | Sell it, be found, grow it. |

The engineering roadmap groups the work into ten programs and records how many entries have met their acceptance criteria.

**Status on 2026-12-10, with program entry counts updated 2026-12-17**

| Measure | Value | Source |
|---|---|---|
| Program entries accepted | **23.1%** (36 of 156). Of the 120 open entries, 51 are in progress, 21 blocked and 48 planned | [ROADMAP › Programs](./ROADMAP.md#programs) |
| BuilderForce Runtime program | 85% (17 of 20). The three open entries need deployed SEC-03 enforcement evidence | [01-WEBCONTAINERS](./docs/roadmap/01-WEBCONTAINERS.md) |
| Idea → Deploy readiness (six modalities) | 55% (46% on 2026-12-02) | [DONE › Idea → Deploy](./DONE.md#idea--deploy-assessment-recorded-2026-12-02) |
| Zero-cost platform program | 100% coded. Phase 6 finished with migration 1404 (the column drops) on 2026-12-10. The code-size goal was re-baselined on 2026-12-08. Console steps, keys and vendor calibration remain | [zero-cost-platform.md](./docs/specs/zero-cost-platform.md) |
| Growth Workforce brief | Phase 1 plan 18 of 18 (100%). Whole brief 62% (21 areas, partial counted as half). AVR-16 and AVR-17 not yet accepted | [Workforce assessment §7](./docs/roadmap/WORKFORCE-ASSESSMENT-2026-12-07.md#7-reported-issues-and-completion-status-2026-12-08) |

These measures count different things. Only the first one is program acceptance. The others report implementation coverage.

[Engineering priorities](./docs/roadmap/00-STRATEGY.md) · [Current completion by program](./ROADMAP.md#programs) · [Documentation index](./docs/README.md)

### Capability guides

- [BuilderForce Runtime](https://builderforce.ai/features/web-containers) (Make): Node, Python, PHP, .NET and Rust behind one execution contract and a `builderforce.json` manifest.
- [Agent Environment](https://builderforce.ai/features/agent-environment) (Make): agents declared on the manifest, running inside the environment and visible in the Room.
- [Autonomous Execution](https://builderforce.ai/features/autonomous-execution) (Make): ticket admission, evidence before completion, and a ship policy.
- [Security Shield](https://builderforce.ai/features/security-shield) (Run) covers runtime policy and isolation. Deployed enforcement and SIEM integration are tracked in the [security program](./docs/roadmap/04-SECURITY-SHIELD.md).
- [Knowledge Map](https://builderforce.ai/features/knowledge-map) (Idea): the Visualizer's streamed map of a project.

---

## What's New

- **2026-12-08: agent teams from any chat.** A starter kit (`/starter-kit growth-workforce`, `/starter-kit agents`) or a chat request adds an agent team to the app manifest, in the Creation Canvas, Studio, the web Brain and VS Code. The team appears in the Agent World and the Studio's 3D room. Nothing runs until a person accepts its grants. VS Code can launch the team from chat after approval (`workspace_launch_app`). Shipped in VSIX 2026.11.256–257 with BuilderForce Runtime 2026.11.55. Acceptance runs for AVR-16 and AVR-17 are still open.
- **2026-12-08: one Brain host (PRD 51).** The web Canvas runs the shared Brain driver used by the VS Code extension. Provider failover follows how a turn is funded, runs report execution steps, and the kernel retries truncated or malformed model output.
- **2026-12-08: per-user plan-limit exemption.** Super Admins can set any user to Default, Exempt or Enforced (`PUT /api/admin/users/:id/usage-limits`, audited). Every plan-limit gate reads the setting.

Earlier releases: [DONE.md](./DONE.md).

---

## What is Builderforce.ai?

Builderforce.ai is a **human-in-the-loop, fully agentic cloud** where ideas become software and software becomes agents. You stay in control of every step while AI agents do the work — train your own specialist agents and put them to work *inside* your own agent, manage the whole workforce from a Kanban board, and review, validate, and approve everything without leaving your editor. It combines a full in-browser IDE with an AI training pipeline, a Workforce Registry for specialist agents, and an orchestration portal for self-hosted [BuilderForce Agents](https://builderforce.ai/agents) meshes.

**Three capabilities at the core:**

| Capability | What it does |
|---|---|
| **🔁 Train agents, use them inside your agent** | Train a custom agent in-browser (WebGPU LoRA + AI evaluation), publish it to the Workforce Registry, then hire it and call it from inside your own agent — your specialists become tools your main agent delegates to. |
| **▦ Kanban board & project management** | Organize work into projects, then plan, assign, and track every task on a live Kanban board (swimlanes per status or per agent, plus table, calendar, and Gantt views). Click a teammate or agent avatar to filter the board to their tasks. Humans and AI agents share the same board. |
| **🧩 Never leave VS Code** | The BuilderForce VS Code extension runs the whole platform in your editor — chat with agents, assign and run tasks, review and validate their work, and approve human-in-the-loop actions without leaving your code. It can also serve models from your own machine instead of the gateway. |

**One platform. Three roles:**

| Role | What it does |
|---|---|
| **Enterprise IDE** | An in-browser dev runtime ([BuilderForce Runtime](https://github.com/SeanHogg/builderforce-webcontainers), our own MIT runtime) + Monaco + xterm.js; real-time collaboration; AI pair programming |
| **AI Training Studio** | In-browser LoRA fine-tuning on instruction datasets; WebGPU-accelerated; models up to 2B parameters; no cloud GPU required |
| **Orchestration Portal** | BuilderForce Agent fleet management; task assignment; heartbeat monitoring; agent-to-agent mesh relay; approval gates |

---

## Key Capabilities

### In-Browser IDE
- **In-browser dev runtime** via [BuilderForce Runtime](https://github.com/SeanHogg/builderforce-webcontainers) ([`@seanhogg/builderforce-webcontainers`](https://www.npmjs.com/package/@seanhogg/builderforce-webcontainers)) — our own open-source (MIT) runtime. Previews Vite (React, Vue, Svelte), Create React App, Angular 17–20 and static projects by compiling each file on request with esbuild-wasm and loading packages from esm.sh; runs Node programs, `npm install` from the real registry and a `bfsh` shell, one Web Worker per process. No COOP/COEP headers and no session caps. Previews and processes are served from `preview.builderforce.ai`, isolated from your Builderforce session. Next.js and SvelteKit run their own dev servers as Node processes. Nuxt does not run yet. Remix and Astro need their own server and are not verified. Native-only build tools are swapped for their WebAssembly builds where one exists, and package install scripts are off by default.
- **Monaco Editor** with syntax highlighting, IntelliSense, multi-file tabs, and real-time collaborative editing via Yjs CRDT
- **xterm.js terminal** connected to the runtime's `bfsh` shell (line editing, history, pipes, `npm`, `npx`), shared across collaborators
- **AI Chat Panel** — streaming AI assistant with full project file context; can apply code changes and create files directly
- **Live Preview** — iframe served by the in-browser dev server; every open preview reloads on save
- **Check and Publish in the tab** — type-check (`createChecker()`) and production build (`runtime.build()`) run in the browser with no install, so Check and Publish work on the files themselves

### AI Training Studio
- **In-browser LoRA fine-tuning** — uses [@seanhogg/builderforce-memory](https://www.npmjs.com/package/@seanhogg/builderforce-memory) / Transformers.js with WebGPU; trains Mamba-1/2/3 and GPT-style models up to 2B parameters entirely client-side
- **Hybrid Local Brain** — Mamba State Engine (`mamba-engine.ts`) runs an O(n) selective scan alongside transformer inference; agent state persists to IndexedDB as a compact Float32 state vector and is embedded in exported `AgentPackage` JSON
- **Dataset generation** — LLM-assisted JSONL instruction dataset creation with SSE streaming progress
- **AI evaluation** — independent judge scores model outputs on code correctness, reasoning quality, and hallucination rate (0.0–1.0)
- **WebGPU fallback** — CPU software path via `forceFallbackAdapter: true`; platform reports `gpuMode: 'cpu-fallback'` transparently

### Workforce Registry
- **Publish specialist agents** — bundle a LoRA adapter, capability profile, and `MambaStateSnapshot` into a portable `AgentPackage` JSON artifact
- **Skill-based discovery** — agents are searchable by skills, evaluation score, and hire count
- **Hire and deploy** — one click to register an agent in your [BuilderForce Agents](https://builderforce.ai/agents) mesh; PowerShell install script for local deployment
- **Iterative improvement** — `training_sessions` table tracks dataset → training → evaluation → re-training loops for continuous agent quality improvement

### Local LLM Inference Pipeline
- **Per-agent inference endpoint** — `POST /api/ide/agents/:id/chat` runs inference on the tenant's gateway model (connected BYO account, else the operator pool) with the agent's persona, recalled knowledge and Mamba memory in the system prompt; the `X-Inference-Mode` header reports the agent's stored mode label, but the LoRA adapter is not yet applied at inference (see [Custom LLM Support](#custom-llm-support))
- **Mamba state injection** — v2.0 agents carry a `MambaStateSnapshot`; each inference call prepends `[Memory: step=N signal=X context="..."]` to the system prompt, giving the agent persistent conversational memory without re-training
- **Mamba state sync** — `PUT /api/ide/agents/:id/mamba-state` accepts a `MambaStateSnapshot` from the `builderforce` CLI after each session; upgrades the agent package to v2.0 and recomputes `inference_mode`; `GET /api/ide/agents/:id/mamba-state` retrieves the stored snapshot
- **Package versioning** — agent packages are v1.0 (LoRA only) or v2.0 (LoRA + Mamba state); `GET /api/ide/agents/:id/package` returns the correct format and increments `request_count`
- **Workforce routing in chat** — `POST /api/ai/chat` with `model: "builderforce/workforce-<agentId>"` auto-routes to the agent inference endpoint (the legacy `coderclawllm/` prefix is still accepted); no client-side changes required
- **Inference logging** — `agent_inference_logs` table captures model ref, latency, token counts, status, and inference mode per request for observability (not used for billing)

### BuilderForce Agents Orchestration Portal
Builderforce.ai is the cloud-side control plane for [BuilderForce Agents](https://builderforce.ai/agents) self-hosted agents:

- **Fleet registration** — agent hosts register at `POST /api/agent-hosts` with machine profile (IP, workspace dirs, ports, tunnel metadata)
- **Heartbeat + capability sync** — `PATCH /api/agent-hosts/:id/heartbeat` keeps capability maps and machine profiles current
- **Assignment context** — `GET /api/agent-hosts/:id/assignment-context` delivers assigned project metadata and context hints; the runtime syncs to `.builderforce/context.yaml`
- **Host-to-host mesh relay** — the `AgentHostRelayDO` Durable Object proxies WebSocket connections between agent hosts; `POST /api/agent-hosts/:id/forward` dispatches tasks to a remote host, authenticated with the SOURCE host's own API key (`?from=<id>&key=…`, or the `X-AgentHost-From` header) and refused across tenants
- **Approval gates** — human-in-the-loop control for high-impact agent actions; agents request approval before executing; outcomes are audited
- **Task management** — `tasks` and `executions` tables track work assigned to specific agent hosts; `POST /api/tasks/next` feeds the next task to a waiting agent
- **Legacy mounts** — `/api/claws` and `/api/agentNodes` still answer for fleets that have not moved, with `Deprecation: true` and a `Link: rel="successor-version"` pointing at `/api/agent-hosts` (`presentation/middleware/legacyAlias.ts`). New callers use the canonical path.

### Multi-Tenant Platform
- **JWT auth** with web token (global) + tenant token (workspace-scoped) dual-token model
- **Multi-auth** — email/password, OAuth social login (Google, GitHub, LinkedIn, Microsoft), magic links and passkeys coexist on the same account; enterprise SSO is set up per workspace
- **Tenant isolation** — all resources (projects, agent hosts, agents, training jobs) are scoped to a tenant; no cross-tenant data access
- **Multi-workspace** — users belong to multiple tenants; `bf_default_tenant_id` auto-selects on login
- **Admin observability** — `/admin` surface for platform admins (superadmin flag); `logs/global-errors.txt` in R2; `/observability` LLM usage metrics

### Billing & Subscriptions (Stripe)
- **Stripe only** — `src/infrastructure/payment/StripeProvider.ts` (Stripe Checkout + Billing, hosted payment page, webhook-activated). There is deliberately no provider switch and no manual fallback: a fallback that activated plans without charging meant an unconfigured deploy handed out paid plans for free.
- **PaymentProvider interface** — `src/infrastructure/payment/PaymentProvider.ts` keeps `TenantService` off the concrete Stripe client and lets tests inject a fake; it is not a provider-swap seam.
- **Checkout flow** — `POST /api/tenants/:id/subscription/checkout` always returns a hosted `checkoutUrl`. The plan activates only when the signed webhook confirms payment — never from the request itself.
- **Webhook handler** — `POST /api/webhooks/payment` receives Stripe events; HMAC-verified with a 5-minute replay window; activates/cancels subscriptions via normalised `WebhookEvent`
- **Configuration** — set the `STRIPE_*` Worker secrets (see `src/infrastructure/payment/index.ts`). They are validated lazily: absent secrets return **503** from the billing routes and never break Worker boot.

### Dev Analytics & Team Intelligence
- **Contributor profiles** — cross-platform developer identity reconciliation (GitHub, Jira, Bitbucket); `GET /api/contributors`
- **Activity ingestion** — `POST /api/contributors/activity` receives PR opened/merged/reviewed, commit, issue events with automatic daily metric aggregation
- **Weighted activity score** — per-contributor daily score (commits×1 + PRs×3 + reviews×2 + issues×1.5); active dev day = ≥1 commit or PR action
- **PR cycle time** — end-to-end hours from `pr_opened` to `pr_merged` events tracked on each activity record
- **Integration credential manager** — AES-256-GCM encrypted platform credentials stored per-tenant; `GET/POST/PUT/DELETE /api/integrations`; per-provider connectivity tests (`POST /api/integrations/:id/test`)
- **Team hierarchy** — nested dev teams with manager–member relationships; `GET/POST/PATCH/DELETE /api/dev-teams`; member add/remove endpoints
- **Standup report** — `GET /api/reports/standup` — daily summary: active contributors, commits, PRs merged, issues resolved; recent PRs and resolved issues
- **Code review report** — `GET /api/reports/code-review` — 14-day window; stale PRs (>7 days old), average cycle time, reviewer activity
- **Executive summary** — `GET /api/reports/executive` — KPIs over configurable date range: contributor counts, total commits, PRs merged, lines added, average activity score, top contributors
- **Report schedules** — `GET/POST/PATCH/DELETE /api/reports/schedules`; cron-style delivery config (daily/weekly) with hour-of-day and recipient list
- **Report subscriptions** — `GET/POST /api/reports/subscriptions`; per-user opt-in/opt-out per report type

### Platform Infrastructure
- **Per-tenant rate limiting** — `TenantRateLimiterDO` Cloudflare Durable Object; sliding window (300 RPM FREE, 1200 RPM PRO, 3000 RPM TEAMS), with a separate window of 4× the plan limit for board fan-out writes; `X-RateLimit-Limit/Remaining/Reset` + `Retry-After` headers
- **Auto-approval rules** — `GET/POST/PATCH/DELETE /api/approval-rules`; rule evaluation on `POST /api/approvals` by actionType, max cost, max files changed; bypasses human gate when conditions match
- **Approval notifications** — Slack webhook + Resend email alerts on new approval requests and decisions; configurable via `SLACK_APPROVAL_WEBHOOK_URL` + `RESEND_API_KEY`
- **Approval expiry** — a scheduled sweep expires pending approvals past their deadline and sends the alert. There is no public endpoint for it
- **OTel telemetry proxy** — `POST /api/telemetry/spans` ingest; `GET /api/telemetry/spans` query; `GET /api/telemetry/traces` list; costs stored as millicent integers; W3C `X-Trace-Id` header forwarded from the `builderforce` CLI

---

## Latest Capabilities

The platform has grown from an IDE-plus-training studio into a full **system of record for agentic work**. These are the most recent additions — the enterprise delivery, quality, knowledge, and FinOps surfaces that sit on top of the agent workforce.

### Planning Spine — Portfolio to Task (mig 0213, 0225)
- **One dated, cost-bearing hierarchy** — `portfolio → initiative → epic → task`, with **Objectives and Key Results** attaching as a goal layer at any level. Every level is dated and rendered on a single nested Gantt (`PlanningSpineGantt`).
- **Cost rolls up from the leaf** — LLM spend (priced at write time from `llm_usage_log`) plus human effort (member cost rate × hours) rolls up to every ancestor. No parallel finance system, no backfill.
- **CAPEX / OPEX split** — each node carries a `cost_class` resolved in priority order (explicit → inherited → agent-classified by investment category → GAAP-conservative default). A child class that contradicts its parent is flagged as an **anomaly** for PM reconciliation.
- **Endpoints** — `GET /api/pmo/spine`, `GET /api/pmo/spine/export.csv`, `GET /api/pmo/rollup` (portfolio/initiative/workspace), `PATCH /api/pmo/cost-class`, `POST /api/pmo/cost-class/classify`, initiative `POST/DELETE /api/pmo/dependencies` (cycle-checked) → on-demand critical path. Surface: `/projects?tab=portfolio`, gated by `insights.portfolio` / `insights.pm`.

### Quality — Error Observability + One-Click Agent Fix (mig 0240)
- **Multi-source ingest** — one canonical event shape behind five adapters: **native** (the `@seanhogg/builderforce-insights/errors` browser SDK), **OTLP**, **Sentry**, **PostHog**, **LogRocket** (webhooks HMAC-verified; Sentry connections can backfill).
- **Fingerprint grouping** — events upsert into `error_groups` keyed by `(tenant, project, fingerprint)` — explicit fingerprint or derived from the top stack frame + normalized message; occurrence + exact distinct-user counts; resolved bugs reopen on recurrence.
- **One-click fix loop** — `POST /api/quality/groups/:id/fix` creates a board task (titled + prioritized from the error, briefed with the stack trace) and dispatches a cloud agent that ships a **pull request**. Crash → group → task → PR on one surface.
- **Endpoints** — authenticated `/api/quality/*` (collectors, integrations, rules, groups, fix); public keyed/HMAC ingest `/api/quality-ingest/{events,otlp/v1/logs,otlp/v1/traces,webhooks/:collectorId/:provider}`. Dashboard: `/quality`. Metered as `error_events`.

### Knowledge Management & Compliance (mig 0227)
- **Versioned SOPs, processes & docs** — live editable body plus an **immutable snapshot on every publish** (version number + change note + publisher).
- **Audit-ready acknowledgements** — read-acknowledgements bind to a specific version with a timestamp; per-user state is **acknowledged / pending / overdue**, with manager rollups at `GET /api/knowledge/compliance` — evidence for **SOX, TISAX, ISO 27001**.
- **AI authoring + analysis** — `POST /api/knowledge/ai/draft` streams a Markdown draft; `POST /api/knowledge/documents/:id/analyze` returns structured findings (inefficiency / gap / risk / clarity) + an improved flow. Metered through the LLM gateway.
- **Real-time co-editing** — Yjs CRDT over `NEXT_PUBLIC_COLLAB_WS_URL` with presence awareness; per-document **editor/viewer** collaborators on top of workspace roles; falls back to autosave when collaboration is unconfigured. Surface: `/knowledge`.

### Single-Pane Board Connectors (mig 0221)
- **Two-way sync across 14 systems** — each provider implements `fetchTicketsSince(cursor)` + `pushUpdate(externalId, changeSet)`, normalizing to one ticket shape stamped with its source.
  - **PM / work:** Jira, Linear, monday.com, Asana, ClickUp, Rally
  - **Source control issues:** GitHub, GitLab, Bitbucket
  - **ITSM / help desk:** ServiceNow, Freshservice, Freshdesk
  - **Incident:** Sentry, PagerDuty
- **Webhooks where supported** (GitHub, Jira, Linear, monday, Sentry, PagerDuty), polling otherwise. Agents act on a ticket or incident wherever it originates; changes flow back to the system of origin — single pane, no migration.
- **Endpoints** — `GET /api/board-connections/providers` (catalog), CRUD `/api/board-connections`, `POST /api/board-connections/:id/sync`, `GET /api/board-connections/:id/links`.

### Platform Migration & Integration Hub (mig 0256)
Move off a competitor tracker without fear, or just sync data in — a **staged** importer on top of the connector framework. Nothing lands in real projects/tasks/members until you commit.
- **Provider discovery** — `discover()` enumerates external projects, item types, and users for **Jira, monday, Rally, GitLab, Bitbucket, GitHub** (the migration-eligible providers; new Rally/GitLab/Bitbucket adapters added).
- **Staging buffer** — `import_runs` + `import_staged_{projects,items,users}` + `import_type_mappings`; combine several external projects into one BuilderForce project, map item types → task type/status, and invite/map users — all reviewed before import.
- **Migrate / sync / both** — one-time historical import, an ongoing `board_connections` sync, or both. The persistent `board_type_mappings` makes ongoing sync land tasks in the mapped type/status (not a hardcoded backlog). Imported items keep their **assignee** (mapped to a member) and **story points**.
- **Integrations gallery** — `/settings/integrations` is the workspace home: cards by category (PM / SCM / ITSM / incident), per-provider config panel (Credentials · Connections · Activity/diagnostics), and a "Start migration" launcher. GitHub/GitLab/Bitbucket connect **both** issues (migration) **and** repositories (code).
- **Brain-drivable** — the whole flow is in the gateway MCP catalog (`integrations.create_credential`/`test`, `migrations.start`/`set_mappings`/`stage`/`commit`); the Brain (right-docked) opens the migration panel on the **left** via `open_migration_panel`.
- **Endpoints** — `/api/migrations` (start/list/get/`:id/mappings`/`:id/stage`/`:id/commit`, MANAGER+, cached + version-bumped).

### Agentic Tester — Autonomous QA (mig 0063, 0206)
- **Heatmap-ranked exploration** — journey events (`POST /api/qa/events`) rank route-and-element zones by recency-weighted frequency (`GET /api/qa/heatmap`); explorations plan from the hottest zones within a budget.
- **AI-generated Playwright** — `POST /api/qa/generate` turns a flow into an executable spec and resolves a persona credential; a deterministic heatmap-only plan is also available (no model cost).
- **Authenticated container runs** — a harness claims an exploration, logs in as a real persona (encrypted, developer-gated credentials), walks the plan, and captures console/page errors, failed requests, assertion failures, and crashes.
- **Findings → board → fix** — findings dedupe by fingerprint; with auto-routing enabled, any finding at/above the severity threshold becomes a board task in a fix lane, firing the **same lane auto-run a human board drag triggers** → a fix agent opens a PR. Schedules run it on cron. Quality trend (escaped vs caught defects) at `GET /api/qa/quality`.

### Consumption Metering (mig 0218)
- **Meter on consumption, not visibility** — one framework (`/api/consumption`) reports month-to-date usage for `ai_tokens`, `ingestion` (bytes), and `error_events` against the plan allowance, using the **same accountants the gateway and ingestion gate enforce** — so the "% used" a member sees equals the cap that's enforced. Cached 60s, keyed per tenant + calendar month.

### Coordinated Role Participation & Accountability (mig 0334)
- **The right role does the work** — first-class agent↔role capability (`ide_agents.role_keys`) drives role-aware assignment: a producer stage resolves the role from the ticket's `action_type` and dispatches a role-capable agent/human, never a mis-assigned one. Stops the "a Product Manager was dispatched to write code" class of failure.
- **A participation manifest per ticket** — `ticket_participants` derives the required roles from the board's swimlane requirements, resolves each slot by capability, and tracks per-participant state (pending / assigned / in_progress / completed / changes_requested / waived / unstaffed).
- **An immutable Accountability Report** — an append-only `ticket_role_signoffs` ledger records Who / When / Verdict / Comments / Contribution per role; default-deny RBAC (only role-capable members may sign off as a role); every sign-off emits to the unified activity log. A **Resource Assessment** control adds a needed role beyond the template — an unresolved add surfaces as a blocking resource gap.
- **Endpoints** — `GET /api/kanban/tasks/:id/accountability`, `/participants`, `POST /participants` (assess) / `/materialize`, plus MCP `kanban.participants` / `kanban.accountability` / `kanban.assess_resource`. Surface: the ticket-drawer **Accountability** tab + a board `X/Y` participants chip.

### Pre-Sales RFP / RFQ Response (mig 0335)
- **Turn a repo into a proposal** — CTO + Product Owner built-in agents generate a branded, costed proposal from a project's analyzed capabilities: cost / P&L, a phase Gantt, risks, dependencies, and a capability roster matched to the ask.
- **Co-branded output** — the requester's palette + logo blend with the responder's for a branded, self-contained proposal document (print-to-PDF / download), with freshness-gated grounding (a >5-day-stale scan re-runs the deterministic system audits before answering).
- **Surface** — a Projects **RFP tab** (list / create) + `/projects/rfp/[id]` detail; `/api/rfp` routes.

### Incident Management & Active Monitoring (mig 0292)
- **Incidents close the loop** — a Help-Desk / Incident-Manager agent, a Freshdesk connector, on-call rotations, timed escalation, Teams / Slack / email paging, and a per-incident war-room feed. On resolution the RCA is published to Knowledge **and** fed to the project's model, so the workforce learns and stops repeating causes.
- **A monitoring canvas** — pin heartbeat / HTTP / webhook / metric monitors onto an uploaded architecture diagram; a `*/5` sweep evaluates them and a breach **auto-starts the on-call investigation** (monitor → signal → incident → paging), with reporting on the timeline.

### Meetings & Live Collaboration (mig 0292, 0330) (maintenance)
- **Video / audio meetings with agents in the room** — mesh WebRTC over a `CeremonyRoomDO` relay; agent attendees speak live via a caption / transcript bridge; recording + transcription produce **AI minutes**. Google / Microsoft calendar sync. Surface: `/meetings`.

### AI Managers — Types & Coaching (mig 0327)
- **Typed managers tied to the role catalog** — Dev / QA / Service-Desk / DevOps manager types map to `roleCatalog` (custom roles become `role:<key>` types); a human → manager **Coaching Session** carries directive | task modes with expiry / done state, steering how a manager agent runs its reports.

### Memory-First Answering — skip the paid LLM
- **Answer from the project's own memory before spending a model call** — the web and VS Code webview Brain consult the project's `project_facts` fact tier + its BuilderForce model first and short-circuit the LLM on a confident hit (an exact-repeat Q&A cache + opt-in inference from that model first), single-sourced in `resolveMemoryAnswer`. Learning fans out to **every** BuilderForce Models under a project (its own head + its IDE builds' heads) via one shared `contributeTextToProjectEverminds`. Endpoints: `GET/POST /api/projects/:id/answer`, `GET /api/projects/:id/evermind/targets`.

---

## Authentication

Builderforce.ai supports several sign-in methods that coexist on the same account. A single user can link multiple OAuth providers, set a password, add passkeys and use magic links interchangeably. A workspace can also connect its own identity provider.

### Sign-in methods

| Method | How it works |
|---|---|
| **Email + password** | `POST /api/auth/web/login` — PBKDF2 (100k iterations, SHA-256); same generic error for wrong email or wrong password |
| **OAuth social login** | `GET /api/auth/oauth/:provider` → provider consent → `GET /api/auth/oauth/:provider/callback` → JWT issued; browser redirected to `/auth/callback?token=…` |
| **Magic link** | `POST /api/auth/magic-link` sends a 15-minute single-use token by email; `GET /api/auth/magic-link/verify?token=…` issues JWT; always returns 200 (no email enumeration) |
| **Passkey** | `POST /api/auth/passkey/options` then `POST /api/auth/passkey/verify`. Signed-in users add, rename and remove passkeys at `/api/auth/passkeys` |
| **Enterprise SSO** | `/api/auth/sso/discover` finds the workspace's connection and `/api/auth/sso/start` begins the OIDC sign-in. Managers set up connections at `/api/sso-connections`. SAML providers connect through a gateway that speaks OIDC |

Supported OAuth providers: `google`, `github`, `linkedin`, `microsoft`.

### Auth flow diagram

```
Browser
  │
  ├─ Email/password ──────────────────────────► POST /api/auth/web/login
  │                                              Returns JWT in JSON body
  │
  ├─ OAuth (click button) ────────────────────► GET /api/auth/oauth/:provider
  │                                              302 → provider consent screen
  │                                              Provider → GET /api/auth/oauth/:provider/callback
  │                                              API issues JWT
  │                                              302 → /auth/callback?token=JWT
  │                                              Frontend page writes token to localStorage
  │
  └─ Magic link ──────────────────────────────► POST /api/auth/magic-link
                                                 Email sent with /auth/magic-link?token=…
                                                 Frontend page calls GET /api/auth/magic-link/verify
                                                 Returns JWT in JSON body
```

### JWT strategy

- **Web token** (`localStorage key: bf_web_token`) — 24-hour HMAC-SHA-256 JWT; payload: `{ sub, email, username, amr?, sa?, jti, sid }`
- **Tenant token** (`localStorage key: bf_tenant_token`) — 1-hour workspace-scoped JWT; issued by `POST /api/auth/tenant-token`
- Every issued token is tracked in the `auth_tokens` table (JTI + session ID); `webAuthMiddleware` validates against this table on every request, enabling instant revocation

### Account management endpoints

| Endpoint | Auth | Description |
|---|---|---|
| `GET /api/auth/linked-accounts` | Web JWT | List linked OAuth providers + whether account has a password |
| `DELETE /api/auth/unlink/:provider` | Web JWT | Unlink a provider; blocked if it would remove the last sign-in method |
| `POST /api/auth/add-password` | Web JWT | Add a password to an OAuth-only account |

### OAuth security

- **CSRF protection** — OAuth `state` parameter is HMAC-SHA-256 signed (using `JWT_SECRET`) with a nonce and 10-minute expiry; no database required
- **Account linking** — if an OAuth email matches an existing account, the provider is linked automatically; the user controls their email so this is safe
- **Email-only users** — OAuth users who haven't set a password are protected from the unlink endpoint; they must `POST /api/auth/add-password` first

### Enabling OAuth providers

Each provider is activated by supplying its client credentials as Cloudflare Worker secrets. Providers with missing credentials silently return `503` — you only need to configure the providers you want.

```bash
# Google
wrangler secret put GOOGLE_CLIENT_ID
wrangler secret put GOOGLE_CLIENT_SECRET

# GitHub
wrangler secret put GITHUB_CLIENT_ID
wrangler secret put GITHUB_CLIENT_SECRET

# LinkedIn
wrangler secret put LINKEDIN_CLIENT_ID
wrangler secret put LINKEDIN_CLIENT_SECRET

# Microsoft
wrangler secret put MICROSOFT_CLIENT_ID
wrangler secret put MICROSOFT_CLIENT_SECRET
```

Register the OAuth callback URL in each provider's dashboard:

```
https://api.builderforce.ai/api/auth/oauth/{provider}/callback
```

Replace `{provider}` with the lowercase provider name: `google`, `github`, `linkedin`, `microsoft`.

#### Provider setup

| Provider | Setup time | Manual review? | Key gotcha |
|---|---|---|---|
| Google | ~10 min | No for sign-in; **yes** for Gmail/Calendar/Drive/YouTube scopes | One OAuth client serves every Google flow — register a redirect URI **per flow**, or the connector 400s with `redirect_uri_mismatch` even though sign-in works |
| LinkedIn | ~10 min | No (auto-approved) | Must add the **"Sign In with LinkedIn using OpenID Connect"** product — without it the `/v2/userinfo` endpoint won't return the email address |
| GitHub | ~5 min | No | Only one callback URL per app — create a second OAuth App for local dev |
| Microsoft | ~10 min | No | Same one-client-many-flows trap as Google — register the mailbox/calendar/drive redirect URIs alongside sign-in |

---

#### Google

1. Go to [console.cloud.google.com](https://console.cloud.google.com), create or select a project
2. **APIs & Services → OAuth consent screen**
   - User Type: **External**
   - App name, support email, add scopes: `email`, `profile`, `openid` (non-sensitive, no review required)
   - Connectors need their scopes listed here too, and they are **not** free: Gmail
     (`gmail.modify`, `gmail.send`) is a *restricted* scope, Calendar/Drive/YouTube are
     *sensitive*. Both classes work for accounts listed as test users while the app is in
     Testing, but going public with them requires Google's verification review.
   - Add your email as a test user while in development
3. **APIs & Services → Credentials → Create Credentials → OAuth 2.0 Client ID**
   - Application type: **Web application**
   - Authorized redirect URIs — **one entry per flow, not just sign-in.** `GOOGLE_CLIENT_ID`
     is shared by every Google-family connector, and each builds its own callback path from
     the request origin. A path that is missing here fails with
     `Error 400: redirect_uri_mismatch` at consent time — sign-in working proves nothing about
     the others. Add the production entry for every flow you intend to use, plus the
     `http://localhost:8787` twin of each one you develop against:
     ```
     https://api.builderforce.ai/api/auth/oauth/google/callback   # sign-in / create account
     https://api.builderforce.ai/api/mailbox/callback/google      # Connect inbox (Gmail)
     https://api.builderforce.ai/api/calendar/callback/google     # Google Calendar
     https://api.builderforce.ai/api/drive/callback/google        # Google Drive
     https://api.builderforce.ai/api/youtube/callback             # YouTube publishing
     ```
4. Copy Client ID and Client Secret:
   ```bash
   wrangler secret put GOOGLE_CLIENT_ID
   wrangler secret put GOOGLE_CLIENT_SECRET
   ```

5. **OAuth consent screen → App domain** — fill in the **Application privacy policy link** and
   **Application terms of service link**. Google will not verify an app without them, and until they
   are set the consent screen tells the user it cannot show links to your policies:
   ```
   https://builderforce.ai/legal/privacy
   https://builderforce.ai/legal/terms
   ```
   Both are public, server-rendered pages of the CURRENT published document version (see
   `frontend/src/lib/legalDocs.ts` — one route table, shared by the pages, the footer link, the
   trust-centre nav and the sitemap). Also add `builderforce.ai` under **Authorized domains**.

> **Publishing:** While in "Testing" mode only test users can sign in — and only test users can
> complete a connector consent, however many redirect URIs are registered. Click **Publish App** on
> the consent screen when ready for production — `email/profile/openid` are standard scopes and are
> typically approved immediately with no manual review, but the Gmail/Calendar/Drive/YouTube scopes
> above are sensitive or restricted and go to Google's verification review, which requires the
> privacy-policy and terms links from step 5 plus a demo video of the consent flow.

---

#### LinkedIn

1. Go to [linkedin.com/developers](https://www.linkedin.com/developers) → **Create App**
   - App name, LinkedIn Company Page (required — create one if needed), logo
2. **Auth tab** → Authorized redirect URLs — add both:
   ```
   https://api.builderforce.ai/api/auth/oauth/linkedin/callback
   http://localhost:8787/api/auth/oauth/linkedin/callback
   ```
3. **Products tab** → request **"Sign In with LinkedIn using OpenID Connect"** — click Request access (auto-approved instantly). This unlocks the `openid profile email` scopes used by the code. Without it the `/v2/userinfo` endpoint will not return the email address.
4. Back on the **Auth tab**, copy Client ID and Client Secret:
   ```bash
   wrangler secret put LINKEDIN_CLIENT_ID
   wrangler secret put LINKEDIN_CLIENT_SECRET
   ```

---

#### GitHub

1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**
   - Homepage URL: `https://builderforce.ai`
   - Authorization callback URL:
     ```
     https://api.builderforce.ai/api/auth/oauth/github/callback
     ```
2. Click **Register application**, then **Generate a new client secret**
3. Set secrets:
   ```bash
   wrangler secret put GITHUB_CLIENT_ID
   wrangler secret put GITHUB_CLIENT_SECRET
   ```

> **Local dev:** GitHub allows only one callback URL per app. Create a separate OAuth App (e.g. "builderforce-dev") pointing to `http://localhost:8787/api/auth/oauth/github/callback` and use its credentials in `api/.dev.vars`.

---

#### Microsoft

1. [Azure Portal](https://portal.azure.com/) → **Microsoft Entra ID → App registrations → New registration**
   - Supported account types: **"Accounts in any organizational directory and personal Microsoft accounts"**
   - Redirect URIs (Web) — `MICROSOFT_CLIENT_ID` is shared by every Microsoft flow, so
     register one per flow you intend to use (add the `http://localhost:8787` twin for local dev):
     ```
     https://api.builderforce.ai/api/auth/oauth/microsoft/callback   # sign-in / create account
     https://api.builderforce.ai/api/mailbox/callback/microsoft      # Connect inbox (Outlook)
     https://api.builderforce.ai/api/calendar/callback/microsoft     # Outlook Calendar
     https://api.builderforce.ai/api/drive/callback/microsoft        # OneDrive / SharePoint
     ```
2. **Certificates & secrets → New client secret** — copy the value immediately (it's only shown once)
3. Copy the **Application (client) ID** from the Overview page
4. Set secrets:
   ```bash
   wrangler secret put MICROSOFT_CLIENT_ID
   wrangler secret put MICROSOFT_CLIENT_SECRET
   ```

---

#### Local development

For local development, use `api/.dev.vars` — Wrangler loads this file automatically for `wrangler dev`, and it is gitignored:

```ini
# api/.dev.vars
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
LINKEDIN_CLIENT_ID=your_linkedin_client_id
LINKEDIN_CLIENT_SECRET=your_linkedin_client_secret
GITHUB_CLIENT_ID=your_github_dev_app_client_id
GITHUB_CLIENT_SECRET=your_github_dev_app_client_secret
APP_URL=http://localhost:3000
```

The OAuth callback URL is derived from the incoming request's `Origin` header at runtime, so no extra `API_URL` variable is needed — it resolves to `http://localhost:8787` locally and `https://api.builderforce.ai` in production automatically.

### Magic link email

The `sendMagicLinkEmail` function in `api/src/presentation/routes/oauthRoutes.ts` is a placeholder that logs the link to the console. Wire it to your email provider (Resend, SendGrid, Mailgun, etc.) before using magic links in production:

```typescript
// api/src/presentation/routes/oauthRoutes.ts  ~line 253
async function sendMagicLinkEmail(to, name, token, frontendUrl) {
  const magicUrl = `${frontendUrl}/auth/magic-link?token=${encodeURIComponent(token)}`;
  // TODO: call your email provider here
}
```

### Frontend routes added

| Route | File | Purpose |
|---|---|---|
| `/auth/callback` | `frontend/src/app/auth/callback/page.tsx` | Receives `?token=JWT` from OAuth redirect, persists session, navigates |
| `/auth/magic-link` | `frontend/src/app/auth/magic-link/page.tsx` | Calls `/api/auth/magic-link/verify`, persists session, navigates |

---

## Integration with BuilderForce Agents

```
Developer workstation
  └─ BuilderForce Agents (self-hosted, MIT)
       ├─ 10 built-in roles (Code, Review, Test, Debug, Refactor, Document,
       │    Architect, Validate, Security, Governance)
       ├─ Staged diff review (accept/reject before writing to disk)
       ├─ Agent-to-agent mesh (remote:<id>, remote:auto[caps], HMAC-signed dispatch)
       ├─ Workflow telemetry → .builderforce/telemetry/ + portal timeline
       ├─ Execution lifecycle → running/completed/failed reported to portal
       ├─ Approval gate → blocks on manager decision from portal
       ├─ Skill registry → loads portal-assigned skills at startup
       ├─ Cron scheduler → executes portal-managed jobs on schedule
       └─ BUILDERFORCE_API_KEY → heartbeat → Builderforce.ai
                                                      │  ←task.assign / task.broadcast
                                                      │  ←approval.decision
                                                      │  ←cron jobs / skill assignments
                                              ┌───────▼───────┐
                                              │ Builderforce  │
                                              │  .ai          │
                                              │               │
                                              │ • Fleet view  │
                                              │ • Task assign │
                                              │ • Approvals   │
                                              │ • Audit log   │
                                              │ • AI training │
                                              │ • Registry    │
                                              │ • Cron jobs   │
                                              │ • Skills mkt  │
                                              └───────────────┘
```

**Configure BuilderForce Agents to connect** (install with `npm install -g @seanhogg/builderforce-agents`, whose source is [agent-runtime](agent-runtime), or `curl -fsSL https://builderforce.ai/install.sh | bash`):
```bash
export BUILDERFORCE_API_KEY=<your-api-key>
export BUILDERFORCE_URL=https://api.builderforce.ai
builderforce gateway
```

BuilderForce Agents operates fully standalone without Builderforce. The connection unlocks fleet visibility, task assignment with live execution tracking, enforced approval gates, portal-managed skill assignments, scheduled cron execution, and access to the Workforce Registry.

---

## On-Device AI Stack

Builderforce.ai is built on the open-source `@seanhogg/builderforce-memory` stack for on-device AI:

```
@seanhogg/builderforce-memory-engine  (engine)
  └─ WebGPU WGSL kernels: Mamba-1 (S6), Mamba-2 (SSD), Mamba-3 (complex MIMO+ET), causal attention
        ↓
@seanhogg/builderforce-memory  (runtime)
  └─ MambaSession.create() — one-call GPU init, tokenizer, model, checkpoint, persistence
  └─ Inference routing · distillation · semantic memory · SSMAgent
        ↓
Builderforce.ai IDE
  └─ mamba-engine.ts  — Hybrid Local Brain (SSM state + IndexedDB)
  └─ training/        — browser LoRA fine-tuning in a Web Worker on the @webdit/torch engine (WebGPU, CPU fallback)
```

The on-device AI layer runs in O(n) time (vs O(n²) for attention), making it suitable for continuous low-latency state updates and fine-tuning entirely in the browser.

> Both packages are published on npm: `@seanhogg/builderforce-memory-engine` (engine) and `@seanhogg/builderforce-memory` (runtime).

### Cross-surface semantic cache (token savings)

The biggest cost lever in the stack is an **embedding-keyed semantic cache** that reuses a prior answer when a new prompt is a *paraphrase* of one already answered — so the frontier model is never called for semantically-repeated work. It is two-tier and shared across surfaces:

- **L1 (local, free):** in-process cosine match using on-device SSM embeddings — runs in the browser IDE and in each agent.
- **L2 (shared):** the gateway's `POST /v1/semantic-cache/{lookup,store}` (tenant-scoped, KV-backed). A paraphrase answered in the **web app** is reusable by an **agent**, and vice-versa.

The same portable [`SemanticCache`](https://github.com/SeanHogg/builderforce-memory) from `@seanhogg/builderforce-memory` powers both surfaces — the embedder (on-device SSM) and the L2 backend are injected, so there is no browser/Node fork. On-device embeddings make L1 free; the gateway L2 turns one tenant's cache hits into platform-wide savings.

### Hybrid retrieval & answer evaluation

Builderforce.ai implements the full **seven-layer agent stack** — and the two layers most stacks leave conventional-thin (RAG retrieval and evaluation) are built out:

- **Hybrid RAG.** Retrieval fuses **dense** (SSM / OpenAI embeddings, cosine) and **sparse** (Okapi **BM25** keyword) signals with **Reciprocal Rank Fusion**, then reranks with **MMR** for relevance *and* diversity — over documents chunked with a recursive splitter + overlap. Dense search alone misses exact tokens (identifiers, error codes, rare names); the hybrid path catches them. It degrades gracefully (no embedding → BM25-only; no overlap → dense-only). Lives zero-dependency in `@seanhogg/builderforce-memory/retrieval` (`chunkText`, `bm25Search`, `reciprocalRankFusion`, `maximalMarginalRelevance`, `hybridRetrieve`, `MemoryStore.recallHybrid`) and powers the LanceDB long-term-memory extension.
- **Semantic evaluation + drift.** Every cloud run is scored for **faithfulness**, **answer relevance**, and **hallucination rate** — inline and zero-cost (lexical), with an **LLM-as-judge** upgrade on demand at `POST /api/eval` (billed through the metered gateway). Scores persist on the run record; a **drift monitor** (mean-shift z-score + Population Stability Index) compares baseline vs recent windows per *(action-type × model)* and raises an alert when quality regresses — daily on cron and on demand at `GET /api/eval/drift`. A wrong answer no longer hides behind a green dashboard.

See the write-up: [The AI Agent Tech Stack, Built](https://builderforce.ai/blog/agent-tech-stack-all-seven-layers).

---

## Performance

Every agent surface replays the same recorded prompts through
[`packages/pipeline-bench`](packages/pipeline-bench/pipeline-bench-baseline.md), which
checks timing budgets and whether the surfaces behave alike. Results of the
[verification run at `c2afeac16`](https://github.com/SeanHogg/Builderforce.ai/actions/runs/50907190638):

| Measure | Result |
|---|---|
| Replay coverage | 34 prompt and surface combinations, 7 surfaces, 5 repeats each |
| Performance budget breaches | 0 |
| VS Code child run p50: directives / dispatch / kernel | 9 / 24 / 54 ms |
| Open findings | 3 path differences, 12 unmet targets |

These are replays of recorded model answers, so they **exclude model and network
time**. Timing also varies with the load on the CI runner. The
[baseline file](packages/pipeline-bench/pipeline-bench-baseline.md#concurrent-workspace-reads)
has the history and the open findings.

The runtimes publish their own numbers:
[BuilderForce Memory](https://github.com/SeanHogg/builderforce-memory#performance),
[BuilderForce Runtime](https://github.com/SeanHogg/builderforce-webcontainers#performance) and
[Inference](https://github.com/SeanHogg/builderforce-inference#performance).

---

## Open source

The runtimes Builderforce.ai is built on are open source under MIT, and built to be forked. Overview: [builderforce.ai/open-source](https://builderforce.ai/open-source).

| Package | What it brings |
|---|---|
| [builderforce-webcontainers](https://github.com/SeanHogg/builderforce-webcontainers) | The in-browser dev runtime behind the IDE and canvas previews: live preview, production build, type-check, Node processes, `npm install` and a shell, with no COOP/COEP and no session caps. npm: `@seanhogg/builderforce-webcontainers`. |
| [builderforce-memory](https://github.com/SeanHogg/builderforce-memory) | Persistent, browser-trainable SSM memory for any agent: WebGPU Mamba engine, runtime, semantic cache and write-through memory, plus an MCP server. npm: `@seanhogg/builderforce-memory`. |
| [builderforce-inference](https://github.com/SeanHogg/builderforce-inference) | Native `bfi` inference, the `bf-context` service, and the BuilderForce Desktop Code-OSS build recipe. The Builderforce VS Code extension provides Workspace MCP and connector setup. npm: `@seanhogg/bfi-node` and `@seanhogg/bfi-web`. |
| [builderforce-spawn](https://github.com/SeanHogg/builderforce-spawn) | Roblox Studio integration. Spawn is moving from a standalone app to a Builderforce project type for Roblox games. |

### npm packages

Each package README is the reference for its API. These are on npm:

| Package | Folder | What it is |
|---|---|---|
| `@seanhogg/builderforce-agents` | [agent-runtime](agent-runtime) | The self-hosted agent runtime: the `builderforce` CLI, gateway, messaging channels and plugin SDK. |
| `@seanhogg/builderforce-studio` | [packages/studio](packages/studio) | Client-side AI video generation in the browser (LCM / SD-Turbo on WebGPU or WebNN). |
| `@seanhogg/builderforce-local-inference` | [packages/local-inference](packages/local-inference) | Local-first inference: the on-device runtime registry, probe and local-then-cloud failover plan, plus the browser model-weight store. |
| `@seanhogg/builderforce-insights` | [packages/insights-sdk](packages/insights-sdk) | Browser and server error capture, session replay and the product-feedback widget. |
| `@seanhogg/builderforce-mcp` | [packages/builderforce-mcp](packages/builderforce-mcp) | MCP contracts, tool policy, SDK transports and the platform relay. |
| `@seanhogg/builderforce-sdk` | [packages/sdk](packages/sdk) | Typed SDK for the LLM gateway: chat completions, tool calling, structured output, embeddings, images, models and usage. |

These are set up for publishing but are not on npm yet:

| Package | Folder | What it is |
|---|---|---|
| `@seanhogg/builderforce-agent-tools` | [packages/builderforce-agent-tools](packages/builderforce-agent-tools) | The agent tool contract, registry and built-in toolset, plus Node-only helpers. Built from [packages/agent-tools](packages/agent-tools). |
| `@seanhogg/builderforce-brain-embedded` | [packages/brain-embedded](packages/brain-embedded) | The Brain's headless core: conversation and run hooks, the action registry, persistence ports, model routing and composer commands. |
| `@seanhogg/builderforce-brain-ui` | [packages/brain-ui](packages/brain-ui) | The Brain's shared React UI: transcript, composer, tickets, project health and diagrams. |
| `@seanhogg/builderforce-embedded` | [packages/builderforce-embedded](packages/builderforce-embedded) | Embed BuilderForce surfaces (Product Management, Agile, Governance) into any React host with one component. |

---

## Architecture

The Platform, Workspace and Memory MCP servers share the SDK stack in
[`packages/builderforce-mcp`](packages/builderforce-mcp) (npm: `@seanhogg/builderforce-mcp`). The hosted Platform MCP
serves tenant tools, the VS Code extension and headless runtime host Workspace MCP
for local code tools, and BuilderForce Memory serves memory and experience tools.
[Platform MCP setup](docs-site/src/content/docs/gateway/mcp.md) · [MCP audit and compatibility](docs/specs/tasks/platform-duplication-audit.md#1-mcp)

```
┌─────────────────────────── Browser ──────────────────────────────┐
│                                                                   │
│  Next.js (App Router)           BuilderForce WebContainers        │
│  ┌─────────────────────┐        ┌──────────────────────────────┐ │
│  │  Monaco Editor      │◄──────►│  Dev server (esbuild-wasm)   │ │
│  │  xterm.js Terminal  │        │  Node processes · npm · bfsh │ │
│  │  Preview <iframe>   │        │  Service worker on preview.* │ │
│  │  AI Chat Panel      │        │  Virtual FS (synced to R2)   │ │
│  │  Train Panel        │        └──────────────────────────────┘ │
│  │  Agent Publish      │                                          │
│  └──────────┬──────────┘                                          │
│             │ HTTP / WebSocket                                     │
└─────────────┼────────────────────────────────────────────────────┘
              │
┌─────────────▼──────────── Cloudflare Edge ──────────────────────┐
│                                                                   │
│  API (api.builderforce.ai — Hono)    Durable Objects             │
│  ┌────────────────────────────┐      ┌──────────────────────┐   │
│  │ /api/auth  /api/tenants    │      │  AgentHostRelayDO    │   │
│  │ /api/agent-hosts /api/tasks│      │  - host mesh relay   │   │
│  │ /api/brain /api/projects   │      │  - heartbeat proxy   │   │
│  │ /api/runtime/executions    │      └──────────────────────┘   │
│  └────────────────────────────┘      ┌──────────────────────┐   │
│                                       │  CollaborationRoom   │   │
│  (same API Worker)                    │  - Yjs CRDT sync     │   │
│  ┌────────────────────────────┐      │  - cursor presence   │   │
│  │ /api/ide (IDE files)       │      │  - terminal relay    │   │
│  │ /api/datasets /api/training│      └──────────────────────┘   │
│  │ /api/agents (Registry)     │                                   │
│  │ /api/ai/chat (streaming)   │      R2 Buckets                  │
│  └────────────────────────────┘      ┌──────────────────────┐   │
│                                       │ project files        │   │
│  Neon Postgres                        │ datasets (.jsonl)    │   │
│  ┌────────────────────────────┐      │ LoRA artifacts       │   │
│  │ users · tenants · projects │      │ agent packages       │   │
│  │ agent_hosts · tasks        │      └──────────────────────┘   │
│  │ agents · training_jobs     │                                   │
│  │ agent_inference_logs       │                                   │
│  │ contributors · dev_teams   │                                   │
│  │ activity_events · metrics  │                                   │
│  │ integrations · telemetry   │                                   │
│  └────────────────────────────┘                                   │
└───────────────────────────────────────────────────────────────────┘
```

**One API Worker:** `api` (api.builderforce.ai) serves auth, tenants, agent hosts, tasks, brain, marketplace,
dev analytics, IDE projects and files, datasets, training and collaboration, behind JWT + tenant isolation.
The old standalone `worker` package is retired; `worker.builderforce.ai` answers as the API.

---

## Quick Start

### Local development

```bash
git clone https://github.com/SeanHogg/Builderforce.ai
cd Builderforce.ai

# Install deps
pnpm install          # once, at the root: the repo is one pnpm workspace (pnpm-workspace.yaml)

# Configure
echo "NEXT_PUBLIC_AUTH_API_URL=http://localhost:8787" > frontend/.env.local
echo "NEON_DATABASE_URL=postgresql://..." > api/.dev.vars

# Run migrations
pnpm --dir api run db:migrate

# Start (in separate terminals)
pnpm --dir api run dev            # :8787
pnpm --dir frontend run dev       # :3000
```

Open [http://localhost:3000](http://localhost:3000). WebGPU training requires Chrome 113+.

### Run in BuilderForce Runtime

Builderforce runs inside its own BuilderForce Runtime, with nothing hosted: no Neon, no Cloudflare, no Docker.
`.builderforce/builderforce.json` is the manifest that declares it.

**What runs**

| Service | What it is |
|---|---|
| `db` | A local Postgres (PGlite, with the `vector` extension), kept in the browser's IndexedDB between launches. |
| `setup` (not a service) | Runs once, before every service, unscoped at the repo root (services cannot write the root `node_modules`, `package.json` or lockfile). First one `pnpm install --frozen-lockfile --ignore-scripts`, with one `--filter "{./<dir>}..."` each for `frontend`, `api`, `documents`, `packages/agent-tools`, `packages/code`, `packages/agent-run`, `packages/builderforce-mcp` and `packages/documents`: each project with its workspace dependencies, installed from its block of the root `pnpm-lock.yaml` into its own `node_modules`. `--frozen-lockfile` fails the launch, naming the dependency, when a `package.json` and the lockfile disagree. Then `pnpm --dir api run gen:container`, which generates the container bundles that api's skipped `prepare` would have generated. |
| `documents` | The documents Worker (`wrangler dev` in `documents/`), on the BuilderForce Runtime `workers` runtime. Port 8788. |
| `migrate` | `pnpm run db:setup` in `api/`: bootstraps an empty `db`, then applies every migration in `api/migrations`. It exits when done. |
| `api` | The Hono API, as a Cloudflare Worker on the BuilderForce Runtime `workers` runtime (no workerd), reaching `db` through the runtime's Neon-compatible SQL-over-HTTP gateway. Starts after `migrate` and `documents`. Port 8787. |
| `web` | The Next.js frontend (`pnpm run dev:webcontainer`, webpack, port 3000). It calls the API on its own origin at `/gateway`. `next.config.js` reads the `workspace:` projects the frontend links (`../packages/<x>`), which a scoped service can read, and `../scripts/lib`, which the manifest grants with `reads`. |

KV, R2 and Durable Objects (rooms, relays, the BuilderForce model coordinator) run locally. The Durable Objects that are Cloudflare
Containers (the agent, QA and stage sandboxes, and media rendering) answer `503` here, so those features are off.

**How to start it**

1. Open the repo in VS Code with the BuilderForce extension, version 2026.11.245 or later.
2. In the composer, run `/launch local`. 
3. Wait for `setup → documents, migrate → api → web` to turn ready. The first launch installs the filtered projects and
   applies all migrations, so it takes a while; later launches reuse the data.
4. The preview opens at `/`; the API answers at `/gateway/health`.

`/launch stop` stops it. `/launch local` is the only command: the manifest names every service, so there is nothing else to start.

**Optional keys.** Add `api/.dev.vars` (uncommitted) with `OPENROUTER_API_KEY`, `STRIPE_*` or `RESEND_API_KEY` to turn those features on;
without them they stay off. `JWT_SECRET` is generated for each launch, so a restart signs everyone out.

**Not yet verified end to end.** The runtime pieces (the `workers` runtime, the Neon gateway, `extensions`, env references)
have unit tests in `builderforce-webcontainers`, and the manifest and frontend base-URL change are tested here. VS Code
extension 2026.11.245, which ships `/launch local`, is published and installs, but a full `/launch local` run (migrate
exit 0, `/gateway/health`, sign-up, creating a project, a room WebSocket) has not been recorded yet; record its result
here when it has.

### Deploy to Cloudflare

```bash
cd api && npm run secrets:from-env && npm run deploy
# Frontend: the deploy-frontend job in .github/workflows/release.yml
# (OpenNext build, then `pnpm run cf-deploy` in frontend/)
```

**Required secrets:** `CF_API_TOKEN`, `CF_ACCOUNT_ID`, `NEON_DATABASE_URL`, `JWT_SECRET`, `OPENROUTER_API_KEY`. (SDK publishing uses npm Trusted Publishing OIDC — no `NPM_TOKEN` secret needed; see below.)

**Releases:** [release.yml](.github/workflows/release.yml) runs four independent jobs in parallel: npm packaging, API deployment, frontend deployment, and help-site deployment. The `package-npm` job builds, tests, and publishes each public package only when its `package.json` version is absent from npm, making re-runs idempotent. Auth uses npm Trusted Publishing OIDC (with `NPM_TOKEN` as an optional bootstrap fallback). Configure each package's trusted publisher for Organization `SeanHogg`, Repository `Builderforce.ai`, and Workflow `release.yml`.

**Optional OAuth secrets** (add only the providers you want):
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`

---

## Browser Requirements

| Feature | Required |
|---|---|
| In-browser IDE runtime ([BuilderForce Runtime](https://github.com/SeanHogg/builderforce-webcontainers)) | Any modern browser with service workers, in a secure context (https or localhost). No COOP/COEP headers. |
| WebGPU LoRA training | Chrome 113+ |
| Collaborative editing | Any modern browser |
| CPU fallback training | Any browser (via `forceFallbackAdapter`) |

The IDE runtime works in current Chrome, Edge, Firefox and Safari. Only the WebGPU features (training, on-device inference) carry their own browser requirements, listed above.

---

## Design System

The UI follows the **BuilderForce deep space** aesthetic — consistent across Builderforce.ai and the BuilderForce Agents runtime:

| Token | Dark | Light |
|---|---|---|
| `--bg-deep` | `#050810` | `#fcfeff` |
| `--bg-surface` | `#0a0f1a` | `#ffffff` |
| `--coral-bright` | `#4d9eff` | `#3b82f6` |
| `--cyan-bright` | `#00e5cc` | `#008f87` |
| `--font-display` | Clash Display | Clash Display |
| `--font-body` | Satoshi | Satoshi |

Theme persists to `localStorage('bf-theme')` with an anti-FOUC inline script applied before first paint.

---

## Roadmap & Gap Register

Use the [roadmap](./ROADMAP.md) for engineering priorities and acceptance by program. Individual defects live in the [gap register](ROADMAP.md#consolidated-gap-register). Maintenance, deferred work and retirements share one [disposition list](./docs/roadmap/DISPOSITIONS.md). Completed work and its evidence move to [DONE.md](./DONE.md).

---

## Cloud Agent Types

Agents run on one of two **planes**: **Cloud**, or **On-Prem (Hosted)** on your own machine.

> **Cloud vs. On-Prem is a hard boundary.** A cloud agent is **never** dispatched to a client machine. An On-Prem agent runs on an *agentHost* (one machine can run many), and only when a host is **explicitly pinned** to the task.

Every cloud run, on every plan, uses the same engine on the same durable runner (`CloudRunnerDO`). What varies is where the run gets its **sandbox**: a real shell and a working copy of the repository.

| Agent's surface | Sandbox | When it applies |
|---|---|---|
| `durable` (default) | A Cloudflare Container | A container is bound and the ticket's repository can be cloned |
| `github_actions` | The repository's own GitHub Actions runner | The agent opts in, the repository has the agent workflow, and the credential can start it |

- **Without a sandbox** the run still works: it edits through the git API, has no shell, and its timeline says why.
- **If `github_actions` is chosen but unavailable**, the run uses the default surface.
- **If the durable runner is not bound**, dispatch fails at once with `unavailable`. There is no fallback executor.
- **`container` is a legacy value.** Older agents may still store it, and it resolves to `durable`.
- **The plan sets what a run is charged**, through the monthly cloud-run allowance. It never changes where a run executes or what it can do.

The routing rules are in [cloudSurfaceRouting.ts](api/src/application/runtime/cloudSurfaceRouting.ts): `resolveCloudSurface` reads the agent's `runtime_surface`, `chooseCloudExecutor` picks the executor, and `cloudAgentTypeLabel` names it on the timeline.

---

## LLM Surfaces

Builderforce exposes **three distinct LLM systems** — they are easy to conflate, and each has its own code path. Scope work against the right one:

| # | Surface | What it is | Status | Entry point |
|---|---------|------------|--------|-------------|
| **A** | **LLM Gateway** | Multi-vendor hosted chat proxy (failover, cooldowns, per-tenant budgets). Powers IDE Brain chat and studio prompt-expansion. | ✅ Shipped | [api/src/application/llm/](api/src/application/llm/), [DONE.md](DONE.md) (gateway PRD shipped; long tail in [ROADMAP.md](ROADMAP.md)) |
| **B** | **Custom LLM Support** | Serve a user's published agent to API and CLI clients (`POST /api/ide/agents/:id/chat`, or `POST /api/ai/chat` with `model: "builderforce/workforce-<id>"`). | 🟢 Live (base model + persona, recalled knowledge and Mamba memory); LoRA adapter serving open | [api/src/presentation/routes/ideRoutes.ts](api/src/presentation/routes/ideRoutes.ts), "## Custom LLM Support" below |
| **C** | **In-IDE `finetune` modality** | Build + train a custom model in the browser (dataset → WebGPU LoRA/Mamba → publish), then chat with it. | 🟢 Cloud path live; Local/Hybrid pending | [frontend/src/lib/modality.ts](frontend/src/lib/modality.ts), [WorkspaceCenter.tsx](frontend/src/components/builder/WorkspaceCenter.tsx) |

Cloud inference for the in-IDE modality (C) routes through the Gateway (A). On-device **Local** and **Hybrid** inference for (C) are gated until the Mamba WGSL kernel and R2 weights land — see the Consolidated Gap Register.

---

## Custom LLM Support

Published agents are served through the platform's own endpoints. Inference currently runs on the tenant's gateway model, using the agent's persona, recalled knowledge and Mamba memory in the system prompt. Applying the trained LoRA adapter at inference time is the main remaining gap.

### Current State

| Capability | Status | Where |
|---|---|---|
| In-browser LoRA training (WebGPU) | ✅ | `frontend/src/lib/training/` |
| Adapter storage in R2 | ✅ | `ide_agents.r2_artifact_key` |
| Agent chat endpoint (SSE by default, `stream:false` for JSON) | ✅ | `POST /api/ide/agents/:id/chat` |
| Workforce model routing on `/api/ai/chat` and the `/v1` gateway | ✅ | [ideAiRoutes.ts](api/src/presentation/routes/ideAiRoutes.ts), [gatewayChatSupport.ts](api/src/application/llm/gatewayChatSupport.ts) |
| Mamba state column and GET/PUT sync (writes limited to the owning tenant) | ✅ | `/api/ide/agents/:id/mamba-state` |
| Agent package v2.0 when Mamba state exists | ✅ | `GET /api/ide/agents/:id/package` |
| Per-request inference logs | ✅ telemetry; not billed | `agent_inference_logs` |
| API-key auth for CLI clients | 🟡 `bfk_*` device-flow keys; no separate CLI key table | — |
| Rate limiting per API key | 🟡 per tenant always; per key only when the key sets `rpm` | `rateLimitMiddleware.ts`, `application/llm/gatewayBearerPreAuth.ts` |
| LoRA adapter loaded at inference | ❌ the endpoint ignores `r2_artifact_key` and `base_model` | — |
| Adapter version history | ❌ one `r2_artifact_key` per agent | — |

### Endpoints

All routes are in [ideRoutes.ts](api/src/presentation/routes/ideRoutes.ts) (mounted under `/api/ide`) or [ideAiRoutes.ts](api/src/presentation/routes/ideAiRoutes.ts), and use the standard tenant auth.

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/ide/agents/:id/chat` | Chat with a published agent (SSE by default, JSON with `stream:false`); writes `agent_inference_logs` |
| `GET` | `/api/ide/agents/:id/mamba-state` | Fetch the stored Mamba state snapshot |
| `PUT` | `/api/ide/agents/:id/mamba-state` | Push an updated Mamba state (owning tenant only) |
| `GET` | `/api/ide/agents/:id/package` | Download the agent package (v2.0 when Mamba state exists) |
| `POST` | `/api/ai/chat` | `model: "builderforce/workforce-<id>"` (legacy `coderclawllm/` accepted) forwards to `/api/ide/agents/:id/chat` |

### Open design: LoRA adapter serving

This is the proposed design for the remaining ❌ rows; it is not built.

The Hono Worker selects the inference backend using this priority:

```
1. r2_artifact_key IS NOT NULL AND inference service available
   → Custom inference service (LoRA adapter applied)

2. base_model matches a Cloudflare Workers AI model id
   → Cloudflare Workers AI (base model only)

3. base_model matches an OpenRouter model id
   → OpenRouter (base model only)

4. Fallback
   → Return 503 with { error: "Inference unavailable for this agent" }
```

When the LoRA inference service is unavailable, the system degrades gracefully. The CLI surfaces the `X-Inference-Mode` header (`lora | hybrid | base | fallback-base | unavailable`) in the session banner.

**Inference service call path:**

```
builderforce CLI
    │
    ▼  POST /api/ide/agents/:id/chat  (Hono Worker)
Cloudflare Worker (api.builderforce.ai)
    │  pre-sign R2 URL for adapter.bin (1hr TTL)
    ▼  POST https://inference.builderforce.ai/v1/lora-chat
Inference Service (GPU Worker / Durable Object)
    │  LRU-cached adapter loading, base model, LoRA application
    ▼  SSE chunks forwarded back through the Hono Worker
builderforce CLI
```

**Recommended tech stack:** Rust/Axum or Python/FastAPI; `candle` or `transformers+PEFT`; SSE streaming; LRU cache for adapter bytes and loaded models.

### End-to-End Flow: CLI Inference via Custom LLM

```
1. [CLI] Load project context → modelRef = "builderforce/workforce-<agentId>"
2. [CLI] Advance Mamba state → memoryContext
3. [CLI] POST https://api.builderforce.ai/api/ai/chat { model, messages, stream: true }
4. [Worker] Detect workforce prefix → forward to /api/ide/agents/<agentId>/chat
5. [Worker] Standard tenant auth → rate limit
6. [Worker] Load agent → generate pre-signed R2 URL (planned, adapter serving)
7. [Worker] POST https://inference.builderforce.ai/v1/lora-chat (planned, adapter serving)
8. [Inference] Load/cache adapter → apply LoRA → stream tokens (planned, adapter serving)
9. [CLI] Render tokens in TUI
10. [CLI] Persist updated Mamba state → PUT /api/ide/agents/<agentId>/mamba-state
```

---

## Contributing

Please see **[CONTRIBUTING.md](./CONTRIBUTING.md)** for the full contribution guidelines, including the branch naming convention, PR template, code quality gates, and the pull request lifecycle.

---

## License

MIT © 2026 Sean Hogg. You may use, change and sell this code.

- **If you use the code, attribution is required.** Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).
- **If you read it and build on its ideas, please credit it** with a link to this project.

[NOTICE.md](./NOTICE.md) has the wording to paste, and says where work by others is credited.

The vendored `bfi` engine (`packages/bfi-web`, `packages/bfi-node`) is partly ported from ggml, llama.cpp and ik_llama.cpp: any copy of it must also keep the notices of that build, in [packages/bfi-web](./packages/bfi-web/THIRD_PARTY_NOTICES) or [packages/bfi-node](./packages/bfi-node/) (`THIRD_PARTY_NOTICES*`).

`agent-runtime/`, `apps/`, `docs-site/` and some files in `packages/` are partly ported from OpenClaw, and the agent runtime's canvas bundle contains A2UI, Lit and markdown-it: any copy of them must also keep the notices in [THIRD_PARTY_NOTICES](./THIRD_PARTY_NOTICES), which lists those in `packages/`.

The session replay recorder and player that `packages/insights-sdk` builds contain rrweb and other third-party code: any copy of them must also keep the notices in [THIRD_PARTY_NOTICES](./packages/insights-sdk/THIRD_PARTY_NOTICES).
