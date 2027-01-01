# Agent World · Systems capability review

[Explore the integrated design](agent-world-systems.html) · [Jump to Revenue reporting](agent-world-systems.html#revenue) · [Original Agent World](agent-world.html)

## Decision

Keep Agent World as the session workspace. Remove the separate Board destination and its floor tiles. A System is a view of objects connected by streets. A user can create an object without choosing a System. Existing objects keep their IDs, content, permissions, version history and authoring surfaces.

The design uses the original Agent World HTML scene, its scripted project and its event playback. The production React application was reviewed in source. The prototype does not run that application. The rows below describe what has to survive migration. A visible control alone does not establish production parity.

## Review in the browser

1. Start at **Order discounts**. Follow a street from the PRD to Checkout. Open Checkout, check its run controls and return to the city. The HQ table and Idea stage focus this same area.
2. Click **World** to see the two Systems in relation to HQ and the code districts. Click **HQ** to return to the room. Use **Design** for furniture and object grips. Use **Look** to resume inspection.
3. Open the System menu and fly to **Revenue reporting**. Select **Revenue trend**. The chart opens in the original resizable object panel. Choose **Connect**, then the independent **Launch page**. Disconnect the new street to make it independent again.
4. Add an independent document with **Add object**. Click empty ground. Use **Connected object** from its controls for an attached object. Shift-click objects for bulk actions. Click a relationship label to edit or reverse a street.
5. Open the left drawer for agent activity or reviews. Scrub the timeline, return to Live and switch through **Views**. The existing code System view is called **Code system** to distinguish it from a town.
6. Open **Map** or the object outline to reach off-screen work. Select **Brain** for context. The responses, running apps, approvals and publish flows are simulated.

## One icon opens Agent World and Chat (31 December 2026)

The page opens as a VS Code window. The BuilderForce icon opens Agent World and the chat, and the BuilderForce sidebar is gone. Agent World uses the header, menu and towns of the [navigation design](agent-world-navigation.html), and the coast, sessions and Build tools of the [sessions design](agent-world-sessions.html). They stand in one 3D scene with HQ and the code city. Section 20 of the Design notes holds the rules and the editor limits.

1. Choose **Start from install**, then click the BuilderForce icon.
2. Choose **Show old sidebar** and click any row. It goes to its new place. The same list is section S of What's where.
3. Open **Make**, then **City & HQ**. The camera flies there in the same world. **World** brings you back.
4. Enter **Sales**. The chat switches to that session. Pick another session in the chat's history and the World flies to it. In the chat, choose **Update revenue report**: the CFO walks over, updates the document and answers.
5. Once the city's timeline passes 00:25, open **Needs you** in the header. Answer the Lead there, in the chat or in the city. The others update.
6. Choose **New** and name a session. Open ground lights up green and taken ground is hatched red. Click a green spot, then drag a handle to resize. Choose **Done** to open its chat.
7. Choose **Build**, then **Session**. Click **Sales** and Shift-click **Launch Studio** to merge them. Undo separates them. You can also select two in **All sessions**.
8. Open a session's details. The actions are icons, and the selected one shows its name. Open the **Danger zone**. Remove the session from the ground, or delete it by typing its name. Undo brings it back.
9. Choose **Build**. Drag a town in Object, a connected set in System, an area in Session and a tree in Landscape. Try **Move here**, then undo.
10. Open **Tools** for the object, session and workspace actions. Save the layout, change something, then load it.
11. Click the **CFO** in Sales. Set **One-page update** to **Can read**, then ask for **Update revenue report** in the chat: the CFO refuses. Set it back, turn on **Ask me before it changes anything** and ask again: it waits for **Allow**.
12. Choose **Assign an agent** and add the **CRO**. It walks over from Run Town. Undo sends it back.
13. Switch between VS Code, Synapse and Web, and between Pro, Free and Signed out.

The file is two pages that talk by message: the window and Agent World (`?pane=world`). The agent commands are examples that run on sample data, without a model. Links into the World work, such as `agent-world-systems.html#make/projects/tasks`.

## Existing Agent World

| Current responsibility | Destination and behavior to preserve | Prototype coverage |
| --- | --- | --- |
| Project and session scope | Keep project picker, sites, lifecycle stages, sessions and deep links. Idea flies to a System. Make, Run, Measure and Reach retain the app, operations, insights and launch destinations. | Original header and stages. Sessions is a design entry. |
| Shared 3D surface | HQ room, people, furniture, city buildings, files, gates, test lab, API, workshop, data, sources, knowledge, creations, apps and terminal stay in place. World, room and knowledge share selection and destinations. | Original scene, with two towns and independent objects added. |
| Navigation | Orbit, pan, compass, fit, zoom, flat map, building entry, floors, Look, Walk, Design, keyboard, question lenses, colour, height, search and help. Preserve focus after closing an object. | Original navigation plus a selectable minimap. Help opens the original coach. |
| Knowledge | Retain all existing perspectives, diagrams, scoped file navigation, editor, reviews, changes, uploads, site readiness, rebuild, cancel, retry, stale and no-project guidance. | Original example data, controls and site state demonstrations. No cloud operations. |
| Work in progress | Keep Needs you, Chats, Agents, Selected, Editor, Reviews, Changes, Places and local tabs. Preserve agent tool targets, movement, parent and child agents, workforce, focus, follow, pause, resume, answers, approvals and grants. | Original scripted agents and panels. Brain prompt is local. No model call. |
| Time | Keep live lanes, playback speed, scrub, rewind, branch and commit replay, return to Live and budget when available. Agent event history is distinct from user edit undo. | Original replay and a local edit history. Layout changes are not versioned on the replay timeline. |
| Object opening | A click, search result, link, agent target or presentation stop resolves the same place ID. One object panel at a time, with close, resize, full screen, theme, rename and the original per-object runtime. | Original object panel, example chart and chart data, documents, runnable workflow, app, sites and creations. |
| App and services | One kiosk per app, a separate new-app action, workspace-specific Terminal and existing shortcut. Keep Files, Outline, Environments, Miro, Social and Ads as reachable destinations with their existing account checks. | App and terminal examples, working outline. Other docks have preview descriptions. Production kiosk multiplicity and account enforcement require the host. |

## Board capabilities moving into the world

| Existing capability | Proposed home | Prototype coverage |
| --- | --- | --- |
| Existing graph state | Preserve nodes, ports, edge IDs, direction, data, parallel relationships, saved positions, groups, frames, workflow order, current selection, viewport and open editor state. Recover old graph links by focusing the referenced object or fitting the session. | Sample objects and directed, named streets. Parallel ports and import are production work. |
| Create and insert | Use the same picker for free placement, next step and insertion. Keep the registry, stencils, workflow groups and integrations, search, templates, import and Brain creation. | Registry label snapshot and example stencils and steps. Free and connected placement. |
| Organize | Object outline, search, focus, drag, multi-select, arrange, duplicate, lock, hide, show, delete, undo, redo, minimap and layer tools. Preserve copy and paste, selection shortcuts, alignment, group positioning and read-only rules. | Core selection and editing, arrange, map and System boundaries. Clipboard, detailed alignment, depth guides and drop to layers still require the host. |
| Relationships | Connect, inspect, rename, reverse and disconnect. Recompute membership from connected components ignoring direction for membership only. Preserve actual direction for execution. Moving an object updates its street and agent destination. | Interactive streets. Existing directed workflows still use the original run controls. |
| Content and tools | Preserve native object actions, history, comments, settings, attachments, draw, freehand annotations, data binding and app-specific editors. Keep hidden objects discoverable in Outline. | Sample edits and preview panels. No replacement for production editors. |
| Collaboration and delivery | Keep role preview, share, call and active-call dock, stand-up, recording, talk track, walkthrough, presentation, outcomes, workflows, prove, publish, release, branch, merge, tutorial, session history and export. | Presentation steps and existing simulated launch path. Other session commands are illustrated or retained by the host. |
| Access and resilience | Keep keyboard-accessible object navigation, touch targets, light and dark themes, localized labels, no-WebGL fallback, authentication, permissions, account gates and unsaved-work protection. | English design, desktop WebGL review. Host accessibility and fallback checks remain open. |

## Authoring routes to keep

Use the existing kind-to-surface mapping for each building. The shape and position never determine the editor.

| Kind | Existing destination |
| --- | --- |
| Document, PRD, knowledge, résumé | Page |
| Website, prototype | Site |
| Game | Play |
| Video, voice | Timeline |
| World, model3d, scene | World, 3D model and AI scene respectively |
| Room | Shared HQ room design |
| Poll, calendar, form | Facilitate, Calendar and Form respectively |
| Other kinds | Original object body and its own actions in the shared object panel |

## Production acceptance checks before retiring the Board

- Load representative existing sessions. Compare every object, edge, port, attachment, comment, lock, hidden state, group, saved layout, app, reference and version before and after opening in World. Opening alone must cause no writes.
- Exercise the full creation registry and all stencil, integration and executable-step presets through free placement and insertion. Open each object from the scene, outline, search, presentation and deep link. Verify the same editor, permissions and persistent ID.
- Connect two Systems, split a bridge, remove a redundant edge, detach the last object and undo each operation. Verify membership, street direction, layout, names, workflow order and bindings. Preserve stable group identity through merges and splits. The prototype uses the first member as a sample name key.
- Verify the current session handlers in local, saved, guest, restricted-role and connected-account states. Keep workflow execution available on an empty session with its current guidance. Keep a recording running while its panel is closed. Keep approvals explicit.
- Exercise multiple apps, Terminal, all six docks, active calls, live agent tools, replay, reviews and concurrent edits. Scrubbing must never resubmit an action. Check object deletion during playback and undo without resurrecting a closed editor.
- Verify mobile, keyboard-only, screen reader, zoom, high object counts, no WebGL, offline recovery, five locales and both themes. Compare stored state on reload and after branch and merge.

## Implementation reviewed

Paths relative to the repository root.

- frontend/src/components/creation-canvas/stage/BoardAgentWorld.tsx, BoardPanelFrame.tsx and the adjacent object, dock, presentation and theme hooks
- frontend/src/components/creation-canvas/CanvasWorldSurface.tsx and packages/knowledge-graph-view/src/viewSpec/AgentWorldSurface.tsx
- frontend/src/lib/canvasSurfaces.ts and frontend/src/components/creation-canvas/creationObjectSurfaces.ts
- frontend/src/components/creation-canvas/CanvasObjectPicker.tsx, creationObjectRegistry.ts, CanvasBoardMenuBody.tsx and canvasDocks.ts
- frontend/src/components/creation-canvas/chrome/useCanvasSessionActionHandlers.tsx
- .builderforce/design/agent-world.src.html for the existing high-fidelity design

BoardPanelFrame currently keeps the React Flow tree mounted while the panel moves. Before removing it, transfer any UI-owned state and selection behavior into the session or the existing editor host. Removing the frame alone would risk losing work.

## Review evidence

[World overview](agent-world-systems-overview.png) · [Order discounts](agent-world-systems.png) · [Chart panel](agent-world-systems-chart.png)

Desktop Chrome exercised the two towns, chart opening, link and disconnect, add, edit, delete, undo and redo, HQ, world map, Agents, Needs you, timeline, and return from List. Smoke checks also invoked the room modes, reviews, changes, building and floor entry, app opening, and commit and live replay using the prototype API. These checks establish navigation and basic behavior, without validating live integrations or every control.

A source comparison found all 293 original named functions. The only removed literal element IDs were boardPanel and boardGrid. The old HQ open-board action now focuses the System. The drawer tabs, place tabs, question definitions, site states, diagram families and action table matched the original prototype. The stage and view definitions changed to redirect Idea and distinguish Code system from an object System.

Rebuild the standalone HTML from its editable source with this command from the repository root.

    node .builderforce/design/build-code-visualizer.mjs agent-world-systems
