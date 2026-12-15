/** The Design document full view: the mockup's design doc as static text (no HTML injection). */
export function DesignDoc() {
  return (
    <div className="aw-doc">
      <h3>0. One 3D system</h3>
      <p className="lead">The Visualizer, the Canvas and the Studio fold into one surface. There is one world, one stage and one set of marks. A view is a camera, a question is a layer, a destination is a place, and everything else is a panel.</p>
      <svg className="arch" viewBox="0 0 710 360" role="img" aria-label="Architecture: hosts, the AgentWorldSurface shell, layers, placements, stage">
        <g><rect x="10" y="8" width="220" height="40" rx="8" /><text x="120" y="33" textAnchor="middle">VS Code panel</text><rect x="245" y="8" width="220" height="40" rx="8" /><text x="355" y="33" textAnchor="middle">Web canvas</text><rect x="480" y="8" width="220" height="40" rx="8" /><text x="590" y="33" textAnchor="middle">Studio</text></g>
        <path className="arrow" d="M355 50v22M350 66l5 6 5-6" />
        <g className="hot"><rect x="10" y="76" width="690" height="40" rx="8" /><text x="355" y="101" textAnchor="middle">AgentWorldSurface shell: one left panel · timeline</text></g>
        <path className="arrow" d="M355 118v22M350 134l5 6 5-6" />
        <g><rect x="10" y="144" width="130" height="40" rx="8" /><text x="75" y="169" textAnchor="middle">code marks</text><rect x="152" y="144" width="130" height="40" rx="8" /><text x="217" y="169" textAnchor="middle">agents</text><rect x="294" y="144" width="130" height="40" rx="8" /><text x="359" y="169" textAnchor="middle">asks</text><rect x="436" y="144" width="130" height="40" rx="8" /><text x="501" y="169" textAnchor="middle">Canvas objects</text><rect x="578" y="144" width="122" height="40" rx="8" /><text x="639" y="169" textAnchor="middle">room</text></g>
        <path className="arrow" d="M355 186v22M350 202l5 6 5-6" />
        <g className="hot"><rect x="10" y="212" width="78" height="40" rx="8" /><text x="49" y="237" textAnchor="middle">City</text><rect x="98" y="212" width="78" height="40" rx="8" /><text x="137" y="237" textAnchor="middle">Graph</text><rect x="186" y="212" width="78" height="40" rx="8" /><text x="225" y="237" textAnchor="middle">Flow</text><rect x="274" y="212" width="78" height="40" rx="8" /><text x="313" y="237" textAnchor="middle">Sequence</text><rect x="362" y="212" width="78" height="40" rx="8" /><text x="401" y="237" textAnchor="middle">Data</text><rect x="450" y="212" width="78" height="40" rx="8" /><text x="489" y="237" textAnchor="middle">Heat</text><rect x="538" y="212" width="78" height="40" rx="8" /><text x="577" y="237" textAnchor="middle">Mind</text><rect x="626" y="212" width="74" height="40" rx="8" /><text x="663" y="237" textAnchor="middle">List</text></g>
        <path className="arrow" d="M355 254v22M350 270l5 6 5-6" />
        <g className="hot"><rect x="10" y="280" width="690" height="64" rx="8" /><text x="355" y="308" textAnchor="middle">one stage: @builderforce/stage3d</text><text x="355" y="328" textAnchor="middle">rig · labels · picking · tokens</text></g>
      </svg>
      <ol>
        <li><b>Hosts</b>: the VS Code panel, the web canvas and the Studio all mount the same surface, so there is one experience.</li>
        <li><b>AgentWorldSurface shell</b>: the one left panel and the timeline are the only chrome, and every feature is reached through them (section 17).</li>
        <li><b>Layers</b>: code marks, agents, asks, Canvas objects and the room are drawn together and never as separate scenes.</li>
        <li><b>Placements</b>: the city, System, Graph, Mind map, Heat, Style, Features, Flow, Sequence, Data and List are pure functions that move the same marks, one shape registry and one paint function for all of them. A diagram is a blueprint on a district's ground (section 15).</li>
        <li><b>One stage</b>: <code>@builderforce/stage3d</code> owns the rig, labels, picking and tokens for every view.</li>
      </ol>
      <p>The feature-by-feature answer is in <b>What's where</b> in the header. The plan is <a href="docs/specs/agent-world.md"><code>docs/specs/agent-world.md</code></a>.</p>

      <h3>1. What it is</h3>
      <p className="lead">The BuilderForce canvas becomes one 3D world. Every chat, agent, subagent, workforce, board object, app and 3D creation is a thing in it. The code is a city: packages are districts, components are skyscrapers, layers are floors and files are rooms. You zoom out to a flat map and in to 3D, follow the agents working, open any room to read its code as it changes, furnish the world, and see every chat's team at work. The conversation itself stays in the BuilderForce chat in VS Code.</p>
      <div className="callout"><b>Decisions (12 Dec 2026)</b><br />1. The new world <b>replaces</b> the existing Agent World and keeps all of its function, plus the Room's customisation (furniture, uploaded models, presets, walls and floor) and its <code>.room.json</code> download and upload.<br />2. It <b>stays in BuilderForce</b>: the hub, adapters and MCP server ship inside the VSIX. Nothing goes to a public marketplace or to npm.<br />3. An approval is answered <b>in the world or in the chat</b>. Either answer resolves the one record, and the other place updates.<br />4. <b>No chat inside Agent World.</b> Questions and approvals show above the agent and in the Needs you list, answered here or in the BuilderForce chat (12 Dec 2026).</div>

      <h3>2. One surface, zoom from flat to 3D</h3>
      <p>The default canvas is this 3D world. Zoom is the only control you need: far out, the camera looks straight down and heights collapse, so the world reads as a flat map. Zooming in tilts the camera and buildings rise. There is no separate 2D view. Things that are 3D (agents, buildings, furniture, 3D creations) stand up. Things that are flat (board cards, docs, flows, ideas) lie flat on the ground, like paper on a table, and read the same at every zoom. The Flat and 3D buttons are shortcuts to the two ends of the zoom, and the rail on the right shows where you are.</p>
      <p><b>One side panel, on the left</b> (decision, 12 Dec 2026). Collapsed, it is a slim strip with a chevron. Extended, it slides <b>over</b> the world: the world never moves or resizes. The chevron (or <code>[</code>) opens and closes it; there is no separate menu button and no right-hand inspector. One thing shows at a time, picked from <b>one tab bar</b> at its top: Needs you, Chats, Agents, Selected, Editor, Reviews, Changes, Places. Under it, a second bar holds the tabs of the place you are at. An opened object and the full views (the board, Connect, What's where, this design doc) open in the same panel and widen it; Back returns to where you were. Whether it is open, and on which tab, is remembered. It opens itself when something needs it: clicking an agent or a place opens Selected, a file opens the Editor, Design mode opens Room design. On a phone it covers the world. Section 17 has the whole shell.</p>
      <h3>3. Levels: the skyscraper</h3>
      <table>
        <tbody>
          <tr><th>Level</th><th>In the world</th><th>Comes from</th></tr>
          <tr><td>World</td><td>The whole map: HQ at the centre, the board, kiosks, districts</td><td>Workspace</td></tr>
          <tr><td>District</td><td>A raised plate with its name</td><td>Package or top-level folder</td></tr>
          <tr><td>Building</td><td>A skyscraper, one storey per layer, capped in the colour of whoever changed it last</td><td>Component (the Visualizer's component)</td></tr>
          <tr><td>Floor</td><td>Zoom into a building, or double-click it, and its floors stack apart. Each floor holds its rooms. An elevator panel lists the floors and who is on each.</td><td>Layer inside the component (entry, service, data, tests), the Visualizer's layers</td></tr>
          <tr><td>Room</td><td>A room per file. Agents stand at the door of the file they are in. Open it to read the code with the changes marked as they are typed.</td><td>File</td></tr>
        </tbody>
      </table>
      <p>Zooming in far enough on a building enters it, and zooming out leaves it. The breadcrumb (api/ › orders › Service › service.ts, behind a home button) goes back up a level in one click; at the top level it is hidden, because there is only one world to be in. Esc does the same.</p>

      <h3>4. Chats are teams in the world</h3>
      <p>Each chat in the VSIX is a team: its <b>Lead</b>, plus the subagents the Lead starts, tethered to it. Clicking a Lead, in the world or in the rail, makes that chat the active one and <b>switches the BuilderForce chat in VS Code</b> to it. Switching chats in VS Code selects that Lead in the world, so the two always agree. The world has no chat of its own: what you type goes to the chat in VS Code, and shows in the world only as a brief speech bubble on your figure and a line in the Events log. Sessions from other tools (Claude Code, Copilot) show as teams too. Clicking their Lead brings up that tool's own window instead.</p>
      <p>Each chat in the rail has an eye: <b>hide</b> it and its agents, plates, bubbles, tethers, ask cards and timeline lanes leave the world (its asks stay in Needs you, marked "hidden in the world"). The choice is remembered. <b>Drilling into</b> a chat, by its row, its Lead or switching to it, focuses it: every other chat's agents turn translucent until you clear the "Focused on" chip or press Esc. People are never hidden or dimmed.</p>

      <h3>5. When an agent needs you: answer here or in the chat</h3>
      <p>An agent can wait for you in three ways (<code>reason</code>): an <b>approval</b> (a command to run), a <b>grant</b> (the workforce asks to do something public) or a <b>question</b> (a text, a few options, and optionally a free answer). One record per ask. The world shows it <b>in the world</b>: a card above the waiting agent's plate that pulses, in full for the selected agent and the oldest ask, and as a small "? Needs you" or "! Approve?" pill for the others, which opens on click. If the agent is off screen the card is pinned to the nearest edge with an arrow toward it. The left panel's <b>Needs you</b> list shows every pending ask with the same card, and the "needs you" badge in the header jumps to the next one. All of them are one card: who asks, what, the controls, and "Answer in the BuilderForce chat" (or in the host's own window). The first answer wins; a later answer to the same ask is ignored, and the other places update. The host's own prompt is answered too, where the host allows it.</p>

      <h3>6. The canvas, consolidated into the world</h3>
      <table>
        <tbody>
          <tr><th>Canvas today</th><th>In Agent World</th></tr>
          <tr><td>Chat surface</td><td>Teams in the world. The conversation stays in the BuilderForce chat in VS Code, or on the web in the Canvas prompt below the world (section 12).</td></tr>
          <tr><td>Board (cards, flows, docs, ideas)</td><td>Cards lying flat on the ground beside HQ, with their links. Agents walk to a card to write it.</td></tr>
          <tr><td>Room: Look / Walk / Design, presence, speech bubbles, standup and call</td><td>HQ, the room at the centre of the world. The three modes are unchanged and work everywhere in the world.</td></tr>
          <tr><td>Room designer: presets, 16 furniture kinds, uploaded models, walls and floor, Download / Upload <code>.room.json</code>, Sell</td><td>The Room design tab of the left panel, the same sections in the same order. Pieces can stand anywhere in the world, not only in HQ. The file format is unchanged.</td></tr>
          <tr><td>Session diorama with Open</td><td>On the HQ table. Open shows the board, and Back returns to the world.</td></tr>
          <tr><td>App surface (Studio, the running app)</td><td>The App kiosk. Its screen updates when an agent changes the UI; clicking it opens the app in object mode (section 17).</td></tr>
          <tr><td>Insights</td><td>The Insights kiosk</td></tr>
          <tr><td>3D creations (game, world, scene, model3d)</td><td>Stand on plinths. A game is a portal with Play.</td></tr>
          <tr><td>Roster and Stations</td><td>The Chats and Agents tabs of the left panel</td></tr>
        </tbody>
      </table>

      <h3>7. The old Agent World, kept</h3>
      <table>
        <tbody>
          <tr><th>Existing</th><th>Now</th></tr>
          <tr><td><code>reduceWorld</code> over workforce events, scope per workforce and session</td><td>Unchanged. It is the workforce half of the world's model.</td></tr>
          <tr><td>Departments, leads, executives, run states</td><td>The Agents tab, and figures in the world</td></tr>
          <tr><td>Message bus</td><td>Envelopes flying between agents, and a list in the tab</td></tr>
          <tr><td>Approvals, grant review (Accept / Decline)</td><td>The shared ask card (section 5)</td></tr>
          <tr><td>Sources, with the sample-data flag</td><td>The Sources mast, and a list in the tab</td></tr>
          <tr><td>Budget (day or month cap, estimated spend)</td><td>A meter in the top bar and in the tab</td></tr>
          <tr><td>Kickoff, assign a task</td><td>The Agents tab, and the Selected tab of an agent</td></tr>
          <tr><td>Isometric DOM office</td><td>Retired: the world replaces it</td></tr>
        </tbody>
      </table>
      <p><code>@builderforce/agent-world</code> keeps its name. It holds the model: the fold for both coding agents and workforces, the layout, and the room designs. <code>packages/stage3d</code> renders it, using the Room's <code>AvatarFigure</code>, furniture meshes, walker and camera rig. The canvas Room and the world are the same scene.</p>

      <h3>8. How agents report</h3>
      <table>
        <tbody>
          <tr><th>Source</th><th>Adapter, shipped in the VSIX</th><th>Subagents</th></tr>
          <tr><td>BuilderForce chats and workforces</td><td>Native, in-process</td><td>Yes</td></tr>
          <tr><td>Claude Code</td><td>Hooks plugin, installed by Connect</td><td>Yes: SubagentStart and SubagentStop</td></tr>
          <tr><td>Cursor, Codex, Cline, Copilot agent mode</td><td>Bundled MCP server, registered by Connect</td><td>If the agent reports them</td></tr>
          <tr><td>VS Code extensions</td><td>BuilderForce extension API</td><td>Through <code>spawn()</code></td></tr>
        </tbody>
      </table>
      <p>Protocol v1 events: <code>agent.joined</code> (with <code>chat</code> and <code>parent</code>), <code>agent.tool</code>, <code>file.changed</code>, <code>agent.status</code>, <code>agent.said</code>, <code>agent.message</code>, <code>agent.waiting</code> (<code>reason</code>: approval · grant · question; a question carries <code>question</code>, <code>options</code> and <code>allowText</code>), <code>agent.approved</code> and <code>agent.answered</code> (<code>via</code>: world · chat · host), <code>agent.left</code>, <code>user.said</code> (typed in the VS Code chat), <code>budget.updated</code>, <code>commit</code> (<code>sha</code>, <code>title</code>, <code>agent</code>: marks a commit on the timeline). Paths and ranges only; the hub reads the change from the workspace. The hub binds to 127.0.0.1 with a per-session token.</p>

      <h3>9. Performance</h3>
      <p>Buildings, floors and avatars are instanced. Labels are DOM, culled by distance and level. Board cards are drawn to textures once per change. A floor's rooms are built only when you enter the building. Events are coalesced to 10 updates a second per agent.</p>

      <h3>10. Replay: live or any commit</h3>
      <p>The source picker at the left of the timeline chooses what the timeline plays: the <b>Live session</b>, or any recent commit on the branch (or a range, with "Compare two commits"). Commits come from the existing GitHub connection, so there is nothing new to connect. A commit replays through the <b>same fold</b> as the live session: its files become <code>agent.joined</code> for the author, then one <code>agent.tool</code>, <code>file.changed</code> and <code>line</code> burst per file, then <code>agent.status done</code>, and <code>apply()</code> folds that list into a fresh state. Scrubbing, speed and the lanes work unchanged. The live events keep accumulating behind it, and Live returns to the live head. A <code>commit</code> event (<code>sha</code>, <code>title</code>) marks each commit on the time axis, in the live session too: click one to replay it.</p>
      <div className="callout">Who made a commit is read from the hub's provenance: the commit trailers the VSIX adds, or the session that ran <code>git commit</code>. A commit with neither is shown as a person, a figure with a dotted plate. While a commit replays, only its author works; the other chats are not in that state at all.</div>

      <h3>11. The Visualizer inside Agent World</h3>
      <p>Agent World is the Visualizer's stage: the same kgv MarkSet and placements, plus a <b>world placement</b> that adds a layer level (the floors), an agents layer, asks and Canvas objects. The other Visualizer views (Graph, Sequence, Flow, ERD, Heat, Mind, System, List) stay as <b>cameras of the same world</b>, and agents keep their anchors in each of them: a lifeline in Sequence, an edge in Flow. Review becomes a reviewer workforce; its findings are paint on buildings; clean-ups are scaffolding plus a proposed-commit replay (section 10); fundamentals are asks (section 5). The full plan, phases P0 to P8, is in <code>docs/specs/agent-world.md</code>.</p>

      <h3>12. On the web: the Brain is the Lead, and the chat is the Canvas prompt</h3>
      <p className="lead">The web Canvas and Studio have no VS Code chat. There, the chat is the <b>Canvas prompt</b> at the bottom centre, below the world, and its Lead is the <b>Brain</b>: the same run engine as the extension, running in the browser tab. Everything else in this document holds: no chat inside the world, asks above the agent and in Needs you, the first answer wins.</p>
      <table>
        <tbody>
          <tr><th>Question</th><th>Today on the web</th><th>In Agent World</th></tr>
          <tr><td>Who coordinates?</td><td>The Brain, alone. The web has no <code>spawn_agent</code>, so it cannot hand work on.</td><td>The Brain runs Auto Flow, the same planner as the extension (moved into the shared Brain package). The web binds its own hand-off port.</td></tr>
          <tr><td>Who can it hand work to?</td><td>Nobody. The web Agents tab shows only Mode and the Brain's model.</td><td>The web roster: workforce agents that run in the tab, agents assigned to the project that run on Builderforce, and the agent named on a board card. Installed agents (Claude Code, Codex, Kimi) stay in the desktop app.</td></tr>
          <tr><td>Who reviews?</td><td>Nobody: no reviewer is bound on the web.</td><td>A reviewer agent on a different model from the writer reads the change before Make is called done. It walks the rooms it reads, like any reviewer workforce (section 11). Publish stays your click.</td></tr>
          <tr><td>Does the Brain know the stage?</td><td>Only as a hint for choosing a model. Not in its brief, no tool, cannot move it.</td><td>The stage and its readiness go into the Brain's brief. When a stage is ready the Brain asks to move on: a <b>question</b> ask (section 5) above the Brain, in Needs you and in the Brain panel.</td></tr>
          <tr><td>Can you see it work?</td><td>The Brain is invisible; the panel says "Still working" and "model chosen per task".</td><td>The Brain is the Lead of its chat, with its helpers tethered. Plates name the model that actually answered.</td></tr>
        </tbody>
      </table>
      <p>The account states hold on the web. <b>Paid</b> pins models, <b>Free</b> runs on the Builderforce Free pool, and <b>signed out</b> is the guest preview: workforce agents in the tab, on the visitor's own provider login, with no pool and no assigned agents.</p>

      <h3>13. The five stages are the Brain's plan</h3>
      <p>The methodology strip in the header (Idea, Make, Run, Measure, Reach) stays a sign, not a gate: any stage can be clicked, and clicking flies the camera to its places. It also marks the <b>current stage</b> and whether it is ready, and the Brain picks its helpers by stage.</p>
      <table>
        <tbody>
          <tr><th>Stage</th><th>The Brain</th><th>Hands to</th><th>Ready when</th></tr>
          <tr><td>Idea</td><td>Asks up to three questions, writes the brief</td><td>Copywriter</td><td>Brief written, cards on the board</td></tr>
          <tr><td>Make</td><td>Plans the build from the cards</td><td>Site builder; a reviewer reviews</td><td>Builds, preview loads, review passed</td></tr>
          <tr><td>Run</td><td>Opens the preview and walks the pages</td><td>Site builder fixes what breaks</td><td>Every page loads, forms send</td></tr>
          <tr><td>Measure</td><td>Adds analytics, reads the first numbers</td><td>Growth analyst</td><td>Events arrive at the Insights kiosk</td></tr>
          <tr><td>Reach</td><td>Drafts the launch</td><td>Copywriter, Growth workforce</td><td>Published; drafts ready to send</td></tr>
        </tbody>
      </table>

      <h3>14. "I want to create a website", in the world</h3>
      <ol>
        <li><b>Idea.</b> Typed once in the Canvas prompt. The Brain asks what the site is for and who visits it, walks to the board, and lays the page cards flat on the ground.</li>
        <li><b>Make.</b> A new building rises in the App district: one storey per layer, a room per file. The site builder walks room to room as files change, replacing the template's "Hello World" within the first minute; the reviewer follows. When the review passes, the Brain asks "Move to Run?".</li>
        <li><b>Run.</b> The Live app kiosk shows the preview. The Brain clicks through every page; a broken page lights its room until it is fixed. Publish is your click.</li>
        <li><b>Measure.</b> Optional. Page and order events appear at the Insights kiosk.</li>
        <li><b>Reach.</b> The launch post and email lie on the board as cards, each with a grant ask. Nothing is sent until you approve it.</li>
      </ol>

      <h3>15. One surface: every view's place</h3>
      <p className="lead">Every view and modality of the VS Code Visualizer, the extension and the web Canvas and Studio has exactly one place here: a <b>view</b> (a placement of the same marks), a <b>tab</b> of the one left panel, or a <b>place</b> in the world you fly to. Nothing is left as a second screen. The whole map, row by row and clickable, is <b>What's where</b> in the header (the <code>CONSOLIDATION_MAP</code> table).</p>
      <table>
        <tbody>
          <tr><th>Was</th><th>Its one place</th></tr>
          <tr><td>Map and 3D cameras, Tower</td><td>The one world. Flat to 3D is the zoom, not two cameras, and nothing is labelled "World": there is only one.</td></tr>
          <tr><td>System, Graph, Mind map, Heat, Style, Features, Flow, Sequence, ERD, List cameras</td><td>The <b>Views</b> menu. Each is a pure placement of the same marks; agents keep their anchors.</td></tr>
          <tr><td>Diagram picker (60+ UML, C4, BPMN, ERD, DFD, ArchiMate, arc42, OpenAPI, Wardley, DSM…)</td><td><b>Diagrams</b>, in the Views menu: a flat blueprint on the ground of the selected district. Code city and Sequence route to their views.</td></tr>
          <tr><td>Level rail, semantic drill</td><td>The elevator and the breadcrumb (District › Building › Floor › Room).</td></tr>
          <tr><td>11 questions, lenses, presets, building height</td><td>The question chip (three in sight, all under More), <b>Colour by</b> and <b>Height</b>.</td></tr>
          <tr><td>Search, Pinpoint</td><td>Header search; hits light their buildings.</td></tr>
          <tr><td>Reviews, Coverage, Patterns, API, Domains, Fix, Simulate, Agent runs, Changes drawers</td><td>Tabs of the left panel: Reviews (Site office), Tests (Test lab), Patterns, API (Gateway), Domains, Fix (Workshop), Simulate, Agents › History, Changes.</td></tr>
          <tr><td>Canvas board, ideas, Project page</td><td>The <b>Board</b>: cards lie on the ground. Pages, sites, forms, calendars and retros are flat objects too.</td></tr>
          <tr><td>Room (look, walk, design, designer)</td><td><b>HQ room</b>; the designer is the Room design tab (Sell, Download and Upload <code>.room.json</code>).</td></tr>
          <tr><td>App surface (preview, code, data, terminal, right tabs)</td><td><b>App kiosk</b>: the preview opens in object mode; code is the one Editor; Data tank; Terminal; the right tabs are tabs of the left panel while you are there.</td></tr>
          <tr><td>Operate, Insights and Sessions, Launch and every Publish panel</td><td><b>Operations yard</b> (Run), <b>Insights kiosk</b> with Health and Visitors (Measure), <b>Launch pad</b> with the one Publish flow (Reach).</td></tr>
          <tr><td>Game, world, scene, 3D model</td><td>3D creations standing on plinths.</td></tr>
        </tbody>
      </table>

      <h3>16. Scanning is construction</h3>
      <p className="lead">How a codebase becomes the world is drawn in the world. A review run is a list of events folded by the same <code>apply()</code>, so it replays and scrubs like everything else.</p>
      <table>
        <tbody>
          <tr><th>What runs</th><th>In the world</th></tr>
          <tr><td>Workspace scan</td><td>The <b>survey</b>: a pegged plot per building on flat ground, with its name, before any building exists.</td></tr>
          <tr><td>1 · Count</td><td>A surveyor's flag with the file count on every district.</td></tr>
          <tr><td>2 · Start the workers</td><td>The reviewer crew walks in through the city gate.</td></tr>
          <tr><td>3 · Read and save</td><td>Buildings rise storey by storey; scaffolding and a crane stand on the one being read.</td></tr>
          <tr><td>4 · Map the code</td><td>Roads draw between the buildings that call each other.</td></tr>
          <tr><td>5 · Judge</td><td>Inspectors paint the findings: a hotspot is a lit storey with a numbered pin.</td></tr>
          <tr><td>6 · Update the map and upload</td><td>A courier drives to the <b>Server depot</b>; the upload queue is crates on its dock, and a failed upload is a retry ask.</td></tr>
          <tr><td>Progress and Stop</td><td>The <b>site sign</b> at the city gate: step, files done / total, rate, ETA, Stop, and the street level of detail (L0 outlines, L1 rooms, L2 roads, L3 analysis). Idle, it folds to one line with its one action. The same status, with its steps, is the Site status section of the Reviews tab. The header carries no chip for it.</td></tr>
          <tr><td>Confirm step</td><td>A <b>plan card</b> on the sign and in Needs you: Files, Unchanged, Left out, What changed or Everything again, an estimate, Start / Change.</td></tr>
          <tr><td>Keep current</td><td>A small <b>maintenance crew</b> visits the out-of-date buildings; a marker on the timeline.</td></tr>
          <tr><td>Changed since review</td><td><b>Dashed outlines</b> on the buildings, and the ask "Update review · N files".</td></tr>
          <tr><td>Truncated map</td><td>Far districts as outlines with "+N not loaded" and Show all.</td></tr>
          <tr><td>Data and directory sources</td><td>The <b>Sources kiosk</b> beside the site office.</td></tr>
        </tbody>
      </table>
      <p>Load and error states are states of the site, each with its one action (the <code>SITE_STATES</code> table; More › Site state switches them in this mockup, as does <code>__aw.setSiteState(status)</code>):</p>
      <table>
        <tbody>
          <tr><th>Status</th><th>The site shows</th><th>Action</th></tr>
          <tr><td>loading</td><td>Fog lifting as the plots draw in; the phase on the site sign</td><td>Copy diagnostics after 10 s</td></tr>
          <tr><td>idle (run-gated host)</td><td>A barrier gate across the city entrance; plots only</td><td>Run</td></tr>
          <tr><td>empty</td><td>An empty lot with the welcome card standing on it</td><td>Review a folder</td></tr>
          <tr><td>not-here</td><td>A ghost blueprint of the server's copy</td><td>Use the server's copy / Review here</td></tr>
          <tr><td>error, load-failed</td><td>A closed road sign at the gate</td><td>Retry</td></tr>
          <tr><td>stale</td><td>The city in blueprint tint; "Updating…" on the sign</td><td>none</td></tr>
          <tr><td>refreshFailed</td><td>The blueprint tint stays; "Couldn't update"</td><td>Retry</td></tr>
          <tr><td>layout pending, view crashed</td><td>Cranes swinging over half-built districts / a cordoned-off view</td><td>Back to the city</td></tr>
        </tbody>
      </table>

      <h3>17. The shell</h3>
      <ul>
        <li><b>Header:</b> the project and site menu, the stage strip (each stage flies to its place: Board, the App kiosk, the Operations yard, the Insights kiosk, the Launch pad), Views, search, More. The header carries <b>no status chips</b>: no Review or "Site: Loading…" chip, no run control and no Publish. Scan and review status is on the site sign and in the Reviews tab (Site status).</li>
        <li><b>World HUD:</b> the breadcrumb (hidden at the top level), the question chip, Colour by, Height, the Look / Walk / Design switch, "N need you", "+N not in this view", and the navigation controls at the right edge.</li>
        <li><b>One left panel that slides over the world.</b> The chevron and <code>[</code> toggle it and it remembers its tab. Tabs: Needs you, Chats (eye, focus), Agents, Selected, Editor, Reviews, Changes, Places; then the tabs of the place you are at (code city: Tests, Patterns, API, Domains, Fix, Simulate; HQ: Room design; App kiosk: Preview, Files, Voice and media, Versions, Agent, Train, State). Opening a place or clicking an object switches the tab. There is no right-hand inspector.</li>
        <li><b>Object mode.</b> Clicking a website, app, game, document or creation never replaces the world. It opens in the same left panel, <b>wide and resizable</b>, over the still-visible world, and its kiosk, lot or plinth stays lit behind it. That object's controls live in the panel's own header and nowhere else: <b>the ONE Play / Stop</b> (state by icon and label), Publish, the address bar (Live · address · updated), the device switch, Select to edit, and Problems / Terminal at its foot. Next to the address bar, <b>Open in new tab</b> opens the live address in a browser tab. <b>Full screen</b> covers everything with the object under one slim bar (address, new tab, device, Stop, Publish); its X returns to the panel. There is no "Back to the world": the world is still there beside the panel. The panel closes with the <b>X</b> at the right of its header, at every width; on a phone that X returns to the world. A running app keeps a small Running badge on its kiosk.</li>
        <li><b>One Editor.</b> Opening a file from the world, a site, a list or an agent's trail opens the same Editor tab (file tree and code); the file's building lights up behind it.</li>
        <li><b>Each website is its own site.</b> On the web, a website appears straight from the Editor's files: a lot whose buildings are its folders and whose storeys are its files, with its own sign. Two websites are two lots. Agents stand at the site whose files they edit. A site stays collapsed ("Not running · Expand to run") until you choose Expand or Expand and run, which opens it in object mode; the other site stays collapsed.</li>
        <li><b>Every menu item</b> is an icon with its text.</li>
        <li><b>Bottom:</b> the timeline (Live, a commit, a range, compare), and on the web the prompt at the bottom centre. Over agents: ask cards; compact pills outside the city view.</li>
      </ul>

      <h3>18. Every object shows how to use it</h3>
      <p className="lead">Nothing in the world is interactive without a visible handle. One grammar applies to every object, from one table of actions (<code>ACTIONS</code>) and one table of object types (<code>AFFORD</code>).</p>
      <table>
        <tbody>
          <tr><th>Layer</th><th>What you see</th><th>Rule</th></tr>
          <tr><td>Hover</td><td>A rim outline in <code>--stage-focus</code>, a pointer cursor, and a tooltip with the name and the primary verb (Open, Enter, Chat)</td><td>Every pickable object; never decoration</td></tr>
          <tr><td>Handle</td><td>A badge button above the object: its type icon, and its verb when there is room</td><td>A dot when far, an icon at mid zoom, icon and verb when close; near the camera target it opens into the action bar. It moves up, shrinks or hides before it covers a label, a plate or another badge</td></tr>
          <tr><td>Select</td><td>A ground ring and an action bar of icon and text chips, anchored to the object</td><td>Building: Enter, Code, Who changed, Review. Site and app: Run / Stop, Open, Code, Publish. Agent: Chat, Follow, Pause. Kiosk and board card: Open. HQ door: Enter. An ask keeps its card (Approve / Deny / Answer); inside a building the elevator lists the floors</td></tr>
          <tr><td>Edit (Design mode only)</td><td>A drag grip on every piece and board card; a move / rotate gizmo and Turn left, Turn right, Remove on the picked piece</td><td>Hidden outside Design mode</td></tr>
          <tr><td>Navigation</td><td>Compass, zoom out, zoom in, reset view, Flat / 3D and ? at the right edge</td><td>They replace the hint line. ? opens the three-step coach, which also shows once per person</td></tr>
          <tr><td>Touch</td><td>Tap selects; a long press opens the action bar; two fingers move</td><td>Targets are 32 px, 44 px on touch and at phone width</td></tr>
          <tr><td>Keyboard</td><td>Every handle is a real button</td><td>Tab moves between them, Enter runs the primary verb, Esc lets go. The List view stays the full non-visual equivalent</td></tr>
        </tbody>
      </table>

      <h3>19. One design system</h3>
      <p className="lead">This file speaks the class contract and the token names of <code>@builderforce/design-system</code>, so what is designed is what ships.</p>
      <ul>
        <li><b>Tokens:</b> the canonical <code>--bf-*</code> names (<code>-text-muted</code>, <code>-success</code>, <code>-warning</code>, <code>-danger</code>, <code>-surface-2</code>, <code>-on-accent</code>) and <code>--stage-*</code> for the 3D world (focus, bg, text, muted, border, accent, grid, envelope, and the ground, road and room tones). Dark and light.</li>
        <li><b>Controls</b> are <code>--bf-ctl-size</code> high: 32 px, 44 px on coarse pointers and at phone width.</li>
        <li><b>Type</b> is 11, 12, 13 or 14 px in the interface, never smaller.</li>
        <li><b>One focus ring:</b> a 2 px outline in <code>--bf-accent</code> with a 2 px offset. Selected is <code>aria-pressed</code>, <code>aria-selected</code> or <code>aria-current</code>, never a class.</li>
        <li><b>One component per role:</b> <code>.ds-btn</code> buttons; <code>.ds-chip</code> chips, pills, tags and counts; <code>.ds-plate</code> agent plates, handles and captions; <code>.ds-card</code> ask cards, signs and cards; <code>.ds-tab</code> in a <code>.ds-tabs</code> group; <code>.ds-tip</code> tooltips; <code>.ds-toolbar</code> the action bar and the navigation controls.</li>
        <li><b>One icon table</b> (<code>IC</code>): panel tabs, menu items, object types, actions, navigation, devices, questions and stages.</li>
      </ul>
    </div>
  );
}
