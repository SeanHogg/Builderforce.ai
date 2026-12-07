# .builderforce

Workspace knowledge the BuilderForce agent uses for grounding:

- `context.yaml` — detected languages + sub-projects
- `project-map.md` — full directory map
- `architecture.md` — overview summary
- `manifest.json` — the layout version of this folder and which entries are committed or machine-local
- `memory/session/` — per-session notes and run stashes (machine-local, git-ignored)
- `memory/long-term/` — one file per code area of what was learned and where the code is (committed, shared through git clone)

## What is committed

The core files in this folder are committed and shared with everyone who clones the repository: `rules.md`, `rules/`, `hooks.json`, `design/`, `personas/`, `methodology/`, `context.yaml`, `project-map.md`, `architecture.md`, `README.md`, `builderforce.json`, `project.json`, `delta.json`, `partitions.json`, `ignore` and `notes/`.

Machine-local output (caches, logs, diagnostics, indexes, traces, sessions, worktrees, memory/session, locks) is listed in `.builderforce/.gitignore`. BuilderForce keeps the managed block in that file up to date; any lines you add outside the block are kept.

## Team directives

Written by you, not the scan, and shared with everyone who opens the repository:

- `rules.md` — standing instructions the agent follows on every task here
- `hooks.json` — actions at lifecycle points of every run (`stop`, `preTool`, `postTool`, `runEnd`), e.g. `{ "hooks": [{ "on": "stop", "prompt": "Update README.md and DONE.md with the work completed." }] }`. Commands need a one-time approval on each machine. Run **BuilderForce: Edit Workspace Hooks** to start one.

## Folders that contain several repositories

When the open folder is a container of several repositories (not itself a repository), each repository's own `.builderforce/` is read as well (rules, hooks, architecture).
