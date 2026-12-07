# Open branch review — 2026-12-07

What is open across the three repositories, what is known so far, and how to split the work across agents. Every file named below is in this folder (`docs/branch-review/2026-12-07/` in Builderforce.ai). It covers all three repositories; the webcontainers and memory sections apply to those repos.

## Ground rules (every agent)

- **Never use the shared checkouts** `c:\code\other\Builderforce.ai`, `builderforce-webcontainers` or `builderforce-memory`. Other sessions have uncommitted work in them. Do every merge in a throwaway worktree:
  `git worktree add --detach <tmp> origin/main`
  Remove it afterwards with `git worktree remove --force <tmp>`.
- **Who can merge.**
  - `gh` is signed in as `ceshuniversal`, which cannot merge PRs (`MergePullRequest` is refused).
  - Pushing a merge commit straight to `main` with git was refused in this session by the permission policy.
  - Before any agent starts, the person must do one of these:
    - grant `ceshuniversal` write or maintain access on the three repos, or
    - sign `gh` in as the repo owner (`gh auth login`), or
    - explicitly allow agents to `git push origin HEAD:main`.
- **"Merges cleanly" is not "should merge."** Most task branches are cloud-agent branches from June to October, 1,000 to 5,000 commits behind `main`. Their work was usually landed another way: squash-merged, redone, or superseded. Merge a branch only when all of the following hold:
  1. Its diff against the merge base adds something `main` does not have.
  2. That change still makes sense against today's code (read it).
  3. The repo's focused type check and tests pass on the merged tree.
- **Branch hygiene.**
  - Delete a branch only when its change is already in `main` (`noop`), or when you have recorded it as obsolete in your report.
  - Never delete a branch that backs an open PR.
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (your model's line).

## How to classify a branch (read-only)

`triage.sh <repo-path>` prints one line per unmerged branch:
- **`noop`**: merging changes nothing, because the branch's content is already in `main`. Safe to delete.
- **`clean <stat>`**: merges without textual conflict and changes files. Needs review.
- **`conflict`**: needs a rebase or a manual merge, or is obsolete.

It uses `git merge-tree --write-tree`, so no working tree is touched. To run it on one batch, swap its branch source for the batch file:

```bash
cd <repo> && main_tree=$(git rev-parse origin/main^{tree})
while read b; do out=$(git merge-tree --write-tree --no-messages origin/main "origin/$b"); rc=$?
  t=$(echo "$out" | head -1)
  [ $rc -ne 0 ] && echo "conflict $b" && continue
  [ "$t" = "$main_tree" ] && echo "noop $b" || echo "clean $b $(git diff --shortstat origin/main $t)"
done < task-batch-NN.txt
```

`triage-partial.txt` holds the first 83 Builderforce.ai branches the full run classified: 61 `clean`, 22 `conflict`.

## Builderforce.ai

### Open PRs (6)

| PR | Branch | Checks | State | Recommendation |
|---|---|---|---|---|
| #923 | dependabot `ws` 8.21.0→8.23.1 (`packages/tui`) | all green | mergeable, clean | Merge |
| #917 | `codex/green-release`: "Restore green release verification" (5 ahead, 555 behind) | 1 failing, 35 passing | unknown | Rebase on `main`, fix the one failing check, then merge |
| #924 | dependabot `node-forge` 1.4.4 (`clients/vscode`) | 5 failing | unknown | Rebase (`@dependabot rebase` from an account with write access); merge if green |
| #922 | dependabot `cross-spawn` 7.1.2 (`clients/vscode`) | 5 failing | unknown | Same as #924 |
| #920 | dependabot `tar` 7.5.24 (`clients/vscode`) | 6 failing | unknown | Same as #924 |
| #921 | dependabot `tar` 7.5.24 (`studio`) | 16 failing | unknown | Same; if still red, read the failure before merging |

The vscode dependabot failures share a pattern (5 or 6 failing, the rest skipped). Check whether one root cause, likely the lockfile or the branch's age, explains all of them before treating them one by one.

### Named branches without a PR (12)

`ahead` and `behind` count commits relative to `origin/main`.

| Branch | Ahead | Behind | Last commit | Note |
|---|---|---|---|---|
| `fix/tar-auto-decompress` | 1 | 148 | 2026-12-02 | Recent: review and merge |
| `wc-neighbor-readiness` | 1 | 210 | 2026-12-01 | Recent: review and merge |
| `wc-runtime-observability-training` | 2 | 259 | 2026-12-01 | Recent: review and merge |
| `dependabot/.../frontend/isomorphic-git-1.38.6` | 1 | 1085 | 2026-11-09 | Its PR is closed; prefer a fresh bump on `main` |
| `ws3-cloud-adapter` | 1 | 1678 | 2026-10-28 | The `ws3`/`ws4`/`ws5` adapters go together; check whether `main` already has them |
| `ws4-adapters` | 1 | 1678 | 2026-10-28 | |
| `ws5-onprem-adapter` | 4 | 1678 | 2026-10-28 | |
| `ticket/4489-worker-files-test-auth` | 1 | 2045 | 2026-10-13 | Likely superseded: verify |
| `ticket/4602-patch-schedule-report-type` | 1 | 2029 | 2026-10-13 | Likely superseded: verify |
| `work/platform-residuals` | 6 | 3329 | 2026-08-19 | Old: verify |
| `codex/keep-selected-assignee-visible` | 2 | 3594 | 2026-08-10 | Old: verify |
| `copilot/fix-404-error-on-site` | 2 | 5114 | 2026-03-10 | Very old: likely obsolete |


### Cloud-agent task branches (937)

All are `builderforce/task-<id>`, created by cloud-agent runs. They are split into 8 batches of about 115–120, one per agent:

| Batch file | Branches | Range |
|---|---|---|
| `task-batch-00.txt` | 120 | task-58 … task-239 |
| `task-batch-01.txt` | 118 | task-240 … task-372 |
| `task-batch-02.txt` | 119 | task-373 … task-588 |
| `task-batch-03.txt` | 119 | task-589 … task-726 |
| `task-batch-04.txt` | 119 | task-727 … task-852 |
| `task-batch-05.txt` | 115 | task-853 … task-1628 |
| `task-batch-06.txt` | 114 | task-1629 … task-5951 |
| `task-batch-07.txt` | 113 | task-5958 … task-7044 |

## builderforce-webcontainers — open PRs (9, all dependabot)

| PR | Bump | Checks | State | Recommendation |
|---|---|---|---|---|
| #10 | `actions/setup-node` 6→7 | green | mergeable, clean | Merge |
| #8 | `smol-toml` 1.4.2→1.9.0 (root) | green | mergeable, clean | Merge |
| #11 | npm minor/patch group (20 updates) | green | conflicting | Ask dependabot to rebase, then merge |
| #9 | `smol-toml` 1.9.0 (`packages/browser`) | failing (4) | mergeable | Probably redundant after #8: close or rebase |
| #7 | `ioredis` 5→6 (major) | 1 failing | unknown | Read the failure; major version, test the Valkey provider |
| #6 | `typescript` 5.9→7.0 (major) | failing (4) | unknown | Needs a real migration; don't merge as is |
| #5 / #4 | `@angular/compiler` and `@angular/core` 20→22 (major) | 1–2 failing | unknown | Move together; read the failures |
| #2 | `actions/upload-artifact` 5→7 | 1 failing | unknown | Read the failure |

## builderforce-memory — open PRs (6, all dependabot, all green)

| PR | Bump | State | Recommendation |
|---|---|---|---|
| #3 | npm minor/patch group (6) | mergeable, clean | Merge |
| #8 | `actions/setup-node` 6→7 | mergeable, clean | Merge |
| #7 | `@jest/globals` 29→30 (major) | conflicting | Rebase; merge with #4 |
| #4 | `jest` and `@types/jest` (major) | conflicting | Rebase; merge with #7 |
| #6 | `@types/node` 20→26 | conflicting | Rebase; check the engines field matches the Node version the package supports |
| #5 | `rimraf` 5→6 (major) | conflicting | Rebase, then merge |

## Suggested agent split

1. **Agent A: dependency PRs (all three repos).** Merge the green, clean ones first: memory #3, #8; webcontainers #10, #8; Builderforce.ai #923. Then rebase the conflicting ones in order and merge as each turns green. Report the major-version bumps that fail, with their errors; don't force them.
2. **Agent B: Builderforce.ai named branches and #917.** The 12 named branches plus `codex/green-release`.
3. **Agents C–J: one `task-batch-NN.txt` each.** For each branch:
   - classify it;
   - delete it if `noop`;
   - for `clean`, read the diff. Merge it if it adds something still wanted and checks pass; otherwise list it as obsolete with a one-line reason;
   - list each `conflict` with the files involved and whether its intent is already in `main`.

Each agent writes `report-<agent>.md` in this folder with one line per branch: `merged | deleted (noop) | obsolete: <reason> | needs-human: <reason>`.
