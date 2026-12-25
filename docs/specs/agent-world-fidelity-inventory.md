# Agent World fidelity inventory: mockup vs live

Compiled 2026-12-15 from a read-only audit.

The master reference is the standalone mockup `.builderforce/design/agent-world.html` (4,628 lines; three.js r185 inlined at lines 944-957). This document lists every visual and interactive feature the mockup shows and compares each against the live code.

## How to read this

**Mockup references.** `M:n` is a line in `.builderforce/design/agent-world.html`:

| Lines | Contents |
|---|---|
| 7-579 | CSS |
| 581-943 | Markup |
| 958-4626 | Script |

**Live references.** Paths are relative to `Builderforce.ai/` and use these prefixes:

| Prefix | Path |
|---|---|
| `KGV/` | `packages/knowledge-graph-view/src/` |
| `AW/` | `packages/agent-world/src/` |
| `S3D/` | `packages/stage3d/src/` |
| `FE/` | `frontend/src/components/creation-canvas/` |
| `VS/` | `clients/vscode/webview/src/visualization/` |
| `DS/` | `packages/design-system/src/` |

**Status values.**
- **PRESENT**: matches the mockup.
- **PARTIAL**: exists, but differs; the Gap column says how.
- **MISSING**: absent.
- **IN PROGRESS ELSEWHERE**: being fixed separately (the header row and the app preview).

**Mount chain.** Both hosts mount the same shell, `KGV/viewSpec/AgentWorldSurface.tsx`.
- Web: `FE/stage/CanvasSurfaceStage.tsx:200` → `FE/stage/BoardAgentWorld.tsx` → `FE/stage/CanvasWorldSurface.tsx`.
- VSIX: `VS/AgentWorldHost.tsx:194`.
- The shell's stage is `KGV/stage/Stage.tsx:347`, which is one R3F `<StageViewport orthographic>` from `S3D/StageViewport.tsx:10`.
- Inside that viewport, the world level adds:
  - `WorkspaceSite`: `KGV/stage/Stage.tsx:349`, defined in `KGV/stage/agents/WorkspaceSite.tsx`.
  - `AgentMeshes`: `KGV/stage/Stage.tsx:350`, defined in `KGV/stage/agents/AgentLayer.tsx:48`.
  - DOM plates: `KGV/stage/Stage.tsx:354`.

## Why it looks flat, grey and blue (root causes)

1. **Nothing in the world is lit or shadowed.**
   - Landmarks and agents use `MeshBasicMaterial`: `KGV/stage/agents/WorkspaceSite.tsx:15,38,46,55` and `KGV/stage/agents/AgentLayer.tsx:52`.
   - Code marks use a custom Lambert GLSL term (`KGV/stage/lighting.ts:14-19`), not three.js lights.
   - No shadow map, no fog and no ground plane exist anywhere in the world path. The mockup sets all of them up at `M:1530-1545` and `M:1714`.
2. **The web host repaints the world in board ink.**
   - `FE/CreationCanvas.module.css:31-35` overrides the world tokens with board tokens:
     - `--stage-bg` becomes `--canvas-board` (`#F1F5F9`).
     - `--stage-envelope` becomes `--canvas-muted` (a text grey).
     - `--stage-accent` becomes `--canvas-accent` (blue).
   - So every building body is grey and every roof cap is blue (`AW/worldPlacement/layout.ts:76,104`).
3. **There is no per-object or per-agent colour.**
   - The mockup gives each agent a palette colour (`M:1163`, `PALETTE`). It also gives each website a roof colour (`#ff7a59`, `#5ad1c9`, `M:1133-1134`) and each place fixed materials (`M:2704-2712`).
   - Live: all agents are `worldAccent` (`KGV/stage/agents/AgentLayer.tsx:72`), and `WorldAgent` has no colour field (`AW/activityModel.ts:5-33`).
4. **Nothing moves.**
   - Agent instance matrices snap when the layout recomputes (`KGV/stage/agents/AgentLayer.tsx:66-85`). There is no walk cycle, working pose, idle, spark, envelope, crane or drone loop.
   - The mockup's per-frame loop is at `M:3568-3729` and `M:2826-2856`.
5. **Most in-world cards were never built.**
   - The website lot sign ("WEBSITE shop-site · Running · …") exists only as prose: `KGV/viewSpec/DesignDoc.tsx:206`, added in `ada26e22f`.
   - Agent plates show the name only (`KGV/stage/agents/AgentLayer.tsx:117-119`).

**History.** No commit removed world lighting, shadows, walk animation or lot cards; `git log -S` finds no trace of them, so they were never ported. Three commits are relevant:
- **`0fddc220c`** (2026-12-14): it deleted the isometric DOM office (`AW/geometry.ts`, `frontend/src/components/workforce/AgentWorldView.tsx`). It also replaced the per-part, shadow-casting avatar boxes with the merged `AVATAR_BODY` geometry. That merge is why figures cannot swing their limbs today.
- **`ada26e22f`** (2026-12-15): it added the HUD, the zoom rail and the ObjectPanel footer.
- **`46f9720b2`** (2026-12-08): it moved the Room meshes (lit, shadowed `RoomFurnitureMesh`, `PlayerAvatar`) to `S3D/room/`. They are available to reuse but are not used by the world.

**A note on the brief.** It names the mode control "Look / Walk / Ride". The mockup's third mode is **Design** (`M:604`), and the live control matches (`KGV/viewSpec/worldMode.ts:25-29`). "Ride" exists in neither.

---

## 1. Renderer, lighting, shadows, fog, post-processing

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| WebGL renderer with MSAA anti-aliasing | M:1532 | KGV/stage/Stage.tsx:347 (`antialias:false`); marks AA in shader `KGV/stage/marks/shader.ts:1-16` | PARTIAL | Three meshes (landmarks, agents) render aliased. Enable `antialias` at world level or add FXAA for non-mark meshes. |
| Pixel ratio capped at 2 | M:1533 | S3D/StageViewport.tsx:10 (`dpr=[1,2]`) | PRESENT | — |
| Shadow map, PCF soft, 2048², ortho frustum ±45 | M:1534, M:1540 | none on any stage (the Room's own scene is gone: HQ's pieces render in the world through KGV/stage/world/hq/HqRoomLayer.tsx, and S3D/room/RoomFurnitureMesh.tsx marks them `castShadow`/`receiveShadow`, but no stage turns a shadow map on) | MISSING | Enable `gl.shadowMap` (PCFSoft) on the world stage; sun casts; landmarks/agents/buildings cast and receive. |
| `castShadow`/`receiveShadow` on every box and cylinder | M:1511-1512 | none (fake contact-shadow quad in KGV/stage/marks/shader.ts) | MISSING | Default cast+receive in the landmark/figure builders; ground and plates receive. |
| Hemisphere light (sky white, ground #445566; 1.2 dark / 1.3 light) | M:1538, M:1720 | GLSL approximation KGV/stage/lighting.ts:14-19; `worldPalette()` AW/worldPlacement/theme.ts:27-34 is never called | PARTIAL | Add a real `HemisphereLight` driven by `worldPalette(theme)`; keep the GLSL term in sync with it. |
| Directional sun at (22,40,18), 1.8 (1.7 dark / 1.9 light) | M:1539-1541, M:1720 | KGV/stage/lighting.ts:9 (`SUN_DIR [7,14,9]`, Lambert only) | PARTIAL | Add a three.js `DirectionalLight` at the mockup position with the theme intensity, and align `SUN_DIR`. |
| PBR materials (`MeshStandardMaterial`, roughness .75, metalness .04) | M:1510 (`mat()`) | `MeshBasicMaterial` in KGV/stage/agents/WorkspaceSite.tsx:15 and KGV/stage/agents/AgentLayer.tsx:52 | MISSING | One shared `worldMat(color, opts)` factory (standard material). |
| Ground plane 300×300, `--stage-ground`, receives shadow | M:1542, M:1715 | none; canvas transparent, background is CSS | MISSING | Add a ground mesh at y=0 in `--stage-ground`. This is the "dark navy ring" context the plaza sits on. |
| Scene background `--stage-bg` | M:1714, M:9, M:16 | DS/tokens.css:79 (`var(--bf-surface)`); web overrides to `#F1F5F9` at FE/CreationCanvas.module.css:31 | PARTIAL | See §2: the world must not inherit the board colour. |
| Fog `--stage-fog`, near 90, far 220 | M:1714 | token at DS/tokens.css:92,130, read by nothing | MISSING | Add `scene.fog` plus a fog term in the custom mark/plane/room shaders (they bypass three's fog chunk). |
| Fog lifts while loading (24→90, 84→220 eased) | M:2830 | KGV/viewSpec/StageVeil.tsx card overlay instead | MISSING | Animate fog near/far from the site status. |
| Texture colour space sRGB, anisotropy 4; screens `toneMapped:false` | M:1514, M:1586 | no textures in world | MISSING | Comes with §3 kiosk and card textures. |
| Post-processing (bloom, SSAO, outline) | none in mockup | none | PRESENT | Parity: the mockup uses none either. |
| Theme flip retints scene, lights and handles | M:1711-1722, M:2406-2412, M:2802, M:2981 | S3D/tokens/useStageTokens.ts (re-reads on `data-theme`) | PRESENT | Light intensities must also flip once real lights exist (`worldPalette`). |
| No-WebGL message | M:631, M:1531 | KGV/viewSpec/AgentWorldSurface.tsx:252 (`aw-nogl`) | PRESENT | — |

## 2. Colours and palette tokens (dark and light)

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| `--stage-bg` `#0d1014` / `#eef1f5` | M:9, M:16 | DS/tokens.css:79 `var(--bf-surface)` (both themes) | PARTIAL | Use the mockup's dedicated world background, darker than the surface in dark mode. |
| `--stage-ground`, `-district`, `-envelope`, `-grid`, `-road`, `-plaza`, `-wall`, `-fog` | M:11-12, M:18-19 | DS/tokens.css:84-92, 123-130 (same values) | PRESENT | Values match; ground and fog are unread (§1). |
| `--stage-room-floor` `#2a3340` / `#e9edf2` | M:12, M:19 | DS/tokens.css:102 `#1e2430`, :140 `#c9d1de` | PARTIAL | Align values. |
| `--stage-focus` `#8fd3ff` / `#0a58ca` | M:13, M:20 | DS/tokens.css:96,136 (`color-mix` of accent) | PARTIAL | Use the mockup's cyan focus, which separates hover/selection from the blue accent. |
| `--stage-glass` `.88` dark / `.92` light | M:13, M:20 | DS/tokens.css:93,131 (88% both) | PARTIAL | Light glass `.92`. |
| `--stage-shadow` | M:13, M:20 | DS/tokens.css:94,132 | PRESENT | — |
| `--stage-add-bg` / `--stage-del-bg` (diff line backgrounds) | M:12, M:19 | not defined in DS/tokens.css | MISSING | Add both tokens (the Editor's diff lines use them, M:348-349). |
| `--bf-ctl-size` 32 / 44 on coarse pointer or phone | M:23-24 | DS/tokens.css:51,115 | PRESENT | — |
| World keeps its own tokens on the web canvas | M:8-21 | FE/CreationCanvas.module.css:31-35 overrides `--stage-bg/grid/envelope/accent` with board ink | PARTIAL | Root cause of grey bodies and blue roofs. Scope the board override to the board surface, not the Agent World. |
| Agent palette (leadA `#4c8dff`, leadB `#22b8c7`, cc `#e0a429`, copilot `#a371f7`, growth `#2fb36b`…); sub-agent shade = parent HSL offset | M:1163, M:1328-1330 | none: all agents `worldAccent`, waiting `warnTop` (KGV/stage/agents/AgentLayer.tsx:72); timeline uses `--aw-agent-0..6` | MISSING | Add `color` to `WorldAgent` (AW/activityModel.ts), assigned once per agent (host palette, sub-agent shade) and used by figure, plate border, ring, tether, lane, roster swatch. |
| Website roof colours (`#ff7a59` shop, `#5ad1c9` docs) | M:1133-1134, M:2774 | KGV/stage/agents/WorkspaceSite.tsx:45 (`catStyle` for every site) | MISSING | Per-object colour on the place row (`AgentWorldRow`). These are the "warm orange roofs". |
| Fixed place materials (office ochre `0xd9a441`, depot slate, test-lab green dome, gateway blue beam, workshop brown, crane yellow `0xe0a429`, rocket white/blue, knowledge blue knot, tank steel) | M:2704-2712, M:2478-2487, M:1599-1608 | none | MISSING | Part of §3 landmark builders. |
| Board card kind colours (PRD blue, Flow green, Idea amber, Doc violet, Brief teal) | M:1110-1116 | KGV/stage/agents/WorkspaceSite.tsx:47-48 (`nodeTop` slab + accent strip) | MISSING | Card texture header in kind colour (§3). |
| VSIX maps the editor theme to `--bf-*` | n/a | VS/visualization.css:7-19 | PRESENT | Must also map the `--stage-*` additions above. |

## 3. Scene objects: geometry and materials

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Plaza disc r=10.5, raised 0.1, `--stage-plaza` | M:1546 | KGV/compute/tasks/placement/world.ts:96-100 (unlit `disc` plane, no depth test, KGV/stage/planes/PlaneLayer.ts) | PARTIAL | Lit, shadow-receiving 64-segment cylinder. |
| Roads plaza→district, width 2 | M:1548 | KGV/compute/tasks/placement/world.ts:132-135 (`hall` polylines) | PRESENT | — |
| District plates 0.24 high | M:1549 | KGV/compute/tasks/placement/world.ts:101-102; AW/worldPlacement/layout.ts | PRESENT | — |
| District captions | M:1551 | KGV/compute/tasks/placement/world.ts:105 | PRESENT | — |
| Building storeys: one box per layer 3.6×1.22, seam line, edge outlines in `--stage-border` | M:1554-1562 | AW/worldPlacement/layout.ts:40-107 (body + seam; no edges) | PARTIAL | Add `EdgesGeometry` outlines at opacity .55. |
| Roof cap in the colour of whoever changed the building last (hidden until edited) | M:1563, M:3589 | AW/worldPlacement/layout.ts:104 (always `accent`) | PARTIAL | Cap tone = last editor's agent colour; hidden when no edits. |
| Storey glows in the editor's colour; pulses while being edited | M:3736-3739 | none | MISSING | Per-storey emissive tint and pulse. |
| Finding storey glows red and pulses; numbered pin sphere | M:3740, M:2489-2493, M:3181 | KGV/stage/host/StagePins.tsx (pins); no storey glow | PARTIAL | Add the danger pulse on the storey. |
| Height chip (Layers / Lines / Parts / Changes) scales buildings; zoom flattens | M:2812-2819, M:3574-3583 | HUD slot height control; flat depth 0.07 (KGV/compute/tasks/placement/world.ts:155) | PARTIAL | Zoom-coupled flattening (§7). |
| Building label `orders +12 −3` | M:3591-3593 | KGV/compute/tasks/placement/world.ts:129 (pick label; no ± counts found) | PARTIAL | Add add/del counts to the building caption. |
| Colour by (None / Changes / Tests / Risk / Agent) paints buildings, rooms and marks | M:2044, M:2423-2436, M:3742 | KGV lenses via HUD slot (KGV/viewSpec/WorldHud.tsx:41) | PRESENT | "Agent" paint needs agent colours (§2). |
| Board pad + cards lying flat, canvas-textured (kind band, title, live lines, PUBLISHED) + link lines | M:1567-1579, M:1616-1625, M:3618 | KGV/stage/agents/WorkspaceSite.tsx:47-48 (flat slab + strip), title button only | PARTIAL | Canvas texture per card, redrawn on change; link lines between cards. |
| Flat objects row (page, site, form, calendar, facilitate) with textures | M:1123-1131, M:2750-2754 | same flat-slab treatment, KGV/stage/agents/WorkspaceSite.tsx:40-49 | PARTIAL | Same card texture painter. |
| Kiosks (App, Insights, Terminal): body + two-sided live screen textures (App device aspect + discounted total; Insights bars; Terminal lines + blinking cursor) | M:1581-1591, M:1626-1654, M:3620-3625 | none; "doors" are a cylinder pad + box + lintel (KGV/stage/agents/WorkspaceSite.tsx:52-59) | MISSING | Kiosk builder with `CanvasTexture` screens fed by run state. |
| HQ room: floor, 3 walls + front walls with door gap, translucent walls, furniture from the room design (16 kinds), session diorama with "Open" | M:1686-1708, M:1657-1683 | fixed unlit meeting area (KGV/stage/agents/WorkspaceSite.tsx:26-39); lit furniture exists for the Room only (S3D/room/RoomFurnitureMesh.tsx) | PARTIAL | Build HQ from the room design with `RoomFurnitureMesh`; diorama texture + caption. |
| Launch pad: pad, white rocket body, blue nose cone, 3 fins, gantry | M:2710 | none | MISSING | Landmark builder. This is the "rocket for launch". |
| Sources mast: pole, dish, green light that blinks while read | M:1593-1597, M:3626 | none | MISSING | Landmark + blink. |
| 3D-model plinth with hovering, rotating drone | M:1599-1603, M:3627 | KGV/stage/agents/WorkspaceSite.tsx:46 (static accent icosahedron) | PARTIAL | Plinth + bob/rotate. |
| Game portal (violet torus arch, translucent portal) + "Play" caption | M:1604-1608 | none | MISSING | Landmark + caption with Play. |
| 3D scene plinth (cube + sphere) and 3D world plinth (rotating globe) | M:2711-2712, M:2851 | none | MISSING | Landmarks + rotation. |
| Knowledge: torus-knot brain + 6 orbiting orbs | M:2478-2483, M:3179 | none | MISSING | Landmark + orbit loop. |
| Data tank: steel cylinder with accent rings | M:2484-2487 | none | MISSING | Landmark. |
| Site office, server depot (with crates), test lab (glass dome), gateway (posts + beam), workshop (gear), operations yard (cabinets with green status lights) | M:2704-2709 | none | MISSING | Landmark builders from one table (mockup `SITE_BUILDERS`). |
| City gate: posts, yellow beam, red barrier arm, closed-road sign | M:2715-2726 | none | MISSING | Landmark (arm animates, §4). |
| Website lots: pad, one building per folder with a storey per file, roof slab in the site colour | M:2768-2779 | KGV/stage/agents/WorkspaceSite.tsx:42-45 (one box per site, `catStyle` roof) | PARTIAL | Lot builder from the site's folder tree. |
| Folder captions `pages/ · 3` | M:2775, M:2799 | none | MISSING | Projected captions at `rig.r < 62`. |
| Far districts not loaded: dashed outlines + "+N not loaded · Show all" | M:1146, M:2755-2759, M:2849 | none | MISSING | Outline group + caption action. |
| Empty lot: dashed accent outline + welcome card | M:2760, M:2664 | KGV/stage/agents/EmptyAgentLot.tsx:14-38 | PARTIAL | Dashed lot outline in world. |
| Diagram blueprint sheet on a district's ground | M:2761, M:2820-2825 | KGV/stage/host/DiagramView.tsx, KGV/stage/host/diagramPlacement.ts; HUD chip KGV/viewSpec/WorldHud.tsx:58-61 | PARTIAL | Drawn as a ground texture in the world. |
| Ghost buildings for missing fundamentals (dashed, 12% fill, "Add?") | M:2494-2501, M:3182 | none | MISSING | Ghost builder. |
| Scaffolding around the god-module building (cleanup question) | M:2488, M:3180 | none | MISSING | Shares the scaffold geometry of §10. |
| Simulate route line on the ground | M:2762-2763 | flow path halls in KGV/stage/overlay/OverlayLayer.ts:58 (not in world) | PARTIAL | Route polyline on the world ground. |
| Code marks by kind (route box, test octahedron spinning, data cylinder, doc slab, config cone) | M:2206-2224, M:2464 | KGV/stage/marks/forms.ts:6-55 | PARTIAL | Live forms differ; the test-mark spin is missing. |

## 4. Animations

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Articulated figure (head, eyes, body, arm and leg pivots) | M:1725-1736 | S3D/room/avatarBody.ts:7-16 (same proportions), merged into one geometry at :20-39 (`0fddc220c`) | PARTIAL | Pivoted limbs, e.g. instanced parts or skinned per-part instances, so limbs can swing. |
| Walk: move toward target at 6.4 u/s (sub-agents 7.5), yaw eased ×10/s, leg/arm swing `sin(phase)`, phase ×11 | M:3661-3673 | none; matrices snap (KGV/stage/agents/AgentLayer.tsx:66-85) | MISSING | Per-agent position/yaw state with a per-frame walk step. Needs a continuous frame loop while anyone moves; the stage is on-demand. |
| Idle: phase ×3, no swing | M:3671 | none | MISSING | — |
| Sitting at room seats (legs 1.45 rad, body lowered) | M:3670-3682, M:1855-1859 | none | MISSING | Seat targets from room-design furniture. |
| Working poses: editing = typing arms; reading = head nod; thinking = head turn; running = arm up + tapping | M:3676-3681 | none; live states lack reading/editing/running (AW/activityModel.ts:3) | MISSING | Derive reading/editing/running from the last tool (mockup `stateFor`, M:1322) and drive poses. |
| Fade: done → .6, departed sub-agent fades over 3 s, hidden chat 0, other chats dimmed .18 | M:3683-3684, M:1410 | KGV/stage/agents/AgentLayer.tsx:70-74 (colour lerp to bg by dim) | PARTIAL | True opacity on lit materials; leave-fade timing. |
| Ground ring under each figure: agent colour; pulses red when waiting; ×1.3 when selected or active Lead | M:1736-1737, M:3686-3688 | none | MISSING | Ring mesh per figure. |
| Sub-agent tether to its parent (agent colour, opacity .85) | M:1744, M:3689 | KGV/stage/agents/AgentLayer.tsx:58-83 (agent→target, accent colour) | PARTIAL | Add parent tethers in the agent colour; decide whether the target tether stays. |
| Spawn: sub-agent appears at its parent; review crew walks in from the gate | M:3658 | KGV/stage/agents/AgentFigures.tsx (`spawnPoint`, `crewGate`); crew flag from `isReviewCrewRole` (AW/protocol.ts) on the VS Code child source | PRESENT | The web world shows no sub-agents yet (AE-G106). |
| Sparks: 4 cubes rise and fade when a line is written | M:1953-1961, M:3635, M:3639 | none | MISSING | Effect pool driven by line events. |
| Envelopes fly in an arc between agents on `agent.message` | M:1962-1966, M:3636, M:3640 | none | MISSING | Effect pool driven by messages. |
| Drone hovers and rotates; globe rotates; knowledge brain spins with orbiting orbs | M:3627, M:2851, M:3179 | none | MISSING | Landmark idle loops (§3). |
| Sources light blinks while read; terminal cursor blinks while running | M:3626, M:3624-3625 | none | MISSING | — |
| Crane jib swings; courier drives office→depot; gate arm opens/closes | M:2840, M:2846, M:2844 | none (copy string only, KGV/viewSpec/agentWorldCopy.ts:53) | MISSING | §10. |
| Buildings rise storey by storey as a review reads them | M:2805-2811, M:3576 | none | MISSING | §10. |
| Selection ground ring and stage halos pulse | M:3076, M:3185 | KGV/stage/overlay/OverlayLayer.ts:142-143 (mark rings) | PARTIAL | §6. |
| Camera eases (target, radius, theta, phi) every frame | M:1973-1981 | S3D/kit/tween.ts (760 ms tweens) | PRESENT | — |
| Interior: floors stack apart; other floors dim to .12 | M:1906-1937, M:3600-3609 | AW/worldPlacement/interior.ts:14-60; non-selected floors as wireframe (KGV/compute/tasks/placement/world.ts:76-93) | PARTIAL | Dim instead of wireframe; animate the stack-apart. |
| Elevator floor change flies the camera | M:1939 | KGV/stage/host/WorldElevator.tsx:16-43 (`onFloor`) | PRESENT | — |
| Needs-you pill pulse (1.4 s); live dot pulse; status-dot pulses (thinking 1 s, running .7 s, waiting .9 s) | M:89-91, M:140-145, M:369 | no pulse on `.aw-needs` (KGV/viewSpec/agentWorldSurface.css:344) | MISSING | CSS keyframes, honouring reduced motion. |
| Ask card pulse (`askpulse`) | M:227-228 | none (`git log -S askpulse`: never) | MISSING | — |
| Panel slide .22 s; first paint without animation | M:42-47, M:36, M:1004 | KGV/viewSpec/agentWorldSurface.css (`.aw-drawer` width/box-shadow transition .22 s under `prefers-reduced-motion: no-preference`; open shadow `--stage-shadow`) | PRESENT | First paint has no transition (the drawer mounts at its width); the world never moves (drawerOverlay.regression.test.tsx). |

## 5. Overlays and cards in the world

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Agent tag: glass plate, 3 px left border in agent colour, status dot (state colour + pulse), name, host or role chip, "LEAD · chat" / "IN VS CODE CHAT · chat" line, action line (e.g. "Edit shop-site/styles/theme.css"), "Needs you: …" | M:171-188, M:3700-3708 | KGV/stage/agents/AgentLayer.tsx:115-122 (name-only button); CSS KGV/viewSpec/agentWorldSurface.css:266-274 | PARTIAL | Full plate markup. Needs `lead`, host, action and colour on the agent (AW/activityModel.ts has `lead`, `tool`, `task`). |
| Sub-agent plate smaller; person plate dotted border | M:177, M:187 | none | MISSING | — |
| Plate packing: stack upward with a leader line, flip below, avoid HUD chrome rects, ease, z-order by distance | M:1753-1824, M:3698 | AW/layer/declutter.ts + KGV/stage/agents/AgentLayer.tsx:104-109 | PARTIAL | Leader line (`--lead`), flip, chrome-rect avoidance, distance z-order. |
| Plate shrinks to name, then a dot with the first-word label (hysteresis) | M:181-186, M:1801-1806 | dot mode KGV/stage/agents/AgentLayer.tsx:109 | PARTIAL | First-word `dotname`; hysteresis timings. |
| Far plates hide action and tag (`rig.r > 80`) | M:180, M:3691 | none | MISSING | — |
| Selected plate ring (aria-pressed, 2 px agent colour) | M:179 | none | MISSING | — |
| Speech bubble (last said, 5 s; "You" 4 s; tail; flips) | M:189-191, M:3710-3714 | none in world (S3D/room/PeerSpeechBubble.tsx is Room-only) | MISSING | Bubble above the plate, packed with it. |
| Ask card above the waiting agent (full for the selected agent and the oldest ask) | M:193-209, M:3829-3838 | KGV/viewSpec/WorldAskCard.tsx:5-35, inside the plate (KGV/stage/agents/AgentLayer.tsx:120) | PARTIAL | Arrowed overlay card packed with the plate; tone by reason (question = warning, others = danger). |
| Compact ask card / pill "? Needs you" / "! Approve?" for the other asks | M:219-226, M:1837 | WorldAskCard `presentation` pill/agent/panel/overlay (KGV/viewSpec/WorldAskCard.tsx:24) | PARTIAL | Mockup copy and the 2-line compact card. |
| Off-screen ask pinned to the nearest stage edge with an arrow | M:1840-1850, M:210-217 | none; plates hide off-screen (KGV/stage/agents/AgentLayer.tsx:99-107) | MISSING | Edge pinning. |
| Website lot sign: "WEBSITE shop-site · ● Running · shop.builderforce.app · 6 files · 1 agent here · Open in the panel" | M:2780-2785, M:472 | none (title-only `<Html>` button KGV/stage/agents/WorkspaceSite.tsx:50); prose only in KGV/viewSpec/DesignDoc.tsx:206 (`ada26e22f`) | MISSING | `LotSign` card projected above the back of the lot. |
| Website lot sign, collapsed: "Not running · Expand to run" + "Expand and run" / "Expand" | M:2782-2783 | none | MISSING | Same component, stopped state. |
| Signs never slide off the stage and never share a spot; phone shows them only when close | M:2787-2798 | none | MISSING | `keepOnStage` placement. |
| "● Running" badge on the App kiosk | M:2765, M:2855 | none | MISSING | — |
| Site sign at the city gate (projected; top border by tone; LOD pips L0-L3; compact one line when idle; steps; plan card) | M:509-527, M:2648-2665 | KGV/viewSpec/SiteSign.tsx:38-63, docked top-left (KGV/viewSpec/agentWorldSurface.css:125-130) | PARTIAL | Project it at the gate; tone border, LOD pips, compact mode, progress bar. |
| Welcome card on the empty lot | M:528-529, M:2664 | KGV/viewSpec/StageVeil.tsx / KGV/stage/agents/EmptyAgentLot.tsx | PARTIAL | Anchored on the lot. |
| Captions: place, district, filecap, flag, outline; caption declutter keeps only whole, non-overlapping ones by rank | M:229-235, M:2990-3008 | S3D/labels/ChipLayer.tsx, KGV/stage/captions/CaptionLayer.tsx, troika labels | PARTIAL | Place captions for every landmark; rank-ordered declutter. |
| Game caption with Play; diorama caption with Open; Gateway endpoint captions | M:1607-1608, M:1702-1704, M:2748 | none | MISSING | — |
| Hover tooltip (`ds-tip`): name, primary verb, details | M:236-238, M:4553-4563 | none in world | MISSING | §6. |

## 6. Hover, selection and the "every object shows how to use it" grammar

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Hover rim outline (Box3 helper in `--stage-focus`, no depth test) + pointer cursor | M:2977-2978, M:3091-3095 | marks: 40% accent tint (KGV/stage/marks/shader.ts:146-147) + hover ring (KGV/stage/overlay/OverlayLayer.ts:143); none for landmarks/agents | PARTIAL | Rim for landmarks, lots, agents. |
| Handle badge per object (dot far / icon mid / icon + verb near; real button; decluttered) | M:269-273, M:2948-2958, M:3009-3043 | none (title buttons KGV/stage/agents/WorkspaceSite.tsx:50,58) | MISSING | One `Handles` layer from an `AFFORD` table. |
| Action bar per type (building: Enter / Code / Who changed / Review; site/app: Run·Stop / Open / Code / Publish; agent: Chat / Follow / Pause; piece: Turn / Remove) | M:276-279, M:2876-2903, M:3047-3067 | none in world (KGV/stage/overlay/StageCard.tsx is docked) | MISSING | `ActionBar` + `ACTIONS` table. |
| Selection ground ring (pulsing) | M:2976, M:3068-3077 | KGV/stage/overlay/OverlayLayer.ts:142 (mark torus) | PARTIAL | Rings for landmarks and agents. |
| Stage halos (pulsing ring around highlighted places) | M:3168-3176, M:3185 | none for places | MISSING | — |
| Follow an agent (camera tracks it) | M:2886, M:3028 | none | MISSING | — |
| Pause / Resume an agent | M:2887-2888 | none (the action is not offered until a host can pause) | MISSING | Needs a host pause port (AE-G103). |
| Design mode: drag grip on every piece and card; move/rotate gizmo; picked piece glows; R rotates; Delete removes | M:275, M:2960-2968, M:3097-3129, M:3628-3633, M:4509-4510 | Design switches to Places › Room tab (KGV/viewSpec/useShellState.ts); no in-world grips | PARTIAL | In-world editing on top of the room design. |
| Touch: long press opens the action bar | M:4542 | none | MISSING | — |
| Click picking (agents, buildings, objects, districts, floors) | M:4521-4531, M:4565-4582 | marks picking + plate buttons + site label buttons | PARTIAL | Pick landmarks and figures in 3D. |
| Double-click enters a building / opens a file | M:4583 | KGV drill (`KGV/stage/drill`) | PARTIAL | Not verified for landmarks. |

## 7. Camera and navigation

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Perspective camera fov 40, theta .6 | M:1537, M:1969 | KGV/compute/tasks/placement/world.ts:153-156; AW/worldPlacement/constants.ts | PRESENT | — |
| Zoom drives tilt (far = flat map, near = 3D) | M:1970-1981 | Flat is a toggle (`useFlatTilt`, KGV/stage/Stage.tsx:314); tilt range [5,89] | PARTIAL | Couple pitch to distance (`basePhi`). |
| Drag turns, right/Shift-drag pans, wheel zooms (7-120) | M:4544-4551, M:4584-4586 | S3D/kit/rig/gestures.ts (mouse drag pans on fill frames; arrows orbit) | PARTIAL | World level: drag rotates. |
| Semantic zoom: zoom into a building to enter (r<16), out to leave (r>52) | M:4587-4589 | AW/worldPlacement/semanticZoom.ts exists, consumed by nothing in KGV/S3D | PARTIAL | Wire it into the rig. |
| Fit / reset / face north | M:1983, M:3131-3137 | KGV/viewSpec/WorldNavRail.tsx:19-29 via `rig.nav` | PRESENT | — |
| Walk mode: WASD/arrows, drag turns, third-person camera behind your figure | M:3719-3726, M:4508, M:4548 | S3D/rig/useRigWalk.ts (camera only, no figure) | PARTIAL | Your figure, walking animation, behind-camera. |
| Methodology stage flies the camera to its places | M:2053-2059 | targets in KGV/viewSpec/AgentWorldSurface.tsx (header) | IN PROGRESS ELSEWHERE | Header row. |
| Opening an object frames its kiosk/lot beside the panel | M:3377 (`frameBeside`) | KGV/stage/interaction/frameBeside.ts, InteractionLayer (`frameOpened`) | PRESENT | — |
| Inside a building: rooms per file with door + cap in last editor's colour; hover glow | M:1920-1928, M:3608-3611 | AW/worldPlacement/interior.ts:14-60 (accent cap) | PARTIAL | Cap colour by editor; hover glow. |
| Agents stand at their room's door inside | M:1874-1881 | `agentDoors` (KGV/compute/tasks/placement/world.ts:158) | PRESENT | — |
| Elevator: floors top-down, number, ±changes, coloured dots for who is there, "Leave the building" | M:258-265, M:4145-4155 | KGV/stage/host/WorldElevator.tsx:16-43 (floor buttons + leave) | PARTIAL | ±changes and agent dots. |

## 8. HUD and controls on the stage

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Breadcrumb (hidden at top level) | M:598, M:243-250 | KGV/viewSpec/WorldHud.tsx:39 | PRESENT | — |
| Question / Colour by / Height chips | M:599 | KGV/viewSpec/WorldHud.tsx:41 (slot) | PRESENT | — |
| Look / Walk / Design segmented control, label only on the selected tab | M:600-606, M:80-82 | KGV/viewSpec/WorldHud.tsx:42-48, KGV/viewSpec/worldMode.ts:25-29 | PRESENT | The mockup has Design, not "Ride". If the user sees no HUD, check the deployed build predates `ada26e22f`. |
| Red "N needs you" pill (tinted, full control height, shadow, pulsing) | M:89-91, M:267, M:607 | KGV/viewSpec/WorldHud.tsx:49 (`ds-chip aw-needs`, no tint or pulse) | PARTIAL | Mockup styling and pulse. |
| "+N not in this view" chip | M:608 | KGV/viewSpec/WorldHud.tsx:50 | PRESENT | — |
| Replay bar, site note, diagram chip, focus chip | M:609-614 | KGV/viewSpec/WorldHud.tsx:51-64 | PRESENT | — |
| Top-right control column placement (`top:12px`) | M:252 | KGV/viewSpec/agentWorldSurface.css:399 (vertically centred) | PARTIAL | Pin to top-right. |
| Control column renders whenever the world shows | M:617 | gated on `graph` (KGV/viewSpec/AgentWorldSurface.tsx:254) | PARTIAL | Render it disabled before the stage publishes, so it never vanishes. |
| Compass rotates with heading; click faces north | M:618, M:3140 | KGV/viewSpec/WorldNavRail.tsx:19-22 | PRESENT | — |
| Zoom − / + | M:619, M:621 | KGV/viewSpec/WorldNavRail.tsx:24,26 | PRESENT | — |
| Zoom slider: knob shows zoom; click the track to zoom | M:620, M:256-257, M:3727, M:4500 | KGV/viewSpec/WorldNavRail.tsx:25 (`aria-hidden`, knob = tilt depth, not clickable) | PARTIAL | Knob = zoom; pointer to zoom. |
| Reset view (fit) | M:622 | KGV/viewSpec/WorldNavRail.tsx:27 | PRESENT | — |
| Flat / 3D toggle (label flips) | M:623, M:3141 | KGV/viewSpec/WorldNavRail.tsx:28 | PRESENT | — |
| ? opens the three-step coach; coach once per person | M:624, M:280-290, M:3143-3166 | KGV/viewSpec/WorldNavRail.tsx:29; KGV/viewSpec/WorldCoach.tsx:7-38 | PRESENT | — |
| Elevator HUD at the top right | M:258 | KGV/viewSpec/AgentWorldSurface.tsx:255 | PRESENT | — |
| Toast | M:302-303 | KGV/viewSpec/useToast.tsx | PRESENT | — |
| Web Canvas prompt at the bottom centre ("Ask the Brain…") | M:534-537, M:629 | host-owned (FE/CanvasChatSurface.tsx); not in the shell | PARTIAL | Confirm placement over the world on web. |

## 9. Left panel (drawer) and nav rail

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| 28 px collapsed strip with chevron; slides over the world; remembers its tab | M:37-47, M:60-64, M:958-1003 | KGV/viewSpec/LeftDrawer.tsx:64-182 | PRESENT | — |
| `[` toggles the panel | M:4504 | KGV/viewSpec/AgentWorldSurface.tsx:150 | PRESENT | — |
| `]` shows Selected | M:4504 | none | MISSING | — |
| Tab bar with red count badges | M:51-52 | KGV/viewSpec/LeftDrawer.tsx (count chip) | PRESENT | — |
| Tabs: Needs you, Chats, Agents, Selected, Editor, Reviews, Changes, Places | M:3759-3763 | KGV/viewSpec/agentWorldTypes.ts:4 | PRESENT | — |
| Place tab bar (Code city / HQ / App kiosk) | M:3764-3783 | KGV/viewSpec/agentWorldTypes.ts:7-21; KGV/viewSpec/LeftDrawer.tsx | PRESENT | — |
| Needs you rows (kind glyph ? / !, agent colour dot, chat, question, expanding ask card) | M:100-112 | KGV/viewSpec/useWorldActivity.tsx | PARTIAL | Agent colour dot, kind glyph. |
| Chats: eye hide, focus, active highlight, Lead + sub-agent rows with colour swatch and status dot | M:117-146 | KGV/viewSpec/useWorldActivity.tsx | PARTIAL | Swatches and status dots need agent colour and states. |
| Agent detail (avatar square, 4 stats, task, files, activity, subs, assign) | M:317-337 | roster + AW/workforceControls.ts (web) | PARTIAL | — |
| Selected: Agent / Object / Events | M:657-666 | KGV/viewSpec/SelectedPane.tsx | PRESENT | — |
| Editor: tree + code with diff lines and per-agent cursor flags | M:465-470, M:343-352 | host-provided editor slot | PARTIAL | Diff tokens missing (§2). |
| Reviews / Changes | M:668-669 | KGV/viewSpec/AgentWorldSurface.tsx (portal); VSIX ChangeTree | PARTIAL | Empty on web. |
| Room design tab | M:154-163 | web `placePanels.room` (FE/stage/CanvasWorldSurface.tsx) | PARTIAL | VSIX not verified. |
| Full views: Board, Connect, What's where, Design doc | M:687-933 | KGV/viewSpec/FullViews.tsx:57-73, KGV/viewSpec/DesignDoc.tsx | PARTIAL | Web passes no board and no `onConnect`. |
| Phone: panel covers the world | M:71-72, M:566 | KGV/viewSpec/agentWorldSurface.css:468-483 | PRESENT | — |

## 10. Object panel (object mode)

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Opens wide in the left panel (56vw), resizable 380…viewport−120 | M:434-438, M:3380 | KGV/viewSpec/LeftDrawer.tsx (wide width + resizer) | PRESENT | — |
| Header: title + kind tag, ONE Play/Stop (live tone), Publish, Full screen, X | M:440-444, M:3403-3422 | KGV/viewSpec/ObjectPanel.tsx:63-66 (no kind tag; full screen sits in the bar) | PARTIAL | VSIX passes only title, body and onClose (VS/AgentWorldHost.tsx:108-110), so Play, Publish, Select and the foot render disabled. |
| Address bar: dot (live / hollow), Live / Starting / Stopped / Saved, URL, updated, Open in new tab | M:446-447, M:3410-3415 | KGV/viewSpec/ObjectPanel.tsx:47-52 (static "Live" chip) | PARTIAL | State-driven label and dot. |
| Desktop / tablet / phone toggle (frames 100% / 620 / 340, phone radius 22) | M:449-450, M:3416 | KGV/viewSpec/ObjectPanel.tsx:49-51 (`data-device`) | PARTIAL | Device frame widths to verify. |
| Select to edit (outlines `[data-sel]`, chip "h1 · click an element…" + Open in the Editor) | M:460-461, M:3396, M:3424 | KGV/viewSpec/ObjectPanel.tsx:69-70 (toggle only) | PARTIAL | Selection chip and outline. |
| "Not running · Press Play in the header" veil | M:459, M:3395 | none | MISSING | — |
| Problems (n) and Terminal footer drawers | M:462-464, M:3428-3433 | KGV/viewSpec/ObjectPanel.tsx:74-82 | PRESENT | — |
| Note "The world stays live behind this panel. Drag its edge to resize." | M:3433 | none (comment only, FE/stage/CanvasObjectPanel.tsx:29-38) | MISSING | Add to the foot bar. |
| Full screen slim bar (address, new tab, device, Stop, Publish, X) | M:291-293, M:3420 | KGV/viewSpec/ObjectPanel.tsx:54-60 | PRESENT | — |
| The opened object's kiosk/lot stays lit (halo) behind the panel | M:3372 | none | MISSING | — |
| One object panel on both hosts | spec M:901 | web uses a separate FE/stage/CanvasObjectPanel.tsx:40-86 | PARTIAL | Converge on `ObjectPanel` (DRY). |
| App preview renders in the panel | M:3384-3398 | FE/stage/CanvasObjectPanel.tsx | IN PROGRESS ELSEWHERE | — |

## 11. Timeline

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Play / pause | M:635, M:4606-4610 | KGV/viewSpec/WorldTimeline.tsx:221-224 (commit stepping; disabled without commits) | PARTIAL | Live session playback behaviour. |
| Speed 1× / 2× / 4× | M:636 | KGV/viewSpec/WorldTimeline.tsx:10 | PRESENT | — |
| Source button (Live red pulsing dot / hollow when scrubbed / sha · title) + chevron picker (Live, commits, compare two commits, keys) | M:637, M:368-391, M:4190-4215, M:4489-4496 | KGV/viewSpec/WorldTimeline.tsx:226-244 | PRESENT | — |
| Activity lanes: per-agent bars in agent colour, change ticks, red wait ticks, commit diamonds (click to replay), review flags, cursor | M:4161-4183 | KGV/viewSpec/WorldTimeline.tsx:147-188 | PARTIAL | Lanes use `--aw-agent-n`, not the agent's world colour. |
| Clock `mm:ss / mm:ss` | M:4182 | KGV/viewSpec/WorldTimeline.tsx:217 | PRESENT | — |
| Workforce budget meter | M:640 | KGV/viewSpec/WorldTimeline.tsx:262-265 (VSIX only) | PARTIAL | Web host passes no budget. |
| Scrubbing rebuilds the world | M:4186 | `rewind` passed only by VSIX (VS/AgentWorldHost.tsx:127) | PARTIAL | Web host wiring. |

## 12. Header and menus

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Brand, project menu, methodology strip, Views, search + Pinpoint, More | M:583-592, M:3507-3530 | KGV/viewSpec/WorldHeader.tsx, KGV/viewSpec/WorldHeaderTools.tsx | IN PROGRESS ELSEWHERE | Header row. |
| More › Light / dark | M:3509 | needs `onMore`, which no host passes | IN PROGRESS ELSEWHERE | Header row. |
| Popover menus (icon + text items, sections) | M:425-429, M:936-942 | KGV/viewSpec/PopMenu.tsx, KGV/viewSpec/useDismiss.ts | PRESENT | — |

## 13. Keyboard, responsive, motion

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Esc chain: full screen → coach → panel → ask → pick → floor → building → focus | M:4505-4511 | KGV/viewSpec/AgentWorldSurface.tsx:150-153 (coach → full view → walk → chat focus); full screen KGV/viewSpec/ObjectPanel.tsx:37-42 | PARTIAL | Ask collapse, pick, floor and building steps. |
| WASD / arrows walk | M:4508 | S3D/rig/useRigWalk.ts | PRESENT | — |
| Tab between handles, Enter runs the primary verb | M:918 | none (no handles) | MISSING | §6. |
| Breakpoints 1700 / 1500 / 1220 / 760 / 420 | M:561-578, M:478-483 | KGV/viewSpec/agentWorldSurface.css:461-492 | PRESENT | — |
| Reduced motion for pulses | M:228 | KGV/viewSpec/agentWorldSurface.css:262,365 | PARTIAL | Cover the new pulses. |
| Phone: asks show as pills only; lot signs only when close | M:1832, M:2798 | none | MISSING | — |

## 14. Scanning is construction (site scenery)

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Site states, each with one action | M:2517-2528 | KGV/viewSpec/SiteSign.tsx:6-31 | PRESENT | — |
| Survey plots: dashed rect + yellow pegs per building | M:2730-2733, M:2833 | none | MISSING | — |
| Surveyor flag per district with file count | M:2736-2740, M:2837 | none | MISSING | — |
| Cranes with swinging jibs over buildings being read | M:2690-2695, M:2839-2840 | none | MISSING | — |
| Scaffolding around buildings being read | M:2681-2689, M:2841 | none | MISSING | — |
| Streets between calling buildings (L2) | M:2742-2745, M:2842-2843 | none (world links are roads only) | MISSING | — |
| Courier to the server depot; crates for the upload queue | M:2845-2847 | none | MISSING | — |
| Dashed outlines on buildings changed since the review | M:2734, M:2834-2835 | none | MISSING | — |
| Blueprint tint (stale / ghost states) | M:3743 | none | MISSING | — |

## 15. Views (other cameras of the same marks)

| Feature | Mockup ref | Live ref | Status | Gap / what to build |
|---|---|---|---|---|
| Views menu: City, System, Graph, Mind map, Heat, Style, Features, Flow, Sequence, Data, List | M:2016-2028 | KGV placements via the stage's Views portal | PRESENT | Not audited in depth (KGV owns it). |
| World ↔ marks cross-fade (fade the world, grow the marks) | M:2438-2474 | KGV/stage/renderer.ts mark tweens | PARTIAL | World landmarks do not fade with the view change. |
| Agents keep anchors in other views (on the file's mark) | M:3187-3200 | `agentLayout` slots (KGV/stage/agents/AgentLayer.tsx:17-44) | PRESENT | — |

---

## Counts

| Status | Rows |
|---|---|
| PRESENT | 48 |
| PARTIAL | 73 |
| MISSING | 72 |
| IN PROGRESS ELSEWHERE | 4 |
| **Total** | **197** |

---

## Prioritised build list (work packages)

Each package is sized for one engineer and owns its files exclusively.

**Integration contract.** WP-A creates `KGV/stage/world/WorldScene.tsx`. This composition root mounts every entry of the layer registry, `KGV/stage/world/worldLayers.ts` (`WORLD_LAYERS`): `HqRoomLayer`, `BoardLayer`, `KioskLayer`, `WebsiteLotLayer`, `WorldLandmarks`, `ConstructionLayer`, `AgentFigures`, `AgentEffects`, `WorldSigns` and `InteractionLayer`. Each package exports its layer from its own file and adds it with one registry entry; `WorldScene.tsx` never branches per layer. Only WP-A edits `WorldScene.tsx` and `Stage.tsx`.

Order: B → A → C2 → C1 → E → F → G → H → D → I → K → J → L.

### WP-B: World palette and the web board override (S, priority 1)
- **Owns:**
  - `DS/tokens.css`: `--stage-bg`, `--stage-room-floor`, `--stage-focus`, light `--stage-glass`; new `--stage-add-bg` / `--stage-del-bg` and the agent-palette tokens.
  - `FE/CreationCanvas.module.css`: scope the `--stage-*` board overrides away from the world.
  - `VS/visualization.css`: map the new tokens.
  - `KGV/scene/themeTokens.ts`: expose the new tones.
- **Fixes:** the grey bodies and blue roofs on web (§2).

### WP-A: Lit, shadowed, fogged scene with a ground (L, priority 2)
- **Owns:**
  - `KGV/stage/Stage.tsx`: `gl` props, shadow map, mounts `WorldScene`.
  - `S3D/StageViewport.tsx`: shadows prop.
  - `KGV/stage/lighting.ts`: sun position, intensities from `worldPalette`, a fog GLSL chunk.
  - `KGV/stage/marks/shader.ts` and `KGV/stage/planes/PlaneLayer.ts`: fog term; lit plaza.
  - `AW/worldPlacement/theme.ts`: wire `worldPalette`.
  - New: `KGV/stage/world/WorldScene.tsx`, `KGV/stage/world/WorldLighting.tsx` (hemisphere + shadow-casting sun), `KGV/stage/world/WorldGround.tsx` (300² ground, raised plaza), `KGV/stage/world/worldMaterial.ts` (shared standard-material factory).
- **Fixes:** §1 rows; fog lifting on loading.

### WP-C2: HQ room, board cards, kiosks, website lots (L, priority 3)
- **Owns:**
  - `KGV/stage/agents/WorkspaceSite.tsx`: reduced to a thin adapter, then deleted.
  - New: `KGV/stage/world/hq/HqRoom.tsx` (room design + `S3D/room/RoomFurnitureMesh.tsx`, a `tableTop` slot) with its adapter `hq/HqRoomLayer.tsx` and `hq/Diorama.tsx`, the board's adapter `KGV/stage/world/board/BoardLayer.tsx` with its visuals `board/BoardCard.tsx` and `board/BoardPad.tsx`, its layout `board/boardLayout.ts` and `board/cardTexture.ts` (card and flat-object textures, links), the kiosks' adapter `KGV/stage/world/kiosk/KioskLayer.tsx` with `kiosk/Kiosk.tsx` and `kiosk/screens.ts` (App / Insights / Terminal canvas screens), the lots' adapter `KGV/stage/world/lots/WebsiteLotLayer.tsx` with `lots/WebsiteLot.tsx` (folder buildings, roof in the site colour). Every mesh takes its geometry from the world's one shape system, `KGV/stage/world/worldShapes.ts`.
- **Fixes:** §3 HQ, cards, kiosks, lots; the "warm orange roofs".

### WP-C1: Place landmarks (L, priority 4)
- **Owns:**
  - New `KGV/stage/world/landmarks/*`: `LaunchPad` (rocket), `CityGate`, `SiteOffice`, `ServerDepot`, `TestLab`, `Gateway`, `Workshop`, `OpsYard`, `Knowledge`, `DataTank`, `SourcesMast`, `ModelPlinth` (drone), `ScenePlinth`, `GlobePlinth`, `GamePortal`, plus `landmarks/index.ts` (one `PLACE_BUILDERS` table and the idle loops).
  - `FE/stage/BoardAgentWorld.tsx`: emit place kinds.
  - `KGV/viewSpec/agentWorldTypes.ts`: the `landmark` union only.
- **Fixes:** §3 landmark rows; §4 drone, globe, brain, light and gate loops.

### WP-E: Agent figures and motion (L, priority 5)
- **Owns:**
  - `S3D/room/avatarBody.ts`: export pivoted parts.
  - New `KGV/stage/agents/AgentFigures.tsx`: per-agent articulated figures, lit, ground ring, sub-agent scale, people and your figure.
  - New `KGV/stage/agents/AgentEffects.tsx`: sparks, envelopes.
  - New `AW/layer/motion.ts`: pure walk, sit and work pose stepping, with tests.
  - `AW/layer/crowd.ts`: door spread, seats, followers, gate crew.
  - `AW/layer/tethers.ts`: parent tethers.
  - `AW/activityModel.ts` and `AW/reduceAgents.ts`: `color`; reading / editing / running derived from the tool; `said` timestamp.
- **Fixes:** §4 figure and animation rows; agent colours.

### WP-F: In-world overlays (L, priority 6)
- **Owns:**
  - `KGV/stage/agents/AgentLayer.tsx`: full plate; removes `AgentMeshes` once WP-E lands.
  - `KGV/viewSpec/WorldAskCard.tsx`: compact card, pill copy, tone, pulse.
  - `AW/layer/declutter.ts`: leader line, flip, chrome rects, far mode, z-order.
  - `KGV/viewSpec/SiteSign.tsx`: projected gate sign, tone border, LOD pips, compact.
  - New: `KGV/stage/agents/SpeechBubbles.tsx`, `KGV/stage/agents/askPinning.ts` (edge pinning), `KGV/stage/world/signs/LotSign.tsx` ("WEBSITE shop-site · Running · … / Not running · Expand and run / Expand"), `KGV/stage/world/signs/RunningBadge.tsx`, `KGV/stage/world/signs/keepOnStage.ts`, `KGV/stage/world/worldOverlays.css`.
- **Fixes:** §5.

### WP-G: HUD and shell chrome parity (M, priority 7)
- **Owns:** `KGV/viewSpec/AgentWorldSurface.tsx`, `KGV/viewSpec/WorldHud.tsx`, `KGV/viewSpec/WorldNavRail.tsx`, `KGV/viewSpec/WorldCoach.tsx`, `KGV/viewSpec/worldMode.ts`, `KGV/viewSpec/agentWorldSurface.css`, `KGV/viewSpec/useShellState.ts`.
- **Fixes:**
  - Needs-you pill: tint and pulse.
  - Rail pinned top-right and always rendered.
  - Interactive zoom track with knob = zoom.
  - `]` key and the full Esc chain.
  - Mount the projected site sign from WP-F.
  - Pulse keyframes and reduced motion.

### WP-H: Interaction grammar (L, priority 8)
- **Owns:**
  - New `KGV/stage/interaction/*`: `affordances.ts` (`ACTIONS` / `AFFORD` tables), `Handles.tsx`, `ActionBar.tsx`, `HoverRim.tsx`, `WorldTooltip.tsx`, `SelectionRing.tsx`, `StageHalos.tsx`, `DesignGrips.tsx` (grips, gizmo, piece glow, R / Delete), `interaction.css`.
  - `KGV/stage/overlay/OverlayLayer.ts`: rings for landmarks and agents.
- **Fixes:** §6; follow and pause, which need a host pause port.

### WP-D: Code-city building fidelity and interior (M, priority 9)
- **Owns:** `AW/worldPlacement/layout.ts`, `AW/worldPlacement/interior.ts`, `KGV/compute/tasks/placement/world.ts`, `KGV/stage/RoomLayer.ts` (calls WP-A's fog chunk), `KGV/stage/host/WorldElevator.tsx`.
- **Fixes:**
  - Edge outlines; cap colour by last editor; storey emissive and edit pulse; finding-storey pulse.
  - Building ± caption; blueprint tint.
  - Interior: dim instead of wireframe, room caps by editor.
  - Elevator: ±changes and agent dots.

### WP-I: Camera behaviours (M, priority 10)
- **Owns:** `S3D/kit/rig/rig.ts`, `S3D/kit/rig/rigMath.ts`, `S3D/kit/rig/gestures.ts`, `S3D/rig/useRigWalk.ts`, `S3D/rig/useFlatTilt.ts`, `AW/worldPlacement/semanticZoom.ts`, `AW/worldPlacement/camera.ts`.
- **Fixes:**
  - Zoom-coupled tilt; drag-to-turn at world level.
  - Semantic enter and leave.
  - Third-person walk (uses WP-E's figure).
  - `follow(target)` API for WP-H.
  - `frameBeside` when an object opens.
  - Touch long-press event.

### WP-K: Object panel and host wiring parity (M, priority 11)
- **Owns:**
  - `KGV/viewSpec/ObjectPanel.tsx`: kind tag, state-driven address, not-running veil, select chip, "The world stays live behind this panel" note.
  - `KGV/viewSpec/LeftDrawer.tsx`, `KGV/viewSpec/SelectedPane.tsx`, `KGV/viewSpec/FullViews.tsx`, `KGV/viewSpec/useWorldActivity.tsx`: needs-row glyphs and colours, chat swatches.
  - `FE/stage/CanvasWorldSurface.tsx`: pass `rewind`, `budget`, `board`, `onConnect`.
  - `VS/AgentWorldHost.tsx`: pass run, publish, select and foot handlers.
  - `FE/stage/CanvasObjectPanel.tsx`: converge on `ObjectPanel`. Coordinate with the app-preview fix in progress elsewhere.

### WP-J: Construction scenery (L, priority 12)
- **Owns:** new `KGV/stage/world/construction/*`: `SurveyPlots.tsx`, `DistrictFlags.tsx`, `Cranes.tsx`, `Scaffolding.tsx`, `Streets.tsx`, `Courier.tsx`, `FarDistricts.tsx`, `ChangedOutlines.tsx`, `Ghosts.tsx`, `dashed.ts`.
- **Fixes:** §14 and the far-district, ghost and scaffolding rows of §3.

### WP-L: Timeline polish (S, priority 13)
- **Owns:** `KGV/viewSpec/WorldTimeline.tsx`.
- **Fixes:** lanes in agent colours (from WP-E); live-session play behaviour; budget display when the web passes it (WP-K).

### Out of scope here
The header row (§12) and the app preview (§10) are in progress elsewhere.
