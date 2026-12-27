# Code dossier: Who, What, Where, When, Why and How, answered deterministically on every host

Implementation is in progress. The deterministic model, tools and facet extractors are in `packages/agent-tools/src/knowledge/dossier/`. Cross-host acceptance is tracked by `AE-G079` in [Roadmap gaps](../../ROADMAP.md#consolidated-gap-register). Extends
[visualizer-three-questions.md](./visualizer-three-questions.md) §7 (ViewSpec and the agent tools), which stays the owner of
composed diagrams (§7.5) and the three-question shell.

Paths are relative to `Builderforce.ai/`. `AT` = `packages/agent-tools/src`, `KGV` = `packages/knowledge-graph-view/src`,
`MEM` = `builderforce-memory/packages/memory/src/knowledge` (consumed from npm; nothing in this spec changes it).

## Why

People who do not read code still need to know, for any part of an application: **who** builds and owns it, **what** it
is, **where** it sits and runs, **when** it runs and changed, **why** it exists, and **how** it works. These are the six
interrogatives of the Zachman Framework (What = data, How = function, Where = network, Who = people, When = time,
Why = motivation). Every answer is produced by a deterministic algorithm and cites the evidence it came from. An LLM never
derives an answer; it reads the dossier through a tool (and MCP) and interprets it.

## User decisions (2026-12-04)

1. Entry points: a deterministic `/explain <path|symbol>` composer command that never reaches a model, plus a model tool.
2. Hosts: the VS Code extension AND the web (builderforce.ai canvas `knowledge` surface).
3. Extraction is deterministic; the LLM gets MCP/tool access to the result and only interprets it.
4. The visualizer's knowledge is a collection of algorithms that run on any host. The visualizer exists on the web canvas
   as a surface (it does: `frontend/src/components/creation-canvas/CanvasKnowledgeSurface.tsx` mounts the same
   `KnowledgeGraphView`), and opening it from the VSIX and from the web canvas is the same action on the same knowledge.

## Rules

- **One owner.** The contract, every algorithm and the extractor registry live in `AT/knowledge/dossier/` (pure, Worker-
  and browser-safe; agent-tools already owns the code vocabulary: `codeNodes.ts` badges, `codeOwners.ts`, `historyPort.ts`).
  Hosts only supply ports (graph, history, file text). No host gets its own copy of an algorithm.
- **No answer without evidence.** `DossierAnswer.evidence` has at least one entry. A missing input is a `gap` with a reason,
  never a silent omission and never a guess.
- **Registry, not branches.** A new answer is a new extractor row; a new card section is a new registry row.
- **No new god files.** `AT/core-tools.ts` (753), `clients/vscode/src/knowledge/knowledgeProtocol.ts` (479),
  `KGV/types.ts` (422), `KGV/labels/core.ts` (487) get at most an import and one registry/union line each; new code goes in new modules.
- **Cache by version token.** A dossier is derived data: cached under (graph version, head sha, scope, facets), never stored as a table.

## 1. Contract — `AT/knowledge/dossier/model.ts`

```ts
export const DOSSIER_FACETS = ['who', 'what', 'where', 'when', 'why', 'how'] as const;
export type DossierFacet = (typeof DOSSIER_FACETS)[number];

export type EvidenceSource =
  | 'codeowners' | 'git' | 'commit' | 'ticket'                  // who / when / why
  | 'adr' | 'doc-comment' | 'readme' | 'doc-mention' | 'test-name' // why / what
  | 'entry-point' | 'route' | 'deploy' | 'schedule'              // when / where
  | 'layer' | 'community' | 'system' | 'path'                    // where
  | 'export' | 'schema' | 'glossary'                             // what
  | 'call-graph' | 'external' | 'pattern' | 'concurrency';       // how

export interface DossierEvidence {
  source: EvidenceSource;
  ref: string;          // a NodeRef, root-relative path, commit sha, or URL
  line?: number;        // 1-based
  at?: string;          // ISO time, for git/commit evidence
  excerpt?: string;     // verbatim, ≤ 200 chars
}

export interface DossierAnswer {
  facet: DossierFacet;
  id: string;           // answer kind, e.g. 'who.owner'; also the label/i18n key under dossier.answers.<id>
  params: Record<string, string | number>;  // values the label template interpolates
  evidence: DossierEvidence[];               // ≥ 1
  basis: 'declared' | 'derived';             // declared = a human wrote it (CODEOWNERS, ADR, comment); derived = computed
  weight: number;                            // 0..1, rank inside its facet
  view?: ViewSpec;                           // what to show in the visualizer for this answer (§3)
}

export type DossierGapReason = 'no-history' | 'no-text' | 'not-found' | 'not-applicable';
export interface DossierGap { facet: DossierFacet; reason: DossierGapReason }

export interface CodeDossier {
  version: 1;
  rootId: string;
  scope: string;        // the NodeRef the dossier is about
  label: string;        // the node's label
  answers: DossierAnswer[];   // sorted by facet order, then weight desc
  gaps: DossierGap[];         // one per facet that has no answer, with the first missing-input reason
  basis: { graphVersion: string; headSha?: string; historyCommits: number; historySince?: string };
}
```

`AT/knowledge/dossier/inputs.ts`:

```ts
export interface DossierScope { ref: string; node: KNode; paths: string[] }   // paths = files covered (the file; every file under an area/system; a symbol's file)
export interface DossierInputs {
  graph: KnowledgeGraph;
  history?: readonly HistoryCommit[];                     // absent on hosts with no history (browser upload, VFS)
  readText?: (path: string) => Promise<string | undefined>; // absent when the host has no file text
  now?: number;
}
export interface DossierExtractor {
  id: string;
  facet: DossierFacet;
  needs: readonly ('history' | 'text')[];
  extract(scope: DossierScope, inputs: DossierInputs): DossierAnswer[] | Promise<DossierAnswer[]>;
}
```

`AT/knowledge/dossier/build.ts`:
- `resolveDossierScope(graph, query: string): DossierScope | undefined` — exact NodeRef, then exact root-relative path, then unique path suffix, then exact symbol name. Shared by the tool, `/explain`, MCP and the card.
- `buildDossier(scope, inputs, opts?: { facets?: DossierFacet[]; extractors?: readonly DossierExtractor[] }): Promise<CodeDossier>` — runs every extractor whose facet is wanted; one whose `needs` are not met contributes a gap reason (`no-history` / `no-text`); an extractor that throws contributes a gap `not-found` AND reports the error through an `onError` option (never a silent catch). Sorts, attaches the default `view` per facet (§3) when an answer has none, and fills `gaps`.
- `DOSSIER_EXTRACTORS` in `AT/knowledge/dossier/extractors/index.ts`: one module per row.

Exported from `AT/knowledge/index.ts` (the `./knowledge` entry).

## 2. Algorithms — `AT/knowledge/dossier/algorithms/` (pure, one file each, unit-tested)

| File | Algorithm | Source |
|---|---|---|
| `ownership.ts` | `ownershipOf(commits, paths)` → authors by commit share; major contributor ≥ 5 % share, minor < 5 %; identity = lower-cased email, else name | Bird et al. 2011, "Don't Touch My Code!" |
| `truckFactor.ts` | Degree-of-Authorship `DOA = 3.293 + 1.098·FA + 0.164·DL − 0.321·ln(1 + AC)`; an author of a file has normalised DOA ≥ 0.75 and DOA ≥ 3.293; truck factor = greedy removal of the top author until > 50 % of the scope's files have no author | Fritz et al. 2014; Avelino et al. 2016 |
| `codeAge.ts` | introduced (the commit whose `added` holds the path; else the oldest touching commit, with `params.bounded = 1` when the read window or commit cap cut history), last changed (at, by), age in days, stability (commits in the last 90 days vs the 275 before) | — |
| `commitIntent.ts` | `parseCommitSubject(subject)` → `{ type?, scope?, breaking, tickets[], isFix }`: Conventional Commits types (feat, fix, refactor, perf, docs, test, chore, build, ci, style, revert); tickets `#123`, `ABC-123`; `isFix` owns the fix patterns | Conventional Commits 1.0; SZZ (Śliwerski et al. 2005) |
| `adr.ts` | `isAdrPath(path)` (`adr/`, `adrs/`, `decisions/`, `architecture/decisions/`, or `NNNN-*.md` with ADR headings); `parseAdr(markdown)` → `{ title, status?, date?, context?, decision? }` for Nygard (`## Status/Context/Decision/Consequences`) and MADR (front-matter `status`, `## Context and Problem Statement`, `## Decision Outcome`) | Nygard 2011; MADR 3 |
| `docComment.ts` | `leadingDocComment(text, path)` (file header: `/** */`, a `//` run, a `#` run, a Python module docstring) and `docCommentAbove(text, line)`; first sentence, ≤ 200 chars | — |
| `testIntent.ts` | `testTitles(text, path)` → `describe/it/test/context(...)` titles (JS/TS, incl. `.each`/`.only` modifiers) and `def test_*` (pytest, humanised) | BDD specification-by-example |
| `glossary.ts` | `splitIdentifier(name)` (camel, Pascal, snake, kebab, digits); `glossaryOf(scopeNames, allNames, k = 8)` → top terms by TF-IDF | Ubiquitous language (Evans, DDD) |

`commitIntent.ts` becomes THE commit-message classifier: run-delta's `predict/labels/szz.ts` `isFixMessage` /
`FIX_MESSAGE_PATTERNS` move into it and szz imports them (if run-delta cannot depend on agent-tools, the classifier goes to the
lowest package both already depend on — no second copy either way).

## 3. ViewSpec — `AT/knowledge/viewSpec.ts`

The ViewSpec of [visualizer-three-questions.md](./visualizer-three-questions.md) §7.1 is defined HERE (agent-tools), because
the tools that carry it live in agent-tools and `KGV` already depends on agent-tools. KGV re-exports it. `diagram` (composed
views, §7.5) is not part of this pass and stays open under AE-G057.

```ts
export type ViewId = /* exactly KGV's ViewMode values */;
export interface ViewSpec {
  title: string;
  say?: string;
  view: ViewId;
  scope?: string;          // NodeRef: drill to it
  select?: string;         // NodeRef: select it (opens its card)
  line?: number;
  highlight?: string[];    // NodeRefs
  dimOthers?: boolean;
  lens?: string;           // a LensId
  colourBy?: string;       // a MetricId (owner, churn, …)
  height?: 'loc' | 'parts' | 'changes';
  pieces: string[];
}
export function parseViewSpec(value: unknown): ViewSpec | undefined;   // validates tool args and URL intents
export function encodeViewSpec(spec: ViewSpec): string;                // base64url JSON, for links
export function decodeViewSpec(text: string): ViewSpec | undefined;
```

Default view per facet (`AT/knowledge/dossier/facetViews.ts`, data): who → map coloured by `owner`; what → map, select the
scope; where → system view, select the scope; when → heat coloured by `churn`; why → map, select the scope; how → sequence
scoped to the scope. An extractor may set a more specific view (e.g. `how.calls` highlights the callees).

## 4. Extractors (rows in `DOSSIER_EXTRACTORS`)

| Facet | id | Needs | Reads | Answer |
|---|---|---|---|---|
| who | `who.codeowners` | — | `owner` badge | declared owners |
| who | `who.owner` | history | `ownershipOf` | top author + share, major contributors |
| who | `who.truckFactor` | history | `truckFactor` | truck factor and the people it depends on (area/system/file) |
| who | `who.lastChangedBy` | history | `codeAge` | the last person to change it, when |
| what | `what.summary` | text | `leadingDocComment` / `docCommentAbove` | the author's own description |
| what | `what.exports` | — | symbol nodes / `exports` badge | what it offers (top 8 exported names) |
| what | `what.routes` | — | `routes` badge | the endpoints it serves |
| what | `what.data` | — | `entity` nodes + edges, schema files in scope | the data it defines or touches |
| what | `what.terms` | — | `glossaryOf` | its vocabulary |
| where | `where.system` | — | `KNode.system/app` | which application |
| where | `where.layer` | — | partition / `codeLayers` | which layer |
| where | `where.area` | — | `communityId` / area node | which area, and its neighbours |
| where | `where.deploy` | — | `AT/knowledge/deploy` units | where it runs (Worker, container, …) |
| when | `when.trigger` | — | `entry` + `routes` badges | what makes it run (request, cron, queue, command, message) |
| when | `when.schedule` | — | deploy descriptors (wrangler `crons`, k8s CronJob, workflows `schedule`) | its schedule |
| when | `when.introduced` | history | `codeAge` | when it was introduced |
| when | `when.changed` | history | `codeAge`, `churn` badge | last change, how often, how stable |
| why | `why.decision` | text | `isAdrPath` / `parseAdr` + doc→code mentions | the decision record behind it |
| why | `why.docs` | — | docs-pack nodes that mention/link the scope; nearest README | the spec, PRD or README that explains it |
| why | `why.commits` | history | `parseCommitSubject` over commits touching the scope | what the changes were for (feat/fix counts) and the tickets they name |
| why | `why.tests` | text | `testTitles` of test files that reference the scope | what it is expected to do |
| how | `how.calls` | — | `calls`/`uses` edges out | what it relies on |
| how | `how.calledBy` | — | edges in | who relies on it |
| how | `how.flow` | — | `MEM` `traceGraph` from the scope | the first steps of its flow (view: sequence) |
| how | `how.externals` | — | `externals` badge | outside services it talks to |
| how | `how.patterns` | — | `patterns`, `concurrency` badges | the patterns and concurrency it uses |

## 5. History on every host

- `AT/knowledge/historyPort.ts` `HistoryCommit` gains OPTIONAL `sha`, `author { name, email }`, `subject`, `added: string[]`
  (root-relative paths the commit created). Optional, so existing fixtures and tests stay unchanged.
- **VS Code / on-prem:** `AT/node-git-history.ts` fills them from the SAME single `git log` (format gains `%H`, `%an`, `%ae`,
  `%s`; `--name-status` for `added`). No second git run. The dossier uses the review's history read (365 days, the
  co-change cap) and states `historySince` in `basis`.
- **Cloud (linked repo):** `api/src/application/repos/sources/repoSourceBase.ts` `RepoCommit` gains `author` and
  `listCommitFiles(sha)`, implemented for GitHub (`GET /repos/{o}/{r}/commits/{sha}`), GitLab
  (`/projects/:id/repository/commits/:sha/diff`) and Bitbucket (`/repositories/{ws}/{repo}/diffstat/{sha}`). A new
  `api/src/application/knowledge/cloudHistoryPort.ts` composes `HistoryCommit[]` from the newest commits (cap
  `HISTORY_MAX_COMMITS`). Commit file lists are immutable: each is cached forever under `repo-commit-files:v1:{provider}/
  {host}/{owner}/{repo}/{sha}` (getOrSetCached), so only commits never seen before reach the provider.
- **Browser upload / VFS / cloud drive:** no history port. Who/When history answers become gaps `no-history`; CODEOWNERS,
  triggers and schedules still answer.

## 6. Where it runs and how it is reached

| Host | Computes with | Reached by |
|---|---|---|
| VS Code | the knowledge service's current graph + the review's history read (held per head sha) + file text from disk | host op `dossier` (new `clients/vscode/src/knowledge/knowledgeDossierProtocol.ts`, joined into the `KnowledgeCall` union), `KnowledgeGraphSource.dossier`, capability `knowledge.dossier` for the agent tool, workspace MCP |
| Cloud | `getKnowledgeGraph` + `cloudHistoryPort` + repo contents | `GET /api/projects/:projectId/knowledge-dossier?root=&scope=&facets=` (use case `api/src/application/knowledge/getKnowledgeDossier.ts`, cached `dossier:v1:{tenant}:{project}:{root}:{graphVersion}:{headSha}:{hash(scope,facets)}`), `KnowledgeClient.dossier`, capability `knowledge.dossier` in the cloud agent, built-in MCP `code.dossier` |
| Browser | the worker-resident graph + VFS/upload text, no history | `createKnowledgeSource(...).dossier`: linked repo → `KnowledgeClient.dossier`; local roots → `buildDossier` in the review worker |

## 7. Entry points

- **Model tool `code_dossier`** — `AT/knowledge/dossier/dossierTool.ts`, one row in `CORE_TOOLS`,
  `requires: ['knowledge.dossier']`. Args `{ scope?: string; facets?: DossierFacet[]; rootId?: string }`; no scope = the
  root's system node. Returns the `CodeDossier` JSON. Both agents get it from the one registry; `packages/workspace-mcp`
  exposes it to external MCP clients via `fromTool`; the API built-in catalog exposes `code.dossier` as a thin adapter over
  the same use case and allowlists it in `CLOUD_AGENT_PLATFORM_TOOLS`.
- **Model tool `visualizer_show`** — `AT/knowledge/visualizerTool.ts`, `requires: ['visualizer.view']`, args = a ViewSpec
  (validated by `parseViewSpec`), returns `{ drawn, missing }`. The VS Code host backs the capability (opens/reveals the
  Visualization panel, posts `knowledge.view`, waits for `knowledge.viewApplied`). The PreFetch `/graph` row becomes a thin
  caller of the same host path with `{ view: 'map', highlight: focus }`.
- **Chat card** — one `DossierCard` in `packages/brain-ui` rendered through `renderAfterMessage` for a `code_dossier` or
  `visualizer_show` tool result: the six facets, one line each, and **Show in visualizer**. The host supplies `openView(spec)`:
  VS Code applies it to the panel; the web opens the canvas `knowledge` surface with the spec in the intent query
  (`knowledgeIntentFromQuery` gains `view=<encodeViewSpec>`).
- **`/explain <path|symbol>`** — composer command, deterministic, never reaches a model. VS Code: an entry in
  `clients/vscode/src/composerCommands/entries.ts`, description in `labels.ts`, executor in its own module wired in `host.ts`.
  Web: the canvas composer gains the shared `brain-embedded` composer-command registry/parser with the same `/explain` entry
  (plus the built-in `/help`). Both executors: resolve the scope, build the dossier through the host's dossier path, reply
  with the six-line text, and open the visualizer on the scope.

## 8. Visualizer

- **ViewSpec input.** `KnowledgeGraphViewProps` gains `viewSpec?: ViewSpec` and `onViewSpecApplied?(r: { title; drawn;
  missing })`. Camera, selection, highlight, colour-by and height move out of internal `useState` into one reducer a spec can
  set (`KGV/viewSpec/` module). Applying a spec never remounts the view; `clients/vscode/webview/.../KnowledgeView.tsx` stops
  remounting on focus (`key={focusKey}`).
- **Card sections registry.** `KGV/surface/cardSections/registry.ts` `CARD_SECTIONS: { id, order, Component }[]`; the station
  card and `NodePanel` render the registry. First row `six-questions` → `DossierSection` (self-contained: `useDossier(source,
  rootId, ref)`; returns null when `source.dossier` is absent). Six rows: facet name, the top answer sentence, "+n more";
  a row applies the answer's `view`; evidence opens the source at its line (`onOpenSource`).
- **In plain words.** The code pane's `say` becomes `plainWordsOf(dossier, labels)`: the top answer of what, where, how,
  when, who, why, in that order. The meta+issues string it replaces is deleted.
- **Labels.** `KnowledgeGraphLabels` gains `dossier: { title; facets: Record<DossierFacet, string>; answers: Record<string,
  string>; gaps: Record<DossierGapReason, string>; more; showInVisualizer; evidence }` in a new `KGV/labels/dossier.ts`.
  Answer templates use `{param}` placeholders. Web: all five catalogs (`frontend/src/i18n/messages/{en,zh,es,fr,de}.json`,
  real translations). VS Code: its existing label source.

## 9. Bundled fixes (same root, same pass)

- `AE-G058` (entry points misidentified) — `when.trigger` and `how.flow` start from entry points, so the manifest seam fix
  ships here: Vite HTML module entries, wrangler `main`, literal Vite input, ignore config-file targets, de-duplicate path
  stops, one regression test per case.
- The third route scanner `packages/agent-tools/src/run-delta/rules/support/routes.ts` (its own comment says tree-sitter replaces it) is
  deleted and its callers read the shared scanner.

## 10. Done

- `/explain src/billing/invoice.ts` in the VS Code chat and in the web canvas composer prints six lines with sources and
  opens the visualizer selected on that file.
- Asked "who owns billing and why does it exist?", the agent calls `code_dossier` and answers from its evidence; the reply's
  card opens the visualizer.
- An external MCP client lists `code_dossier` (VS Code workspace MCP) and `code.dossier` (cloud built-in MCP).
- On a browser-uploaded folder the who/when history rows show "No history on this host" and every other facet answers.
- Tests: one unit test per algorithm (incl. the DOA formula and truck-factor greedy on a fixture), one per extractor row,
  a `CodeDossier` contract snapshot, a `regression:` test per changed behaviour (history fields, szz delegation, AE-G058
  cases, plain words, no remount on focus), existing tests unchanged.

## 11. Answer params

Written by the web workstream so the extractors (A), the labels and card (D) and the web catalogs agree. An answer's
`params` use EXACTLY these names; `dossier.answers.<id>` in a label bundle is a template with `{param}` holes for them.
Every value is a plain string or number the extractor has already formatted for reading (lists joined with `, `, at most
8 items; dates as `YYYY-MM-DD`); a template never branches, so a value never needs a second wording. Placeholders in
every locale must equal the English ones (the labels test pins it).

| id | params | English template (the web `en.json` text; KGV defaults must be identical) |
|---|---|---|
| `who.codeowners` | `owners` | Declared owners: {owners}. |
| `who.owner` | `name`, `share` (whole percent, 0..100), `majors` (count) | {name} wrote most of it ({share}%), with {majors} major contributors. |
| `who.truckFactor` | `count`, `people` | Truck factor {count}: it depends on {people}. |
| `who.lastChangedBy` | `name`, `date` | Last changed by {name} on {date}. |
| `what.summary` | `text` | {text} |
| `what.exports` | `names`, `count` (total exported) | Offers {count} exports, including {names}. |
| `what.routes` | `routes`, `count` | Serves {count} endpoints: {routes}. |
| `what.data` | `entities` | Defines or touches the data: {entities}. |
| `what.terms` | `terms` | Its vocabulary: {terms}. |
| `where.system` | `system` | Part of the {system} application. |
| `where.layer` | `layer` | Sits in the {layer} layer. |
| `where.area` | `area`, `neighbours` | Belongs to the {area} area, next to {neighbours}. |
| `where.deploy` | `units` | Runs as {units}. |
| `when.trigger` | `kind`, `detail` | Runs when triggered by a {kind}: {detail}. |
| `when.schedule` | `schedule` | Runs on a schedule: {schedule}. |
| `when.introduced` | `date`, `bounded` (1 = history cut; not in the sentence, which says "first seen in the history") | First seen in the history on {date}. |
| `when.changed` | `date`, `count` (changes in the last 90 days), `stability` (whole number 0..100, 100 = steady) | Last changed {date}, with {count} changes in the last 90 days (stability {stability} of 100). |
| `why.decision` | `title`, `status` | Decided in "{title}" ({status}). |
| `why.docs` | `docs` | Explained in {docs}. |
| `why.commits` | `feat`, `fix`, `tickets` | Its changes were {feat} features and {fix} fixes, tied to {tickets}. |
| `why.tests` | `titles`, `count` | Expected to: {titles} ({count} tests). |
| `how.calls` | `names`, `count` | Relies on {count} others: {names}. |
| `how.calledBy` | `names`, `count` | Used by {count} others: {names}. |
| `how.flow` | `steps` | Flow: {steps}. |
| `how.externals` | `services` | Talks to {services}. |
| `how.patterns` | `patterns` | Uses {patterns}. |

Other `dossier` label strings (web: `knowledgeGraph.dossier.*`): `title` "Six questions"; `facets.who|what|where|when|why|how`
"Who|What|Where|When|Why|How"; `gaps.no-history` "No history on this host", `gaps.no-text` "No file text on this host",
`gaps.not-found` "Nothing found for this", `gaps.not-applicable` "Does not apply here"; `more` "+{count} more"
(param `count`); `showInVisualizer` "Show in visualizer"; `evidence` "Evidence".

Web catalog layout: the dotted answer id is a nested path (`knowledgeGraph.dossier.answers.who.owner`), because the
label mapper reads keys by splitting on `.`.

Web contracts the other workstreams are coded against: `KnowledgeGraphSource.dossier(rootId: string, scope: string, opts?:
{ facets?: DossierFacet[] }): Promise<CodeDossier | null>` (`scope` = the NodeRef `resolveDossierScope` returned);
`dossierCardFor(toolResult: unknown)` returns a card model or `undefined`; `<DossierCard card labels openView />` with
`labels` = `KnowledgeGraphLabels['dossier']` and `openView(spec: ViewSpec)`. The web link is
`/projects/:id?surface=knowledge&view=<encodeViewSpec(spec)>`.
