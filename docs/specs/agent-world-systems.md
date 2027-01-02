# Agent World systems: one World, one menu, a working digital twin

Status: approved for implementation (user, 2026-12-31). Tracked as `AE-G123`.
Builds on [agent-world.md](./agent-world.md), which owns the stage, packages and protocol. This document owns the menu, sessions, objects, agents and 3D files that sit on top of it.
Mockup: `.builderforce/design/agent-world-systems.html`. For the menu the mockup is the spec, and §4 says what was built from it. Elsewhere, where the two differ, §6 (icon toolbars) and §8 (agent runs) here are newer.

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

The menu holds, in this order: **New** and **Search**; a line; **World** and its five towns, **Idea, Make, Run, Measure, Reach**, which scroll; **Account**; and the foot.

- **Two widths.** It stands as a narrow rail, each icon over its name. The toggle at its foot (also `M`, `[` or Ctrl/Cmd+B) opens the full menu over the work. Pressing the work, Escape or choosing a place closes it, and it is never open when the app starts.
- **World** shows the whole World. **A town flies the World's camera to its ground**; it never opens a list page. From a page, either one opens the whole World (`/create`), never the board last open; over a World, a session's included, they fly where the person is.
- **Places.** The town the person is in lists its places under it in the open menu. On the narrow rail, pressing a town flies there and lists the same places beside it, under the agent that leads the town, over whatever is open; they stay until Escape, a press elsewhere, a place, another town, World or the account menu. Resting the mouse or the keyboard on a town shows them for as long as it rests there, but never in place of a list that was pressed for or is being typed in. One list or the account menu is open at a time, whichever way each was opened. Opening the full menu, or a window too narrow for the rail (under 768 px), closes the list, and it does not come back by itself. Signed out, the menu and the towns hold what an account holds; a place only an account opens asks for one when it is chosen in the World, and is locked in the menu. A place opens its page; a page has sections, and a section with several views shows them as a second row.
- **Idea** lists Create (a new session), All sessions and up to eight sessions, the open one first, then the chosen project's, each with its colour and its number of objects. A session kept in this browser only is marked **Draft**. The open one's name is changed in its row, which also says its connection and puts it away.
- **Keys.** `0` shows the World, `1` to `5` the towns, `6` opens the account. They choose the row, so they do what a click there does (where the rail is not drawn, a town's key flies there and lists nothing), and are silent while someone types, walks or designs, or has a dialog open. Help lists them (`lib/shellKeys.ts`).
- **Needs you.** A town's badge counts the unread alerts whose link opens one of its places.
- **Account** is the person's face with "My account", name and plan in the open menu. Its menu holds their own places, billing, the workspace switch and usage. Signed out, the same row opens the same menu, which offers sign-in and shows the account's places locked.
- **The foot** is copyright and version (open menu only), Help and the toggle. Help holds docs, feedback, support, what's new, shortcuts, and the Terms and Privacy documents with their versions.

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
5. The World's own area flyouts read the same data, so the rail and the World cannot disagree. Which ground each town is, is one table (`worldTowns.ts`).
6. There is one header over the World on every host (`WorldHeader`), in one row as wide as the page, which stays still when Brain opens: logo, project menu, location (World › town › place, or the session, › what is open; the HUD does not repeat it), saved, people and agents, what needs you, Share and Brain (Chat in the editor). On the web the shell draws the logo beside it; on a phone, where the shell draws nothing there, the header holds the logo. Nothing else stands in it. How you look at the World (search, zoom, fit, Flat / 3D, full screen) is on its right edge. The bar at its foot is the mockup's: Add object, Systems, Map, Connect, Tools ("N selected" while several objects are, with what can be done to them first), Agents, Views, undo, redo. Tools holds the rest by name: the World (select several, history, present), the session (run, its app, publish, outcomes, walkthrough, talk track, call, standup, prove, draw) and the workspace (the session's own menu). Systems lists every group of connected objects, flies to one, selects all of it and renames it; Map shows the sessions, the towns, the objects and where the camera is, and a press flies there; both open in the left panel. Names on the Map never cover each other: the session the person is in comes first, then the towns, then the other sessions in their order, and a name without room is a dot that shows it on hover and focus. What is typed in Simulate stays there while another tab of its panel is in front. Before them stands Build: it opens a row at the head of the stage with what a drag moves (Object, System, Session, Landscape), Move here and Done. Only one tool is in hand, so Build, Connect and Select several end each other, and the bar's undo and redo take back the last step, whether it was Build's or the board's. Over the whole World, with no session open, Build stands in the header (on a phone in the project menu) for who may change the workspace's layout, and its row also holds undo and redo. A piece of the landscape can be chosen by name in Move here, then moved, rotated or removed without a pointer. Beside an open panel the bar keeps all but what acts on the ground; under 1150 px, or where the panel leaves the World less than 360 px, it is put away, and a running recording or standup keeps a Stop in sight. On a phone the composer's + has only what the bar does not; the name, phase and next step are in Session details, opened from the session's name. As the header narrows, "Saved" becomes its dot (1100 px), the button words go and Share is the project menu's own row (860 px). On a phone (700 px) the row is the logo, the project's name, Search, New, the count of what needs you and Brain; the location with Session details, saved and people stand in the project menu. Off the World, Session details open in the one left slide-out and the history is in the surface's own menu. Off the World, the page bar has the project, World › town › place, and no stage strip.
7. On phones, the rail becomes the bar at the foot (`MobileBottomNav`), from the same data and the same rows: World, Idea, Make, Run, Measure, Reach, Account. It is the same signed in or not, on every page, and there is no drawer. World and a town fly there, going to the World first from a page. Choosing the town the person is in flies there again and also stands its places and sessions over the bar, so each stays reachable. Account opens the account menu over the bar, or a visitor's rows signed out; on a phone that menu also holds Search, Help and feedback, and New where the page has no World header.
8. No control leads where the account's route guard turns back (`lib/accountRoutes.ts`, the guard's own rule). An account that may not open the canvas (a freelancer) has no World and no New; its logo leads to its own home, and its towns open their lists in place. A sales account has Idea, with its sessions and the media kit.

## 5. The World replaces the board

| Board ability | In the World |
|---|---|
| Add | **Add object** in the bottom bar, then click the ground; an outline shows where it lands |
| Drag | Drag the object's grip; its place is saved |
| Select several | Shift-click, or drag a box over the ground |
| Connect | Drag from an object's connect handle to another object, or press **Connect** in the bottom bar and pick the two. With two selected it connects them at once. **Street details** then open at Connect: which two, the name, Reverse and Disconnect. Two that are connected already open them too, and are not connected again. The name of a way out of a deciding step is set in that step, so it is only shown there. An object another person holds is refused |
| Edges | Drawn as paths on the ground, labelled |
| Frames | Fenced ground areas that hold objects |
| Lock, hide, duplicate, delete | The object's action bar; keyboard shortcuts act only on a visible selection |
| Drawing | Ink on the ground in Flat |
| Fit, zoom, minimap | The World's navigation rail and Map |
| Run, Outcomes, Prove | By name in the bottom bar's **Tools** |
| Walkthrough | Points at World handles |

Rules:
- Positions stay in the object's existing `canvas_data`, so nothing is migrated and older cards keep their arrangement. Cards with no position use today's row layout.
- A connection follows the lease of its two ends. While another person holds either end it cannot be added, changed or removed, and the server answers as it does for the object's content (`OBJECT_LOCKED`; a synced change waits on the device until the lease ends). A person's own lease and an expired one stop nobody.
- A System is not stored; its name is, on one of its objects (`systemName` in the object's content), and it goes with that object. When that object is deleted, by a person, an agent or the API, the same change hands the name to the remaining object with the lowest id that nobody else holds; if the delete splits the System, the part with the lowest id keeps it. If that object has a System name of its own, it keeps its own and nothing is handed over. When Systems merge, the name on the object with the lowest id is used and the other stays on its object. When one splits, each part has the name its own objects carry; a part without one is called after its first object again. A copy of an object carries no System name.
- `graph` remains a readable alias that opens the World, because installed extensions send it.
- Phones and machines without WebGL edit through the Outline, which must cover add, connect, move into a frame, duplicate and delete.
- Escape closes one thing at a time: what covers the page, then the tool in hand (pen, selecting box, Connect, an object waiting for its spot), then the selection, then a panel beside the work.
- The Kanban task board is a different feature and stays.
- The React Flow board and everything only it used are deleted in the same phase.

### 5.1 One World, many sessions

Every session is a named, coloured area on the one ground, and its objects stand inside it.

| Part | What it is |
|---|---|
| Storage | `creation_sessions.world_area` (migration 1439): `{x, y, w, h, hue}` in ground units, or `{off: true}` when a person took it off the ground. Null means nobody placed it; the spot it is given is not stored on the server. A draft's area is kept in the board's own record on this device, and goes with the draft when a workspace takes it in: to the same ground, or to the nearest that is free (`draftArea.ts`). No side is longer than 96 units. `preview.extent` is the box round all of the board's objects, by which its area is sized (`objectFootprint.ts` in the contract package, for the API and the client) |
| Shape | `SessionArea` and its one reader, `packages/creation-canvas-contract/src/sessionArea.ts`, used by the API and the World |
| Rule | `packages/knowledge-graph-view/src/stage/world/sessions/sessionGround.ts`: may an area stand here (edge, water, taken and by whom), the nearest free spot, how far a resize may go, and the spots of sessions nobody placed. An open board is measured, and its area holds all of it: it grows in place where the ground beside it is free; else an area nobody placed goes to the nearest free ground and holds it (`boardFit.ts`). A session nobody placed has a seat that comes from its own id; of two that want one seat the older has it. The browser keeps the seats (`worldSeats.ts`) and hands them back, so no session moves because another is added, deleted, resized or entered, nor after a reload. Only when a ground is laid for the first time and is too short does the entered session get its ground first and the areas nobody placed shrink; a board with no ground stands out at sea. Whether an area may stand somewhere is one rule in the contract package (`worldGround/groundRule.ts`) for the World and the API: both refuse water, the edge, other sessions and what always stands there, as the workspace laid it out (`sitesAsLaid`). A town that is moved moves only the sessions nobody placed that it is put on. A session somebody placed whose ground is closed now is shown on the nearest free ground, the older one choosing first, and what is stored stays until a person moves it. A draft makes room for the workspace's sessions, which are settled first. Where placed sessions stand is one function (`standPlaced` in `worldGround/placedGround.ts`) for the World, the client's check and the API, so a session is in the way where it is shown and nowhere else. The API reads the layout and the sessions under the one lock of the ground (`openGroundSql.ts`), so a placement and a moved town never take the same ground |
| Contract | The `sessions` capability of `worldHostContract.tsx`: the list, `enter(id)`, `setArea(id, area)` and, where sessions may be changed, `manage`. The web and the editor fill it from the same list and API; the editor does so without an open session too (`HostedWorldGround`) |
| Changing a session | `sessions.manage` of the same capability (`SessionManagement`): start, rename, read what is in one, merge, archive, delete, each with its way back, and open its chat or an object. Its `desk` (`viewSpec/sessions/sessionDesk.ts`) says what is being done now; the list, the header, the ground and the Build bar start a task there (`startSessionMerge` for two chosen sessions). Session details are one icon row: Objects, Agents, Chat, Go to, Rename, Resize, Move, Merge, and Archive, the library's own. Under it a folded Danger zone: Remove from the ground, and Delete session, which lists what goes, takes the typed name and is refused while agents run. What was done can be undone while the World is open. A draft that is deleted stays in this device's store for a day, and for as long as the page that deleted it is open or any page has it open. Work on it, or a workspace that takes it in, brings it back (`putAwayDrafts.ts`) |
| Placing, moving, resizing | On the ground (`stage/world/sessions/SessionWork.tsx`): open ground is lit, taken ground hatched, the shore dashed. The outline stands on a spot that fits, follows the pointer or the arrow keys, goes to the nearest free spot, and says why when there is none. A click or "Place here" puts it down, a drag draws a new one's size, Escape cancels. Eight handles resize, up to the first thing in the way, which is named. Done on a new session opens its chat. Without 3D the panel asks for the same in numbers, by the same rule |
| Merging | Two sessions in which the person may edit, without a running agent and unchanged since they were read (`stamps`). The person picks whose name and colour stay and sees the outline first. `POST /:id/merge` does all of it in one transaction and answers a `mergeId`; `POST /:id/unmerge` takes it back. The session the person is in keeps its id. Comments on an object go with it, and back on an unmerge. Nobody is added to the merged session: the question says how many people will not see it, and who, as far as they have a name. Schedules, open invites and comments on the board as a whole stay with the archived session. Its old address opens the merged session for whoever may open that one; anybody else gets the answer every session gives them that they may not open. After an unmerge the address opens the session itself |
| The library | One session or many are archived, deleted, restored and merged by the same use cases as in the World, so the same people may, and the same things refuse it. Many go in one request, `POST /api/collections/creation-session/bulk` (`sessionBulkPort.ts`), which says of each session it left alone why; its message has an Undo. One request merges at most 25 sessions (`SESSION_MERGE_MAX` in the contract package, for the API and the library), and deletes, archives or brings back at most 100 (`SESSION_BULK_MAX`); of more chosen ones the library takes the first and says so. What follows a request (the merged board's snapshot, lists, agents, devices) comes once, after its last session. A deleted session takes no room in the plan, so bringing one back asks for room as a new one does (402 `CREATION_SESSION_QUOTA`, `limit` in the library). A merge asks for room in the storage. With `dryRun` a merge answers only who will not see the merged session |
| Layer | `session-areas` in `worldLayers.ts`. The entered session is highlighted; the others show their area, name and number of objects, and a click enters one. Without 3D the same sessions are a list |
| API | `GET /api/creation-sessions/world` lists the sessions and the ground taken by sessions the person cannot open, without names. `PATCH /api/creation-sessions/:id/world-area` needs the permission renaming needs, and answers 409 with what is in the way: `session_area_overlap` names the session, `session_area_ground` says water, the edge, or which site. A merge is refused with the same two codes. `GET /api/creation-sessions/:id` of a session that was merged answers 404 `session_merged` with `mergedInto` in its details, to whoever may open that one. With `carried: true` a session without a place gets the nearest free ground, and the answer says where. A session that comes back (`POST /:id/unmerge`, `POST /:id/restore`, or `PATCH /:id` out of the archive) stands where it stood, or on the nearest free ground when something stands there by now; the answer has its `worldArea`, and an unmerge also the other one's as `mergedWorldArea`. An unmerge is refused (409 `session_object_held`) while somebody else edits one of the objects that would go |
| Routes | `/create` is the whole World, with the canvas library as All sessions in its left panel. `/create/<id>` is the World with that session entered |

`/create`, `/create/<id>` and every board that stays open share one mounted World and one 3D stage. `AppShell` draws it (`WorldStageHost.tsx`); the page or the board on show hands it what its World is (`StagedWorld` in `WorldShell.tsx`, through the store in `worldStage.tsx`), and the World's element moves to where that one has its place. Everything of a session (its objects, people, agents, panel, prompt and ways to edit) is the board's own and goes with it; between two sessions the World keeps only the ground, the towns and the sessions. An edit still waiting to be saved is saved when its board leaves the screen. On a route that does not show the World, the 3D stage is given back. While the next board loads, the World stays in view under it. A session of another project keeps the 3D stage and the camera; only the city is replaced. The stage changes only between a World that has drawn no city yet (the empty lot) and one with a city. A session of no project stands beside the city of the project chosen in the header. Every session starts in Look; a reload keeps the mode. A board closed while its address is open leaves the whole World, at `/create`.

### 5.2 Terrain, towns and places

The World is an island. The product's areas are towns on it, and the places of an area are that town's buildings.

| Part | What it is |
|---|---|
| Facts | `packages/creation-canvas-contract/src/worldGround/islandGround.ts`, which the API reads too: `WORLD_BOUNDS`, `isDryLand(x, z)` and `fixedSites()`. Anything laid out on open land asks here first, and what always stands on the island reserves its ground here: no two reservations meet, for a city of any size. That includes the plots of districts not on the map (west of the towns) and the lots for what is missing (along the city's front edge), from `construction/constructionGround.ts` |
| Ground | The `terrain` layer: coast, water, shoreline and instanced trees, lamps and roads. Weak devices get fewer, or none |
| Town data | `packages/knowledge-graph-view/src/viewSpec/worldTowns.ts`: what a host says of its towns, their rows, and the ground the camera shows of one |
| Contract | The `towns` capability of `worldHostContract.tsx`. The web app fills it from `navPlaces.ts` (`frontend/src/components/creation-canvas/worldBoard/useWorldTowns.ts`), so a town's buildings are the menu's rows; Idea's are `IDEA_ROWS` in both. The editor fills it from the same table; a place it has no page for opens in the browser, signed in as the editor is |
| City | `cityPlan.ts`: the code city keeps to its west, east and north quarters whatever its size, and stands smaller last of all. The quarters are fixed ground |
| Layer | The `towns` layer in `worldLayers.ts`. Without 3D the same towns and places are a list (`TownsHere`), and a visit goes to the town in it |
| Flying | One path, `visitTown` and `useWorldVisit`. `useFlyToArea()` (`frontend/src/components/navigation/flyToArea.ts`) takes a town or a place, and opens the World first where it is not on screen. My account is a town too. A place the account lacks is flown to as its town. A flight frames its ground beside an open panel |
| The whole World | The HQ, every town and every session (`wholeGround`), framed for the stage it is on (`overview.ts`): on opening, and from the World crumb |
| Location | World › Town › Place, each level a way back. `frontend/src/lib/canvas/worldTown.ts` is the one record of where the person is: the menu and the World write it, and it clears when the camera leaves the town or a session is entered |

Pressing a town's sign or its ground flies there. Pressing a building flies there and opens its place. The place opens in the World's ONE left panel, over the World the person is in (a session, or the whole World), and its building is lit while it is open. The address is the place's own page, so it can be linked, and a direct visit opens it over the whole World (`frontend/src/components/shell/PlaceInWorld.tsx`, `lib/canvas/worldAddress.ts`; the panel is the package's `viewSpec/places/PlacePanel.tsx`). Back goes to its town, Close to the World, and Wider takes the whole width. Another panel opened in front hides the place and does not remove it. An account that may not open the World gets the same page without it. City & HQ stands in Make Town as ground to fly to and opens no panel. Installed apps are buildings in Reach Town, at most 8; the menu lists all of them.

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

Picking an agent under "＋ Assign an agent" assigns it to the session at once, with nothing described yet and a question to a person before each change, and opens its panel. A person who may only look just opens it. Save then stores what was described.

"Give it a task" stands under the highlighted button. It opens the session's chat with the agent named in the message and sends nothing: on the web that chat is the Brain, in the editor the editor's own chat. The World itself has no chat.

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

### 8.3 Roster, assignment and access

- **Areas and colour.** `packages/agent-world/src/agentIdentity.ts` holds the one table of the 19 built-in agents and their areas, and the one colour rule. An agent wears its area's `--stage-*` token; an agent whose area nobody knows keeps a palette colour from its id. Figures, timeline lanes, chat avatars, the Agents tab, the team bar and the VS Code session list all use it.
- **Access per object.** Each object can be `none` (cannot see it), `read`, `edit` or `ask`. The API stores the level and enforces it on every agent call. An object set to `none` is in no read and cannot be changed. The agent's brief says that some objects are hidden, never which ones.
- **Choosing access.** The Describe step has one list: "Objects in this session" for all of them, then every object, each to change, read or not see. One switch, "Ask me before it changes anything", turns `edit` into `ask` for all of them; the single actions to ask about are folded under it (`agentAccess.ts`). A rule whose object is not on the board stays in the list. Changing the access for all of them keeps the objects' own rules.
- **The session's agents.** With agents assigned, the Agents tab lists them by area, each with its access, and "＋ Assign an agent" opens the list below.
- **One runtime, several cards.** A tab runs one app at a time. Cards copied from one another share a project, and each card shows only its own run, its own preview and the agents that work in its own run. A card that does not hold the tab's runtime says that another app is running here. An app that was stopped says that it is stopped and offers to run again. `/launch` and `/launch stop` are about the app card of the session.
- **An agent named in chat.** A workspace agent or a built-in seat with a job in the session answers a message that names it, also with no card on the board. It is known by its id and named as the workspace names it now; the name its job was saved with counts only once the agent can no longer be read. Where two have the same name, both answer. One agent answers once, also when a card names its row and its job in the session names its seat. Its reply is grounded on the objects its saved access lets it read. A seat nobody fills answers with the persona its agent would be created with (`seatPersona.ts`, `replyingAgent.ts`). In the editor, "Give it a task" opens a chat that the agent has joined.
- **The list of agents.** The list to assign from has three groups: "Leads, one for each area", "Your agents" and "Specialists". Each row says the agent's area, or that it has none yet (`sessionAgentRoster.ts`).
- **New agent.** A person who may edit makes one from the list: its name, what it does (several lines, up to 120 characters) and its area. It becomes a workspace agent (`ide_agents`, with a nullable `area`) and gets its job in the session at once. The area decides its place in the lists and its colour.
- **Assigning from the chat.** The `/` menu's Agents tab lists who has a job in the session and who can get one. A pick there, `/assign CMO` and the plain sentence "Assign CMO" are one command: it stands in the chat's history, then runs. "Assign" is a command only when the rest of the line is exactly an agent's name; any other sentence is a message. While the agents are still loading the line waits in the box and is decided when their names are known; if they cannot be loaded, it is answered with the reason. An agent that has a job keeps it as it is saved (`assignAgent.ts`).

## 9. 3D models and the digital twin

**Import and export of 3D files are offered** in both hosts, in the Room design tab. The one switch is `MODEL_FILES_OFFERED` in `packages/knowledge-graph-view/src/roomDesigner/modelFilesOffered.ts`. Levels, layers, nested places and a `.room.json` office do not depend on it.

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
- **One office in every host.** The office is the session's room object on the web, in VS Code and in Synapse, read and saved by the session's board. VS Code used to keep an office of its own in the opened folder (`.builderforce/hq.room.v3.json`, else `hq.room.json`). That one is offered to the session, never added by itself (`useFolderOffice`, `clients/vscode/src/agentWorld/folderOffice.ts`):
  - The World names the session in the question: **Add this folder's office to &lt;session&gt;**, or **Not now**. Only that press writes it, as a new room object beside the session's own. Without the whole board there is no question yet. Someone who may only view is told so.
  - Changes that VS Code could not save into the file (`.builderforce/cache/hq.room.unsaved*.json`) are a choice of their own: the office with them or without. So is the office it had before (`hq.room.before.json`). A file that cannot be read is named with its reason, and one that a newer version wrote is not added.
  - Pictures and models that are not the account's own uploads are left out, and the World says how many.
  - It is settled for the folder, not for each session: by **Not now**, or once a saved board holds what was added. After that it is still offered in the Room design tab. An office that was added and removed stays gone until the person adds it again, which makes a new object.
  - This is intended: the office belongs to the session, and is no longer shared through the repository. Whoever works in the session has it; whoever only clones the repository does not.
  - **Sell** appears once the room is an object in the session. An office that is only in the folder, and the empty one the World starts with, have nothing to sell yet.
  - The files are only read, never changed or removed. **Upload design** opens at the folder's file, so it can be brought back by hand.
- **Later versions.** From this release on, a client that meets a version newer than it knows shows the room and does not change it.

### 9.3 Import

GLB, glTF, OBJ, STL and STEP. The importer keeps names, hierarchy and materials, reads metres and Y-up correctly, and shows size, triangles and warnings before placing. Files that point to outside addresses are refused, as are files over the limits, each with the reason.

The limits are in one place, `MODEL_LIMITS` (`packages/stage3d/src/models/modelLimits.ts`):

| Limit | New model | Stored model | Office file |
|---|---|---|---|
| File size | 50 MB | 50 MB | 50 MB |
| Triangles | 1 million | 1 million | 1 million |
| Parts (nodes) | 5,000 | 5,000 | 25,000, and 5,000 for each model |
| Nodes inside one another | 500 | 5,100 | 5,100 |
| Pictures | 5,000 | 5,000 | 25,000 |
| Longer side of a picture | 4,096 px | 4,096 px | 4,096 px |
| Pixels of all pictures | 8 × 4,096² | 32 × 4,096² | 32 × 4,096² |
| Joints, for each shape that uses them | 20,000 | 200,000 | none allowed |
| Morph targets of one shape | 1,000 | no limit of its own | none allowed |
| Vertices to place, each use counted | 50 million | 50 million | 50 million |
| Numbers in all lists, as read into memory | 128 × 1,024² | 128 × 1,024² | 128 × 1,024² |
| Entries of one kind in a glTF document, used or not | 250,000 | 250,000 | 250,000 |
| Values in the text of a glTF document | 6 million | 6 million | 6 million |

- **Read in a worker.** A file is checked and read in a worker, never on the page's own thread, for 3 minutes at most (`reader/readInWorker.ts`). A file that takes longer is refused with that reason, and closing the page or choosing another file ends the reading. Where a host runs no worker, the same steps run on the page in short slices, under the same limit.
- **Checked first.** How a glTF document is built is checked once, before anything reads it: the limits of the last two lines, and that each number, list and entry that is read is one (`mesh/gltfStructure.ts`). The largest office an export writes has about 150,000 entries of one kind and 5.5 million values.
- **Pictures.** One that is shown in several ways (as colours and as numbers, or repeated differently) is kept in memory once for each, and its pixels count as often, in a new model and in an office, on import and on export.

- **Stored models.** A model that is in a room already is held to the limits it was accepted under, so a newer, lower limit never turns it into a box. The room says that a model is stored; a file cannot say so of itself. What makes a file unsafe or unreadable is refused for both.
- **Lighter office.** An office that is over a limit opens without the models that make it so. The import page names them, and their pieces keep their places as plain boxes. It is refused only when it is too much without any model. The export never writes skeletons or morph targets, so a model that has them is left out of an office in the same way.
- **A room of its own.** An office opened from a file, a GLB or a `.room.json`, is added to the session as its own room object, named after the file, and becomes the room in use. The room before it is not written to: it stays in the list and can be chosen at any time, also when a newer version saved it. It is one edit, so one Undo takes it away again. Every host does this the same way, through the designer's `rooms.open`.
- **Own uploads only.** An office opened from a file keeps only the pictures and models that are the account's own uploads, as the folder's office does (`roomDesignOfOwnMedia`). The Room design tab says how many were left out. The models embedded in a GLB are stored as uploads first, so they stay.
- **On the canvas.** A 3D file that is dropped, pasted or attached is judged by the same engine under the same limits (`judgeModelFile`). One that is refused is added as a plain file, and its card and the notice say why, in the words of the import page. One that is accepted becomes a 3D model object: it stands on its plinth in the World as its own file, and opens as that file to look at from all sides. Both views share one read. Only files kept on this device and the account's own uploads are drawn this way (`frontend/src/lib/canvas/boardModelFile.ts`).
- **Room budget.** The pictures of all models in a room may have 32 × 4,096² pixels together, a picture counted once for each way it is used. The pieces' order decides which models get in; a file that takes longer than 10 seconds to arrive is not waited for, and gets what room there is when it comes. The others are boxes that say why, and become models when there is room. One model alone is always shown.
- **Storing.** An uploaded model is kept in the workspace. A guest has none: the page says so, adds nothing, and opens an office without its uploaded models.
- **A whole World.** A file of the whole World (§9.4) also brings back where everything stood. The import page shows how much the file holds, what would change here and what stays as it is, each with its reason; **Arrange this World like the file** then does it. The office in the same file is a choice of its own, as in any office file.
  - **By id.** Towns, the HQ, kiosks, landmarks, districts, buildings, scenery, decorations, sessions and the open session's objects are matched by their stable ids (`worldFile/arrangePlan.ts`). What is not here any more, and a session the person cannot see, is listed. No session and no object is ever made or deleted. A decoration that is here and not in the file goes; scenery that was moved or taken away here goes back.
  - **By the same rules as Build.** Every step is asked of the same checks (`build/buildCheck.ts`, `layoutRefusal`, `groundRefusal`): nothing on water, nothing on another thing. What may not stand there stays where it is and is listed. The steps are ordered so that one makes room for the next. Two sessions that would have to change places with each other are listed.
  - **Objects** keep their place inside their session, wherever that stands now. Only those of the open session are moved, since only its content is in the file; a locked one stays.
  - **The code city** can be arranged while it is on show; otherwise its parts are listed.
  - **One edit.** All of it goes through Build's own write path (`changeWorldLayout`, the sessions' `setArea`, the board's own move and resize), and one Undo takes all of it back (`room/arrangeWorld.ts`). Only an arrangement of the ground alone can be done again with Redo. After that Undo the import page shows the plan again, ready to apply.
  - **Rights.** Whoever may not change the workspace's ground is told so, and nothing is sent. Signed out, the ground is the device's own, so it can be arranged.
  - **Checked.** The arrangement is read where the rest of our block is (`twin/twinWorld.ts`), by the layout contract's own reader: at most 2,000 places, 2,000 objects and 500 sessions, and as many changes as a workspace may keep. What cannot be read is left out, and the page says so. An arrangement from a newer version is not read; the office in the file still opens.

### 9.4 Export

The whole World, one level or one object, as GLB. It is built as a clean tree in metres, not copied from the live scene. An `extras.builderforce` block stores ids, levels, layers and bindings, so a file exported here opens here with its arrangement intact. Meshes are embedded. Confidential and restricted fields are never written, and the dialog lists what is left out.

- **Real shapes.** The whole World goes out as it is drawn: the island with its scenery and roads, the towns, kiosks, landmarks, website lots, objects, fenced areas, drawings and the sessions' ground, from the same plain data the stage builds them from (`worldFile/worldFigures.ts`). Each thing is a named part, merged by material, and a shape that stands in many places is in the file once. With very many objects their models get plainer, so the file still opens. A 3D model object goes out as its own file on its plinth; if that cannot be read, the plinth is empty and the dialog names it.
- **Not in it.** The code city and the lines between objects are not drawn.
- **The arrangement** is in `extras.builderforce.world`, with a version of its own: the workspace's layout as its contract has it (`WorldLayout`), where each thing and object stands, and each session's area (`worldFile/worldRecord.ts`). The id of a building or district that people moved holds its path in the repository. When there is any, the dialog says so and offers to leave their places out; the file then says that it goes without them, and they stay where they are when it is brought in.
- **What stays behind.** The names and 3D files of confidential and restricted objects, the titles of sessions the person may not change, and everything about sessions they are not in. The dialog counts each.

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

**`/assign` in the chat** is the web's own command (`useAssignIn`), beside the commands of the extension host: one list and one `/help` (`PageCommandPort`). The canvas's own composer in the editor tab has it too (`EditorBoard`). The job is given in the open session: the board around the chat, or the session a panel of this window was last opened on (`openSession.ts`). Signed out, with no session or with the workspace out of reach, the answer is the reason.

**Links to a session.** Signed out, only this device's drafts open; for a session of the workspace the person is asked to sign in, and it opens once they have (`sessionToEnter`). **All sessions** opens in front of whatever is open, which keeps what is typed in it (`tabOfPlace`). **New session** from a town belongs to the project selected in the editor, with or without a board (`HostProjectScope`).

**Sessions are managed as on the web**, in the World and in an editor tab, signed out too for this device's drafts: the `manage` of `worldSessionManagement.ts`, with the same reasons where something is refused. What differs is where the host goes.

- An address keeps what it asks for: the host hands its query on with the session (`openedAt`), and the page reads it as the web's route does (`readBoardEntry`). What it says to Brain is sent in the host's chat.
- A session's chat opens its session in an editor tab beside the World, with its conversation open. A draft's conversations are the World's Chats.
- A session that was deleted or archived is left by every panel that is in it, whichever one it was done in (`useSessionGone`, `leaveSessionEverywhere`): the World is the whole World then, and an editor tab keeps its conversation without a board. No panel goes back to the session.

**"/"** opens the World's search in every host while the World has the keys. It is a character like any other while somebody types.

There is one World. The session in it is the same board as on the web (`CreationCanvas`), which hands its World to the host (`HostedWorldSurface`)
instead of drawing it. Every host fills the whole `WorldHostContract` (`packages/knowledge-graph-view/src/viewSpec/worldHostContract.tsx`): the sessions, the towns, editing,
people, going inside, the office and its design tab, recorded days, the session's agents, the session's controls, and what the board has to tell.
A capability that is not there gives its reason, and the World shows it where the person looks for that capability, not as a standing line. All of
it is the board's: the host adds only its dialogs and agents to the office (`HostWorldPorts.office`, §9.2), its own pages, and the World and log of
its runs.

- **Controls.** Where no page header stands above the World, its own header has them: whether the session is saved and who is
  here (`WorldSessionControls`), and Share (`WorldSession.share`). Undo, redo and the session's menu stand in the World's own bar. They are the page header's own parts.
- **Notices.** A save that failed, a conflict, a board that could not be opened and objects that cannot be shown stay in the World until they are
  put right, each with **Try again** or the two versions to choose from (`useBoardNotices`). The contract requires them, so every host shows them.
- **The last edit.** An edit that still waits to be saved is saved when its board or its page closes.

An agent's call walks it to the object it names, or to the Terminal for a shell command, by one rule (`worldToolPlace`). A host's run events name
the objects (`agent.tool` and `agent.waiting`, `objects`), and the board finds the place, live and in a replay (`placeCalls`).

There is no chat in the World, so a World its host draws never starts a turn of Brain itself. What a person asks there goes to the host's chat
(`HostWorldPorts.askBrain`), where the answer, the approvals and the limits are seen. The first prompt of a new session is left to that session's own
chat, and is sent once, however many panels have the session open (`useOneWindowPrompt`).

**Signed out**, the editor shows what the web shows a guest: a World on a draft session of this device, with an office that can be looked at and
designed (`openLocalDraft`). The draft is stored once something is on it, so a folder that was only looked at leaves no session behind (`hostDrafts`).
Whatever is written first creates its record: an object, a file, a name, a folder or a mode. All of them wait for the same creation (`ensureBoardRecord`).
A name the person gave counts as something on the draft.

A session nobody named has **no name** on the device. Each surface shows its own translated default there, in every list as well
(`useSessionName` on the web, `sessionName` in the editor's host). On its way to the workspace the one literal
`UNNAMED_SESSION` is added (`syncedBoardPayload`), because the workspace's row must have a name, and whoever reads a name asks `givenBoardName`, which takes the
literal, a missing name and the defaults earlier versions stored as "no name given". A change says only what somebody set: a field it does not carry
gets its default when the session is made, and stays as it is afterwards. Both servers, the real one and the one the tests use, are held to one table
(`BOARD_HEADER_CASES`).

Every change of a session says which name and which folder this device knew (`titleWas`, `folderWas`, null for none; `boardChange`). Where the
session has another name or is in another folder by then, a rename or a move does not replace it: the workspace keeps what it has and the person is asked
(`replacesUnseenName`, `replacesUnseenFolder`), whatever version the change was made over. A mode alone is set without asking only for a client that
says what it knew. An older client does not, and is answered by version, as before. A rename of a session that was deleted is answered as deleted.

After signing in, the web's own claim takes the drafts to the workspace (`claimPendingDrafts`, called by `useDraftClaim`): once per sign-in and workspace,
only when the sign-in is for the selected workspace, and never during a switch.

- It takes every draft that has something on it, leaves the others, and removes none.
- A draft on screen with something on it stays on screen and becomes the saved session, under the same id.
- With nothing on it, the host is asked for the last saved session, and that one opens. If something was added meanwhile, the draft stays and is claimed.
  So it does where it was added as the panel was leaving: the panel stays, or comes back to the draft.
- All panels of a folder are on one draft and go to the same session (`WorkspaceDraft`). What each of them had on it is in that session.
  A name or folder set in the second one is sent as a change, unless the session was changed since: then the person is asked. A mode alone is set on
  the session as it is now, and one that set nothing is accepted as the session stands. Neither asks.
- Where the session was deleted in the workspace meanwhile, nothing is taken there: what the person has stays on the device, and the sync status says
  the session was deleted (`boardRefusal`).
- Once a workspace has taken a draft, it is no longer the folder's signed-out draft, also while it waits there for room in the plan.
- What cannot be claimed is said above the World or the chat, and the draft stays. In a workspace other than the one that took it, a new draft can be started.

The workspace of a board in the editor is the one its sign-in token names (`getStoredTenant`). When the editor has another one selected, no board is
read or saved until they agree, and the person is told.

Until the session's board is up, or where it cannot be drawn (connecting, unreachable, failed), the editor shows the session's objects
as it last read them. They can be looked at and opened on their canvas. They are changed through the board only. Where the person can do something
about it, the World offers that: sign in, or try again.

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
