# Agent tools for deterministic analysis

The core registry owns the tool definitions. Hosts provide capabilities and decide which tools to offer. External clients such as Codex can use the workspace MCP server in the VS Code extension or the Node gateway. A host must have an open or selected workspace.

| Runtime tool | Workspace MCP | Capability | Input |
| --- | --- | --- | --- |
| `scan` | `workspace__scan` | `repo.read` | Optional `scope`, `rules` and `paths` |
| `analyze_run_delta` | `workspace__analyze_run_delta` | `source.compare` | `files` with a relative path and both text snapshots |

## Scan a workspace

Use `/scan --scope repo --rules sync-io --paths src,tests` in chat. With filters the composer runs the shared scan directly. Without filters the editor and web workspace composers also run their existing lint and coverage reports. The separate `/scan-fix` command can change files.

An MCP client can pass the following arguments to `workspace__scan`.

```json
{"scope":"repo","rules":["sync-io"],"paths":["src"]}
```

The default `repo` scope runs static repository rules plus the product checks in Code Shield's PR profile. The `product` scope selects that profile alone. Paths select files and subdirectories. Index-dependent and diff-only rules require additional inputs. The workspace scan reads up to 500 candidate files, stops taking new files after four million source characters and returns up to 100 findings. Check `skipped`, `remaining` and `truncated` before treating results as complete. Narrow the paths for large trees.

## Compare snapshots

Pass the following arguments to `workspace__analyze_run_delta`.

```json
{"files":[{"path":"src/a.ts","before":null,"after":"export const a = 1;"}]}
```

Use null for a missing side and an empty string for an empty file. The limit is 100 unique files and one million total source characters. For a large result, resend the inputs with `offset: 0`, follow `nextOffset` until null and join the returned JSON fragments. Set `includeSourcePerformance` to request per-file structural estimates.

## Whole-repository checks

From the repository root, run `node scripts/scan-codebase.mjs --root . --out scan-out`. The Node host adds syntax-based duplicate analysis. Parallel `--all` partitions by top-level directory and misses cross-directory duplicates. Use `--baseline <file>` to fail on new finding keys. Only add `--update` when deliberately replacing the baseline. Keys include analyzer, rule, file and line, so moved lines can change the comparison.

The runtime-neutral engine is exported at `@builderforce/agent-tools/scan` and `@builderforce/agent-tools/run-delta`. Node-only infrastructure lives behind `@builderforce/agent-tools/node-scan`. Only trusted repository manifests register executable guard scripts. Agent callers cannot supply shell commands or register scripts through these tools.

## Other reviewed tools

- `analyze_codebase` runs external analyzers and saves artifacts. Workspace MCP exposes it as an opt-in write named `workspace__analyze`.
- `analyze_run_efficiency` needs a live run trace. The runtime injects it. An external workspace client has no implicit access to a run.
- `workspace__session_delta` requires a host that captures session history. Snapshot comparison works without that history.
- Code Shield provides reusable product rules. Run Guards contains runtime policy and change tracking. The shared tools expose analysis without exposing policy mutation or arbitrary command execution.
