# Agent World systems: one World, one menu, a working digital twin

Status: approved for implementation (user, 2026-12-31). Tracked as `AE-G123`.
Builds on [agent-world.md](./agent-world.md), which owns the stage, packages and protocol. This document owns the menu, sessions, objects, agents and 3D files that sit on top of it.
Mockup: `.builderforce/design/agent-world-systems.html`. Where the mockup and this document differ, §4 (menu), §6 (icon toolbars) and §8 (agent runs) here are newer.

## 1. Problem

A person opens BuilderForce and meets 25 menu rows holding 72 tabs, a flat board laid over a 3D World, and a VS Code sidebar that repeats both. They can walk through their code down to a single line, but a campaign on the ground is a card with nothing inside it. They can describe what an agent should do in a session, but there is no clear way to save it, run it or check the result.

## 2. Goals

1. One short menu. Every destination has one place.
2. The World is the only workspace. The board's abilities move into it and the board goes away.
3. Any object can be entered, seen as a flow, edited and validated, the way code can.
4. An agent assignment can be saved, run in the WebContainer runtime, watched and validated.
5. A person can bring in a 3D model of their office, arrange it in floors, layers and nested models, export it, and replay real activity on it.
6. In VS Code and Synapse, one icon opens the World and the chat. The sidebar goes away.

**Not goals:** chat inside the World, CAD authoring, a second renderer, moving existing page URLs.

## 3. Diagnostics: what exists today

Read from the code at `8c43f734b`, 2026-12-31. The app was not run, so "works" means implemented and wired.

### 3.1 The World

| Capability | State | Gap |
|---|---|---|
| One shell on web and VS Code (`AgentWorldSurface`) | Works | It holds nearly all shell state in one dense file |
| City, districts, floors, elevator, code drill-in | Works | Drill levels are a closed list for code only |
| 28 place kinds, 21 landmark builders | Works | Test lab, gateway, workshop and data tank are built but no host shows them |
| HQ room, designer, Look / Walk / Design | Works | Uploaded 3D pieces are drawn as plain boxes: no host passes `renderModel` |
| Agents, asks, Needs you, follow, pause | Works | Cloud-run approvals never reach the World's inbox |
| Chats list | Partial | VS Code shows raw ids such as `-2000000003` |
| Timeline: live, commit, range | Partial | On the web, scrubbing live moves the cursor but not the World |
| Reviews, changes, questions, colour, height, search | Works | Nothing produces the "finding" glow |
| Board cards on the ground | Works | Each card is a leaf; its only action is Open |
| Seven app tabs in the side panel | Partial | They open empty |
| Connect an agent | Partial | Its buttons are disabled on the web |
| More › Theme, Review everything | Partial | Neither host wires them |
| Keyboard, mobile, no-WebGL list | Works | Drawer tabs lack arrow keys |

### 3.2 The menu

| Finding | Detail |
|---|---|
| Size | 25 rail rows and 72 tabs in `navGroups.ts`, drawn by more than ten components |
| Same thing twice | Autonomy (Delivery and its own page); the inbox (Inbox and Sales Hub); the workforce plan (two routes); Coordination, Memory and Rehearsal (one component); Meetings and Calendar (one API); Investors' eight tabs (one company) |
| Same name twice | Two "Finance"; "Home" has three meanings |
| Missing guard | The workforce plan tab lacks the role check its page has |
| Out of sync | The API's list of switchable features lacks `finance, revenue, people, hiring, investor, governance, support`, so saving those is refused |

### 3.3 The board

The World is already the stage on the web. The board is a React Flow panel over it that is always mounted and hidden with CSS. These abilities exist only on the board: add, drag, resize, multi-select, connect, edges, frames, lock and hide, duplicate, drawing, minimap, the walkthrough, and the Run, Outcomes and Prove doors. World positions come from a fixed row layout, not from the stored card position.

### 3.4 Agents in a session

| Finding | Effect |
|---|---|
| `agent_assignments` already has `task_template`, `model` and `governance`, but the assign call accepts neither of the first two | Nowhere to save what the agent does |
| No assignment scope for a session | An agent cannot belong to one |
| The World's duty form joins every field into one task for the manager agent | Nothing is saved; the only feedback is one status line |
| The WebContainer workforce runs only agents declared in the app manifest | Built-in executives cannot run |
| `runtime.agents.*` tools have no port | The calls cannot succeed |
| Room Steer and Cancel leave out the project id | They report "done" when refused |
| Nothing checks a canvas result against criteria | No validation step |

### 3.5 Objects

About 180 kinds share one card and one inspector. Many already have the pieces of a drill-in, unused or out of reach:

| Kind | Parts available | Check available |
|---|---|---|
| Email campaign | audience, template, sender, per-recipient sends | `campaignJourney`: written, never called |
| Workflow | nodes and edges | `validateDefinition` (server only) |
| Website | pages, sections, items | `authoredWebsiteProblem` |
| Dataset | columns, profile, lineage | `contractVerdict` |
| Test plan | routes, criteria, cases, runs | `planGateVerdict` |
| Sales pipeline | stages, deals | unpriced deals count |
| Course, chart, sales campaign | modules, series, market | none |
| Every spec-driven kind | its `SpecField` rows | computed fields |

The Sequence camera accepts only code. `placeDiagram` already draws lifelines and ordered messages from a general `Diagram`, but the World switches it off.

### 3.6 3D files

| Format | Read | Write |
|---|---|---|
| GLB / glTF | Triangles only: no materials, names or structure | None |
| STL, STEP | Triangles | Yes, for single models |
| OBJ | Triangles | None |
| IFC, USDZ, FBX | None | None |

Furniture has a height field but no control for it, turns on one axis only, cannot exceed 8×, and cannot contain other pieces. There are no floors or layers. Public GLB uploads are refused, and private ones stop at 10 MB. The parsers have no triangle limit.

### 3.7 Action bars

"Icon, with text when selected" is already built four separate ways. The design system has none of them.

## 4. The menu

### 4.1 Structure

The rail holds **New, Search, World, the five areas and Account**. Each area lists its places. Each place opens one page with sections, and a section with several views shows them as a second row.

| Area | Place | Sections › views |
|---|---|---|
| Idea | Sessions | Sessions |
| Make | Projects | Work › projects, tasks · Plan › plan, portfolio, ceremonies, templates · Manager |
| | Team | Team › workforce, roles, teams · Meet › meetings, calendar, chats · Grow › performance, plan, rewards · Find people › talent, co-founder · Agents › approvals, coordination, memory, rehearsal, orchestration |
| | Quality | Errors › errors, feedback, tests · Incidents › incidents, monitors, reporting · Setup › collectors, on call, escalation, contacts |
| | Knowledge | Knowledge › knowledge, facts, learning · Library › skills, personas, prompts |
| Run | Customers | Inbox › mail, phone · Support › support, disputes · Deals › revenue, proposals |
| | Money | Runway, cash flow, dashboard, reports |
| | People | People · Hiring › pipeline, sourcing, kits, offers |
| | Investors | Company › companies, listing · Raise › round, inquiries, investors · Data room › data room, diligence, pack |
| | Governance | Governance, compliance |
| Measure | Insights | Overview › home, snapshots, import · Delivery › delivery, autonomy, developer experience · AI · Costs · Alerts |
| Reach | Campaigns | Campaigns › campaigns, audiences, templates · Setup › mailboxes, senders, brand |
| | Marketplace | Marketplace · Sell › sales, sales admin |
| | Developers | Developers, embedded |
| Account | Account | My work, résumé, settings |

### 4.2 Rules

1. `NAV_PLACES` is data layered over `NAV_GROUPS`. **No URL changes**, so bookmarks and links keep working.
2. Every view that is not for superadmins appears in exactly one place. A test enforces it.
3. Account type, role and feature switches filter views. A section or place with nothing left is not shown.
4. A place with one section shows no section row. A section with one view shows no second row.
5. The World's own area flyouts read the same data, so the rail and the World cannot disagree.
6. There is one header: place name, section icons, and page tools. Session pages keep the World's header.
7. On phones, the rail becomes the existing bottom bar and drawer, from the same data.

## 5. The World replaces the board

| Board ability | In the World |
|---|---|
| Add | **Add object** in the bottom bar, then click the ground; an outline shows where it lands |
| Drag | Drag the object's grip; its place is saved |
| Select several | Shift-click, or drag a box over the ground |
| Connect | Drag from an object's connect handle to another object |
| Edges | Drawn as paths on the ground, labelled |
| Frames | Fenced ground areas that hold objects |
| Lock, hide, duplicate, delete | The object's action bar; keyboard shortcuts act only on a visible selection |
| Drawing | Ink on the ground in Flat |
| Fit, zoom, minimap | The World's navigation rail and Map |
| Run, Outcomes, Prove | Place icons in the header |
| Walkthrough | Points at World handles |

Rules:
- Positions stay in the object's existing `canvas_data`, so nothing is migrated and older cards keep their arrangement. Cards with no position use today's row layout.
- `graph` remains a readable alias that opens the World, because installed extensions send it.
- Phones and machines without WebGL edit through the Outline, which must cover add, connect, move into a frame, duplicate and delete.
- The Kanban task board is a different feature and stays.
- The React Flow board and everything only it used are deleted in the same phase.

## 6. One icon toolbar

One primitive, `IconBar`, in `@builderforce/design-system/react`. It replaces the four copies and every text-only action row.

| Mode | For | Selected |
|---|---|---|
| `tabs` | Section tabs, drawer tabs, object readings | Icon and text; arrow keys move, tab semantics |
| `toggle` | Look / Walk / Design, questions | Icon and text; `aria-pressed` |
| `actions` | Bottom bar, object actions, agent actions | Icon only; text on hover, focus and while its panel is open |

Every item has an accessible name and a tooltip. Targets are 32 px, or 44 px on touch. Rows scroll sideways inside themselves and never widen the page. Destructive actions stay in a collapsed Danger zone with text.

## 7. Entering an object

### 7.1 Anatomy

Each kind registers how it is read, as data:

```ts
interface ObjectAnatomy {
  parts(data): ObjectPart[];        // id, name, icon, detail, optional children and object ref
  flow(data, board): Diagram;       // nodes and edges; an edge says measured or not measured
  checks(data): GateCheck[];        // rule, pass / fail / unknown, detail, part id
}
```

Kinds without an entry use a default built from their `SpecField` rows and board connections, so **every kind can be entered from the first release**. Fields marked `restricted` never appear in an anatomy.

### 7.2 What the person sees

Enter an object and the World moves inside it: parts stand as rooms, the breadcrumb grows, and Esc steps out. Three icons switch the reading.

| Reading | Shows |
|---|---|
| Parts | Each part, with its own details, editor and children |
| Flow | The shared sequence diagram, fed by `flow` |
| Checks | Pass, fail and unknown, each linked to its part, with a Fix action where one exists |

### 7.3 Example: a campaign

Audience → email → click → landing page → lead → revenue. Audience to email and email to click are measured from real sends. Click to page visit has no link today, so that hop is drawn as **not measured**. An unmeasured hop is never drawn as zero.

### 7.4 The sequence diagram

`placeDiagram` is opened to the World for any `Diagram`, with a reference on each node so a step can open its object. Code sequences keep their own producer. There is one renderer.

## 8. Agents that do the work

### 8.1 The flow

**Describe → Save → Run → Watch → Validate**, shown as steps at the top of the agent panel. The next step is always the highlighted button.

| Step | The person does | The system does |
|---|---|---|
| Describe | Says what the agent does here, which objects it can read, edit or must ask about, and what "done" means | Checks the form |
| Save | Presses Save | Stores the assignment; the panel shows "Saved" and what is unsaved |
| Run | Presses Run now, or sets a schedule | Starts the agent in the session's WebContainer |
| Watch | Sees the agent walk to each object it touches, with its steps in the panel | Streams runtime events; Stop and Steer act on the real run |
| Validate | Reads each "done" criterion as passed, failed or not checked, with evidence | Runs the checks from §7 and a reviewer on the criteria |

### 8.2 Rules

1. One assignment per agent and session, in `agent_assignments` with scope `canvas`. One new nullable column, `access`, holds object access, ask-first and acceptance criteria.
2. The API enforces access on every object the agent reads or edits. Hiding a button is not enforcement.
3. A run without a runtime says so and offers to start it. It never reports success for work that was refused.
4. "Validated" requires evidence. If nothing checked a criterion, it says **not checked**.
5. A reviewer uses a different model from the agent that did the work.
6. The built-in executives can be assigned anywhere. Default areas: CEO Idea, CTO Make, CRO Run, CFO Measure, CMO Reach.
7. An agent looks the same in HQ, in a session and in a list.

## 9. 3D models and the digital twin

### 9.1 Format

**GLB (binary glTF) is the format for the World**, both ways. It is an open standard that keeps structure, materials and custom data, and Blender, SketchUp and most 3D tools read or write it. CAD formats describe exact solids for manufacturing: STL and STEP stay available for single models. Architects' IFC files need a new parser, so IFC is out of scope here; those tools can usually export GLB.

### 9.2 Structure

| Concept | Meaning |
|---|---|
| Elevation | Height of a piece above its floor, in metres, with a control |
| Level | A floor of the building, with a height; the elevator moves between levels |
| Layer | A named set that can be shown, hidden or locked, such as Furniture or Network |
| Nested model | A piece with its own room inside; Enter goes in, Esc comes out |
| Binding | A desk belongs to a person or agent, a room to a meeting or session |

This is `roomDesign` schema 3: optional `levelId`, `layerId`, `parentId`, `modelId`, `binding`, and the `levels` and `layers` lists. Version 2 files open unchanged, and a room is written as version 3 only while it uses one of these.

Clients released before version 3 do not open it as read-only: they read it as version 2, drop the new parts and write version 2 back. The stored room is protected from them:

- **Boards.** A write can declare the newest room version that the maker of its design reads (`roomSchema` on the object; never stored, not even in the board's events). Without that declaration, the server keeps the stored version 3 design when the write would lower it, leave out a stored level or layer, or drop a link (binding, parent, level, layer or model) of a piece it keeps. A piece that gets nested lets go of its level, which is no loss. It compares the version each design really needs, not the number it carries. The rest of the write is saved, and the refused part is reported (`rejected`, or the receipt's `detail` for a device sync). Agent tools and the public API do not declare it by default.
  - **Who declares.** The declaration follows the design, not the app that sends it. A device keeps it on its local record: set when current code makes the design or reads it from the server, carried through other edits, and absent on what an older app wrote. A room below version 3 without it may be one an older app lowered, so changing its design does not declare it either, however many edits follow and also once it has levels again; reading the server's copy does. Removing the last level in a current client still goes back to version 2.
  - **A removed room.** When an undeclared room arrives that is not on the board (an old client's Undo of a delete), it is compared with the last one in the board's newest 20 snapshots. A room removed longer ago is stored as it is sent. The plan's history cap, applied after every board write, always leaves these 20.
  - **Approvals.** An approved agent change is checked before it is saved. If a room would be kept, nothing is saved, the approver is told to reject the request, and the run's step does not count as done.
  - **What the writer is told.** An app is told to update. An agent or an API caller is told that a person must change the structure in the office designer.
  - **Merging a branch.** The review offers the parent's room when the branch's would take structure from it. Choosing the branch's version declares it.
- **VS Code.** A version 3 room is saved in `.builderforce/hq.room.v3.json`, which older extensions never open. `.builderforce/hq.room.json` keeps the last lower version, and an older extension sees and edits that one; its edits do not reach the version 3 room. Going back to version 2 writes `hq.room.json` and removes the version 3 file. A save replaces or removes either file only while it holds what this window last read or wrote. If another window, a git pull or an older extension changed it, or it cannot be read, the save is refused, the person is told, and the World shows the stored room again. A change that was not saved is kept on this computer, also after the World closes: each window keeps its own, in up to five files (`.builderforce/cache/hq.room.unsaved.json`, then `hq.room.unsaved.2.json` and on). When the office opens, they are offered one after the other, and the person applies each to the room shown then, or discards it. An applied change goes only once the room that holds it is saved. One kept by a newer version is not offered and stays as it is. An edit still settling when its tab closes is saved by the extension. If another folder was opened meanwhile, the edit is not written there: it is offered when its own folder opens again.
- **Later versions.** From this release on, a client that meets a version newer than it knows shows the room and does not change it.

### 9.3 Import

GLB, glTF, OBJ, STL and STEP. The importer keeps names, hierarchy and materials, reads metres and Y-up correctly, and shows size, triangles and warnings before placing. Limits: 50 MB, 1 million triangles, 5,000 nodes, 4096 px textures. Files that point to outside addresses are refused, as are files over the limits, each with the reason.

### 9.4 Export

The whole World, one level or one object, as GLB. It is built as a clean tree in metres, not copied from the live scene. An `extras.builderforce` block stores ids, levels, layers and bindings, so a file exported here opens here with its arrangement intact. Meshes are embedded. Confidential and restricted fields are never written, and the dialog lists what is left out.

### 9.5 Replay

The web gains the replay VS Code has. A read-only endpoint turns existing records into World events for a time range: agent tool calls, task moves, session edits, meetings and commits. Agents and people stand at the desk or room bound to them.

- Individual tool calls are kept 30 days, with file paths for the first 14, and are summarised daily after that. The timeline marks where detail ends.
- Viewing replay needs access to the project. Another person's activity shows only what the viewer can already open. Website visitor recordings are not included.

## 10. VS Code and Synapse

The BuilderForce icon opens the World and the chat, then closes the sidebar. Each former section has one place:

| Section | Place |
|---|---|
| Work, inbox | Needs you and Sessions |
| Health | Insights kiosk |
| Local work, changes | Changes tab |
| Evermind, skills | Knowledge |
| Voice marketplace | Marketplace |
| Chat sidebar | The chat panel |

Commands that focused a section open its place. Chats show their names, not ids.

## 11. Acceptance criteria

| # | Criterion |
|---|---|
| M1 | The rail shows New, Search, World, five areas and Account; every former route is reachable and unchanged |
| M2 | Each non-admin view is in exactly one place (test) |
| M3 | All 16 feature switches save through the API |
| B1 | Every row in §5 works in the World with mouse and touch |
| B2 | A moved object is where it was left after a reload and for a second person |
| B3 | Nothing imports React Flow for the board; old `graph` links open the World |
| T1 | No action row outside `IconBar`; arrow keys work in every tab row |
| O1 | Every object kind can be entered; the default anatomy covers kinds without an entry |
| O2 | The ten kinds in §3.5 have flow and checks; a campaign shows its unmeasured hop as such |
| A1 | Save, reload: the assignment is there. Run: the agent works in the WebContainer and appears in the World |
| A2 | An agent denied edit on an object cannot change it through any tool (API test) |
| A3 | No criterion shows passed without evidence |
| D1 | Export, then import: ids, levels, layers, elevations and bindings are equal |
| D2 | A GLB from Blender keeps its materials, stands upright and has its real size |
| D3 | A file over any limit is refused with the reason |
| D4 | Scrubbing on the web moves agents to where the records say they were |
| V1 | In VS Code the icon opens the World and the chat, and no BuilderForce section remains |
| X1 | Five languages, dark and light, 360 px wide, keyboard only |

## 12. Plan

Each phase leaves the product working and ships its tests. Order is the user's.

| Phase | Scope | Depends on |
|---|---|---|
| **S1** Menu and header | `IconBar`, `NAV_PLACES`, rail, header, API feature list, workforce plan guard | – |
| **S2** World replaces the board | Positions, selection, drag, connect, frames, doors; then delete the board | S1 |
| **S3** Icon toolbars | `IconBar` across the World, object panel and agent controls | S1 |
| **S4** Entering objects | Anatomy registry, World drill-in, `Diagram` in the World, ten kinds | S2 |
| **S5** Agents | Storage, access enforcement, panel, WebContainer run, validation, the false "done" fixes | S1 |
| **S6** 3D models | Draw uploaded pieces, GLB import and export, schema 3, levels, layers, nesting | S2 |
| **S7** Replay | Events endpoint, web rewind, bindings | S6 |
| **S8** VS Code | One icon, sidebar removed, chat names | S1 |
| **S9** Close-out | One review with measured duplicate counts, release note, marketing article, DONE.md | all |

## 13. Risks

| Risk | Mitigation |
|---|---|
| Connecting objects changes what a workflow runs, because the executor drops edges by label | Keep the stored edge shape; regression tests on the executor's input |
| An agent edits something it was not given | Enforcement in the API tool path, reviewed separately |
| Uploaded models exhaust memory | Limits checked before geometry is built; loaders fetched on demand |
| Replay exposes a colleague's activity | The endpoint applies each record's own access rule |
| Large deletions collide with other sessions' open edits in `creation-canvas/` | Commit own paths only; their edits are preserved |
| The World shell grows further | New behaviour arrives as registry entries and hooks, not in `AgentWorldSurface` |
