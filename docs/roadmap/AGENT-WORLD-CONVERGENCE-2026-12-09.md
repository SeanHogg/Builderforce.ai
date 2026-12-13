# Agent World convergence — assessment against the operating model (2026-12-09)

Status: assessment + operator decisions (revised 2026-12-09 after review), no code changed by it. Companion to `WORKFORCE-ASSESSMENT-2026-12-07.md` and `03-AGENT-VIRTUALIZATION.md`.

## 1. The operating model (operator, 2026-12-09)

1. `/starter-kit` scaffolds a **manifest**. The manifest runs in the **cloud** (builderforce.ai) and in **VS Code** (VSIX).
2. The manifest defines the behaviour; on every host the agents execute in their **Agent World**.
3. The Agent World **is the Canvas** — one model, many renderings (Board, Chat, App, 3D Room).
4. **Play** on a canvas executes its configured **workflows**; workflows can be scheduled / timed / event-driven.
5. Agents are independent: they can **build and add components** to the canvas that their task needs, predefined by a kit (the growth team) or custom.
6. An **agent is a "computer person"**: a personality plus rules, actions and configuration, that executes orders.
7. Agents **join the Chat**. The Chat is itself an agent: it directs the agents and changes their world (the room, the board) through MCP calls.

## 2. Verdict

The building blocks exist and are mostly sound — one manifest format with a validator, one host-neutral workforce runtime (`packages/agent-workforce`) used by both the browser and the VSIX, one Agent World renderer (`packages/agent-world`), a tool-using Brain, a canvas whose surfaces are projections of one node graph. What is wrong is the **joins**: the same concepts are modelled several times, and the pieces the model says are one thing (agent ↔ chat participant ↔ room figure; Play ↔ workflows ↔ agents) are separate systems that meet only by name.

The recent work (web `/launch`, Accept → Start, Agents view in the preview, agent stations in the room) made the manifest's agents *visible and startable*, but it did so by adding parallel paths beside the canvas's own agent, chat and run systems instead of joining them. Continuing that way multiplies code; the model calls for consolidation first.

## 3. What exists, against the model

| Model element | What exists | Fit |
|---|---|---|
| Manifest as the one definition | `builderforce-webcontainers/packages/core/src/manifest` (types, JSON schema, `validateManifest`): `agents`, `capabilities.agents`/`workforce`/`intelligence`, `jobs` (cron), agent `triggers` (`manual`, `cron`, `service`+`event`, bus `event`) | Good core. But the shape is restated in 4 places (core `types.ts`, `app-detect/manifestShape.ts`, `ide-templates/kits/types.ts`, `agent-workforce/org.ts`); `AgentTrigger` 3×; the agent declaration is read 4 ways (core, `readWorkforce`, `frontend/lib/canvas/manifestAgents.ts`, kit typing) |
| Agent = person with a personality | Manifest agent: `role`/`workload`, `instructions` (md path), `tools`, `skills`, `memory`, `triggers`, `budget`; `model` is refused (role-routed). **No personality.** Board agent card (`kind: 'agent'`) has `personality`, `instructions`, `model` | Split identity: the card has a personality but is not a manifest agent; the manifest agent runs but has no personality |
| Runs in the cloud | **Nothing server-side runs manifest agents.** `api/` does not import `agent-workforce`; `runtime.workforce_*` granted to cloud agents (`cloudAgentToolset.ts`) always answer `workforceNotAttached` (`runtimePreviewTools.ts`) | Missing. The grant and the executor disagree today |
| Runs in VS Code | `/launch` → `createLocalLauncher` → `launcherAgents/plugin.ts` → `startBrowserWorkforce` | Works (same runtime as the web) |
| Runs on the web | `browserRunTarget` → `workforceHost` → `launchWorkforce` → `startBrowserWorkforce`; model calls through the metered gateway relay | Works, tab-bound; checkpoint in IndexedDB |
| Agent World = the Canvas | Canvas surfaces (`lib/canvasSurfaces.ts`) all project one node graph. But manifest agents are NOT nodes: they render through 5 separate UIs — preview `AgentsView`/`AgentWorldView` (isometric), room agent **stations** (`agentStation.tsx`, one per manifest agent), room **occupants** (board cards only), `AgentWorkforceSection` (launch/grants inside a station), roster chips | Not one model. The agents live beside the canvas, not in it |
| Agents join the Chat | `runCanvasGroupTurn.ts`: board-card agents and server roster agents take turns; `@mentions` resolve board cards. Workforce agents talk on their own bus (`agent-workforce` events) and never enter the canvas timeline | Missing join |
| Chat is an agent that directs agents | The Brain is a tool-using run (~120 `canvas_*` actions + MCP relay). It can launch/status/assign/stop a workforce through `runtime.workforce_*` (answered by the tab holding the run, over BroadcastChannel). It cannot steer an individual workforce agent from chat except through `assign`; the room's Steer/Cancel go a different way (`runWorkforceAgentControl`) | Partial |
| Chat changes the room via MCP | Canvas tools are in-process `BrainAction`s, not an MCP server; there is no MCP server exposing canvas tools (`packages/builderforce-mcp` has none). The room is a projection of board objects, so the Brain changes the room by changing objects | Works in-process; not exposed as MCP to other hosts/agents |
| Agents build canvas components | Manifest agents' tools are env/intel/knowledge/bus/external keys. **No canvas tool keys.** Only the Brain (and, on local boards, draft card agents) can add objects | Missing |
| Play executes workflows | Three unrelated "runs": session-bar **Run** = start the app preview (`useAutoRun`); a legacy `workflow` card's Run = server `workflowDefinitions.run` (manual); manifest agents = `/launch` + Accept + Start | Not one Play |
| Workflows scheduled / timed | Manifest: `jobs.<id>.schedule` (browser host has a job scheduler, `browserJobs.ts`); agent `triggers.cron` parsed and **never executed**. Platform: **nothing runs on a clock** by decision (`docs/specs/zero-cost-platform.md`, `api/wrangler.toml`, `noScheduler.regression.test.ts`); seven separate schedule stores (`workflow_triggers`, `cron_jobs`, `ceremony_schedules`, `qa_schedules`, `report_schedules`, campaign columns, canvas triggers) all fire on "Run due now" | Conflicts with the model; needs a decision (§6) |

## 4. Duplication to remove

| # | Duplicated thing | Copies | One owner |
|---|---|---|---|
| D1 | "Agent" identity | board card, roster seat, server built-in row, manifest agent, room station, room occupant, workforce member, flow step `agent`, group-turn participant | **Manifest agent** is the person; a card / station / occupant / chat participant / Agent World row is a *rendering* of it (keyed `manifest:<id>`). Roster seats stay as *platform* agents (a separate, server tier) |
| D2 | Manifest shape | core, app-detect, ide-templates, agent-workforce | core types, imported (app-detect stays the pure *path* constants only) |
| D3 | `AgentTrigger` | core, agent-workforce, ide-templates | core |
| D4 | Agent-team write tool | `canvas_add_agent_team`, `workspace_add_agent_team`, `app_manifest.add_agent_team` (all call `applyAgentTeam`) | one tool id in `creation-canvas-contract`, three thin bindings |
| D5 | Workforce host assembly + kickoff-after-accept + stop-on-run-stop | `browserRunTarget.ts`/`browserWorkforceTool.ts`/`tabWorkforces.ts` vs `launcherAgents/plugin.ts` | one `runManifestWorkforce(host)` in `agent-workforce/browser` |
| D6 | Grant-review prose | `agentTeamFlow.ts (agent-workforce)`, `launchAppTool.ts`, `addAgentTeamTool.ts` | `agent-workforce` (already owns `GRANTS_*`) |
| D7 | "Manifest declares agents" | `manifestFilesDeclareAgents` (web) vs `declaredAgents` (VSIX) | `declaresAgents` in `agent-workforce` over core's parsed manifest |
| D8 | Launch UIs for the same workforce | preview `AgentsView` launch, room `AgentWorkforceSection` launch, web `/launch`, chat tool | one Play (§5) with the review inline; the rest call it |
| D9 | Run records / schedules / orchestrators | 7 run tables, 7 schedule stores, 4 orchestration paths (platform-wide) | out of scope here; note only — manifest agents must not add an eighth |

## 5. Target shape (streamlined)

```
manifest (.builderforce/builderforce.json)            ← /starter-kit, agent-team tool, Brain edits
   │  agents.<id> → ONE AgentSpec (name · title · bio · psychometric · skills · tools(+canvas.*) · memory)
   │  jobs / triggers (cron · event · manual) + Session/Canvas schedule settings
   ▼
web container = the whole Canvas/Studio session      ← services, workforce, scheduler, runtime tools INSIDE it
   │  hosts: browser tab · VS Code launcher · cloud container (headless) — same runtime, no separate cloud host
   │  Play = start services + workforce + schedules; grants reviewed inline
   ▼
Canvas = the Agent World (one node graph)
   │  manifest agents projected as agent nodes (`manifest:<id>`)
   ├─ Board: agent cards           ├─ Chat: agents are participants; Brain = coordinator agent
   ├─ Room: agent figures + desks  └─ App/Preview: the app; Agents tab = isometric rendering
   ▼
Tools: one catalog (MCP-shaped) — canvas.* , runtime.workforce_* , env.* —
       granted per agent by the manifest, used by the Brain AND the agents
```

Principles:
- **One person, many renderings.** Every surface reads the manifest agent; none keeps its own agent record.
- **One agent spec, every host.** A manifest agent, a canvas card and a registered cloud agent are the same `AgentSpec`, lowered to a prompt by the one existing routine (`packages/agent-tools/src/spec.ts` `lowerAgentSpec`: identity, skills, psychometric personality, recalled knowledge, memory signal, governance).
- **Chat is the bus the person sees.** Workforce events that are messages append to the canvas timeline authored by the agent; `@agent` becomes assign/steer; the Brain is the coordinator using the same `runtime.workforce_*` tools.
- **Play is one verb.** The session bar's Run starts the manifest: services, workforce (grant review inline), schedules. `/launch` and the Agents-tab button are aliases.
- **The container is the unit of execution.** Everything the session runs lives inside the web container; a host only provides a page, a model relay and storage.

## 6. Decisions (operator, 2026-12-09)

1. **Personality — unify on what exists.** Registered cloud agents already carry personality: `ide_agents.bio`/`title`/`skills` + `psychometric` (trait vector → directives, exec levers, limbic setpoints; reinforced from run outcomes, `personalityRoutes.ts`), assigned `platform_personas`/`marketplace_personas`, all lowered through `lowerAgentSpec`. Manifest agents and canvas cards must use the same spec and memory, not a new field.
2. **Schedules are a paid, metered capability** (not "nothing runs on a clock"). The clock was removed because platform cron cost money (`docs/specs/zero-cost-platform.md` §3.1). Paid accounts get timers/cron; scheduled runs consume the plan's compute (today's meter: container minutes per seat — Free 0 / Pro 500 / Teams 300, overage as AI credits, recorded per container start/stop by `ManagedContainerDO`). The schedule is configured in **Session + Canvas settings**; scheduled canvases execute in the cloud.
3. **Agent cards on a board with an app write a manifest agent**; roster seats stay platform agents.
4. **No separate cloud host.** The Canvas/Studio and all its components run inside the web container; the container runs in a tab, in VS Code, or in the cloud on any host.

## 7. What the research found for each decision

**Personality and memory (decision 1)**
- 9 personality implementations: `ide_agents` bio/title/skills; `ide_agents.psychometric`; `platform_personas`; `marketplace_personas`; `users.psychometric` (human tone); `tenant_models.system_prompt`+`persona_id`; canvas card `personality`/`instructions`; manifest `instructions` brief + workforce `organisationBrief`; `agent-runtime` PERSONA.yaml (separate on-prem runtime).
- Gaps: a canvas card's `personality` never reaches a draft card's prompt (`runCanvasGroupTurn.ts:163-170` passes `instructions || subtitle` only); saving a card to a registered agent flattens it into `bio` and sends no psychometric (`useCanvasWorkflowRun.ts:269-285`); manifest agents get `instructions + organisationBrief` only (`agent-workforce/workforce.ts:221`, `agent-env/createEnvAgentHost.ts:222`) — no personality, no memory in the prompt; the cloud top-level run reads personality from the run snapshot + capability context, not through `lowerAgentSpec`.
- 8 memory stores; **none is scoped to an agent** except `agent_knowledge_chunks` (documents) and `mamba_state` (signal). `agent_memory` scopes are tenant | project | ticket (`domain/memory/memoryScope.ts`). Workforce agents have a private `memory` namespace, host-backed, not the platform store.

**Schedules (decision 2)**
- No compute-hours or schedule entitlement exists; the metered compute is `containerMinutesMonthlyPerSeat` (`domain/tenant/planLimitTable.ts`) with gate `credits/containerMinutesGate.ts` and recording `runtime/containerMinutes.ts`.
- A per-object schedule already exists on the canvas — `node.data.schedule {enabled, everyMinutes, fromHour, toHour, weekdaysOnly}` ("Run on its own", `canvasNodeAffordances.ts:109-145`, `TimingFields.tsx`) — and **nothing executes it**. `creation_sessions` has no schedule/run settings and there is no session-settings UI.
- Manifest `jobs` run in the tab (`browserJobs.ts`, one tab via Web Lock); agent `triggers.cron` are never collected (`browserJobs.ts:61` passes only `jobs`); the VS Code page starts no scheduler.

**Container hosting (decision 4)**
- The runtime (`builderforce-webcontainers`) boots in a PAGE: browser tab, or the launcher page in VS Code (the Node launcher only serves and relays). It has a capability registry (`agents`, `workforce` capabilities — the `agents` capability's hooks have no production caller; `workforce` is config-only: "the host carries the behaviour") and a launcher page-plugin mechanism (only VS Code's `agents` plugin uses it).
- The workforce, the scheduler and the `runtime.workforce_*` dispatch live in the HOSTS (`frontend/src/lib/workforce/*`, `browserRunTarget.ts:273-290`, `browserJobs.ts`, VS Code `launcherAgents/plugin.ts`), not in the container — which is exactly why each host has its own copy.
- Cloud: no image runs the web container. The cloud host is therefore "launcher + headless Chromium loading the page" in a Container DO (QA and stage images already ship Chromium); its time is metered by `ManagedContainerDO` like every container.
- The canvas board graph is not inside the container today (only project files + app state).

## 8. Plan (revised)

| Phase | Work | Removes / adds |
|---|---|---|
| A. One agent spec + memory | Manifest agent = `AgentSpec`: personality in the instructions file's front matter (`title`, `bio`, `psychometric`, `persona` ref) or a `ref` to a registered agent; `createEnvAgentHost` builds the persona through `lowerAgentSpec`; canvas card save sends psychometric, drafts pass personality through the same lowering; cloud top-level run lowers through it too. Memory: add an `agent` scope to `agent_memory` and back the workforce `memory` namespace with it when connected (host-backed when offline). | Removes the card/manifest/cloud persona forks; personality + memory scoped together per agent; run-outcome reinforcement applies to every agent |
| B. Workforce inside the container | Move the workforce host assembly, `startBrowserWorkforce` glue, scheduler (`browserJobs` + agent cron triggers) and `runtime.workforce_*` dispatch into the runtime as the `agents`/`workforce` capability (hooks), loaded by every host. Hosts keep only renderings (Agent World, room, timeline). | Removes the web/VSIX duplicates (D5–D7) by construction; VS Code gets schedules for free |
| C. One model on the canvas | Manifest agent projected as `manifest:<id>` agent node read by card, room figure, station, chat; core manifest types everywhere; one agent-team tool id; one grants prose | Collapses the station/occupant/launch-panel paths |
| D. Agents in Chat + one Play | Workforce message events → canvas timeline; `@agent` → assign/steer; session-bar Run starts app + workforce + schedules, grant review inline; `/launch` and buttons are aliases | Removes `workspaceLaunch.ts`'s own flow and the per-UI launch code |
| E. Agents build the canvas | Canvas actions as tool keys an agent may be granted; same catalog exposed over MCP to other hosts | New: tool bridge |
| F. Paid schedules in the cloud | Entitlement (plan key for scheduled runs, metered as container minutes); Session + Canvas settings hold the schedule (session-level settings + the existing per-object `schedule`); a per-session Durable Object alarm (no platform cron) wakes, starts the headless container running the session, runs Play, stops; minutes recorded by `ManagedContainerDO`. Free plans: run while open + "Run now". Requires amending `zero-cost-platform.md` and `noScheduler.regression.test.ts` (platform cron stays forbidden; per-session alarms for paid plans are allowed). | New: entitlement, settings, alarm, headless image |

Ready-to-run briefs per phase (scope, owned files, acceptance): [`agent-world-briefs/README.md`](agent-world-briefs/README.md).

Order: A and B first (they remove duplication and are prerequisites for everything else), then C–D, then E, then F.

## 8a. Recent work in this light

- **Keep:** web `/launch` fix (a Play alias in D); Monaco/CSP and deploy fixes; agents-only run phase fix; `/starter-kit` → `/launch` hint; diagnostics of `/` commands; Agents view in the preview (a rendering).
- **Fold into C:** the room's agent stations, and the uncommitted 2026-12-09 change adding manifest agents as room occupants (`useAppManifestText` is reused by the projection; the occupant/station wiring is replaced).
- **Replace in B/D:** `packages/agent-workforce/src/projectWorkforces.ts` (bound per tab by `frontend/src/lib/workforce/tabWorkforces.ts`) launch registry, `browserWorkforceTool.ts` dispatch, `browserJobs.ts`, VS Code `launcherAgents/plugin.ts` (all move into the runtime capability); `workspaceLaunch.ts` wait-and-launch.

## 9. % complete against this model

| Element | % | Note |
|---|---|---|
| Manifest defines agents, schedules, workforce | 70 | personality/memory not unified with registered agents; triggers parsed not run |
| Runs in VS Code | 80 | tab/page-bound; no schedules |
| Runs on the web | 70 | tab-bound; Play not unified |
| Runs in the cloud | 0 | needs the headless container image (decision 4) |
| Agent World = Canvas (one model) | 25 | renderings exist; agents not canvas nodes |
| Agents in Chat; Chat directs agents | 20 | Brain can launch/assign; agents never post to chat |
| Agents build canvas components | 0 | no canvas tool keys for agents |
| Play runs workflows; scheduled | 10 | three unrelated runs; per-object schedule saved but never executed; no paid-schedule entitlement |
| **Overall** | **~35** | A–D are the next ~30 points and mostly move/merge existing code |
