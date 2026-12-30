# Agent tools for deterministic analysis

The core registry owns the tool definitions. Hosts provide capabilities and decide which tools to offer. External clients such as Codex can use the workspace MCP server in the standalone stdio process, the VS Code extension or the Node gateway. A host must have an open or selected workspace.

| Runtime tool | Workspace MCP | Capability | Input |
| --- | --- | --- | --- |
| `analyze_cpu_profile` | `workspace__analyze_cpu_profile` | `repo.read` | `profile`, optional `before` and `limit` |
| `scan` | `workspace__scan` | `repo.read` | Optional `scope`, `rules` and `paths` |
| `analyze_run_delta` | `workspace__analyze_run_delta` | `source.compare` | `files` with a relative path and both text snapshots |

## Connect an external agent

From the checkout root, after installing workspace dependencies, start a server with
`pnpm --silent agent-tools:mcp --root .`. For an MCP client use the following stdio launch settings.
Replace both paths with absolute paths if the client's working directory is elsewhere.

```json
{
  "command": "node",
  "args": ["scripts/agent-tools-mcp.mjs", "--root", "."]
}
```

Project configurations are in `.codex/config.toml` and `.mcp.json`. Use a new session in a trusted
checkout that loads project settings. If project settings are unavailable, use the launch settings
above in the client. The server uses the workspace selected at launch. Calls cannot switch roots.
It exposes no general shell, file writes or publishing. The standalone server needs Node, Git and
the repository's installed TypeScript tooling. No running editor or gateway is required.

Use `tools/list` for the current schemas. Call `workspace__catalog` for batch policy and missing
host capabilities. The standalone server uses file and Git readers. Features such as local model
research, compression, knowledge dossiers and session history depend on their own providers.
Use `workspace__code_shield` with `{}` for available detector IDs, then supply `path`, `content`,
and `rules` to run just those detectors. The default profile is `visualizer`.

| Workspace call | Inputs and behavior |
| --- | --- |
| `workspace__git_status`, `workspace__git_diff` | Optional repo and paths or path. Diff includes staged and unstaged tracked changes against HEAD. |
| `workspace__run_checks` | Explicit `paths` for the portable `check_sources` tool. JSON, structural YAML and source checks only. Cloud runtime `run_checks` also has a branch CI provider. |
| `workspace__output_filter` | Supply `text`, optional literal `grep`, `head`, `tail`, `ignoreCase`. Retained output IDs stay scoped to their agent run. |
| `workspace__graph`, `workspace__architecture`, `workspace__duplicates` | File reference neighbors, import graph policies and duplicate implementations. Check partial and truncated flags. |
| `workspace__run_guards` | Recorded calls for progress detection. |
| `workspace__evidence_gate`, `workspace__review_gate` | Simulate checks on supplied evidence or review. Inspect `verdict.ok`. These calls cannot grant publishing approval. |
| `workspace__run_diagnostic` | List diagnostics, inspect an input definition, or score supplied answers, documents or audit evidence. |
| `workspace__completion_guard` | Check supplied text for placeholder markers. |

## Call one tool from a shell

Run these from the checkout root. Output is JSON. Both short and `workspace__` names are accepted.
Use `--args -` to pass a JSON object through standard input without shell quoting.

```sh
pnpm --silent agent-tools --tool list
pnpm --silent agent-tools --tool catalog
pnpm --silent agent-tools --tool run_diagnostic
pnpm --silent agent-tools --tool run_diagnostic --args '{"id":"dora-quickcheck"}'
pnpm --silent agent-tools --tool run_diagnostic --args '{"id":"dora-quickcheck","input":{"deploysPerWeek":4,"leadTimeHours":12,"changeFailurePct":5,"mttrHours":2}}'
pnpm --silent agent-tools --tool git_status
pnpm --silent agent-tools --tool run_checks --args '{"paths":["package.json"]}'
```

## Run the workspace tools together

Run `pnpm agent-tools` at the repository root. In Git work trees the CLI scanner and Node workspace
listings skip ignored files and directories before analysis, including nested rules and local excludes.
Tracked files and unignored new files remain eligible. Explicit file reads are separate from discovery.
If Git cannot load exclusions inside a work tree, scanning stops. Outside Git the ordinary walker
exclusions apply. The scan summary records ignored files and pruned directories separately. Use `--root <directory>` to select a workspace and
`--out <directory>` to change the default `scan-out` destination. The command runs file listing,
the ranked map, Git status, diff, history, code size, scanning, architecture checks and duplicate detection.
The last three share the whole-repository scan. Map and file listing retain their own limits.

Read `agent-tools.json` for per-tool status and counts and `findings.json` for scan details.
A failed tool makes the command exit unsuccessfully. Missing inputs and unavailable providers
are reported separately. Batch results summarize calls, so call a tool individually for its full output.

`code-health.json` holds repository totals for cyclomatic complexity and memory risk, and the 25 highest-ranked files each
for complexity, memory and modeled growth. Test files are left out, by the same `isProductionCodePath` rule as the code size metric. `findings.json` gets a `high-complexity` warning when a file's worst function
scores above 25 and an error above 50, plus `memory-lifetime` and `memory-queue` warnings at each site. Growth, allocation and
materialization sites are too common to list, so they appear only as counts. Memory and growth are structural estimates from
syntax, not measured heap. The performance analyzer reads at most 64000 characters per file and stops at fixed limits on scopes, operations and findings.
Files it cannot read are listed under `unmeasured` with the reason and keep their complexity score. Counts from truncated files are
lower bounds. The bounded `workspace__scan` does not include these checks.

Pass `pnpm agent-tools --inputs inputs.json` to include calls that need arguments. For example,
save the following as `inputs.json`.

```json
{
  "workspace__evaluate_improvement": {"metrics":[{"name":"ms","before":20,"after":10}],"remaining":1},
  "workspace__run_guards": {"calls":[{"tool":"list_files","args":{},"data":{"ok":true}}]},
  "workspace__analyze_run_efficiency": {"trace":{"spans":[{"stage":"start","ms":2,"startedAt":0,"step":0}]}}
}
```

External agents call `workspace__run_all` with that object under `inputs`. Supply `projectRoot`
once at the top level when required by the host. MCP scans use the host's bounded workspace snapshot.
Discover supported inputs with `tools/list`. These can include `search`, `read_file`, `symbol`,
`outline`, `find`, `graph`, `references`, `dossier`, `compress`, CPU profiles and run deltas.
Use the `workspace__` prefix on every key. Guard replay observes recorded results without executing
the recorded actions. Browser actions, external services, writes and session-specific actions
require separate calls.

To expose a runtime definition, set its `workspace` metadata and declare required capabilities.
Only reviewed read tools can opt into `batch` as `auto` or `input`. Workspace-specific adapters
and host opt-ins are registered in `src/workspace-mcp/index.ts`.

## Tool ownership

Import these subpaths from `@builderforce/agent-tools`. The root stays usable in a browser or Worker.

| Subpath | Shared responsibility | Host responsibility |
| --- | --- | --- |
| `/browser` | Tab and element contracts, schemas, execution, untrusted page fencing and safety classification | Bind the tab port, current session, approvals, task storage and action ledger |
| `/builtin` and `/builtin/definitions` | Catalog order, static metadata, cloud selection, aliases, argument coercion and dispatch | Bind tenant-scoped handlers, service-specific schema values, identity, permissions and audit |
| `/workspace-mcp` | Node workspace MCP catalog, protocol adapter, session delta and capability checks | Resolve authorized workspace roots and supply optional services |
| `/run-guards` | Progress, evidence, review and completion checks | Persist per-run state and enforce decisions |
| `/code-shield` | Security profiles, detectors, scoring and SARIF | Select the profile and provide the input |

For an external agent, use `createWorkspaceMcpServer(createWorkspaceMcpTools(resolve, options))`.
A host with a connected browser session can append `createBrowserMcpTools(host)` to that list.
The MCP server asks the host to approve each browser call, including reads. Keep the server scoped to
the authorized session. The authenticated platform MCP gateway continues to bind the API handlers.

## Scan a workspace

Use `/scan --scope repo --rules sync-io --paths src,tests` in chat. With filters the composer runs the shared scan directly. Without filters the editor and web workspace composers also run their existing lint and coverage reports. The separate `/scan-fix` command can change files.

An MCP client can pass the following arguments to `workspace__scan`.

```json
{"scope":"repo","rules":["sync-io"],"paths":["src"]}
```

The default `repo` scope runs static repository rules plus the product checks in Code Shield's PR profile. The `product` scope selects that profile alone. Paths select files and subdirectories. Cold scans build a graph for god modules, partition violations and static relative import cycles. The graph covers the selected snapshot. External analyzer reports and diff-only rules require additional inputs. The workspace scan reads up to 500 candidate files, stops taking new files after four million source characters and returns up to 100 findings. Check `skipped`, `remaining`, `syntaxErrors` and `truncated` before treating results as complete. Narrow the paths for large trees.

## Compare snapshots

Pass the following arguments to `workspace__analyze_run_delta`.

```json
{"files":[{"path":"src/a.ts","before":null,"after":"export const a = 1;"}]}
```

Use null for a missing side and an empty string for an empty file. The limit is 100 unique files and one million total source characters. For a large result, resend the inputs with `offset: 0`, follow `nextOffset` until null and join the returned JSON fragments. Set `includeSourcePerformance` to request per-file structural estimates.

## Check runtime performance

Run `node packages/agent-tools/src/scan/node/runtimePerformance.mjs <trusted-fixture.mjs>` on Node 24 or call `scanRuntimePerformance(path)` from `@builderforce/agent-tools/node-scan`. Only use reviewed fixtures. They execute with the caller's permissions in a fresh Node process. The CLI prints JSON and exits unsuccessfully on findings or fixture errors.

Export `startup` with a name, module limit (`limit`) and async `run()` that imports the application lazily. Alternatively or additionally export `queries`, each with a name, increasing numeric sizes `small` and `large`, and `prepare(size)` returning `{ run, verify }`. Hold selected results constant while increasing unrelated data. The scanner counts numeric-length typed-array allocations and yields while consuming the synchronous iterator from `run()`. Use `verify(result)` to assert correctness outside measurement.

Agents with the run efficiency tool can pass the report's `metrics` as `performance.runtime` to `analyze_run_efficiency`. The same three rules evaluate the supplied counts. The read-only tool accepts measurements only and never loads a fixture.

## Find CPU hotspots

Give the runtime or workspace MCP a V8 profile saved inside the selected workspace. The tool reads data only. It accepts up to 4 MiB per file where the host supports it. The default result includes ten hotspots, with a maximum of 25.

```json
{"profile":"profiles/current.cpuprofile","before":"profiles/previous.cpuprofile","limit":10}
```

For example, capture a trusted Node workload with `node --cpu-prof --cpu-prof-dir=profiles app.mjs`. Supply the generated filename to the tool. The runtime returns a ranked subset with `truncated: true` when the full result would exceed its output budget.

Use the same workload and sampling settings for comparisons. The tool counts active samples, excludes idle and unattributed program time, and assigns regex samples to their direct callers. It reports named functions, V8 line numbers, shares and suggested investigations. Transpiled code may have generated line numbers. Changes are percentage points of sampled work, so measure wall time separately. A single V8 profile covers one isolate. For the scanner, use a serial run to include file processing in the main profile.

From the repository root, the local CLI accepts explicit paths, including larger profiles. The second path is optional.

```sh
node packages/agent-tools/src/scan/node/analyzeCpuProfile.mjs current.cpuprofile previous.cpuprofile
```

## Whole-repository checks

From the repository root, run `node scripts/scan-codebase.mjs --root . --out scan-out`. The Node host adds syntax-based duplicate analysis. The default six jobs read files concurrently and distribute parsing, fingerprints, product checks and graph extraction over workers. The parent combines facts in source order before resolving cycles, duplicates and project checks across folders. Use `--jobs 1 --no-cache` for a serial reference run.

A repeat local scan of this repository reuses the previous report in the same output directory only when the ordered paths and contents, profile, runtime and lockfile match and all four JSON reports pass checksum verification. Any change triggers full analysis. CI, baseline operations, other roots and scoped scans bypass reuse. Use `--no-cache` to force a fresh run. The `timingsMs` entries in `meta.json` overlap when stages run concurrently.

Use `--baseline <file>` to fail on new finding keys. Only add `--update` when deliberately replacing the baseline. Keys include analyzer, rule, file and line, so moved lines can change the comparison.

The runtime-neutral engine is exported at `@builderforce/agent-tools/scan` and `@builderforce/agent-tools/run-delta`. Node-only infrastructure lives behind `@builderforce/agent-tools/node-scan`. Only trusted repository manifests register executable guard scripts. Agent callers cannot supply shell commands or register scripts through these tools.

## Other reviewed tools

- `analyze_codebase` runs external analyzers and saves artifacts. Workspace MCP exposes it as an opt-in write named `workspace__analyze`.
- `analyze_run_efficiency` needs a live run trace. The runtime injects it. An external workspace client has no implicit access to a run.
- `workspace__session_delta` requires a host that captures session history. Snapshot comparison works without that history.
- Code Shield provides reusable product rules. Run Guards contains runtime policy and change tracking. The shared tools expose analysis without exposing policy mutation or arbitrary command execution.

### Project guard integration

The API and frontend manifests export their file rules alongside the command checks. CI, pre-push and the frontend edit hook use the same Node runner. It walks each selected source tree once for the file rules, passes one oxc program per candidate to the syntax checks, and reports violations with their file and line. In the whole-tree CLI the duplicate detector shares its parse with the syntax and graph checks. The browser and Worker use Babel's ESTree adapter.

The API manifest batches 41 checks and the frontend batches 27. Both share the silent-catch checks. The portable rules cover schema drift, table ownership, tool declarations, execution boundaries, i18n, architecture and UI conventions. Use `/scan --rules empty-catch --paths api/src` to inspect a subset. Agent scans show all matching sites. CI compares them against project baselines. The runner adapts existing count and adjudication baselines to the common comparison. A site key records the analyzer, rule, relative path and line. Repeated sites on one line have an occurrence suffix.

Use `node scripts/check-silent-catches.mjs --update-baseline` or `node frontend/scripts/check-raw-storage.mjs --update` after removing violations. These commands refuse new sites. A scoped silent-catch update preserves the other source trees. The API request-body check has a zero allowance.

The [Node registry](src/scan/node/guardReport.mjs) records the required host capabilities for 16 additional checks. The [manifest test](../../scripts/scanSnapshot.test.mjs) requires every source check to register a snapshot rule and every host check to declare its dependency. Those commands execute only through trusted local manifests. They are unavailable through the read-only agent action.
