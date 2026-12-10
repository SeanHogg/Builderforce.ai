# Autonomous workforce — Phase 0 assessment (2026-12-07)

Phase 0 of the "Autonomous Agent Runtime, Intelligence Engine and Growth Workforce" brief: what exists, what is missing, and the smallest path to the Phase 1 POC (an agent manifest that `/launch` runs and the Agent World shows). Every "implemented" row cites code that was read; nothing here is claimed from a roadmap line alone. Program IDs are the existing ones in [03-AGENT-VIRTUALIZATION.md](./03-AGENT-VIRTUALIZATION.md) (AVR), [04-SECURITY-SHIELD.md](./04-SECURITY-SHIELD.md) (SEC) and [08-EVERMIND-KNOWLEDGE.md](./08-EVERMIND-KNOWLEDGE.md) (MEM); this brief adds no parallel program.

Repositories read: `Builderforce.ai` at `HEAD` of 2026-12-07 (152 uncommitted files, none in the areas below), `builderforce-webcontainers` 2026.11.51 (3 uncommitted launcher files), `builderforce-memory` 2026.10.99.

## 1. Headline

This section records the Phase 0 baseline. The implementation and verification update is in [Phase 1 status](#6-phase-1-status-2026-12-07). Reported issues, fixes and the completion percentage are in [§7](#7-reported-issues-and-completion-status-2026-12-08). The 2026-12-09 operating model re-scopes several rows: see [§9](#9-2026-12-09-operating-model).

The runtime pieces for declared agents exist and are tested **as libraries**. Nothing connects them:

1. **Contract — implemented.** The manifest declares agents by role (never by model id), within `capabilities.agents` ceilings, refused rather than clamped. Owner: `builderforce-webcontainers` `packages/core/src/manifest/agents.ts`, `capabilities/agents.ts`, `manifest/agentsPolicy.ts`.
2. **Executor — implemented, never called.** `packages/agent-env/src/createEnvAgentHost.ts` is the host `AgentHostPort`. It runs each declared agent through `openRun` (`packages/agent-run`), which enforces the USD and step caps (`policy/budget/usd.ts`, `runAgent.ts:127,167`) and approval gates (`policy/tools/gates.ts`), and it redacts all state and events. **No package imports `@builderforce/agent-env`.** It also passes `approvalGates: []`, so environment agents currently have no gates.
3. **Environment tools — implemented, never wired.** `createEnvironmentToolPort` (allowlisted, idempotency-keyed `env.*` tools that report to the Shield), `createRuntimeAgents`, `createChildRuntimes` (policy narrowing, Web-Locks lease), `createEnvironmentRecovery` (checkpoint/restore, no repeated side effects) and `createJobScheduler` (cron agent triggers) live in `builderforce-webcontainers/packages/browser/src/{agents,recovery,app}/`. None is called by `startApplicationRuntime` or the launcher. The webcontainers ROADMAP entry 2026.11.24 ("shipped") covers these libraries only.
4. **Agent World UI — implemented, always idle.** `frontend/src/lib/canvas/manifestAgents.ts` → `roomStations.ts:139` → `room-stations/agentStation.tsx` renders one station per manifest agent. Its state comes from `useRunSnapshot(agentRunKey(sessionId, agentId))`, read through `agentRunState.ts` as idle/thinking/executing/waiting/failed/recovering. **No code starts a run under `agentRunKey`**, so every station stays idle.
5. **`/launch` — implemented, agent-blind.** `clients/vscode/src/composerCommands/launch.ts` → `admitLaunchManifest.ts` → `createLocalLauncher` (webcontainers `launcher/server`). Agents are validated through `parseManifest`, but neither the extension nor the launcher page (`launcher/page/launchPlan.ts`) runs them or shows them.

So Phase 1 is mostly **wiring**, not new runtime. The Intelligence Engine, the Growth Workforce and durable cloud execution are the genuinely new work.

## 2. Test baseline

Runs on 2026-12-07: Windows 11, Intel Core Ultra 7 165H, 31.4 GB RAM, Node 26.13.1, pnpm 9.1.0. Wall seconds. Peak memory was not measured.

| Suite | Command | Time | Passed | Failed | Skipped |
|---|---|---|---|---|---|
| webcontainers core (144 files) | `packages/core: pnpm exec vitest run` | 45.8 | 1468 | 0 | 2 |
| webcontainers core typecheck | `packages/core: pnpm run typecheck` | 4.3 | clean | | |
| webcontainers browser (198 files), stale core `dist` | `packages/browser: pnpm exec vitest run` | 88.7 | 1652 | 130 | 14 |
| webcontainers browser typecheck | `packages/browser: pnpm run typecheck` | 13.1 | errors in `tests/` only | | |
| vscode (composerCommands filter, 31 files) | `clients/vscode: pnpm exec vitest run composerCommands` | 34.0 | 379 | 0 | 0 |
| app-detect (17 files) | `packages/app-detect: pnpm exec vitest run` | 7.9 | 199 | 0 | 0 |
| frontend canvas + runTarget (131 files) | `frontend: node --max-old-space-size=8192 ./node_modules/vitest/vitest.mjs run src/lib/canvas src/lib/runTarget` | 33.3 | 1707 | 0 | 0 |

The 130 browser failures are almost all "`X` is not a function" on symbols core's source exports (for example `graph.buildDependenciesOf`, `isBundlerCrash`, `carriesContent`). `packages/core/dist` dates from 2026-11-24, so the browser tests were running against a stale build. §2.1 shows the rebuild-and-rerun: every failure disappears. Performance baselines (boot, inference) are not re-measured here; the existing ones are in [BASELINES.md](./BASELINES.md) and `evidence/ai-01-webgpu-2026-11-30.json`.

### 2.1 Browser rerun after rebuilding core

`packages/core: pnpm run build` (exit 0, ~5 s; `dist/` is gitignored), then the same browser commands:

| Suite | Time | Files passed / skipped / failed | Tests passed / skipped / failed |
|---|---|---|---|
| webcontainers browser | 86 | 191 / 7 / 0 | 1782 / 14 / 0 |
| webcontainers browser typecheck | 6 | clean | |

**Baseline: every suite above is green.** The 130 failures were the stale build, not regressions, and the uncommitted launcher files pass as they are. Before running browser tests, rebuild core after pulling.

## 3. Capability matrix

Status codes:
- **I**: implemented and wired.
- **L**: implemented as a library but not wired into any product path.
- **P**: partial.
- **M**: missing.
- **R**: needs refactoring.
- **A**: needs an architectural decision.

| # | Brief requirement | Status | Evidence | Gap |
|---|---|---|---|---|
| 1 | Manifest: agents, roles, instructions, tools, skills, memory namespace, triggers, budgets | I | core `manifest/types.ts` `AgentDeclaration`, `manifest/agents.ts` `validateAgents`, `schema.ts` agent entry (`additionalProperties:false`) | — |
| 2 | Manifest: ceilings, inherited narrowing, nesting depth | I | `capabilities/agents.ts` `AGENTS_POLICY_SCHEMA`, `capabilities/childPolicy.ts` `narrowChildPolicy` | — |
| 3 | Manifest: objectives, departments, hierarchy, sources, intelligence packs, autonomy, approvals, event subscriptions, visualization | M / A | Root and agent entry are closed schemas. `capabilities` is open but registry-validated, and every caller (`admitLaunchManifest.ts:15`, `manifestGate.ts:13`, `browserRunTarget.ts:75`, launcher `launchPlan.ts:96`) uses the built-in registry, where an unknown capability is an error | New capability definitions in core. See §4 D2 |
| 4 | Model selection and routing | I (by design) | Roles never name a model (`agent-model-id` issue). `resources.<id>.type: ai` `models` allowlist. Routing in `agent-runtime/src/agents/model-routing.ts`, `api/src/application/llm/pickCloudModel.ts`, `packages/difficulty-router` | Keep it role-based: the brief's per-agent model choice maps to role → router plus the `ai` allowlist. Bonsai and Mellum providers are absent |
| 5 | Local inference (WebGPU/WASM/CPU) | P | `builderforce-memory/packages/memory-engine/src/device/{webgpu,wasm,webnn}.ts`; `agent-runtime/src/agents/transformers-stream.ts` | Not reachable from the env agent host's `ModelTransport` |
| 6 | Agent executor (loop, steer, cancel, events) | L | `packages/agent-env/src/createEnvAgentHost.ts` over `agent-run` `openRun` | No consumer (Phase 1 core) |
| 7 | Runtime budget enforcement | L | `agent-run` `policy/budget/usd.ts`, step cap `runAgent.ts:167`. The token budget feeds compaction only (`policy/compaction/index.ts:152`) | Tokens are not a hard cap. A department-level shared budget is missing |
| 8 | Approvals / supervised autonomy | L / P | `agent-run` `policy/tools/gates.ts`; exec approvals in `agent-runtime/src/infra/exec-approvals.ts`; `api/src/application/approval/` | `createEnvAgentHost` sets `approvalGates: []`. No autonomy-mode mapping |
| 9 | Environment tools (`env.*`) | L | webcontainers `browser/src/agents/environmentToolPort.ts` | Not bound to a running application |
| 10 | Agent lifecycle tools (`runtime.agents.*`) | L | webcontainers `browser/src/agents/runtimeAgents.ts`; API `api/src/application/llm/runtimeAgentsToolCatalog.ts` (answers `runtime-unavailable` with no port) | No port supplied |
| 11 | Child / nested runtimes | L | webcontainers `browser/src/agents/childRuntimes.ts` (`boot` injected, no implementation) | No boot means no factory (AVR-11 blocked) |
| 12 | Agent Factory (objective → agents) | M | AVR-10 `status: blocked` on AVR-04 + SEC-08. `api/src/application/agent/provisionBuiltinAgents.ts` is the tenant roster, not a factory | Phase 5 |
| 13 | Checkpoint / restore, no repeated side effects | L | webcontainers `browser/src/recovery/environmentRecovery.ts`, `agentsCapability.ts` `parseAgentsCheckpoint`; `agent-env/src/resume.ts`, `idempotentTools.ts` | `capabilityParticipants` gets no factories. The `capabilities.state` policy is validated but not read. *Update, same day: `durability`, `source` and `tempFiles` are now read by core, the IDE launcher and the browser run target; `transcripts` and `checkpoints` are still only validated* |
| 14 | Scheduling (cron triggers) | L | webcontainers `browser/src/app/jobScheduler.ts` (`collectTriggers`, `agentTriggerFire`) | Not started by `startApplicationRuntime` |
| 15 | Event-driven triggers | P | `{service, event}` triggers validated (`manifest/agents.ts` `validateTriggers`) but ignored by `collectTriggers` | No event bus. Agent-to-agent and domain events (`opportunity.detected` …) are missing |
| 16 | Run telemetry | I / P | `agent-run` `RunEvent` (`runEvents.ts`), Brain trace; OpenTelemetry in `agent-runtime/extensions/diagnostics-otel` | Not collected per environment. No workforce aggregate |
| 17 | Agent World 3D | P | `frontend/src/components/creation-canvas/CanvasRoomSurface.tsx`, `world3d/*`, `room-stations/agentStation.tsx`, standup in `components/ceremony/*` | Runs are never started (§1.4). No auto-switch to the room when the manifest declares agents. No comms, tools or cost overlays (AVR-17 planned) |
| 18 | Agent inspector | P | `agentStation.tsx` `AgentPanel` (declaration rows), `room/RoomPieceInspector.tsx` | Tasks, logs, cost, tools and approvals are missing |
| 19 | 2D dashboard on the same state | P | `CanvasInsightsSurface.tsx`, `CanvasRunActivity.tsx` | No workforce view |
| 20 | `/launch` agent detection + preview choice | M | `launch.ts`, `admitLaunchManifest.ts`; launcher `previewTarget.ts`, `launchPlan.ts` | The launcher has no agent notion and the page has no agent endpoint |
| 21 | Security Shield in agent paths | P | webcontainers `browser/src/security/shieldRules.ts` (`agent.tool-allowlist`, `agent.workspace-path`, `agent.own-services`), preview CSP + egress (`previewEgress.ts`), `secret-redaction` in `createEnvAgentHost` | Prompt-injection handling is a regex in `agent-runtime/extensions/memory-lancedb`. DLP is absent. No external-action audit trail beyond the Shield ring buffer (`shieldTelemetry.ts`, 500 events) |
| 22 | MCP tools | I | `agent-runtime/src/acp/mcp-config.ts`, `gateway/mcp-server-http.ts`, `packages/builderforce-mcp` | Not in the env agent's tool catalog (manifest tools are `env.*` keys only) |
| 23 | Memory: working, knowledge, vectors, RAG, packs | I / P | `builderforce-memory` `./working`, `./knowledge` (review pipeline), `./knowledge/pack` (BFKP v1), `./vectorstore`, `./rag`, `./ingest` | No explicit episodic/organizational scopes. Retention fields are unconfirmed. The manifest `memory` namespace is not bound to a store |
| 24 | Intelligence sources | P | `api/src/application/aiBrief/briefSources.ts` (`rss`, `arxiv`, `hf-daily-papers`, `github-search`, `openrouter-models`), `assessByRules.ts` | No source SDK contract, Hacker News, cursors, per-source usage/retention policy or subscriptions |
| 25 | Processing pipeline (dedupe, classify, correlate) | P | aiBrief rule assessment; memory knowledge review dedups extracts by key (memory 2026.10.98) | No cross-source correlation or opportunity model |
| 26 | Industry Intelligence Packs | M | — | New. Should ride on BFKP knowledge packs |
| 27 | Growth Workforce starter kit | P | `packages/ide-templates/src/kits/parts/agents.ts` (coordinator/developer/tester) | Add a `growth-workforce` part on the same `KitPart` contract (AVR-16) |
| 28 | Durable cloud execution | P | `api/wrangler.toml`: Durable Objects incl. `AGENT_HOST_RELAY`, `AGENT_CONTAINER`, `MANAGED_AGENT_HOST_CONTAINER`, `CLOUD_RUNNER`; Neon; R2; `scheduled()` sweeps | No Queues, Workflows or cron triggers block. No cloud host for manifest agents |
| 29 | Multi-tenant scale (1,000+ logical runtimes) | M | — | Unmeasured. Needs the cloud host first |

## 4. Decisions Phase 1 needs

**D1 — Where the Phase 1 POC runs.** The brief joins two surfaces that are separate today:
- `/launch` is a **VS Code** command that opens the webcontainers **launcher page**: plain DOM, no React or three.js, and a different repository.
- The **Agent World** room lives in the **web Canvas/Studio** (`frontend`), which already has the role-routed AI gateway (`webHostRelay.ts`), the run snapshot store and the stations.

Options:

1. **Canvas first (recommended).** Start manifest agents in Studio through `createEnvAgentHost`, keyed by `agentRunKey`, so the existing stations light up. Switch the App surface to the room when the manifest declares agents, keeping the app preview one tab away. Then extend `/launch` to open the same Studio Agent World.
2. **Launcher first.** Build an agents panel in the webcontainers launcher page and run agents through its `/__bf/ai` relay. This duplicates the room UI in a second stack, and the launcher cannot import `agent-env` (wrong dependency direction).

**D2 — Where the new manifest sections live.** Every new key needs a webcontainers core change, because the launcher validates with the built-in registry. Recommended: add the vocabulary as **built-in capability definitions** (validation only, like `agents`), so the existing extension point carries it and every caller picks it up from one owner:
- `capabilities.workforce`: objectives, departments, hierarchy, autonomy mode, approvals, visualization.
- `capabilities.intelligence`: sources, packs, schedules, usage policy.

Agent entries stay closed. Department membership and reporting lines sit in `capabilities.workforce`, keyed by agent id. Event triggers are the one agent-entry change: an `{ event }` trigger beside `{ service, event }`. The alternative is a Builderforce-side registry passed to all six callers plus a new launcher option, which spreads one contract over two repositories.

**D3 — Autonomy default.** Map advisory/supervised/autonomous to `RunPolicy.approvalGates`: advisory blocks every mutating or external tool, supervised requires approval, and autonomous applies the allowlist only. The POC defaults to **supervised**, and external actions (publish, CRM, outreach) are simulated tools that write an audit row and never leave the environment.

## 5. Phase 1 plan (once D1 and D2 are settled)

1. Webcontainers core: `workforce` + `intelligence` capability definitions, the `{ event }` trigger, schema and tests, and a release. Bump `Builderforce.ai`.
2. `frontend`: a single application service that builds `createEnvAgentHost` for the session app's manifest agents. It supplies the model transport (gateway, role-routed), the `env.*` port bound to the running app, a run store and a human channel. It publishes runs under `agentRunKey`. Unit tests use a scripted `ModelTransport`.
3. Room auto-switch for agent manifests. Mixed apps keep the preview reachable. All copy goes through i18n in every locale, with a registry key test.
4. Inspector: tasks, recent events, tools, budget used and approvals, read from the same run snapshot. A 2D list view of the same snapshot.
5. `growth-workforce` kit part: executive, research, content, sales and knowledge agents with briefs, supervised gates, simulated external tools, and a fixture source set that is labelled as fixtures.
6. `/launch` on an agent manifest offers "Open Agent World" (Studio) beside the app preview. Standard manifests keep today's behaviour (regression: the existing `launch.test.ts` and `admitLaunchManifest.test.ts`).

Later phases map onto the existing programs:
- Source SDK, packs and pipeline: MEM / AVR-13.
- Factory and nesting: AVR-10 and AVR-11.
- Durable cloud host: AVR-01 and AVR-09.
- Shield hardening: SEC-08.
- Visualization: AVR-17.

## 6. Phase 1 status (2026-12-07)

**D1 as decided.** `/launch` first, validated locally through the test harness, then Studio/Canvas. The Agent World is one reusable component, and `/launch` is also an MCP tool for cloud agents. This reverses the §4 recommendation: the launcher reaches `agent-env` through a page plugin the host bundles, so the dependency-direction concern does not apply. D2 and D3 were taken as recommended.

**One workforce, one world, three hosts.**
- **Packages:**
  - `packages/agent-workforce`: the workforce over agent-env's one kernel (`createEnvAgentHost`). It covers autonomy gates, the event bus, knowledge, fixture-labelled sources, simulated and audited actions, the daily spend cap and checkpoint recovery.
  - Its `/browser` entry is the host glue every page shares: the relay model transport, the IndexedDB checkpoint store per the state policy, and the start sequence.
  - `packages/agent-world`: the framework-free Agent World. It is a reducer plus an isometric office, dashboard, approvals, feed and inspector, with injected labels.
- **VS Code `/launch`:** the `agents` launcher page plugin, which needs webcontainers 2026.11.53 (launcher page plugins).
- **Studio and Canvas:**
  - The browser run exposes `RunSession.workforceHost` (the app's own relay, files, `env.*` port and state policy).
  - `lib/workforce` holds one workforce per project, bound to its run.
  - The preview panel's Agents view (`components/workforce`) appears in the Canvas app panel, the project app panel and the execution drawer.
- **Cloud agents:** `runtime.workforce_launch|status|assign|stop` sit in the shared runtime-tool contract and the cloud-agent allowlist.
  - They are answered in the tab that holds the browser run.
  - The server answers `browser_run_not_attached`.
  - There is no approve tool: approvals are a person's, in the Agent World.

**Evidence.**
- **The harness:** `qa-e2e/tests/webcontainer-workforce.spec.ts` drives the real launcher and plugin with a scripted model relay. It checks five agents, two gated and simulated actions, the four woken agents finishing, the fixture notice, and reload recovery with no new model calls. It passes.
- **Unit tests:**
  - agent-workforce 23, agent-world 13, agent-env 22
  - creation-canvas-contract 72
  - frontend focused 390, including the workforce tools and the per-locale Agent World label test
  - API focused 139
  - VS Code launcherAgents and source packages 11
- **Type checks:** clean for the frontend, the three packages, and VS Code against the 2026.11.53 build.
- **Release and pins verified:** WebContainers and Core `2026.11.53` are published. The frontend and VS Code manifests and lockfiles pin them. The launcher harness passed in Chromium using the frontend's installed package, with one test passing in 13.9 seconds and no `BFWC_LAUNCHER_MODULE` override.

### 6.1 Brief coverage after Phase 1

This table supersedes the status column of the §3 matrix for the rows it names. "Done" means built, wired and tested; it does not mean the roadmap entry's acceptance is met.

| Brief area | Matrix row | Now | What exists / what is missing | Roadmap |
|---|---|---|---|---|
| Workforce and intelligence manifest vocabulary | 3 | Done | `capabilities.workforce`, `capabilities.intelligence`, `{ event }` triggers, in WebContainers 2026.11.53 | AVR-04 |
| Agent executor wired to a product | 6 | Done | The workforce runs every agent through `createEnvAgentHost` → `openRun` | — |
| Spend enforcement | 7 | Partial | A daily USD cap per workforce, and per-run caps from what remains. Tokens are still not a hard cap; no department budget | — |
| Autonomy modes and approvals | 8 | Done | Advisory, supervised and autonomous mapped to approval gates; supervised by default; approvals are a person's | — |
| `env.*` bound to a running app | 9 | Done | One port per agent, in the launcher and in the Studio browser run | — |
| Lifecycle tools for cloud agents | 10 | Done (browser) | `runtime.workforce_launch`, `_status`, `_assign` and `_stop`, answered in the tab holding the run. The older `runtime.agents.*` port is still unwired | AVR-06 |
| Nested runtimes, Agent Factory | 11, 12 | Not built | Child boot is unimplemented; the factory is blocked | AVR-10, AVR-11 |
| Checkpoint and recovery | 13 | Done (same origin) | IndexedDB per state policy; no repeated side effects. Recovery on a replacement host is missing | AVR-09 |
| Event-driven agents | 15 | Done (in page) | A workforce bus with a depth limit and duplicate suppression. No durable cross-host inbox | AVR-07 |
| Agent World, inspector, 2D dashboard | 17–19 | Done (2D isometric) | One reusable view in VS Code `/launch`, Studio and Canvas, localized in 5 languages. Since 2026-12-08 each agent's station in the Canvas 3D room launches the workforce, accepts its grants, starts it and answers that agent's approvals. A 3D renderer of the Agent World itself and keyboard-equivalence acceptance are open | AVR-17 |
| `/launch` agent detection | 20 | Done | The launcher page plugin; the world opens first when the manifest asks | — |
| Security Shield in agent paths | 21 | Partial | Blocked calls are reported to the Shield; external actions are simulated and audited. No injection or DLP defence beyond the briefs | SEC-08 |
| Memory namespace bound to a store | 23 | Not built | The workforce keeps its own knowledge records; `builderforce-memory` is not connected | AVR-08 |
| Intelligence sources (Source SDK) | 24 | Partial | A connector interface, a labelled fixture connector and a Hacker News connector (off by default, blocked by the page CSP). No full SDK or other sources | — |
| Processing pipeline | 25 | Partial | Deduplication only; correlation is the executive agent's own work. No automated stage | — |
| Industry Intelligence Packs | 26 | Not built | Declared and validated in the manifest; nothing builds or reads a pack | AVR-13 |
| Growth Workforce kit | 27 | Done | `growth-workforce`: five agents, fixture sources | AVR-16 |
| Durable cloud execution | 28 | Not built | Agents run only in a browser tab | AVR-01, AVR-09 |
| Local inference for agents | 5 | Not built | Unchanged | — |
| Scale and latency targets | 29 | Untested | Nothing is claimed | — |

**Open.**
- The plugin bundle is 1.7 MB.
- Plural forms in some world labels.
- A turn with an unknown price counts as $0.
- The live Hacker News source is blocked by the page CSP.
- Cloud-agent tool calls reach only a tab of the same user that holds the run. A durable cloud host is AVR-01 and AVR-09.

## 7. Reported issues and completion status (2026-12-08)

### 7.1 Reported issues

Both were reported from use, and both were traced in code.

**R1. `/help starter-kit` does not list the values for `<kit>`.**
- *Cause:* brain-ui `promptOptions/ActionsPane.tsx` draws each entry's syntax, description and one example, but never `args[].choices` or `flags[].choices`. The registry already carries them (VS Code `composerCommands/entries.ts` passes `listStarterKits()` and the extras). The same pane draws the `/` menu's Actions tab and the typed `/help` reply (`webview/src/chat/ComposerCommandReply.tsx`), so the values are missing from both.
- *Compounding:* the agent kits are not kits. `agents` and `growth-workforce` are `kind: 'extra'` parts (`ide-templates/src/kits/registry.ts`), reachable only as `/starter-kit <frontend-backend> --with growth-workforce`. Every kit needs a frontend (`compose.ts` `resolveKit`), so an agents-only workforce cannot be created.
- *Web:* the web app has no `/help`. Its kit picker (`creation-sessions/StarterKitPicker.tsx`) and the model's `canvas_create_build.kitId` (`lib/canvasBuildTools.ts`) take a kit id only, with no extras. On the web, neither a person nor the model can create an agent kit.

**R2. Asking the AI to create an Agent Team does not create agents in the container.**
- No model tool exists for it on any surface. The VS Code agent has no starter-kit or manifest-agents tool; `/starter-kit` is a typed composer command only.
- `runtime.workforce_launch|status|assign|stop` (`creation-canvas-contract/src/runtimeTools.ts`) only run agents a manifest already declares.
- They are answered only in a web tab that holds the browser run. The launcher page that VS Code `/launch` opens is not one, so the server answers `browser_run_not_attached`.
- Separately, the Studio's 3D room stations stay idle: nothing publishes a workforce agent's state under `agentRunKey` (§1.4 still holds for `frontend/src/lib/canvas/agentRunState.ts`). The world's state reaches only the isometric Agent World.

### 7.2 Fixes

| # | Fix | Owner seam | Closes |
|---|---|---|---|
| F1 | A focused `/help <command>` lists each argument's and flag's values (value + label) under the entry, from the registry's `choices`. The full `/` menu stays one line per command, because `/starter-kit` alone has about 40 values. An open argument shows its own hint (`openHint`, e.g. "or a file or folder path"), otherwise "or another value". | brain-ui `ActionsPane` + one presentational `CommandChoices`; labels injected per host | R1 |
| F2 | Agent kits are kits. An extra marked `standalone` composes alone (`/starter-kit growth-workforce`, `/starter-kit agents`) with no frontend. They are listed first in `listStarterKits()` with a `category: 'agents'`, so the VS Code completion, `/help`, the web picker and `canvas_create_build` offer them with no further edit. | ide-templates `registry.ts` / `compose.ts` | R1 |
| F3 | The web takes extras: `canvas_create_build` gets `extras` (enum from `listKitOptions().extras`), and the web picker shows the agent kits as their own group. | frontend `canvasBuildTools.ts`, `StarterKitPicker.tsx` | R1 |
| F4 | One shared "add an agent team" use case: `addKitPart(project, partId)` in ide-templates merges an agent part into an EXISTING manifest and file tree. It refuses rather than clobbers, and the same part applied twice is a no-op. Exposed as a model tool on both hosts: VS Code `workspace_add_agent_team` (approval, write containment), web `canvas_add_agent_team` (the build's files). Each answers with the next step: `/launch` in VS Code, `runtime.workforce_launch` on the web. The tool descriptions and the IDE system prompt route "agent team / workforce / agents" to it. | ide-templates `kits/addPart.ts`; VS Code tool; frontend canvas tool | R2 |
| F5 | The Studio room's stations show the launched workforce: `lib/workforce` publishes each agent's state under `agentRunKey(sessionId, agentId)`, so the 3D room and the 2D list read the same state. | frontend `lib/workforce` → run snapshot store | R2, AVR-17 |
| F6 | `/starter-kit` is idempotent and retryable: files already identical to the kit's are not conflicts, a repeat install writes nothing and says so, and a partial write's reply offers the same command again to finish. | VS Code `starterKit.ts` | AVR-16 |
| F7 | Grant review before activation: the Agent World shows what the workforce asks for (agents, tools, budgets, autonomy, simulated external actions, sources) and starts only after a person accepts. `autostart` still waits for that acceptance. | agent-world view + the plugin and Studio start paths | AVR-16 |
| F8 | §6 open items: the plugin bundle is minified and its size is budgeted by a test; world labels use plural forms; a turn with an unknown price is counted at the role's ceiling price and flagged, not $0; the Hacker News source fetches through the host's relay instead of the page, so the CSP no longer blocks it. | VS Code plugin build, agent-world labels, agent-workforce budget and `intel.ts` | §6 |
| F9 | Accessible world: every agent and approval is reachable and actionable by keyboard, with `prefers-reduced-motion` honoured, and each run's events are filtered to its own workforce and session. | agent-world view/state | AVR-17 |

Every fix ships with tests: unit tests for new helpers, and a `regression:` test per changed behaviour (including "`/help starter-kit` lists every kit and extra" and "asking for an agent team calls the tool").

### 7.3 Completion status

The scope this document owns is its Phase 1 plan (§5), the open items in §6, the AVR-16/AVR-17 acceptance it reports, and R1/R2. Later phases (§5 "Later phases") belong to their programs and are not counted here. The durable cloud host is AVR-01 and AVR-09.

| Item | Status | Done |
|---|---|---|
| §5.1 Core `workforce` + `intelligence` capabilities, `{ event }` trigger, release | Done (2026.11.53) | ✔ |
| §5.2 Workforce application service over `createEnvAgentHost` | Done (`agent-workforce`, `lib/workforce`) | ✔ |
| §5.3 World view for agent manifests | Done (launcher plugin + Studio Agents view) | ✔ |
| §5.4 Inspector and 2D list on the same state | Done (`agent-world`) | ✔ |
| §5.5 `growth-workforce` kit part | Done | ✔ |
| §5.6 `/launch` opens the Agent World | Done (agents plugin) | ✔ |
| R1 `/help` lists values (F1) | Open | |
| R1 Agent kits discoverable, standalone, on the web (F2, F3) | Open | |
| R2 Model tool creates an agent team, both hosts (F4) | Open | |
| R2 / AVR-17 3D room stations show workforce state (F5) | Open | |
| AVR-16 Idempotent, retryable install (F6) | Open | |
| AVR-16 Grant review before activation (F7) | Open | |
| §6 Plugin bundle size (F8) | Open | |
| §6 Plural forms (F8) | Open | |
| §6 Unknown price counted as $0 (F8) | Open | |
| §6 Hacker News source blocked by CSP (F8) | Open | |
| AVR-17 Keyboard and reduced motion (F9) | Open | |
| AVR-17 Event scoping (F9) | Open | |

**Before F1–F9: 6 of 18 items done (33%). After F1–F9: 18 of 18 coded and reviewed (100%).** Section 7.4 records what remains before release.

### 7.4 Implementation (2026-12-08)

All 12 open items are coded, with tests. Two Opus reviews found 2 blockers, 9 major and 19 minor issues, and three fix rounds have addressed all of them; a re-review of the fixes is running. The Builderforce.ai work is not compiled or run yet. builderforce-webcontainers 2026.11.55 was verified before its release: core build, browser type-check and build, and 620 launcher and source-guard tests pass.

| Item | Where it landed |
|---|---|
| F1 | brain-ui `CommandChoices` under a focused `/help <command>`; per-argument `openHint` |
| F2 | ide-templates standalone extras (`/starter-kit growth-workforce`, `/starter-kit agents`), listed first with `category: 'agents'` |
| F3 | `canvas_create_build.extras`; the picker's agent-kit group; `kit:<id>+<extra>` templates on the API |
| F4 | one `applyAgentTeam` (ide-templates) over `addKitPart`. With no manifest it starts from app-detect's `detectManifest`, so the app keeps its detected services. Used by VS Code `workspace_add_agent_team` and web `canvas_add_agent_team`; both tools clear the read cache after they run; the system prompts route "agent team" requests to them |
| F5 | `frontend/src/lib/workforce/workforceRunSnapshots.ts` + `publishWorkforceRuns.ts`, updated incrementally per agent; the room's steer and cancel controls reach the workforce (`cancelAgent`) |
| F6 | `/starter-kit` skips identical files (`classifyKitFiles`), reports "already installed", and offers a retry after a partial write |
| F7 | `agent-workforce/grants.ts` gate (pending, accepted, declined, failed); `grantReview.ts` panel. In both hosts, start, stop and checkpoint before Accept never touch the durable store. `workforce_launch start:true` waits for Accept |
| F8 price | `spend.ts` prices a turn once for both the ledger and the run meter. An unknown price is charged at the dearest model the `ai` resource allows (the relay is the cloud gateway, which cannot reach a local model, so no turn is free without a price); a budget stop on an estimate is flagged |
| F8 Hacker News | builderforce-webcontainers 2026.11.55 `HostRelay.fetchSource` and `POST /__bf/source`, with one browser-safe `./source-guard`: https only, exact hosts from `liveSourceHosts`, `Accept` as the only header, a 2 MB cap, a 10 s timeout, no redirects. The Studio uses the same guard |
| F8 bundle | the MCP SDK and zod are removed from `agent-env/envCapabilities`, which now applies output policy to the payload. `browserBundleGraph.test.ts` guards the import graph. The plugin is always minified, against a 600 KB budget |
| F8 plurals | `Intl.PluralRules` labels across agent-world, the five VS Code bundles and the five frontend catalogs; the editor's locale is passed into the world |
| F9 | keyboard navigation and reduced motion. Events carry `workforceId` and `sessionId`, and each host passes its scope. The wall-clock staleness check is gone, and a sequence gap re-folds the restored history |

**18 of 18 items done (100%) as of 2026-12-08.**
- Review: two Opus reviews and four Sonnet re-reviews, each followed by a fix round.
- Release: builderforce-webcontainers 2026.11.55 is published. The api, VS Code, frontend and studio pins are updated, and the lockfiles refreshed.
- Verification: one targeted pass over the Builderforce.ai packages, which also fixed a focus bug in the grant panel.
- Shipped in VSIX 2026.11.256. Recorded in DONE.md.

### 7.5 Launching agents from every chat (2026-12-08)

An audit traced whether a person chatting on each surface can get the app's own agents created and launched. Before the fixes, only the Canvas could create a team and launch it, and only when the App surface opened after the team existed. The Studio could do it only if the model restarted the run unprompted. The web chat could add one agent at a time, with no model. The VS Code chat could create a team but not launch it, and no surface told the model that a person must accept the grants.

| Surface | Create the team | Run picks it up | Launch | Model told the person's step |
|---|---|---|---|---|
| Creation Canvas | `canvas_create_build` (agent kits), `canvas_add_agent_team` | `canvas_add_agent_team` restarts the App run (`runRestarts.ts`) | `runtime.workforce_launch` | `grants` and a note in the launch, status and assign results |
| Studio (Canvas lens, IDE fallback) | Same tools | Same restart; IDE also `workspace_application_stop`/`_start` | Same | Same |
| Web chat (docked Brain) | `app_manifest.add_agent_team` (API, from `applyAgentTeam`, with the `ai` resource) | The person opens the preview; Studio and Canvas App runs now serve runtime tools to other tabs | `runtime.workforce_launch` from any tab | Same; host-neutral "not attached" text |
| VS Code chat | `workspace_add_agent_team` | `/launch` reads the manifest | `workspace_launch_app` (approval, runs `/launch`); `runtime.workforce_*` no longer advertised there | Tool result and system prompt |
| Cloud agents | `app_manifest.add_agent`, `app_manifest.add_agent_team` added to the allowlist | Needs a person's browser run | `runtime.workforce_launch` | Same as web |

Also fixed: the `agents` kit declares the gateway `ai` resource, so its agents have a model. A second start of an agents-only run (no services) no longer restarts it and drops its workforce. What is still open:
- A run held only by the preview panel (`useLivePreview`) is not restartable from a tool. The person is told to restart it.
- A model never accepts the grants. That stays a person's step by design.

**Reported 2026-12-09, fixed.** On the web, `/starter-kit growth-workforce` wrote the kit, but nothing on the canvas or in Studio picked it up. `/launch` was refused as "Available in the desktop app for now", and the copied diagnostics did not record either command. Now:
- The web registers `/launch` wherever `/starter-kit` writes into an app (Studio, a canvas app with a code workspace). It is implemented in `lib/workspace/workspaceLaunch.ts` and reuses `restartRunForAgents` and `launchWorkforce`.
- `/launch` brings the run up to date: it restarts a run held in the tab, or starts the run through the App surface or Studio's application. When the manifest declares agents, it launches the workforce and tells the person to accept the grant review. `/launch stop` stops the workforce and the run; the desktop-only choices say why not.
- `/starter-kit` on the web offers `/launch` and restarts a held run when the kit declares agents. A kit added to an empty board opens the app's App surface.
- The Brain triage report has a "Composer commands" section: every `/` command with its outcome, and its reply, or the reason it was refused.

**Completion.** This document's scope (§7.3) stays 18 of 18 (100%). The chat-launch work is 4 of 4 surfaces (100%) plus cloud agents. Against the whole brief (§6.1, 21 areas, partial counted as half): 11 done, 4 partial, 6 not built or untested, **62%**. That 62% is measured against the original brief. Against the 2026-12-09 operating model, [AGENT-WORLD-CONVERGENCE-2026-12-09.md](./AGENT-WORLD-CONVERGENCE-2026-12-09.md) §9 measures about **35%** (§9 below). The AVR program has no entry whose acceptance is met yet: 10 in progress, 5 planned, 4 blocked.

## 8. Limitations of this assessment

- Peak memory, CPU and model-inference latency were not measured. Existing evidence is referenced, not repeated.
- Workers AI support and memory retention fields were not confirmed either way.
- The screenshot's room (a named headquarters with a standup widget) matches `CanvasRoomSurface` and the ceremony components. Its labels are user data, not product copy, and were not matched literally.
- The brief's acceptance targets (§19) are untested proposals. None is claimed.

## 9. 2026-12-09 operating model

The operator set an operating model and four decisions on 2026-12-09. They are recorded, with the assessment and the plan (phases A–F), in [AGENT-WORLD-CONVERGENCE-2026-12-09.md](./AGENT-WORLD-CONVERGENCE-2026-12-09.md) and mapped to entries in [03-AGENT-VIRTUALIZATION.md](./03-AGENT-VIRTUALIZATION.md#operating-model-and-decisions-operator-2026-12-09). The sections above stay as the record against the original brief. These rows are superseded or re-scoped:

| Row here | Was | Now |
|---|---|---|
| §3 row 28, §6.1 "Durable cloud execution", §5 "Durable cloud host", §6 and §7.3 "durable cloud host is AVR-01 and AVR-09" | A durable cloud host for manifest agents | **No separate cloud host** (decision 4). The workforce, scheduler and runtime tools move inside the web container (phase B), and the cloud runs that container in a Container DO (launcher + headless Chromium). Still AVR-01 and AVR-09; not built |
| §3 row 29, multi-tenant scale | "Needs the cloud host first" | Needs the cloud container host from phase B/F |
| §3 row 14, scheduling (cron triggers); §6.1 schedules | Cron agent triggers in the browser job scheduler | **Paid, metered schedules** (decision 2): configured in Session + Canvas settings, run by a per-session Durable Object alarm that starts a headless container, metered as container minutes. Platform cron stays forbidden ([zero-cost-platform.md](../specs/zero-cost-platform.md)); free plans run while open or by "Run now". Phase F, HOST-11. Agent `triggers.cron` are still parsed and never executed |
| §3 row 23, §6.1 "Memory namespace bound to a store" | Bind the manifest `memory` namespace to builderforce-memory | **One agent spec and memory** (decision 1): manifest agents, canvas cards and cloud agents use the registered-agent `AgentSpec` (`lowerAgentSpec`), with an `agent` scope in `agent_memory`. Phase A, AVR-04 and AVR-08 |
| §3 rows 17–19, §6.1 Agent World | The Agent World as a view beside the canvas | **The Agent World is the Canvas** (model 3): manifest agents become `manifest:<id>` canvas nodes; the room stations and occupants fold into that projection. Phases C–D, AVR-17 |
| §6 cloud-agent `runtime.workforce_*` | Answered only in the tab holding the run | Answered by the container on whichever host runs it, once phase B lands |
