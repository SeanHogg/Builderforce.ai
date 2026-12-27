# Engineering standards in the agent pipeline (D8)

Status: built, 2026-12-18 (open: `MAINT-G073`, `MAINT-G074`, `MAINT-G075`). Program: pipeline unification (`docs/specs/pipeline-bench.md` §6.1, step D8).

## 1. Goal

Every agent run, on every surface (VS Code, Brain on canvas and rovr, cloud, on-prem, workforce), is held to ONE list of
engineering standards. Each standard is pass/fail. A standard is decided deterministically wherever a rule can decide it,
and by a structured reviewer verdict only where it needs judgement. Before a run hands back, the pipeline itself builds the
PASS/FAIL ledger and sends every FAIL back to the model. The ledger is not left to the model's goodwill.

Today the pipeline has no standards section in any prompt, no review rubric (the reviewer returns free-text
`blocking`/`advisory`), no handback checklist, and no deterministic rule for six of the standards. The ones that exist
(`god-file-growth`, `catch-swallowed`, `io-in-loop`, duplication, `unused-export`, `entry-added`, the test-integrity rules)
reach the model only as fix-prompt findings, never as a ledger.

## 2. End state

### 2.1 One standards registry (DATA)

`packages/agent-tools/src/standards/engineeringStandards.ts`: `ENGINEERING_STANDARDS: readonly EngineeringStandard[]`, served
alone (with its renderer) as `@builderforce/agent-tools/standards`, a pure zero-import module that is safe in the Worker. It is the ONE
registry: the run-context package's former string list (`ENGINEERING_STANDARDS: string[]` in `run-context/src/standards.ts`)
was folded into its rows (the security detail, performance, N-layer, SOLID, DRY, dead code), and the old list's DDD line
(domain language, rules in the owning domain, invariants, typed concepts, other domains by id) into the review-decided
`one-system` row, with no new id. `complexity` was later split out of `no-io-in-loops`: 19 rows.

```ts
interface EngineeringStandard {
  id: string;                    // stable, kebab-case: 'search-first', 'one-reason', 'registry-as-data', …
  section: 'before' | 'structure' | 'correctness' | 'ui' | 'tests' | 'finish';
  text: string;                  // the one-line rule the model reads
  decidedBy:
    | { kind: 'rules'; ruleIds: readonly string[] }   // run-delta rule ids: FAIL = a fresh finding of one of them
    | { kind: 'review' }                              // the reviewer answers PASS / FAIL file:line
    | { kind: 'rules+review'; ruleIds: readonly string[] };
  appliesTo?: 'ui';              // only when the run changed UI files
}
```

It is the single source for (a) the prompt section, (b) the reviewer rubric, and (c) the ledger. No other copy of the
standards text exists. A test in run-delta asserts that every `ruleIds` entry names a rule in `BUILT_IN_RULES` /
`ANALYZER_RULES`, so a renamed rule fails the build.

Mapping (rule ids in `code` style exist today; **bold** ones are new, §2.4):

| Standard | Decided by |
|---|---|
| search-first: reuse the existing registry/primitive/helper; name what was reused | rules+review: `duplicate-implementation`, `clone-group` |
| neighbour-pattern: copy the neighbours' established pattern | review |
| end-state-first: design the end state; no half-migrated seam | review |
| one-reason: one reason to change; files ≤ 400 lines | rules+review: `god-file-growth` |
| registry-as-data: pluggable kinds are one registry entry + one file; no switch/if-chain on a kind; no second registry | rules+review: **`kind-switch`** |
| presentational-pure: presentational units read no context/store/network | rules: **`presentational-impure`** |
| one-system: cross-cutting concerns through the ONE existing system; each domain concept has one owner (domain names, rules in the owning domain, invariants, typed concepts, other domains by id) | review |
| layers: presentation → application → domain → infrastructure | rules: `layer-boundary` |
| dry: one source of truth; migrate every copy | rules: `duplicate-implementation`, `clone-group` |
| catch-reports: every catch reports; `// error-logging: <reason>` for deliberate silence | rules: `catch-swallowed`, `catch-all-added`, `error-handling-removed` |
| no-io-in-loops: batch, paginate, shared cache, no unbounded fetch | rules: `io-in-loop`, `unbounded-query`, `cache-bypass` |
| complexity: the target classes and measured criteria of `pipeline-bench.md` §5 | rules+review: `nested-iteration`, **`superlinear-in-loop`** |
| dead-code: zero-reference code deleted | rules: `unused-export`, `unused-file`, `unused-dependency` |
| security: bound params, escaped output, authz on new entries, no secrets, allow-listed hosts | rules: `taint-path`, `new-untrusted-input`, `secret-added`, `entry-added`, `guard-removed`, `guard-weakened`, `tls-verify-disabled`, `weak-crypto` |
| i18n: every user-facing string via i18n, every catalog | rules: **`hardcoded-ui-string`** (ui) |
| theme-tokens: colours only from tokens; 360 px fluid | rules+review: **`hardcoded-colour`** (ui) |
| tests-added: unit test per new helper; `regression:` test per changed behaviour | rules: `untested-change`, **`regression-test-missing`** |
| tests-unchanged: existing tests unchanged unless the behaviour was removed (say which) | rules: `test-deleted`, `test-skipped`, `assertions-reduced`, `matcher-weakened`, `assertion-edited-with-impl`, `snapshot-updated-with-impl` |
| whole-scope: logic + wiring + the live consumer; nothing half-wired | review |

### 2.2 The prompt renders it

`renderStandardsSection(standards)` lives next to the registry. It renders one compact block, grouped by section.
`standardsSection(override?)` is THE text a run reads: the registry's block, or a repository's committed
`.builderforce/standards.md` (trimmed, capped at 6000 characters, framed as repository guidance) in its place. The rubric and
the ledger always judge against the registry. The text is added in the ONE place each surface composes a code-capable run's
instructions, and nowhere else:
- sub-agents: `prepareChildStart` (`agent-run/src/policy/subagents/child.ts`, via `standardsSectionForRole(role, override)`)
  for the `code` and `review` roles, appended by `subagentSystemPrompt` (`packages/agent-loop/src/subagent.ts`). The owner's
  override rides `SpawnChildRequest.standardsOverride` (cloud: the cursor's, through `LiveParentRun` and `childBrief`;
  VS Code: the owner spec's, which `keepStandardsOverride` records at setup). `ChildStartRequest.standards` carries the
  block alone (code/review only), so the canvas group clone (`runCanvasGroupTurn`) still starts through `spawnChild` but
  keeps its own persona, standing and validation and adds only that block (`childStandards`) ahead of its canvas block;
- the editor/browser opening: `assembleOpening` (`packages/brain-embedded/src/runStore/openingSections.ts`), right after
  the workspace rules, when the owner run can change code (`canChangeCodeHere`) AND its host sent an `opening`. With no
  `opening` the host prompt is returned byte for byte (the legacy contract), so a host opts in: VS Code sends its fields,
  the canvas sends `opening: {}` (`buildCanvasBrainRequest`). The web panel, guest and rovr catalogs hold no code-change
  tool; sub-agents (`lineage` / `childLineage`) stay role-gated. VS Code hands the workspace's file in as
  `opening.standardsOverride` (`workspaceRunDirectives` → `runOpeningFields`; the panel-posted rules and override are
  dropped, while the panel's `grounding` stays as the fallback when the host scan has none yet). The
  workspace rules no longer carry the standards;
- cloud and on-prem owner runs: `ownerRunSystemPrompt` (`agent-run/src/policy/model/ownerRunPrompt.ts`), when the owner's
  gated catalog can change code. The cloud reads the override with the workspace at prep (`prepareCloudRun` →
  `Cursor.standardsOverride` → `CloudEngineContext.standardsOverride`). The on-prem relay ticket run uses the registry's text:
  it has no trusted repo/workspace boundary to read a cloned repository's file through (`MAINT-G074`).

The run-context envelope keeps its `governance:standards` block (`standardsBlock`, rendering the same `standardsSection`) for
the surfaces that read only the envelope: the on-prem embedded runner (channels, cron, CLI). A surface with its own seam drops
it with `withoutStandardsBlock`: the cloud before it renders the prepared prompt, and VS Code before it renders the platform
context. So every run reads the standards at most once, and chat-only runs (no code tools) do not get the block.

### 2.3 The reviewer answers the rubric

`reviewPrompt` moves from `clients/vscode/src/verify/reviewerPort.ts` into `packages/run-guards/src/evidence/` next to
`ReviewVerdict`, so every surface's review gate asks the same question. The prompt lists the `review`/`rules+review`
standards. `ReviewVerdict` gains `standards?: { id: string; verdict: 'pass' | 'fail'; at?: string; note?: string }[]`. A
`fail` becomes a `blocking` entry (`<id>: <note> (<at>)`), so the existing `reviewGate` holds the run with no new gate.
An absent `standards` array (an old reviewer) stays valid.

The rubric is `reviewRubric({ uiChanged })` (`reviewStandards.ts`): the `review`/`rules+review` standards, minus the UI ones
when the run changed no UI file. The prompt and the parser read the same rubric: an answer for an id outside it (a
rules-only standard, or a UI standard on a non-UI run) is rejected with a report, never a blocking entry. A reply with
only `standards` is a verdict. At the resolution-only round cap (`applyReviewRoundCap`), a standard that failed last
round and fails again (matched by id) keeps blocking; one failing for the first time is advisory, as the prompt says.

### 2.4 New run-delta rules (`warn` unless a rule says otherwise, ratcheted: only what the run INTRODUCED is reported)

One rule per file under `packages/agent-tools/src/run-delta/rules/quality/`, registered in `BUILT_IN_RULES`. Pure, Worker-safe, with
patterns in `registry/defaults.ts` where a repo may override them via `.builderforce/delta.json`.

- `kind-switch`: an added `switch` on a member named `kind`/`type`/`variant`/`mode`/`surface`/`provider` (configurable)
  with ≥ 3 string-literal cases, or an if/else-if chain of ≥ 3 `===` comparisons of the same such member against string
  literals.
- `presentational-impure`: a file matching the presentational globs (default: `**/components/**/*.tsx`, excluding
  `*Container*`, `*Layer*`, `*Provider*`, `*.hook*`, `use*.ts*`) that calls `useContext`, a `use*Store` hook, `fetch`,
  or imports from an api/client module (configurable).
- `hardcoded-ui-string`: JSX text or a user-facing attribute (`title`, `placeholder`, `aria-label`, `alt`, `label`)
  holding a literal with letters, not routed through the i18n call. The detection logic is EXTRACTED from
  `frontend/scripts/check-hardcoded-strings.mjs` into one shared pure module both use (no second copy).
- `hardcoded-colour`: a hex / `rgb()` / `hsl()` colour literal in a `.tsx`/`.ts`/`.css` UI file outside a
  `var(--token, <fallback>)` fallback. It reuses the colour-literal detection in `frontend/scripts/check-design-scale.mjs`
  the same way, and the same exemption list: `COLOUR_EXEMPT` (files a literal is correct in — where tokens are
  declared, documents opened outside the app, consumers that never read CSS — each with its reason) lives in the
  shared module and is the default of `ui.colourExempt`. A CSS custom-property declaration (`--name: <colour>`) defines
  a token and is never a literal; an `#id` selector is not a hex; a functional colour is anchored on its `rgb(…)` call.
  `ui.colourExempt` entries are tested against the repo-relative path: a built-in anchored entry is rooted at
  `frontend/src/` (`repoColourExempt`), so the same file name under another tenant or package is not exempt.

The shared detector (`rules/support/uiLiterals.mjs`) keeps the frontend guards' semantics by default (every hex counts,
at its own index; `data-title`/`data-alt` read as `title`/`alt`). The rules opt into the stricter scoped reading with
explicit options: `colourLiterals(text, { hex: 'painting' })` and `findHardcodedStrings(src, { boundary: 'own' })`.
- `regression-test-missing`: the run changed behaviour in a non-test code file (statements changed, not
  comments/imports/formatting), the run DID change a test that imports or sits beside that file, and none of those
  changes adds a test whose own title, or an enclosing `describe` title, starts with `regression:`. A behaviour change
  with no changed test at all stays
  `untested-change`'s finding, so one gap is never reported twice (two warns would flip the dimension to `worse`).
  Standard `tests-added` lists both rules, so either gap fails it. The rule sits in `ilities.maintainability`, where
  ISO 25010 places testability.
- `superlinear-in-loop` (`info` for now; `rules/performance/`, beside `nested-iteration`, which owns callback scans, membership tests and
  same-collection loops): the other superlinear work repeated inside an iteration, as one DATA table. `sort`: `.sort()` /
  `.toSorted()` of a collection the loop does not change. `copy`: an accumulator grown by copying (`acc = [...acc, x]`,
  `[x, ...acc]`, `{ ...acc, [k]: v }`, `Object.assign({}, acc, …)`, `acc.concat(x)`). `drain`: a queue the loop both fills
  and empties from its front (`.shift()`, `.splice(0, 1)`). `prepend`: a list built with `.unshift(x)`. `rebuild`: a lookup
  `Map`/`Set` built again per element. Precision over recall. Not reported: anything read from the loop element or a
  name bound in the loop body, constant-size collections (looped over or worked on), string `.concat`, sliding windows,
  fixed-shape record copies, a set copied to be changed, work done once (memoised or kept in a cache, or followed by an
  unconditional `return`, `throw` or `break`) or sitting in a nested function, generated files and tests, and a `sort`,
  `prepend` or `rebuild` in a `while` or counting loop, whose number of turns its text does not tell. A name is read by its own declaration, so
  another function that uses the same name never makes an unchanged line new.

Overrides (`kindSwitch`, `presentational`, `ui`, `regressionPrefix` in `.builderforce/delta.json`) can WIDEN a rule but
not narrow it: every list field (`members`, `include`, `exclude`, `calls`, `imports`, `textAttributes`, `colourExempt`)
is a union with the built-ins, so a repo adds members, globs, callees or exemptions but cannot remove a built-in one;
`minBranches` and `regressionPrefix` replace the built-in value. A repo regex must pass the unsafe-regex check, and an
invalid field is dropped with an `invalid:<key>.<field>` reason rather than failing the run.

### 2.5 The ledger before handback

`buildStandardsLedger({ standards, findings, review, changedFiles })` in `packages/agent-tools/src/run-delta/standardsLedger.ts`. It is
pure and returns one row per applicable standard: `{ id, verdict: 'pass' | 'fail' | 'pending' | 'n/a', at: string[], atTotal?: number }`.
- A `rules` standard fails on any fresh, actionable finding of its rule ids; `at` is that finding's `file:line`. A failing
  row's `at` holds unique locations (rule findings first, then the reviewer's), and `atTotal` is how many unique locations
  it failed at in all.
- A `review` standard takes the reviewer's verdict; with no review yet, it is `pending`.
- `appliesTo: 'ui'` standards are `n/a` only when no UI file changed AND they have no rule finding: a finding proves a UI
  file changed under the repo's widened globs. A caller holding the repo config passes its `ui` globs; stored deltas
  carry no registries, so the history and card paths use the default globs plus that finding proof.
- A clean `rules` / `rules+review` standard passes only when the report MEASURED its rules (`unmeasured`,
  `ruleCoverage.ts` `unmeasuredRules`, from the delta's own `measuredBy` rows and comparability reasons, no second
  registry). An analyzer rule counts only when its tool ran `ok` and no gate applies; a facts-tier rule (`clone-group`,
  `unused-*`) only through its analyzer, never the static session's empty facts. Otherwise the row is `pending` with
  `undecided: 'not-measured'` and `notMeasured`; truncated findings give `undecided: 'truncated'`. A report that states
  no coverage vouches for nothing. An absent `undecided` means awaiting review, so stored rows stay readable.

It is consumed by:
1. the fix prompt: `fixTurnPrompt` groups its findings under the standard they fail, so the model sees
   "registry-as-data FAIL: src/x.ts:42 …" (existing `MAX_CODE_HEALTH_ROUNDS` loop, no new loop);
2. the handback: the run's final summary appends the ledger (PASS/FAIL per standard, FAIL with file:line) through the
   existing run-delta summary path (`summarizeRunDelta`), so it is stored and shown on every surface. The live run card
   carries it too, at the existing reporting point: `ComputedRunDeltaCard.standards` (VS Code `cardOf`, via
   `runDeltaStandardsLedger`) and the web `RunDeltaForRun` (the stored snapshot), both rendered by the shared
   `StandardsLine` in the card's `standards` slot. The cloud has no run-level delta at handback (`MAINT-G075`);
3. the bench: `pipeline-bench` reports `standardsFails` per cell.

Where the ledger is stored and when it is computed:
- Server: the sync importer and `persistCloudRunDelta` hand `ENGINEERING_STANDARDS` to the domain's `readRunDeltaRecord`
  (the domain never imports the registry). The ledger computed at import is stored in `run_deltas.standards` (migration
  1421, with `duplication`). It is a derived snapshot with one writer (`runDeltaStore.ts`), judged against the registry
  as of that run. A NULL (a row from before 1421) reads as absent.
- VS Code: the local `run-delta` record stores the delta, not its summary, so `runDeltaHistory.ts` derives the ledger against
  the CURRENT registry. It summarizes only the rows a read returns, and keeps each summary per record version (id, version,
  last write, delta digest and the copied meta) and per registry array, so a repeated read re-derives nothing, a revised
  record is summarized afresh, and a changed registry never serves a stale ledger.
- The reviewer's rubric drops the UI standards on the ledger's own predicate (`uiFileChanged`, over `uiPathPredicate`, the
  one UI-file rule the UI rules use too), not by building a ledger.
- A failing row keeps at most `MAX_SUMMARY_SURVIVORS` (20) locations in `at`, and sets `atTotal` to its count of unique
  locations, so the cap never hides how many there were. Passing, pending and `n/a` rows have no `atTotal`; a row stored
  before `atTotal` existed reads `at.length` as its total.
- The history line (`knowledge-graph-view/src/delta/history/standardsText.ts`) stays one scanable line. It names each
  failing standard with its FIRST location, and adds a localized "+N more" (`runDelta.history.standardsFailingAt`, all five
  catalogs) for the rest of its unique locations: "Standards: 2 failing (registry-as-data at src/k.ts:1 +26 more, dry at
  src/d.ts:4)". A reviewer failure with no location shows its id alone.
- A report whose findings were truncated (`staticSessionDelta`'s `limit`) cannot pass a rules-decided standard, so that
  row reads `pending` (`truncated`). The stored summary and the bench keep every finding (`ALL_SESSION_FINDINGS`). The
  history's "none failing" line counts awaiting review, not measured and not fully read separately.

**Verdict availability.** No host has the reviewer's `ReviewVerdict` when it stores the delta, so no stored ledger
carries `review` answers. Its `review` standards read `pending`, and the history says "none failing (N awaiting review)",
never "all passing".
- VS Code: the verdict exists only in the Brain run's context (`packages/brain-embedded/src/runStore/shipReviewGate.ts:115`).
  The host stores the delta after the run (`clients/vscode/src/runDelta/finalizeRunDelta.ts:272`), and the record has
  no verdict field.
- Sync import: the synced payload carries no verdict (`api/src/application/sync/importers/importSyncedRunDelta.ts:66`, `:111`).
- Cloud: no cloud run produces a `ReviewVerdict`, and `persistCloudRunDelta` has no caller yet.

The brief allows this: a missing verdict reads `pending`, never a pass, and no gate waits on it.

`MAINT-G073` in the Gap Register tracks storing the verdict with the run.

## 3. Tests

Every new rule has unit tests (hit, miss, waiver, ratchet), and each behaviour test is titled `regression:`. The registry
has a test that every rule id exists. `renderStandardsSection` has a snapshot-free test that every standard's text
appears. The ledger has tests for each verdict path. The reviewer's `standards` parsing has tests for: absent, a fail
mapped to blocking, and a malformed entry ignored with a report. Existing tests stay unchanged; the `reviewPrompt` move is
an import-path-only change in its tests.

## 4. Done when

- One registry. The prompt, the rubric and the ledger render from it, and no copy of the text exists elsewhere.
- Five new rules, registered, ratcheted.
- Every surface's code run carries the block, its review answers the rubric, and its handback carries the ledger.
- `check-duplicate-implementations --base <start> --consolidation`: touched scope 0. The frontend scripts and the new
  rules share one detection module each.
