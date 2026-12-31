# Agent World: one 3D world for code, agents and the Canvas

Status: P0–P5 and the fidelity pass shipped (DONE.md, 2026-12-17). P6 shipped (DONE.md, 2026-12-17). P7 in progress (P7.1) and P8 open under `AE-G082`. Updated 2026-12-17.
Mockup: [`.builderforce/design/agent-world.html`](../../.builderforce/design/agent-world.html), built from `agent-world.src.html` by `node build-code-visualizer.mjs agent-world`.
Companion: [agent-world-systems.md](./agent-world-systems.md) owns the menu, sessions, object drill-in, agent runs and 3D models (`AE-G123`).
Gaps: `AE-G082` (this program) and `AE-G083` (broken ViewSpec seams). Supersedes the scattered parts of `AE-G059`, `AE-G057` §10 and `UX-07` that describe separate 3D scenes.

## 1. Decisions (user, 12 Dec 2026)

1. **Agent World replaces the old Agent World.** The isometric DOM office goes. Room customisation stays: furniture, layouts, `.room.json` download and upload, and Sell.
2. **It stays inside BuilderForce.** There is no Marketplace or npm plugin. Adapters for other agents (Claude Code hooks, an MCP `world_report` tool, Copilot through the extension API) ship in the VSIX.
3. **There is no chat inside Agent World.** The chat lives in the BuilderForce chat in VS Code.
   - Clicking a Lead switches that chat.
   - A question or approval from an agent shows as a card above the agent and in the **Needs you** list. It can be answered there or in the chat; the first answer counts.
4. **Buildings are components and floors are layers.**
   - The levels are World › District (package) › Building (component, drawn as a skyscraper) › Floor (layer) › Room (file) › code.
5. **Zoom drives flat ↔ 3D.**
   - Far out is a flat map; near is 3D, which is the default.
   - Flat items (board cards, documents, flows) lie on the 3D ground. 3D items (models, games, kiosks) stand up.
6. **The Canvas folds into the world.** Chat, Board, Room, App and Insights each become a place or object in it (mapping table in the mockup's design doc, §6).
7. **One world shows every chat.**
   - Each chat can be hidden with an eye toggle.
   - Drilling into a chat dims the others.
8. **Replay covers the live session or any GitHub commit or range,** through the same reducer.
9. **On the web the chat is the Canvas prompt, and its Lead is the Brain** (design doc §12–14).
   - The Brain runs Auto Flow with the same planner as the extension, moved into the shared Brain package. The web binds its own hand-off port: workforce agents run in the tab, assigned agents run on Builderforce, and board-card agents run with the card as their brief.
   - A reviewer on a different model reviews Make before it is called done. Publish stays a human action.
   - The current stage and its readiness are in the Brain's brief. The Brain asks to move on with a question ask, so the strip stays a sign, not a gate.

10. **Every view and modality has exactly one place (user, 12 Dec 2026).** All Visualizer views, VSIX surfaces and web Canvas/Studio surfaces fold into this one surface; nothing survives as a second surface for the same job. The full map is §4.5.
11. **Scanning is visible (user, 12 Dec 2026).** How the codebase becomes the world (scan, review, index, live updates, every load state) is shown in the world as surveying and construction (§4.6), not hidden in a drawer or a toast.
12. **One side panel, on the left, overlaying the world (user, 12 Dec 2026).** The rail, the inspector and every Visualizer drawer become tabs of ONE slide-out panel on the left that overlays the stage. Everything else is drawn in the world (§4.7).
13. **The World is the workspace; objects open in the panel; agents speak in the chat (user, 17 Dec 2026).** The World is always on screen. Every former usage, action or view is an object or place in it. Clicking one opens it in the ONE left slide-out panel over the still-visible World (§4.7, object mode). Agents never talk inside the World. Their messages, questions and replies are in the BuilderForce chat (decision 3); the World shows only their position, activity and ask cards.

## 2. What the Visualizer is today (inventory, 2026-12-12)

`packages/knowledge-graph-view` (kgv) has about 1,000 files, about 84k lines and 313 test files. It is source-only, and three, r3f, drei, troika and `@seanhogg/builderforce-memory` come in as peers.

| Area | Where | What it does |
|---|---|---|
| One stage | `stage/Stage.tsx` | A persistent R3F `<Canvas frameloop="demand">` on `@builderforce/stage3d/stage` `StageViewport`. It owns the only R3F import in the package. |
| Camera | `stage/rig/*` (1.5k lines) | Rig, gestures, NavControl, `useFlatTilt` (the 3D/Flat switch), `zoomBand` |
| Marks | `stage/marks/*`, `compute/tasks/markSet.ts`, `markPaint.ts`, `shapes.ts` | ONE `MarkSet` per graph, built in a worker. Lens, question and overlay changes are a `MarkPaint` patch. Shapes come from one registry. |
| Placements | `compute/tasks/placement/*` (60 files, 5.3k lines), `PLACEMENTS` | map, graph, 3d, mind, sequence, flow, system, heat, style and features. A camera is a placement, so switching camera tweens the same marks. |
| Labels | `stage/labels/*` | troika SDF labels and chips with level of detail |
| Drill and code | `stage/drill/*`, `stage/overlay/*` | Semantic zoom (system → class → method → code), CodeLayer, `codeDiff.ts` (LCS), CodePane and CodeDock, cards |
| Compute | `compute/*` | Worker, residency, LRU, codecs |
| Compare | `compute/compare/*`, `surface/compare/*` | `diffGraphs`, `unionGraph`, the restructure proposer, side mask, codemods |
| History | `delta/*`, `delta/history/*` | Run deltas, git history and before/after |
| Product surface | `surface/*` (186 files, 14k lines) | 11 cameras, 11 question ids, review runs, drawers, Fix, Simulate, working changes, ERD diagrams |
| Fallback | `ListFallback.tsx` | The DOM camera, for accessibility and machines without WebGL |

**Hosts**

- **VS Code panel.** `panels/visualizationPanel.ts` runs a singleton `builderforce.visualization` webview over `KnowledgeBridge`.
  - The protocol is in `knowledgeProtocol.ts` and `knowledgeDossierProtocol.ts`.
  - The graph is built off the host thread by `graphWorker.ts`.
  - The agent drives the view with the `visualizer_show` tool (`agent-tools/src/knowledge/visualizerTool.ts`, ViewSpec in `viewSpec.ts`) and `code_dossier`.
- **Web.** `creation-canvas/CanvasKnowledgeSurface.tsx` is loaded lazily on the Canvas stage. `@builderforce/knowledge-browser` supplies the graph.

**Measured problems**

1. **The agent's `visualizer_show` path has no receiver (AE-G083).**
   - The host posts `knowledge.view` and waits for `knowledge.viewApplied`.
   - Nothing in `clients/vscode/webview/src` or kgv handles either message or the `takeView` op, so every call ends in the broker's timeout.
   - kgv has no `viewSpec` prop. `CanvasKnowledgeSurface` passes `viewSpec` and `changes` anyway, and imports `WorkingChangesPort`, which `index.ts` does not export.
2. **Three 3D systems still exist** (`AE-G059`): the kgv stage, `world3d/WorldViewport` plus `Scene3D` (drei OrbitControls and rapier), and `model3d/Model3dViewport`. `stage3d` holds the room, avatars and walking, but not the kgv rig, labels or picking.
3. **Three diff implementations exist:** kgv `codeDiff.ts`, the webview's `visualization/diffModel.ts` plus `changeGraph.ts`, and the frontend's `lib/knowledge/changeHunks.ts`. There are also two code editors: Monaco and the kgv reader (`AE-G060`).
4. **Legacy renderers have not been deleted** (PRD 43 B8):
   - `graph2d/Graph2D.tsx` and `NodeCanvas.tsx`
   - `map/MindMap.tsx` and `MindBranches.tsx`
   - `surface/transit/StationMark.tsx` and `TowerMark.tsx`
   - `surface/PathStrip.tsx`
5. **Agents are invisible in the Visualizer.**
   - The old Agent World (`packages/agent-world`, a DOM isometric office) folds only `WorkforceEvent`.
   - Chat runs (`brain/brainRunHostProtocol.ts` `RunHostMessage`), ACP agents (`agents/acpRunMapping.ts`), subagents (`child/childRunHost.ts`) and approvals (`chat/confirmToolCall.ts`, `acp/modalPermissions.ts`) reach no world.
   - Manifest agents rendered in five separate UIs at the time of this inventory. [P4 and P5](../../DONE.md) added a shared agent layer and World shell.
6. **Size and heap.**
   - The webview `index.js` is 16.5 MB (`AE-G061`), and the launcher agents plugin has a 600 KB esbuild budget.
   - A Visualizer review exhausts the extension host's heap (`AE-G077`).
7. **The three-questions design (`visualizer-three-questions.md`) is only partly built.**
   - `visualizer.query` and `visualizer.save` exist in the spec only.
   - None of the 22 fundamentals has code.
   - 11 regions of `AE-G057` are open.

## 3. The core observation: the Visualizer's map IS Agent World's city

Agent World's levels are the Visualizer's semantic-zoom levels with agents added:

| Agent World | Visualizer (kgv) | Already in kgv |
|---|---|---|
| World (flat map ↔ 3D) | Map placement plus `useFlatTilt` | Yes: Map = Transit + Tower, flat home that tilts to extrude |
| District | System (directory, or DDD/layer grouping) | Yes, level 1 |
| Building (skyscraper) | Component / app | Partly: the Map draws stations and towers, not buildings with storeys |
| Floor | Layer inside a component (routes, service, data, tests) | **No:** layer exists as a grouping, not as a level |
| Room | File | Yes |
| Code on the wall | Code revealed in place (level 4) | Yes: CodeLayer and the docked pane |
| Agents walking to rooms | none | **No** |
| Questions and approvals above agents | none | **No** |
| Replay of commits | `delta/history` and compare (before/after over git history) | Yes, but presented as compare and not as a replay |
| Room, board, kiosks | none (those are canvas `world3d` and `room`) | **No** |

So consolidation does not put two apps side by side. **Agent World is the Visualizer's stage, with a World placement and three more layers (agents, asks, Canvas objects) on the same marks.** Every other Visualizer camera (Graph, Sequence, Flow, ERD, Heat, Mind, System, List) stays a camera of the same world. Agents keep their anchors when the camera changes: in Sequence they stand at their participant's lifeline, and in Flow they walk the edge they are executing.

## 4. End state

### 4.1 Packages (one owner each)

| Package | Owns | Gains | Loses |
|---|---|---|---|---|
| `@builderforce/stage3d` | The one 3D stage for every surface | From kgv `stage/`: the camera rig (orbit, flat tilt, semantic zoom bands, **walk mode** as a rig mode), picking and the pick grid, troika labels plus a projected-DOM plate layer with **declutter** (from the mockup's `declutterPlates`), the `--stage-*` token reader (from `KG_TOKENS`), and an instanced shell (floors, walls, openings that also emit colliders). Keeps: room, avatars (an instanced crowd for 50+ agents), seating and speech. | drei `OrbitControls` users; rapier outside lazy game worlds |
| `@builderforce/knowledge-graph-view` | Code structure: graph → MarkSet → placements, lenses, review, findings, compare, drill and code | A **`world` placement** (districts, skyscrapers with one storey per layer, rooms per file, an exploded interior), the **layer level** in semantic zoom, and a `ViewSpec` reducer (fixes `AE-G083`). History compare becomes the replay source. | `stage/rig`, `stage/labels`, picking and tokens (moved to stage3d); the B8 legacy renderers |
| `@builderforce/agent-world` | Agent activity: Protocol v1 types, **one reducer** for chat agents and workforce agents, the stream tracker, the ask model, the `AgentLayer` presentation (avatars, plates and ask cards over stage3d), and `AskCard` | `agent.joined/tool/status/said/message/waiting/answered/approved/left`, `file.changed`, `user.said`, `budget.updated`, and the existing `WorkforceEvent`s mapped onto them | `view.ts`, `geometry.ts`, `labels.ts`, `styles.ts` (the DOM office) |
| `@builderforce/code-editor` (`AE-G060`) | One `CodeSurface` (Monaco) in read, edit and diff modes, plus kgv symbol rails as decorations | The diff from `codeDiff.ts`; the three diff copies are deleted | `CodeLayer`'s own reader |
| `@builderforce/creation-canvas-contract` | `roomDesign` (unchanged format, so `.room.json` stays compatible) | Placement of Canvas objects in the world (`WorldPlace` for board cards, kiosks, creations) | |
| **`AgentWorldSurface`** (new, in `packages/agent-world/surface`) | The shell, shared by the VSIX and the web: rail (Needs you, Chats with eye and focus, Workforce, room designer), inspector (Agent, Code, Object, Events), timeline (Live or commit/range replay), breadcrumb, elevator, zoom rail | Composes stage3d, the kgv world placement, AgentLayer and the canvas object layer | |

Product code never forks a second renderer. The mockup's raw three.js is a design artefact only.

### 4.2 Data flow

```
VS Code host                                         Webview / web canvas
────────────                                         ────────────────────
BrainRunHost RunHostMessage ─┐
ACP SessionUpdate ───────────┤                        AgentWorldSurface
child runs / subagents ──────┼─► AgentWorldHub ──────► agent-world reducer ─► AgentLayer
approvals (confirmToolCall) ─┤   (Protocol v1,          (WorldState)            (avatars, plates, asks)
Claude Code hooks / MCP ─────┤    127.0.0.1 + token,                                │ anchors = slot ids
WorkforceEvent ──────────────┘    paths + ranges only)                              ▼
KnowledgeBridge (graph, review, dossier) ──────────► kgv compute worker ─► MarkSet ─► world placement
GitHub connection (commits, PRs) ──────────────────► replay source ──────► same reducer, own event list
ViewSpec (visualizer_show) ─────────────────────────► camera / select / dim / replay
```

- **Answers go back through one port.** `AskPort.answer(agentId, {approved|answer}, via)` resolves the same pending record the chat shows: one approval record, `lib/canvas/approvalInbox.ts`. The chat and the world both read it; the first answer wins and the other place updates.
- **Anchors.** An agent's `focus` is a graph id (a file or symbol). The AgentLayer asks the current placement for that slot's position, so agents follow any camera.
- **Replay.**
  - Live means the hub's event log.
  - A commit or range builds an event list from the commit's files, with attribution from commit trailers or the session that ran `git commit`. It folds through the **same reducer**.
  - The kgv history compare supplies the before/after shapes.

### 4.3 Hosts

- **VS Code.** `builderforce.visualization` becomes the Agent World panel; there is one panel and not two.
  - The launcher's agents plugin stops mounting the DOM office. It opens the panel, or lazily loads the same chunk inside the 600 KB budget, where the 3D chunk is a separate lazy module.
  - `visualizer_show` drives it.
  - The chat's Lead switch uses the existing chat-session command.
- **Web canvas.** `CanvasKnowledgeSurface`, `AgentWorldView` and the Room surface become one `CanvasWorldSurface` with the same `AgentWorldSurface`. The Canvas tabs Chat, Board, Room, App and Insights become places in the world, with flat fallbacks.
- **Accessibility and no WebGL.** The List camera stays, along with a textual Needs-you and agents list.

### 4.4 What the Visualizer's questions become in the world

| Visualizer today | In Agent World |
|---|---|
| Review run (`surface/run`) | A reviewer workforce: reviewer agents walk the buildings they are reading, in the same reducer, and findings appear as they land |
| Findings and lenses (heat, style, features) | Paint on buildings and rooms (the MarkPaint patch); a hotspot is a lit storey |
| Q2 clean-ups (restructure proposer, codemods) | A building under scaffolding. Before/after reuses the replay timeline: the "after" side is a proposed commit |
| Q3 fundamentals (22, not built yet) | Missing site services in a district (for example "no health check" or "no backups"). Each one is an ask card that offers a fix run |
| `code_dossier` (Who/What/Where/When/Why/How) | The Object/Code inspector of a room, with "When" linked to the replay commits |
| Doors, hallways, mazes (non-technical walk) | Walk mode: entry point is the door, the handler is the hallway, and the call tree is the maze of rooms |

### 4.5 Every view has one place (full inventory, 2026-12-12)

Sources: read-only inventories of `packages/knowledge-graph-view`, `clients/vscode` (src + webview) and `frontend/src` + mounted packages. "Panel" means a tab of the one left panel (§4.7). "Place" means a location in the world you fly to. A row's old component is deleted when its place ships (moved code keeps its tests).

**A. Visualizer cameras and navigation (kgv)**

| Today | One place in Agent World |
|---|---|
| Map (`transit`) and 3D cameras (`placeLevel`), Tower/CodeCity | The one world (no "World" label or view switch; there is only one): districts → skyscrapers → floors → rooms. Flat ↔ 3D is the zoom, not two cameras |
| System, Graph, Mind map, Heat, Style, Features, Flow, Sequence cameras | **Views** in the header; each is a placement of the same marks, agents keep anchors |
| List camera (`ListFallback`, the no-WebGL fallback) | **List** view; also the automatic fallback |
| Diagram picker (60+ UML/C4/BPMN/ERD/DFD/… diagrams, agent-run diagrams, import) | **Diagrams** in the Views menu: drawn as a flat blueprint on the ground of the selected district; `codeCity`/`sequence` route to their views |
| Level rail (System/Component/Class/Method/Line), semantic drill | **Elevator** (floors) + **breadcrumb** (World › District › Building › Floor › Room › code) |
| Code hierarchy pane (architecture / filesystem / picture), `PathStrip` journey | **Places** panel tree (architecture or folders) + the journey drawn as a route on the ground |
| Search, Pinpoint (screenshot → code) | Header **search**; Pinpoint is its camera button. Hits light their rooms |

**B. Questions, lenses, paint**

| Today | One place |
|---|---|
| 11 questions (where, wrong, untested, patterns, changed, callers, copied, unused, claims, layers, knowledge) | **Question chip** in the world HUD (primary + More). The answer is paint on buildings/rooms; the count shows on the chip |
| 10 lenses, 9 overlay metrics, presets (risk, quality, activity, ownership), building height (lines/parts/changes) | **Colour by** chip + **Height** chip. Same MarkPaint patch |
| Compare (baseline, snapshot, restructure, commit), TimeSlider | The **timeline**: Live, a commit, a range, or "compare to"; the after side of a restructure is a proposed commit (scaffolding) |
| Findings pins, tower highlight | Pins on rooms; a hotspot is a lit storey |

**C. Visualizer drawers and sheets → left-panel tabs, each with a place**

| Drawer / sheet | Panel tab | Place in the world |
|---|---|---|
| Reviews (Review/Runs/Server/Diagnostics, schedule, past reviews) | **Reviews** | The **site office** at the edge of the city (construction, §4.6) |
| Coverage | Tests | **Test lab**: untested rooms show bare walls |
| Patterns / anti-patterns | Patterns | Painted storeys; "See it restructured" = scaffolding |
| API (endpoints, try it, OpenAPI) | API | **Gateway** on the city edge: one gate per endpoint |
| Domains (organize folders) | Domains | Re-zoning the districts (drag a building to a district) |
| Fix queue (fix flow, checks, before/after) | Fix | **Workshop** crew at the building; before/after on the timeline |
| Simulate (step a path) | Simulate | A walker steps the route room by room |
| Agent runs (history, findings) | Agents › History | Replay of that run on the timeline |
| Changes (uncommitted files, hunks) | Changes | Construction tape on changed rooms; diff on the room's code wall |
| Node sheet, Trace, Insights panel, answer-as-of | **Selected** tab (what you clicked) | The object stays lit; Copy as Mermaid in its menu |

**D. VS Code extension surfaces**

| Today | One place |
|---|---|
| `builderforce.visualization` panel: Knowledge / Canvas / Changes switch | **The Agent World panel** itself; Knowledge = the world, Canvas = its places, Changes = Changes tab + tape |
| `builderforce.auditResults` (`CodeAuditVisualizer`, also titled "Visualization") | The same panel opened with a ViewSpec (security/duplication question, compare); panel deleted |
| `/launch` launcher page's Agent World (DOM office, approve/assign/kickoff) | Opens the panel (or lazy-loads the same chunk); DOM office deleted |
| Project 360 panel (health wheel, gaps, who is working) | **Insights kiosk** › Health; "who is working" = the agents in the world |
| Board panel, Project page (backlog, PRDs, roadmap, retros, poker) | **Board** place: cards lie on the ground; documents are flat objects |
| Chat `SubagentStrip`, run-delta cards, interrupted runs | Stay in the chat (decision 3); the same runs are agents in the world and replays on the timeline |
| Approvals: `confirmToolCall` / ACP `modalPermissions` modals, run confirm card, Inbox "Needs you" tree, phone approvals | **AskCard** over the agent + **Needs you** tab, one approval record; the modal remains only when no world is open |
| Native trees (Work sessions/tasks, Changes, Local work) | Remain VS Code chrome as entry points; each opens/focuses the world on the same record (no second view of the data) |
| Scan, review, index, schedule, packs, traces | **Construction** (§4.6); the site sign is the one status (there is no status bar item today) |

**E. Web Canvas and Studio**

| Today | One place |
|---|---|
| `chat` surface, composer | The **prompt** at the bottom centre (decision 9); its Lead is the Brain in the world |
| `graph` (React Flow board), `ideas` | **Board** place: cards and ideas lie on the ground in Flat; the board is the flat view of that place |
| `knowledge` (`CanvasKnowledgeSurface`) | The world itself (merged) |
| `room` (look / walk / design, designer rail, stations, roster, media, diorama) | **HQ** interior: Look / Walk / Design modes; designer in the left panel (Room tab) with Sell, Download/Upload `.room.json`; stations become the kiosks below |
| `app` (preview/code/data, devices, right tabs voice/files/media/versions/agent/train/publish/state, terminal/output/problems/console, runtime) | **App kiosk** (Make): preview with device switch; Code opens the room's code wall (one `CodeSurface`); Data = the **Data tank**; Terminal kiosk; right tabs become left-panel tabs while the kiosk is open |
| `operate` (deployments, releases, people reached) | **Operations yard** (Run) |
| `insights`, `sessions` (visitors/replays), room MetricsBoard/WidgetStand | **Insights kiosk** (Measure) with a Visitors screen |
| `launch` (prove, publish, sell, tell), Publish/Releases/Game/Talktrack panels, `SellInMarketplace` | **Launch pad** (Reach): one Publish flow |
| Object surfaces page, site, form, calendar, facilitate (flat) | Flat objects on the ground; entering one opens its editor in place |
| Object surfaces play, world, scene3d, model3d (3D) | 3D creations standing on plinths; entering one opens it on the same stage (`world3d`/`model3d` move onto stage3d) |
| Phases Idea/Make/Run/Measure/Reach, view bar (board/preview/code/data/runs/insights) | **Stage strip** in the header; each stage flies to its place (Board, App, Operations, Insights, Launch pad) |
| Dock panels (files, outline, environments, miro, social, ads), history, present mode | Left-panel tabs; history = the timeline; present = a camera tour |
| Studio home, Studio lens, legacy `StudioProject` IDE (retired; `/studio` redirects to `/create`) | Studio home = the canvas library composer; Studio lens = deleted; legacy IDE deleted |
| Preview "Agents" toggle (`AgentsView`/`AgentWorldView`), room `agentStation`, `AgentWorkforceSection`, roster chips | **AgentLayer** + Agents tab (one drawing of agents, not five) |
| `ProjectRunDeltas` / `RunDeltaSlideOut`, `/projects/[id]/360` | Replay on the timeline; Insights kiosk › Health |

**F. Duplicates removed by this map**

- One Visualizer shell instead of five hosts' chrome (web canvas, web code audit, VSIX, Chrome side panel keep only their **source ports**).
- One diff (`code-editor`) instead of four (kgv `codeDiff`, VSIX `diffModel`/`changeGraph`, web `changeHunks`, `FileChangeViewer`).
- One drawing of agents instead of five; one Publish flow instead of six; one builder workspace chrome instead of two; one 3D stage instead of three.

**Out of this surface (org level, not project level):** `/insights` lenses, `/workforce` tabs, `/dashboard`. They stay pages, but their widgets appear in the Insights kiosk, and their 2D/3D renderers (`Canvas3DView`, `DependencyGraph`, `ManagerCanvas`, `WorkflowDagView`, `ValueStreamGraph` 3D) move onto stage3d in P8.

### 4.6 Scanning is construction

How a repository becomes the world, at every level the code has today:

| What runs today | Where (VSIX / web) | In the world |
|---|---|---|
| **Choosing a root** (`scopes`, `selectRoot`, newest/painted/selected) | both | Each reviewed folder is a **site**; the project menu lists sites; a container folder is several islands |
| **Workspace scan** (`codebaseScan` → `.builderforce/context.yaml`, `project-map.md`, grounding) | VSIX | **Survey**: district plots are pegged out on flat ground with their names before any building exists |
| **Review run** steps: Count → Start the workers → Read and save → Map the code → Judge → Update the map and upload | both (web: browser worker; cloud repo map for a linked GitHub repo) | **Construction**. Count = surveyor flags with file counts per plot; workers = a reviewer crew walks in; Read and save = buildings rise storey by storey with scaffolding and a crane on the one being read; Map the code = roads draw between buildings; Judge = inspectors paint findings; Upload = a courier to the Server depot. The **site sign** at the city gate shows step, files done / total, rate, ETA and Stop |
| Confirm step (Files / Unchanged / Left out, What changed vs Everything again, time estimate) | both | A **plan card** on the site sign (an ask of kind question): Start / Change |
| First review welcome card (history, keep current) | both | An **empty lot** with the welcome card standing on it |
| Keep current (after commit / nightly / ask), unattended runs | VSIX | A small **maintenance crew** visits out-of-date buildings; a marker on the timeline |
| Background indexer L0–L3, live patches, growth re-read | VSIX | **Street level of detail**: L0 outlines, L1 rooms, L2 roads, L3 analysis; a patched room flickers and rebuilds |
| Changed since review | both | Buildings with **dashed outlines**; ask "Update review · N files" |
| Server sync, upload queue, not stored | both | The **Server depot**: queued couriers, a retry ask on failure |
| Truncated graph (`outline`/`cut`) | both | Far districts as outlines with "+N not loaded"; Show all |
| Data sources (traces, coverage, OpenAPI, CODEOWNERS) and web directory sources (VFS, upload, Cloud Drive, linked repo) | both | **Sources kiosk** at the site office |

Load and error states are states of the site, each with one action:

| Status | The site shows | Action |
|---|---|---|
| loading (with "Now: {phase}", slow after 10 s) | Fog lifting as plots draw in; phase on the site sign | Copy diagnostics after 10 s |
| idle (run-gated host) | A **barrier gate** across the city entrance | Run |
| empty | An empty lot with the welcome card | Review a folder |
| not-here | A **ghost blueprint** of the server's copy | Use the server's copy / Review here |
| error, load-failed | A closed road sign | Retry |
| stale (last seen, updating) | The world in blueprint tint; "Updating…" on the sign | none |
| refreshFailed | Blueprint tint stays; "Couldn't update" | Retry |
| layout pending, view crashed | Cranes swinging / a cordoned-off view | Back to the world |

### 4.7 The shell: one left panel over the world

- **Header:** project/site menu, stage strip, Views, search, More. The header carries **no status chips** (user, 12 Dec 2026): no "Site: Loading…" or Review chip, and no Running/Restart or Publish. Scan and review status lives on the site sign in the world and in the left panel's site information (its Overview/Reviews tab). Run and publish controls live in the object panel.
- **World HUD:** breadcrumb, question chip, Colour by, Height, "+N not in this view".
- **One left slide-out panel overlaying the stage** (chevron, `[` to toggle, remembers its tab): Needs you, Chats (eye, focus), Agents, Selected, Reviews, Changes, Places, and per-place tabs (Room design, Tests, Patterns, API, Domains, Fix, Simulate, App tabs). Opening a place or clicking an object switches the tab. There is no right-hand inspector.
- **The world is built from the Editor's files; there is one Editor (user, 12 Dec 2026).**
  - On the web, a website the user creates appears in the world straight from the files in the Editor, the same as a repo does in the VSIX. There is no separate preview model.
  - There is exactly one code editor everywhere. Opening a file from the world, from a site or from an agent's trail opens that same Editor (in the left panel). There is no second, per-surface editor.
- **Each website is its own site (user, 12 Dec 2026).**
  - Two or more websites in one project are separate sites in the world: separate lots, each with its own buildings and its own sign.
  - Agents can build in either site, and their avatars walk to the site whose files they are editing.
  - A site stays collapsed: buildings only, not running, no preview. It starts only when the user clicks it and chooses Expand / Run. That opens it in the object mode below.
- **Opening an object never replaces the world (user, 12 Dec 2026).** Clicking a website, app, game, document or other creation opens it in the same left panel in a wide, resizable **object mode** over the still-visible 3D world (its kiosk or plinth stays lit behind it). The object's controls live in that panel's own header and nowhere else: the ONE Play/Stop for that runnable object, Publish, the address bar, device switch, Select to edit, and Problems / Terminal at its foot. The panel header also has **Open in new tab**, which opens the live URL in a browser tab, and **Full screen**. Full screen expands the object over everything; its X returns to the panel. There is no "Back to the world" control, because the world stays visible beside the panel. The panel closes with its X at every width, including 360 px. The global header carries no Stop or Publish. Closing the panel returns to the world, and the object keeps running if it was running.
- **Bottom:** the timeline (Live / commit / range / compare), and on the web the prompt at the bottom centre.
- **Over agents:** ask cards; compact pills outside the World view.

### 4.8 Every object shows how to use it (user, 12 Dec 2026)

Nothing in the world is interactive without a visible handle. One affordance grammar applies to every object.

| Layer | What the person sees | Rule |
|---|---|---|
| Hover | A rim outline in `--stage-focus` and a pointer cursor; a tooltip with the name and the primary verb ("Open", "Enter", "Run", "Answer") | Every pickable object; never on decoration |
| Handle | A small icon badge pinned above the object: the type icon, and the primary verb as text when there is room | It shows at mid zoom; it collapses to a dot when far and expands to the action bar when near. It goes through the same declutter as the plates |
| Select | A ground ring and a contextual action bar (icon + text chips) anchored to the object | Examples: building: Enter, Code, Who changed, Review. Site: Run/Stop, Open, Code, Publish. Agent: Chat, Follow, Pause. Ask: Approve/Deny or Answer. Kiosk/board card: Open. Door: Enter. Elevator: floors |
| Edit (Design mode only) | A drag grip, plus a move/rotate gizmo on furniture, board cards and placed creations | Hidden outside Design mode |
| Navigation | On-screen controls (zoom +/−, reset view, compass, Flat↔3D) and a "?" help button | These replace the long hint line. A three-step coach overlay ("Drag to turn · Scroll to zoom · Click anything with a badge") shows once per person |
| Touch | Tap selects, long-press opens the action bar, two fingers orbit | Hit targets are ≥ 32 px with a mouse and ≥ 44 px on touch |
| Keyboard / a11y | Every handle is a real projected DOM button. Tab cycles the objects in view, Enter runs the primary verb, and Esc clears the selection | The List camera stays the full non-visual equivalent |

Handles, action bars and panels come from the **one design system**: the same tokens, icon set, chip, button, plate and card components on the VSIX and the web. There are no world-only one-offs.

### 4.9 One design system (`AE-G087`, 12 Dec 2026)

`@builderforce/design-system` (a source-only package) is the only owner of these:
- tokens: one `--bf-*` vocabulary in the brain-ui/web dialect (`-text-muted`, `-success`, `-warning`, `-danger`, `-surface-2`, `-on-accent`), plus `--stage-*` for the 3D world, a UI type scale (11/12/13/14, never below 11 px for text), spacing, radius, motion, z-index and breakpoints, all in dark and light;
- the one icon registry;
- the class contract (`.ds-btn`, `.ds-chip`, `.ds-plate`, `.ds-card`, `.ds-tab`, `.ds-tip`, `.ds-toolbar`);
- the shared states: hover, selected via `aria-*`, disabled, and one outline focus ring;
- the React primitives (Button, Badge/Chip, Icon, Surface, Tabs, Tooltip, Toolbar, Plate).

The VSIX maps the tokens onto `--vscode-*`. The 3D stage reads colours through the one token reader. The mockup uses the same names and sizes, so what is designed is what ships. Controls use `--bf-ctl-size`: 32 px, or 44 px on coarse pointers.

## 5. Plan (order matters; each phase leaves everything working)

| Phase | Scope | Deletes | Gate | Status |
|---|---|---|---|---|
| **P0** Fix the broken seams (`AE-G083`) | A kgv `viewSpec` prop plus a reducer that applies a ViewSpec (camera, select, dim, lens, colourBy) and reports `knowledge.viewApplied`. The webview handles `knowledge.view` and `takeView`. Export `WorkingChangesPort`. Declare `changes`. | none | `visualizer_show` round-trips in the VSIX and through `?view=` on the web | Shipped (DONE.md) |
| **P1** Protocol and hub | Protocol v1 types and the extended reducer in `agent-world`. `AgentWorldHub` in `clients/vscode/src/agentWorld/` with adapters for RunHostMessage, ACP, child runs, approvals and WorkforceEvent. The MCP `world_report` tool and the Claude Code hooks plugin. | none | Recorded chat runs fold to the same state the mockup shows | Shipped (DONE.md) |
| **P2** One stage (`AE-G059`) | Move the kgv rig, labels, picking and tokens into stage3d. Walk becomes a rig mode. `world3d`, `Scene3D` and `Model3dViewport` move onto `StageViewport`. | the per-surface `<Canvas>` roots, drei OrbitControls | kgv's 313 tests run **unchanged**; the canvas room still walks | Shipped (DONE.md) |
| **P3** World placement | Add the layer level to semantic zoom. The `world` placement: districts, skyscrapers with storeys, rooms, exploded interior, elevator. The Map camera becomes the World. | `StationMark`, `TowerMark`, `PathStrip` | Mockup geometry matches in headless screenshots at 1600, 1220, 760 and 360 px, dark and light | Shipped (DONE.md) |
| **P4** Agents and asks | `AgentLayer` (instanced crowd, plates with declutter, tethers), `AskCard` (overlay, panel, agent), `AskPort` on the approval inbox, chat visibility (eye) and focus dimming | `agent-world` `view.ts`, `geometry.ts`, `labels.ts`, `styles.ts` | An approval answered in the world releases the run; answered in the chat, the world updates | Shipped (DONE.md) |
| **P5** Shell and hosts | `AgentWorldSurface` (§4.7): the ONE left slide-out panel (Needs you, Chats, Agents, Selected, Reviews, Changes, Places and per-place tabs; no right inspector), timeline with Live/commit/range replay, the construction site sign and site states (§4.6) driven by the existing review/load state machines. Every row of §4.5 D–E gets its place; `auditResults`, Project 360, the board panel and the Visualizer's Knowledge/Canvas/Changes switch are deleted. The VSIX panel and the web `CanvasWorldSurface` use it. The launcher plugin opens it. ViewSpec gains `chat`, `agents` and `replay`. | `AgentWorldView.tsx`, `CanvasKnowledgeSurface` (merged), the launcher DOM mount | One component and one experience on both hosts | Shipped (DONE.md) |
| **P6** The Canvas folds in | Room designer, board cards on the ground, kiosks (App, Insights, Terminal), sources, creations, the game portal | the remaining `world3d` scene code | Canvas tabs reach the same objects; `.room.json` round-trips unchanged | Shipped (P6.1–P6.4, DONE.md 2026-12-17) |
| **P7** Questions in the world | Review as a reviewer workforce, findings as paint, clean-ups as scaffolding plus a proposed-commit replay, fundamentals as asks | the separate review drawer flow | The three questions answered without leaving the world | In progress (P7.1) |
| **P8** Retire and measure | `Graph2D`, `MindMap` and the other B8 deletions, one `CodeSurface` (`AE-G060`), the three diff copies merged into one, chunk splits for `AE-G061` | the legacy renderers | Bundle budget, 60 fps with 50 agents and 5k marks, no heap regression (`AE-G077`) | Open |

The plan assigns one implementation brief per phase through P5 and four per phase for P6–P8 (§5.1). Each Sonnet brief gets a fresh review of the whole diff (Opus for P1's hub security and P2's cross-package moves).

### 5.1 Remaining work, brief by brief

Each brief is one pass with its own gate. A brief that deletes files deletes them only once nothing imports them.

| Brief | Scope | Gate |
|---|---|---|
| **P6.1** Room design tab | Shipped 2026-12-17. The World's Room design tab renders only `RoomDesignerRail` (`room/WorldRoomDesignTab.tsx`) against the shared `useRoomDesign` reading; no second 3D scene. `stage/CanvasRoomStage.tsx` is deleted. Known follow-up: a piece selected in the World and a piece selected in the rail are separate selections. | `.room.json` download, upload and save round-trip unchanged; a furniture move in the World shows in the rail |
| **P6.2** Board cards on the ground | Shipped 2026-12-17. Every board card lies on the ground as a World object (`stage/BoardAgentWorld.tsx`). A card with an authoring surface opens that surface; a card that IS its object (note, task, metric…) opens its own board face (`CanvasNodeFace` through `renderThreeDCard`) in the object panel (`stage/useBoardCardPanelView.ts`). Opening any other place closes the card. | Opening a card uses `ObjectPanel` (`stage/BoardAgentWorld.cards.test.tsx`) |
| **P6.3** Kiosks | Shipped 2026-12-17. App, Insights, Operations and Launch already open in the object panel (`useObjectView` / `useSurfacePanelView`). The Terminal kiosk is added: it stands when the board has an app and opens that app on its terminal (`openAppPanel`, the Ctrl+` door). | Each kiosk opens its panel in the object panel |
| **P6.4** Sources, creations, game portal | Shipped 2026-12-17. `CanvasPlaySurface` and `CanvasWorldView` (`world` / `play` objects) open through the object panel (object-scoped surfaces in `useSurfacePanelView`). `CanvasRoomSurface.tsx` and everything only it used are deleted (room level stage, roster, fallback, media, diorama, seat mark, `RoomStations`, mode bar, room creation items, mesh model, `LoadFailureBoundary`) with their tests. `world3d/{Scene3D,WorldViewport,LazyWorldViewport}.tsx` stay: they are the runtime of a `world` / `play` creation drawn inside the panel and already sit on stage3d's `StageViewport` (P2); their removal moves to P8.1. | Canvas tabs reach the same objects; nothing imports the deleted files |
| **P7.1** Reviewer workforce | Shipped 2026-12-17. A live review run's workers (`lanesOf` of the active phase, published as `GraphChrome.reviewCrew`) stand in the World as crew agents (`agent-world` `reviewCrew.ts`): each walks in at the city gate, stands at the file it reads, and leaves when its lane or the run ends. A replay or scrub shows no crew. | A review run shows as agents in the World |
| **P7.2** Findings as paint | Findings shown as paint on buildings | Each finding is reachable from its building |
| **P7.3** Clean-ups | Clean-ups shown as scaffolding, with a proposed-commit replay | A clean-up replays before it is accepted |
| **P7.4** Fundamentals as asks | Fundamentals shown as ask cards. Deletes the separate review drawer flow | The three questions answered without leaving the World |
| **P8.1** Retire renderers | Delete the legacy renderers (B8 list) and `world3d/{Scene3D,WorldViewport,LazyWorldViewport}.tsx` once `world` / `play` creations draw on the World's own stage | Nothing imports them |
| **P8.2** One `CodeSurface` | One `CodeSurface` (`AE-G060`), one diff copy instead of three | One code editor and one diff on both hosts |
| **P8.3** Chunk splits | Chunk splits for `AE-G061` | The 3D chunk stays lazy on both hosts |
| **P8.4** Measure | Bundle budget, 60 fps with 50 agents and 5k marks, no heap regression (`AE-G077`) | The three budgets measured and met |

## 6. Risks

- **Readability for non-technical users.** Many agents, plates and asks crowd the world. Mitigations: declutter, compact pills beyond the first ask, chat focus dimming, and level of detail by zoom. The mockup is the reference.
- **Performance.** Instanced avatars and marks; the DOM plates only for the visible top N; `frameloop="demand"` with a ticking clock only while something moves.
- **Bundle.** The 3D chunk stays lazy on both hosts. The launcher plugin never statically imports it.
- **Security of the hub.** It binds to 127.0.0.1 with a per-session token. Events carry paths and ranges only, and the hub reads diffs itself, so file content is never accepted from adapters.
- **Consolidation rule.** Moved code keeps its tests unchanged. Every move deletes the old copy in the same pass.

## 7. What the World does not cover

The World is how agents and the project are *seen*. It is not the agent runtime, factory or evaluation work in [03-AGENT-VIRTUALIZATION.md](../roadmap/03-AGENT-VIRTUALIZATION.md).

| AVR entries | Relation to the World |
|---|---|
| AVR-17 | The World *is* the delivery |
| AVR-04, AVR-06, AVR-07, AVR-08, AVR-09 | Partial: the World shows manifest agents, tool use, messages (through the chat), memory and checkpoints, but does not implement them |
| AVR-02, AVR-03, AVR-10–15, AVR-18, AVR-19 | Runtime, factory and evaluation work outside the World |

Finishing P8 does not finish 03-AGENT-VIRTUALIZATION. As of 2026-12-17 none of the 19 entries has passed its acceptance test.
