# Agent World convergence — assessment against the operating model (2026-12-09)

Status: assessment, no code changed by it. Companion to `WORKFORCE-ASSESSMENT-2026-12-07.md` and `03-AGENT-VIRTUALIZATION.md`.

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
| D5 | Workforce host assembly + kickoff-after-accept + stop-on-run-stop | `browserRunTarget.ts`/`workforceTools.ts`/`browserWorkforces.ts` vs `launcherAgents/plugin.ts` | one `runManifestWorkforce(host)` in `agent-workforce/browser` |
| D6 | Grant-review prose | `workforceFlow.ts`, `launchAppTool.ts`, `addAgentTeamTool.ts` | `agent-workforce` (already owns `GRANTS_*`) |
| D7 | "Manifest declares agents" | `manifestFilesDeclareAgents` (web) vs `declaredAgents` (VSIX) | `declaresAgents` in `agent-workforce` over core's parsed manifest |
| D8 | Launch UIs for the same workforce | preview `AgentsView` launch, room `AgentWorkforceSection` launch, web `/launch`, chat tool | one Play (§5) with the review inline; the rest call it |
| D9 | Run records / schedules / orchestrators | 7 run tables, 7 schedule stores, 4 orchestration paths (platform-wide) | out of scope here; note only — manifest agents must not add an eighth |

## 5. Target shape (streamlined)

```
manifest (.builderforce/builderforce.json)            ← /starter-kit, agent-team tool, Brain edits
   │  agents.<id>  { role, personality, instructions, tools(+canvas.*), triggers, budget }
   │  jobs / triggers  (cron · event · manual)
   ▼
ManifestRuntime (packages/agent-workforce + core)     ← ONE runtime, three hosts:
   │   browser tab · VS Code launcher · cloud DO (missing)
   │   Play = start services + workforce + schedules; grants reviewed inline
   ▼
Canvas = the Agent World (one node graph)
   │   manifest agents projected as agent nodes (`manifest:<id>`)
   ├─ Board: agent cards           ├─ Chat: agents are participants; Brain = coordinator agent
   ├─ Room: agent figures + desks  └─ App/Preview: the app; Agents tab = isometric rendering
   ▼
Tools: one catalog (MCP-shaped) — canvas.* , runtime.workforce_* , env.* —
       granted per agent by the manifest, used by the Brain AND the agents
```

Principles:
- **One person, many renderings.** Every surface reads the manifest agent; none keeps its own agent record.
- **Chat is the bus the person sees.** Workforce events that are messages (assignment, report, question, approval request) append to the canvas timeline authored by the agent; `@agent` in chat becomes `workforce.assign` (or steer); the Brain is the coordinator and uses the same `runtime.workforce_*` tools in-process.
- **Play is one verb.** The session bar's Run starts the manifest: services, workforce (after the grant review, inline), and its schedules. `/launch` (web and VSIX) and the Agents-tab button are aliases.
- **Agents build with the Brain's tools.** Canvas actions become tool keys (`canvas.objects.add`, …) that a manifest may grant an agent; the grant gate already mediates.

## 6. Decisions needed

1. **Personality** — add `personality` to the agent declaration (core schema, `additionalProperties:false`) or carry it in the instructions file's front matter? Recommendation: front matter of `instructions` (no schema change; the file is already the agent's "self").
2. **Schedules vs "nothing runs on a clock"** — agent cron triggers and scheduled workflows need a clock. Options: (a) run schedules only while a host is open (browser tab / VS Code); (b) per-app Durable Object alarms in the cloud host (alarms are already used by `CloudRunnerDO`; no platform cron); (c) keep "Run due now". Recommendation: (a) now, (b) with the cloud host.
3. **Board agent cards** that are not in the manifest (local draft personas, roster seats seated on the board) — keep as chat-only personas, or make "add agent" always write a manifest agent? Recommendation: an agent card on a board with an app writes the manifest; roster seats stay platform agents.
4. **Cloud host priority** — the model says the manifest runs in the cloud; today it cannot. This is the largest missing piece (DO host for `agent-workforce`, model through the gateway, checkpoint in DO storage).

## 7. Plan (consolidate before adding)

| Phase | Work | Removes / adds |
|---|---|---|
| A. One model | D2–D7: core types everywhere; `runManifestWorkforce` shared by web + VSIX; one grants prose; one agent-team tool id; manifest agent projected as `manifest:<id>` agent node read by card, room figure, station, chat | Removes ~6 duplicate modules; the room's separate station/occupant agent paths collapse into the projection |
| B. Agents in Chat | workforce message events → canvas timeline (authored by agent); `@agent` → assign/steer; Brain directs via `runtime.workforce_*` in-process | Removes the room-only Steer/Cancel path (`runWorkforceAgentControl` becomes the one control used by chat and room) |
| C. One Play | session-bar Run starts app + workforce + schedules; grant review inline; `/launch` and the Agents button call it | Removes `workspaceLaunch.ts`'s separate wait/launch flow and the preview/room launch buttons' own logic |
| D. Agents build the canvas | canvas actions exposed as tool keys in the agent tool catalog (and as an MCP surface for other hosts); granted per agent | New: tool bridge; no new UI |
| E. Schedules | host-open scheduler for agent `triggers.cron` + `jobs` (decision 2a) | New, small (scheduler exists for jobs) |
| F. Cloud host | DO-hosted `agent-workforce` runtime; `runtime.workforce_*` answered server-side | New, large; fixes the `cloudAgentToolset` grant/executor mismatch |

## 8. Recent work in this light

- **Keep:** web `/launch` fix for desktop-only refusal (becomes a Play alias in C); Monaco/CSP and deploy fixes; agents-only run phase fix; `/starter-kit` → `/launch` hint; diagnostics of `/` commands; Agents view in the preview (it is a rendering).
- **Fold in phase A:** the room's agent stations reading the manifest, and the uncommitted 2026-12-09 change that adds manifest agents as room occupants (`useAppManifestText`, `manifestAgents(nodes, appManifest)`, occupant seats) — the workspace-manifest reader is needed by the projection; the occupant/station wiring should be replaced by the single projection, not shipped as another path.
- **Replace in phase C:** `workspaceLaunch.ts` wait-and-launch, preview/room launch buttons' own launch code.

## 9. % complete against this model

| Element | % | Note |
|---|---|---|
| Manifest defines agents, schedules, workforce | 70 | personality missing; triggers parsed not run |
| Runs in VS Code | 80 | tab/page-bound; no schedules |
| Runs on the web | 70 | tab-bound; Play not unified |
| Runs in the cloud | 0 | not built |
| Agent World = Canvas (one model) | 25 | renderings exist; agents not canvas nodes |
| Agents in Chat; Chat directs agents | 20 | Brain can launch/assign; agents never post to chat |
| Agents build canvas components | 0 | no canvas tool keys for agents |
| Play runs workflows; scheduled | 10 | three unrelated runs; no clock by decision |
| **Overall** | **~35** | consolidation (A–C) is the next ~25 points without new subsystems |
