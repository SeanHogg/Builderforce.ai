# Agent World convergence — phase briefs (A–F)

Ready-to-run briefs for six parallel implementation agents. Source of truth: [`../AGENT-WORLD-CONVERGENCE-2026-12-09.md`](../AGENT-WORLD-CONVERGENCE-2026-12-09.md) (operating model §1, decisions §6, research §7, plan §8). Read it before starting any phase.

## Web workspace entry

Open a workspace at `/create/<sessionId>`. Existing Studio session bookmarks redirect there with their query parameters. World is the default and Board opens the flat graph. Preview, Code, and Data use the same App panel inside the session. Chat and Knowledge are available from the workspace navigation. Use `?surface=app` to open the App panel from a link. The Studio build form adds `starter=designer` to request a starter for an editable, empty workspace.

An agent-only run shows a preview status with an action to open the World’s Agents drawer. For a web app, Preview waits for the exposed site’s URL. The device page still opens cached boards offline, and an accepted workspace board returns to its canonical address on reconnect.

## How to run

- One agent per phase, all six in parallel. Each brief lists the files it **owns**; an agent edits only its own files and asks (or leaves a `TODO(phase-X)`) for anything owned by another phase.
- Model routing (team standard): plan/review/implement with **opus**; compile/build/lint/type-check/tests with **sonnet**; read-only search with **haiku** (Explore). Never fable.
- Repo rules: `AGENTS.md` (DRY, SOLID, N-layer; every UI string localized in en/de/es/fr/zh; `frontend/src/i18n/messages.test.ts` when copy changes; registry-driven keys need a source-to-catalog test).
- Concurrency: other sessions edit this repo. Never `stash`/`reset`/`clean` others' work. Stage only your own files. Commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. `git pull --rebase --autostash origin main` then `git push origin main`; retry on rejection; wait if `index.lock` exists. Verified fixes go straight to `main`.
- Committed build output: `packages/brain-embedded/dist` must be rebuilt when `packages/brain-embedded/src` changes.
- `builderforce-webcontainers` (sibling repo `c:\code\other\builderforce-webcontainers`) is consumed by `frontend/` as the **published npm package** `@seanhogg/builderforce-webcontainers` (2026.11.x): a change there reaches Builderforce only after a release + `frontend/package.json` bump.
- Each phase ends with: typecheck clean, focused tests green, `pnpm run check` (frontend guards) green where frontend changed, and a short report (what changed, what was verified, what is left).

## Dependency map

```
A (agent spec + memory) ─┐
B (workforce in container)┼─> C (canvas projection) ─> D (chat + Play) ─> E (agents build canvas)
                          └──────────────────────────────────────────────> F (paid cloud schedules)
```
All six start together; later phases build against the **interfaces** named in the earlier briefs and stub what is not landed yet (behind the named port), then wire up when it lands.

---

## Phase A — One agent spec + agent-scoped memory

**Goal.** A manifest agent, a canvas agent card and a registered cloud agent are the same `AgentSpec`, lowered to a prompt by the one existing routine, with memory scoped per agent.

**Facts (research §7).** `packages/agent-tools/src/spec.ts` `lowerAgentSpec` (identity → skills → psychometric "Personality" block → recalled knowledge → memory signal → governance); psychometrics in `packages/agent-tools/src/psychometrics.ts`; workforce base `api/src/application/agent/agentPrompt.ts` (`loadWorkforceAgentBase`); delegation `agentPersonaBrief.ts`; cloud top-level prompt via `api/src/application/runtime/cloudPrepare.ts` + `api/src/application/artifact/capabilityContext.ts` (not through `lowerAgentSpec`). Gaps: canvas draft cards drop `personality` (`frontend/src/components/creation-canvas/brainTurn/runCanvasGroupTurn.ts:163-170`); card save flattens to `bio`, no psychometric (`frontend/src/components/creation-canvas/hooks/useCanvasWorkflowRun.ts:269-285`); manifest agents get `instructions + organisationBrief` only (`packages/agent-workforce/src/workforce.ts:221`, `packages/agent-env/src/createEnvAgentHost.ts:222`). `agent_memory` scopes are tenant|project|ticket only (`api/src/domain/memory/memoryScope.ts`).

**Work.**
1. Manifest agent personality: read it from the instructions file's **front matter** (`title`, `bio`, `psychometric`, `personas`, or `agent: <registered agent ref>`) — no manifest schema change. One parser in `packages/agent-tools` (pure).
2. `createEnvAgentHost` / `agent-workforce` build each agent's persona through `lowerAgentSpec` (spec from front matter + instructions body + org brief as governance/context).
3. Canvas: draft card prompts go through `lowerAgentSpec` with the card's personality; card save sends `psychometric` when set (Pro-gated server side as today).
4. Cloud top-level run: lower the agent identity through `lowerAgentSpec` (keep `capabilityContext` persona blocks; remove the duplicate identity rendering).
5. Memory: add an `agent` scope to `agent_memory` (migration + `memoryScope.ts` + `memoryService`), expose recall/remember for an agent; when a manifest agent is connected to builderforce.ai its workforce `memory` namespace is backed by it (port in `packages/agent-workforce` `knowledge.ts`; host-backed when offline).

**Owns.** `packages/agent-tools/**`, `packages/agent-env/src/createEnvAgentHost.ts`, `packages/agent-workforce/src/{workforce.ts,knowledge.ts,tools.ts}` (persona + memory only), `api/src/application/agent/**`, `api/src/application/runtime/cloudPrepare.ts`, `api/src/application/artifact/capabilityContext.ts`, `api/src/domain/memory/**`, `api/src/application/memory/**`, new migration, `frontend/src/components/creation-canvas/hooks/useCanvasWorkflowRun.ts`, `frontend/src/lib/canvasAiSystemPrompt.ts` (draft persona lines only).
**Shared with D:** `runCanvasGroupTurn.ts` — A changes only the participant persona construction (one function); D owns the rest.
**Accept.** Same spec → same prompt on all three paths (test); front matter parsed (tests incl. malformed input); agent-scoped memory recall/remember (API tests); no regressions in `api` + `frontend` focused suites.

---

## Phase B — The workforce, scheduler and runtime tools inside the container

**Goal.** Everything a session runs lives inside the web container, so a browser tab, the VS Code launcher and a cloud container all get it from one implementation. Hosts keep only renderings.

**Facts.** Runtime boots in a page (`builderforce-webcontainers`: `packages/browser`, launcher page `launcher/page/main.ts`, plugins `launcher/plugin.ts`, `pluginHost.ts`); capability registry `packages/core/src/capabilities/registry.ts`, `agents` capability (`packages/browser/src/agents/agentsCapability.ts`, hooks unused), `workforce` capability config-only. Today the hosts carry: `frontend/src/lib/runTarget/browserRunTarget.ts:273-290` (workforceHost), `frontend/src/lib/workforce/{tabWorkforces,browserWorkforceTool}.ts`, `frontend/src/lib/runTarget/browserJobs.ts` (jobs only; agent cron triggers never collected — `browserJobs.ts:61`), `clients/vscode/src/composerCommands/launcherAgents/plugin.ts`. `agent-workforce` depends on webcontainers only for `source-guard`.

**Work.**
1. Give the `workforce` capability real hooks: start the workforce from the accepted manifest (`startBrowserWorkforce` behaviour), kickoff after grant acceptance, stop with the run, checkpoint/recover. Inject host services through one port: model relay, storage, `readText`, shield, environment tool port.
2. Scheduler in the runtime: collect `jobs` **and** agent `triggers.cron` (`collectTriggers`), run under one lock per app; expose a "schedule host" port so a cloud host (phase F) can drive it.
3. Runtime tools (`runtime.workforce_launch|status|assign|stop`) answered by the runtime, so every host routes to the same handler.
4. Then switch the hosts: frontend `browserRunTarget`/`tabWorkforces`/`browserWorkforceTool`/`browserJobs` and the VS Code plugin become thin adapters (or are deleted) over the capability. Publish a webcontainers release and bump `frontend/package.json` + `clients/vscode/package.json` deps.

**Owns.** `c:\code\other\builderforce-webcontainers\**`, `packages/agent-workforce/src/{browser.ts,index.ts}` (host glue), `frontend/src/lib/runTarget/{browserRunTarget.ts,browserJobs.ts}`, `frontend/src/lib/workforce/tabWorkforces.ts`, `frontend/src/lib/runTarget/runtimeTools/browserWorkforceTool.ts`, `frontend/src/lib/runTarget/runtimeTools/**`, `clients/vscode/src/composerCommands/launcherAgents/**`.
**Accept.** Same manifest → same workforce behaviour in the web tab and the VS Code launcher (existing `qa-e2e/tests/webcontainer-workforce.spec.ts` passes; extend for cron trigger); duplicated host code removed (D5–D7 in the convergence doc); unit tests in the webcontainers repo.

---

## Phase C — One model on the canvas (manifest agent = canvas agent)

**Goal.** A manifest agent is projected as ONE agent node (`manifest:<id>`) that every surface reads: board card, Room figure + desk, chat participant, Agent World row. An agent card added on a board with an app writes a manifest agent (decision 3).

**Facts.** ~9 agent representations (convergence §4 D1). Room stations read `manifestAgents(objects)` from code cards only (`frontend/src/lib/canvas/manifestAgents.ts`); a starter-kit app keeps its files in a workspace store, so the room finds no agents. The room already reads the workspace manifest (committed 2026-12-09 on `main`): `useAppManifestText` reads the session app's manifest, the board bridge carries it as `appManifest`, `manifestAgents(nodes, appManifest)` falls back to it, and the room stands a station AND an occupant figure per manifest agent (`useCanvasBrainSurface` `manifestAgentSeats`). Keep `useAppManifestText`; replace the station/occupant wiring with the projection below.

**Work.**
1. Projection: `manifestAgentNodes(manifest)` → agent nodes keyed `manifest:<id>` (read-only projection, not persisted cards); board, room occupants (`boardAgents.ts`), room stations (`roomStations.ts`, `agentStation.tsx`), roster/mentions read them.
2. "Add agent" on a board with an app (inspector + `canvas_add_object` kind `agent`) writes the manifest via `applyAgentTeam`/single-agent add; roster seats stay platform agents.
3. Consolidate types: import core manifest types (from `@seanhogg/builderforce-webcontainers-core`) in `packages/app-detect` (keep only path constants), `packages/ide-templates/src/kits/types.ts`, `packages/agent-workforce/src/org.ts`; one `AgentTrigger`.
4. One agent-team tool id in `packages/creation-canvas-contract` with three thin bindings (canvas, VSIX, API); one grants prose source in `agent-workforce` (`GRANTS_*`) used by `agentTeamFlow.ts (agent-workforce)`, `launchAppTool.ts`, `addAgentTeamTool.ts`.

**Owns.** `frontend/src/lib/canvas/{manifestAgents,roomStations,boardAgents}.ts`, `frontend/src/components/creation-canvas/room-stations/**`, `frontend/src/components/creation-canvas/canvasBoardBridge.tsx`, `frontend/src/components/creation-canvas/hooks/{useAppManifestText,useWorkforceRoomRuns,useCanvasBrainSurface}.ts`, `frontend/src/components/creation-canvas/CreationCanvas.tsx` (wiring lines only), `frontend/src/lib/canvasAgentTeamTool.ts`, `packages/app-detect/src/manifest/**`, `packages/ide-templates/src/kits/**`, `packages/agent-workforce/src/org.ts`, `packages/creation-canvas-contract/src/**` (tool ids), `frontend/src/lib/workforce/agentTeamFlow.ts (agent-workforce)`, `clients/vscode/src/tools/{launchAppTool,addAgentTeamTool,agentTeamToolNames}.ts`, `api/src/application/llm/appManifestToolCatalog.ts`.
**Accept.** `/starter-kit growth-workforce` on an empty board → five agents appear on the Board, in the Room (figure + desk), and as `@` mention targets, with no code cards; one projection used everywhere (tests); duplicated type/prose/tool-name modules removed.

---

## Phase D — Agents in the Chat; one Play

**Goal.** Agents talk in the canvas Chat and the person (or the Brain, the coordinator agent) directs them there. One Play starts the app, the workforce (grant review inline) and its schedules.

**Facts.** Group turns: `frontend/src/components/creation-canvas/brainTurn/runCanvasGroupTurn.ts`; mentions `frontend/src/lib/canvas/agentMentions.ts`; workforce state to the room via `frontend/src/lib/workforce/publishWorkforceRuns.ts`; controls `directWorkforce (agent-workforce).ts`; three unrelated runs today (session-bar Run = app preview `CanvasAppWorkspace.tsx` + `useAutoRun`; legacy workflow card Run → `useCanvasWorkflowRun.ts`; agents via `/launch` → Accept → Start, `frontend/src/lib/workspace/workspaceLaunch.ts`).

**Work.**
1. Workforce message events (assignment, report, question, approval request, failure) append to the canvas timeline authored by the agent (`authoredBy: {kind:'agent', ref:'manifest:<id>'}`); dedupe by event id.
2. `@agent …` in chat → `workforce.assign` (or steer when the agent is busy) through `runtime.workforce_*`; the Brain uses the same tools to direct agents; room Steer/Cancel and chat share one control (`directWorkforce (agent-workforce)`).
3. One Play: the session-bar Run starts services + workforce + schedules; the grant review appears inline (chat card + room desk) before agents start; `/launch` (web), the preview Agents button and the room desk call Play. Retire `workspaceLaunch.ts`'s own wait/launch flow.

**Owns.** `frontend/src/components/creation-canvas/brainTurn/**` (except A's persona function), `frontend/src/lib/canvas/agentMentions.ts`, `frontend/src/lib/workforce/{publishWorkforceRuns,directWorkforce (agent-workforce),workforceRunSnapshots}.ts`, `frontend/src/lib/workspace/{workspaceLaunch,workspaceStarterKit}.ts`, `frontend/src/components/creation-canvas/CanvasAppWorkspace.tsx`, `frontend/src/components/builder/{useWorkspaceRun,useAutoRun,PreviewPane}.ts(x)`, `frontend/src/components/workforce/**`, composer `/launch` text.
**Accept.** An agent's report appears in Chat under its name; `@research find …` assigns research; Brain can direct agents; Run on the session bar brings the team to "review" then "active" in one flow; focused tests + i18n test.

---

## Phase E — Agents build the canvas

**Goal.** An agent can add and change the canvas components its task needs — the same capability the Brain has — when the manifest grants it.

**Facts.** ~120 in-process `canvas_*` BrainActions (`frontend/src/components/creation-canvas/actions/*.ts`, `frontend/src/lib/canvas*Tools.ts`); names registry `packages/creation-canvas-contract/src/canvasTools.ts`; no MCP server exposes canvas tools; manifest agent tools are env/intel/knowledge/bus/external keys only.

**Work.**
1. Canvas tool keys (`canvas.objects.add`, `canvas.objects.update`, `canvas.objects.connect`, `canvas.room.*` …) in the tool-key catalog (core `TOOL_KEY_PATTERN`/`ENV_TOOL_KEYS` + `agent-workforce` tools) with descriptions in `creation-canvas-contract`.
2. A bridge in the canvas host that executes a granted agent's canvas tool call through the same BrainAction handlers (one implementation), attributed to the agent, behind the grant gate.
3. Expose the same catalog over MCP (`packages/builderforce-mcp`) for other hosts.
4. Starter kits may pre-grant canvas tools (growth team: add a content board / a sales pipeline object).

**Owns.** `packages/creation-canvas-contract/src/canvasTools.ts` (+ new agent-tool descriptors), `packages/builderforce-mcp/**`, new `frontend/src/lib/canvas/agentCanvasTools.ts`, `packages/ide-templates/src/kits/parts/growthWorkforce.ts` (grants only).
**Accept.** A granted agent adds an object that appears on the board and in the room, attributed to it; an ungranted call is refused with a reason; MCP lists the tools; tests.

---

## Phase F — Paid schedules, run in the cloud

**Goal.** Paid plans schedule a session/canvas; each run executes in the cloud and consumes the plan's compute. Free plans run while open + "Run now".

**Facts.** No schedule entitlement; compute meter = `containerMinutesMonthlyPerSeat` (`api/src/domain/tenant/planLimitTable.ts`: Free 0 / Pro 500 / Teams 300), gate `api/src/application/credits/containerMinutesGate.ts`, recording `api/src/application/runtime/containerMinutes.ts` via `ManagedContainerDO`. Per-object schedule exists, unexecuted: `node.data.schedule` (`frontend/src/lib/canvasNodeAffordances.ts:109-145`, `TimingFields.tsx`). `creation_sessions` has no schedule fields; no session settings UI. Platform cron forbidden (`api/wrangler.toml` ~403, `api/src/noScheduler.regression.test.ts`, `docs/specs/zero-cost-platform.md` — amended 2026-12-09 for paid per-session alarms). Container images: `api/container` (no browser), `qa-container`/`stage-sandbox` (Chromium).

**Work.**
1. Entitlement: plan key for scheduled runs (allowed on Pro/Teams), usage metered as container minutes (no new meter).
2. Session + Canvas settings: session-level schedule (cron/interval + timezone + window) on `creation_sessions` (migration) with a settings UI; keep the per-object `schedule` as the object-level form; both feed one schedule model.
3. Executor: a per-session Durable Object alarm (no platform cron) — on fire, checks entitlement + minutes, starts a headless web-container Container DO (new image: `bfwc-launch` + headless Chromium loading the session with a service token), runs Play (phase D) / the runtime scheduler (phase B), stops; records minutes via `ManagedContainerDO`; writes a run record.
4. Update `noScheduler.regression.test.ts` to allow DO alarms for schedules while still forbidding `scheduled()`/`[triggers]`.

**Owns.** `api/src/domain/tenant/**` (plan key), `api/src/application/schedule/**` (new session schedule), new DO under `api/src/infrastructure/relay/`, `api/wrangler.toml` (DO + container entries), new `api/session-container/` image, `api/src/infrastructure/database/schema/canvas.ts` + migration (session schedule columns), `api/src/noScheduler.regression.test.ts`, frontend session settings UI (new component under `frontend/src/components/creation-sessions/` or canvas chrome), `frontend/src/components/creation-canvas/TimingFields.tsx`.
**Accept.** A Pro session with a schedule fires via its alarm (test with a fake clock), refuses when minutes are exhausted (402 path), records minutes; Free shows the upgrade path; UI localized in 5 locales; regression test updated.
