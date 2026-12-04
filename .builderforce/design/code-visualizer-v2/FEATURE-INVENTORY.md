# Code Visualizer — feature inventory

Taken 2026-11-25 from three sources: the shipped package (`Builderforce.ai/packages/knowledge-graph-view`), its open spec items (`docs/specs/make.md` PRD 38/43, Floorplan FP1–FP10), and the three earlier mockups (Knowledge Visualizer Redesign, Knowledge Scan Flow, Code Visualizer Redesign).

**Status:** `built` = in the package today · `mockup` = drawn before, not built · `spec` = written down, not built · `new` = introduced by this design.

**Where it lives** names the board of the v2 design: **Explore** (1, the main screen), **Narrow** (2), **Views** (3), **Panels** (4), **Review** (5).

## The idea this design is built on

One location, two panes. The location is a place in the system: system › component › class › method › line. The **code pane (left)** and the **picture (right)** always show that same place. Moving in either pane moves both. Everything below hangs off that.

## 1. Navigation

| Feature | Status | Where it lives |
|---|---|---|
| Location spine (system › component › class › method › line), every crumb clickable | built (Spine, DepthTrail) | Explore: header, spans both panes |
| Semantic zoom System → Classes → Methods → Code | built | Explore: depth trail, + / − zoom, Step inside |
| Go inside / Out, double-click or Enter to enter, Esc to go out | built | Explore: Step inside, ↑ Out to, zoom buttons |
| Unfold / Fold satellites | built | Explore: selection card (same slot as Step inside) |
| Code pane: source, outline, tabs, enclosing-symbol header | built (CodeDock, opened on demand) | Explore: **permanent left pane** (change) |
| Code drives the picture: click a line, class or method → picture goes there | built in part (Follow editor) | Explore: every code line and outline row (change: always on) |
| Picture drives the code: pick a shape → its file and lines light up | built in part (Show code button) | Explore: every shape (change: always on) |
| Shape marks in the code gutter (line ↔ shape) | new | Explore: code pane gutter |
| Outline tree of the system at the current level | new (extends CodeDock Outline to all levels) | Explore: top of the code pane |
| Folder listing as the "code" of a system or component | new | Explore: code pane at system and component level |
| Follow editor / Pinned, status strip "following file · Ln N" | built | Explore: code pane header |
| Open in editor, Open at line | built | Explore: code pane header |
| Ask the code (question as a sentence + answer note) and host search | built | Explore: header |
| Screenshot pinpoint (paste an image, match to code) | built | Explore: Ask field menu |
| "Showing N of M · Show all" scale line | built | Explore: under the picture |
| Start from a screen of the app (route picker) | spec (FP2) | Explore: journeys start at front doors |
| Start-here tour | spec (FP7) | Explore: Journey strip, first run |
| Right-click menu (Open, Ask, Fix, Show callers, Rename) | spec (FP10) | Explore: selection card actions |
| Plain-language names with a developer toggle | spec (FP6) | Explore: "In plain words" under the code |

## 2. Views (cameras)

All views read the same shapes; switching a view moves them, it never swaps the picture. The code pane stays put in every view.

| View | Status | Where it lives |
|---|---|---|
| Map (transit lines per entry point, layer bands, termini, HTTP walls), 2D / towers toggle | built | Explore + Views |
| System (tier rows, deployable units, stores and externals) | built | Explore + Views |
| Graph (importance layout, bundles, 2,000-node cap; edge types imports / calls / co-changed / links) | built | Explore + Views |
| Mind map (radial folder tree) | built | Explore + Views |
| 3D / Tower (stacked planes, extruded towers, orbit) | built | Explore + Views |
| Heat (grid per tier; colour by, size by, files / functions) | built | Explore + Views |
| Style (verdict on six architecture styles, 14 checks) | built | Views |
| Features (capabilities, endpoints, entry points, patterns, most depended on) | built | Views |
| Sequence (lifelines, messages in call-site order, bands Systems / Classes / Methods) | built | Explore: a view at every level, drawn in 3D (shapes in a row, each call a raised bridge); stepping inside a shape zooms the sequence to the next level |
| Flow (call arcs, every turn a method can take) | built at method level | Explore: a view at every level, drawn in 3D (a raised walkway the shapes stand on); stepping inside a shape or picking a turn zooms the flow in |
| Call tree, Data flow diagrams | mockup | Views (Sequence variants) |
| List (accessible table, no-WebGL fallback) | built | Explore + Views |
| 4+1 coverage table | built (data only) | not a view; noted on Views |

## 3. Shapes and visual channels

| Feature | Status | Where it lives |
|---|---|---|
| 14 shapes: class (square), function (small circle), source (window), test (diamond), doc (page), config (triangle up), style (triangle down), data (drum), section (banner), entity (pentagon), claim (star), external (dashed cross), unit (capsule), system (hexagon) | built (`shapes.ts`) | Explore: legend + "all shapes"; code gutter |
| Interface drawn as a dashed class square | new (today an interface is a plain class square) | Explore — **needs a decision** |
| Line (a turn inside a method) as its own mark | new | Explore at method level |
| Channels: colour, size·height, ring·fill·bar, line width, pulse, outline, issue pins | built | Explore: Overlays; Panels |
| Metrics: anti-patterns, complexity, coverage gap, usage, churn, hidden coupling, changed, owner | built | Explore: Overlays |
| Presets: Risk, Quality, Activity, Ownership, Custom | built | Explore: Overlays button |
| "Not set up" for a metric with no data (never zero) | built | Panels |
| Line styles: untested dashed, cycle, describes, wall; association styles calls / composes / uses / extends / implements | built | Explore: legend |
| Numbered issue pins, faded marks outside the answer | built | Explore: picture + Act |
| Provenance badges: deterministic / heuristic / runtime | built | Explore: Act cards; Panels |

## 4. Questions and lenses

| Feature | Status | Where it lives |
|---|---|---|
| Where does it go? · What is wrong? · What has no test? · What patterns are here? · What changed? | built | Explore: question chips |
| More: Who else calls these? · What is copied? · What is never called? · What do the docs claim? · How is it layered? · What do we know about it? | built | Explore: More questions |
| Lenses without a question twin: Security, Live, Compare, Structure | built | Explore: More questions |
| Pattern family filter chip | built | Explore: question chips |
| Commit scrubber, Before / After, Compare panel | built | Explore: header time control; Panels |
| Hidden coupling, "usually changes with these" | built | Explore: selection card details |
| Show in Tower with its own legend | built | Panels: Patterns |
| Answers as a numbered walkthrough on the picture | spec (FP3) | Explore: Journey strip |

## 5. Journeys, walkthrough and simulate

| Feature | Status | Where it lives |
|---|---|---|
| Path strip: stops, Step, Run to end, Reset, Copy as Mermaid | built | Explore: Journey strip (each step moves code and picture together) |
| Walkthrough in plain words (doors, hallways, rooms) | built | Explore: "In plain words" + Journey strip |
| Call sites: numbered arcs, step card (call n of N, line, awaited, Into, Open callee) | built | Explore at method level |
| Trace "how does this reach that" | built | Explore: selection card |
| Simulate with values (carried hop by hop; stubs; Save as test; "simulated, not executed") | built | Panels: Simulate (the code pane is the stepper) |
| Recorded runtime values | spec (wired, nothing produces them) | Panels: Simulate, marked "not set up" |
| Plain-language simulate form for non-developers | mockup | Panels: Simulate, plain-words mode |

## 6. Panels and reports

| Feature | Status | Where it lives |
|---|---|---|
| Coverage: KPIs, complexity-vs-coverage scatter, riskiest gaps, test shape, apply v8 config | built | Panels |
| Patterns: family × layer matrix, detectors, grouped anti-pattern cards (Why / Good looks like / After), preview, multiselect apply | built | Panels |
| God-module measures against limits | built | Panels |
| API: endpoints in contract / undocumented, parameters, tested, callers, Try it, curl / OpenAPI / Postman, contract tests | built | Panels |
| API request builder (environments, headers, schema mismatch check) | mockup | Panels |
| Domains: organise loose files, apply / undo | built | Panels |
| Agent runs: turn strip, findings, files touched, Fix, Review, Show on graph | built | Panels |
| Insights: metric tiles and charts | built | Explore: Act › Details |
| Node inspector: kind, pack, partition, origin, facts, claims, Add / Delete fact | built | Explore: selection card details |

## 7. Acting on what you see

| Feature | Status | Where it lives |
|---|---|---|
| Act rail: "At {place} · N issues", up to 3 cards, done-when | built | Explore: right rail |
| Fix queue | built | Explore: Act; Panels: Resolve |
| Fix flow: deterministic codemod or prompt → preview → apply to `fix/…` branch → checks → resolved / undo, before / after | built | Panels: Resolve |
| Fix with agent (templated request into the one composer), batch | built | Explore: Prompt; Panels |
| Prompt tests, Keep this run as a test, Diagnose with the agent | built | Explore + Panels |
| Tickets | none (everything goes through the composer) | — |
| Export: Mermaid, OpenAPI, Postman, curl, diagnostics, knowledge packs | built | Explore + Panels + Review |
| HTML / image export | spec (FP8) | not drawn |
| Editing code in the visualizer | spec (deferred) | not drawn; code pane is read-only |

## 8. Review and sync

| Feature | Status | Where it lives |
|---|---|---|
| Status chip + one action button (Not reviewed, Counting, Ready, Reviewing, Stopping, Stopped, Upload failed, In sync / out of date) | built | Explore: header; Review |
| Reviews panel tabs: Review, Runs, Server, Diagnostics | built | Review |
| Scope (What changed / Everything again), plan with estimate, Start, Stop, Force stop, Resume | built | Review |
| Run phases, pace, where the time goes, failures by reason, slowest files, run detail | built | Review |
| Server parity, not stored, upload queue, retry, data sources, skipped files | built | Review |
| Copy diagnostics, Refresh | built | Review |
| Empty, loading, slow-load, failed, "use the server's copy" states | built | Review |

## 9. Hosts and layouts

| Feature | Status | Where it lives |
|---|---|---|
| VS Code webview (full ports: code, runs, fixes) | built | Explore |
| Web canvas, code-audit result, Chrome side panel (no code band on the web: no `readSource`) | built | Narrow; on the web the code pane shows the outline only |
| Narrow side panel (420 px) | mockup | Narrow: Code and Picture as two tabs of one location |
| Light and dark themes | built | every board (Explore has a theme switch) |
| Keyboard: focus proxies, arrows, Enter in, Esc out; reduced motion | built | Explore |
| Fullscreen | none | not drawn |

## Open decisions

1. **Interface shape.** Today an interface is a class square. This design draws it as a dashed square. Keep the 14 shapes as they are, or add the variant?
2. **Depth names.** The package says System › Module › Class › Method. This design says System › Component › Class › Method › Line.
3. **Code pane on the web.** The browser host cannot read source. The design falls back to the outline; a `readSource` port for the web would close the gap.
4. **Simulate.** Two earlier designs disagree (developer stepper vs plain-words form). This design uses the code pane as the stepper and offers a plain-words mode.
