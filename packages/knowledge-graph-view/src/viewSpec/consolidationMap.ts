/** Every old view, drawer and surface, and its one place now (the mockup CONSOLIDATION_MAP, spec 4.5 A to F and 4.6). Static data; the What's where view searches it client-side. */
export interface ConsolidationRow {
  section: string;
  was: string;
  name: string;
  now: string;
  /** The mockup's goTo target ("place:GATE", "ptab:patterns", "view:flow", "panel:connect" and so on), or null. */
  go: string | null;
  note: string;
}

export interface ConsolidationSection {
  id: string;
  was: string;
  rows: readonly (readonly [name: string, now: string, go?: string | null, note?: string])[];
}

export const CONSOLIDATION_MAP: readonly ConsolidationSection[] = [
  { id: 'A', was: 'Visualizer', rows: [
    ['Map and 3D cameras, Tower / CodeCity', 'The one world: districts, skyscrapers, floors, rooms. Flat to 3D is the zoom, not two cameras', 'zoom:fit'],
    ['System camera', 'Views menu, System: the tiers and who calls whom', 'view:system'],
    ['Graph camera', 'Views menu, Graph: components in a circle, import edges', 'view:graph'],
    ['Mind map camera', 'Views menu, Mind map: folders to files', 'view:mind'],
    ['Heat camera', 'Views menu, Heat: height and colour by change count', 'view:heat'],
    ['Style camera', 'Views menu, Style: files grouped by kind', 'view:style'],
    ['Features camera', 'Views menu, Features: files grouped by what the user gets', 'view:features'],
    ['Flow camera', 'Views menu, Flow: a raised walkway through a request', 'view:flow'],
    ['Sequence camera', 'Views menu, Sequence: lifelines and messages', 'view:sequence'],
    ['ERD camera', 'Views menu, Data: entity slabs with relations', 'view:data'],
    ['List camera (the no-WebGL fallback)', 'Views menu, List; also the automatic fallback', 'view:list'],
    ['Diagram picker: 60+ UML, C4, BPMN, ERD, DFD… diagrams, agent-run diagrams, import', 'Diagrams in the Views menu: a flat blueprint on the ground of the selected district', 'diagram:class'],
    ['Level rail (System / Component / Class / Method / Line), semantic drill', 'The elevator (floors) and the breadcrumb: District › Building › Floor › Room › code', 'place:CODE'],
    ['Code hierarchy pane (architecture / filesystem / picture)', 'The code city itself: districts and buildings, as architecture or as folders', 'view:world'],
    ['PathStrip journey, walkthrough in plain words', 'The journey drawn as a route on the ground; a walker steps it (Simulate)', 'ptab:simulate'],
    ['Search', 'Header search: hits light their buildings', 'search:focus'],
    ['Pinpoint (screenshot to code)', 'The camera button inside the header search', 'search:focus'],
    ['Code pane, follow editor, dossier (who, what, where, when, why, how)', 'The ONE Editor tab: file tree and code; the file\'s building lights up', 'ptab:editor'],
  ] },
  { id: 'B', was: 'Visualizer', rows: [
    ['11 questions (where, wrong, untested, patterns, changed, callers, copied, unused, claims, layers, knowledge)', 'Question chip in the world HUD: three in sight, all of them under More. The answer is paint; the count shows in the menu', 'pop:q'],
    ['10 lenses, 9 overlay metrics, presets (risk, quality, activity, ownership)', 'Colour by chip: Changes, Tests, Risk, Agent', 'colour:risk'],
    ['Building height (lines / parts / changes)', 'Height chip, next to Colour by', 'height:lines'],
    ['Compare (baseline, snapshot, restructure, commit), TimeSlider', 'The timeline: Live, a commit, a range, or Compare two commits', 'source:open'],
    ['Restructure, before and after', 'Scaffolding on the building, and a proposed commit replayed on the timeline', 'question:cleanup'],
    ['Findings pins, tower highlight', 'Numbered pins on rooms; a hotspot is a lit storey', 'question:cleanup'],
    ['Question: what am I missing?', 'Dashed ghost buildings with an Add? ask', 'question:missing'],
  ] },
  { id: 'C', was: 'Visualizer', rows: [
    ['Reviews drawer (Review / Runs / Server / Diagnostics, schedule, past reviews)', 'Reviews tab · place: the Site office at the city gate', 'place:OFFICE'],
    ['Coverage drawer', 'Tests tab · place: the Test lab; untested rooms show bare walls', 'place:TESTLAB'],
    ['Patterns / anti-patterns drawer', 'Patterns tab · painted storeys; See it restructured is scaffolding', 'ptab:patterns'],
    ['API drawer (endpoints, try it, OpenAPI)', 'API tab · place: the Gateway, one gate per endpoint', 'place:GATEWAY'],
    ['Domains drawer (organize folders)', 'Domains tab · re-zoning: drag a building to a district', 'ptab:domains'],
    ['Fix queue (fix flow, checks, before / after)', 'Fix tab · place: the Workshop; its crew works at the building', 'place:WORKSHOP'],
    ['Simulate (step a path)', 'Simulate tab · a walker steps the route room by room', 'ptab:simulate'],
    ['Agent runs (history, findings)', 'Agents tab, History: replays that run on the timeline', 'ptab:agents'],
    ['Changes (uncommitted files, hunks)', 'Changes tab · dashed outlines on changed buildings; the diff opens in the Editor', 'ptab:changes'],
    ['Node sheet, Trace, Insights panel, answer-as-of', 'Selected tab: what you clicked. The object stays lit', 'ptab:selected'],
    ['Right-hand inspector (Agent / Code / Object / Events)', 'Selected tab (Agent, Object, Events) and the Editor tab. There is no right-hand panel', 'ptab:selected'],
  ] },
  { id: 'D', was: 'VS Code', rows: [
    ['Visualization panel: Knowledge / Canvas / Changes switch', 'The Agent World panel itself: Knowledge is the world, Canvas is its objects in it, Changes is the Changes tab', 'view:world'],
    ['Code audit results panel (also titled "Visualization")', 'The same panel opened on a question (security, duplication, compare)', 'question:cleanup', 'Panel deleted'],
    ['/launch page\'s Agent World (DOM office, approve / assign / kickoff)', 'Opens this panel; the Agents tab has kickoff and assign', 'ptab:agents', 'DOM office deleted'],
    ['Project 360 panel (health wheel, gaps, who is working)', 'Insights kiosk, Health; "who is working" is the agents in the world', 'insights:health'],
    ['Board panel, Project page (backlog, PRDs, roadmap, retros, poker)', 'The Board place: cards lie on the ground; documents are flat objects', 'place:card:prd'],
    ['Chat SubagentStrip, run-delta cards, interrupted runs', 'Stay in the chat. The same runs are agents in the world and replays on the timeline', 'ptab:chats'],
    ['Approval modals, run confirm card, Inbox "Needs you" tree, phone approvals', 'The ask card over the agent, and the Needs you tab: one approval record', 'ptab:needs'],
    ['Native trees (Work sessions, Changes, Local work)', 'Remain VS Code entry points; each opens the world on the same record', 'ptab:changes'],
    ['Scan, review, index, schedule, packs, traces', 'Construction, with the site sign at the city gate as the one status', 'place:GATE'],
  ] },
  { id: 'E', was: 'Web', rows: [
    ['chat surface, composer', 'The prompt at the bottom centre of the web canvas; its Lead is the Brain in the world', 'host:web'],
    ['graph (React Flow board), ideas', 'The Board place: cards and ideas lie on the ground', 'place:card:idea'],
    ['knowledge surface', 'The world itself, and the Knowledge place', 'place:KNOWLEDGE'],
    ['room (look / walk / design, stations, roster, media, diorama)', 'HQ room: Look, Walk and Design modes', 'place:HQ'],
    ['Room designer rail (presets, furniture, models, Sell, Download / Upload .room.json)', 'Room design tab of the left panel', 'ptab:room'],
    ['app: preview, devices, runtime', 'App kiosk: opens in the wide object overlay with its own Play / Stop, Publish, address bar and device switch', 'open:APP'],
    ['app: code', 'The ONE Editor tab (the same editor everywhere)', 'ptab:editor'],
    ['app: data', 'The Data tank, and the Data view', 'place:DATA'],
    ['app: terminal, output, problems, console', 'The Terminal kiosk; Problems and Terminal at the foot of an open object', 'place:TERMINAL'],
    ['app: right tabs (voice, files, media, versions, agent, train, state)', 'Tabs of the left panel while you are at the App kiosk', 'ptab:app-files'],
    ['operate (deployments, releases, people reached)', 'Operations yard (Run)', 'place:OPS'],
    ['insights, room MetricsBoard / WidgetStand', 'Insights kiosk (Measure)', 'place:INSIGHTS'],
    ['sessions (visitors, replays)', 'Insights kiosk, Visitors screen', 'insights:visitors'],
    ['launch (prove, publish, sell, tell), Publish / Releases / Game / Talktrack panels, Sell in Marketplace', 'Launch pad (Reach): one Publish flow', 'place:LAUNCH'],
    ['A website the user makes', 'Its own site: a lot whose buildings are its folders and files, with its own sign. Collapsed until you choose Expand / Run', 'place:web:shop'],
    ['A second website in the same project', 'A separate lot with its own sign; agents stand at the site they edit', 'place:web:docs'],
    ['Object surfaces: page, site, form, calendar, facilitate (flat)', 'Flat objects on the ground; opening one shows its editor in the wide overlay', 'place:flat:page'],
    ['Object surfaces: play, world, scene3d, model3d (3D)', '3D creations standing on plinths', 'place:SCENE'],
    ['Phases Idea / Make / Run / Measure / Reach, view bar', 'The stage strip in the header; each stage flies to its place', 'stage:run'],
    ['Dock panels (files, outline, environments, miro, social, ads), history, present mode', 'Docks in the world, each its own landmark opening its panel; history is the timeline; present is a camera tour', 'place:FILES'],
    ['/studio home, Studio lens, legacy StudioProject IDE', 'The project menu opens a world; Studio lens opens at the App kiosk', 'pop:proj', 'Legacy IDE deleted'],
    ['Preview "Agents" toggle, room agentStation, workforce section, roster chips', 'The agents in the world and the Agents tab: one drawing of agents, not five', 'ptab:agents'],
    ['Project run deltas, /projects/[id]/360', 'Replay on the timeline; Insights kiosk, Health', 'insights:health'],
    ['Global header Run / Stop / Restart and Publish', 'The ONE Play / Stop and Publish in the header of the object that is open. The global header has neither', 'open:APP'],
  ] },
  { id: 'S', was: 'Scanning', rows: [
    ['Choosing a root (scopes)', 'Each reviewed folder is a site; the project menu lists the sites', 'pop:proj'],
    ['Workspace scan (context.yaml, project map)', 'The survey: district plots pegged out on flat ground with their names', 'site:idle'],
    ['Review run: Count, Start the workers, Read and save, Map the code, Judge, Update the map and upload', 'Construction: flags, a crew through the gate, buildings rising under a crane, roads, painted findings, a courier', 'review:everything'],
    ['Review status / progress', 'The site sign at the city gate: step, files done / total, rate, ETA, Stop. The same status is in the Reviews tab (Site status); the header has no chip', 'place:GATE'],
    ['Confirm step (Files / Unchanged / Left out, What changed vs Everything again, estimate)', 'A plan card on the site sign and in Needs you: Start / Change', 'plan:'],
    ['First review welcome card', 'An empty lot with the welcome card standing on it', 'site:empty'],
    ['Keep current (after commit / nightly / ask), unattended runs', 'A small maintenance crew visits the out-of-date buildings; a marker on the timeline', 'keep:now'],
    ['Background indexer L0 to L3, live patches', 'Street level of detail on the site sign: L0 outlines, L1 rooms, L2 roads, L3 analysis', 'ptab:reviews'],
    ['Changed since review', 'Dashed outlines on the buildings, and an "Update review · N files" ask', 'ptab:needs'],
    ['Server sync, upload queue, not stored', 'The Server depot: crates on its dock, a retry ask on failure', 'place:DEPOT'],
    ['Truncated graph', 'Far districts as outlines with "+N not loaded" and Show all', 'zoom:flat'],
    ['Data sources (traces, coverage, OpenAPI, CODEOWNERS), directory sources (folder, upload, Cloud Drive, linked repo)', 'The Sources kiosk at the site office', 'place:SOURCES'],
    ['Loading / idle / empty / not here / error / stale / refresh failed / layout pending', 'States of the site, each with its one action on the sign', 'site:not-here'],
  ] },
  { id: 'O', was: 'Old Agent World', rows: [
    ['Workforce office, departments', 'Agents tab, and figures in the HQ room', 'ptab:agents'],
    ['Approvals and grants', 'The shared ask card (Needs you)', 'ptab:needs'],
    ['Budget meter, kickoff', 'Header meter and the Agents tab', 'ptab:agents'],
    ['Assign a task', 'Selected tab of an agent: Give it a task', 'tab:agent'],
    ['Messages / envelopes', 'Envelopes flying between agents, and the Agents tab list', 'ptab:agents'],
    ['Isometric DOM office', 'The 3D world replaces it', 'zoom:3d', 'Retired'],
  ] },
  { id: 'F', was: 'Duplicates', rows: [
    ['Five hosts\' Visualizer chrome', 'One shell; hosts keep only their source ports', 'pop:more', 'Removed'],
    ['Four diffs', 'One diff, in the one Editor', 'ptab:editor', 'Removed'],
    ['Five drawings of agents, six Publish flows, two builder chromes, three 3D stages', 'One of each', 'ptab:agents', 'Removed'],
    ['A chat surface inside the world', 'Chat stays in the BuilderForce chat (VS Code) or the prompt (web)', 'ptab:chats', 'Retired'],
    ['A right-hand inspector and a separate rail', 'ONE left panel that slides over the world', 'ptab:selected', 'Removed'],
  ] },
];

export const CONSOLIDATION_ROWS: readonly ConsolidationRow[] = CONSOLIDATION_MAP.flatMap(
  s => s.rows.map(([name, now, go, note]) => ({
    section: s.id,
    was: s.was,
    name,
    now,
    go: go ?? null,
    note: note ?? '',
  })),
);
