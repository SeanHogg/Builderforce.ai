/**
 * A session's change set: the working tree of ONE repository versus a baseline, as the engine's file rows (`sessionChangeSet.ts`
 * holds the pure half, `sessionPaths.ts` the scope). Two baselines, one row format:
 *
 *   - a git COMMIT: tracked changes (`git diff --name-status -z --no-renames <commit>`) plus untracked, non-ignored files IN
 *     SCOPE (an untracked file outside the session's scope is never listed nor read);
 *   - a RUN's captured baseline: the working tree's dirty files fingerprinted, diffed against the baseline's by
 *     `attributeRunChanges` — THE function run finalization (`runChangeSets.ts`) uses, so a file dirty at start compares against
 *     its pre-image and a file the run left as it found it is not a change.
 *
 * Fingerprints are `fingerprintFile`'s (the same content hash finalization stamps). Nothing is written or stored. Each read
 * checks `signal` between steps: an aborted measurement stops here.
 */

import { runGit } from "@builderforce/agent-tools/node-git-history";
import { parsePorcelain, repoFilePath } from "../git/gitChangeModel";
import { attributeRunChanges, fingerprintFiles, REPO_GIT_TIMEOUT_MS, type ChangeSetRepoBaseline } from "../run/runChangeBaseline";
import { mergeChanges, parseNameStatusZ, parseUntrackedZ, sessionRows } from "./sessionChangeSet";
import type { SessionScope } from "./sessionPaths";
import type { ChangeSetFileView } from "./sideTexts";

/** Output past this fails the read: a session of this size is not a session. */
const LIST_MAX_BUFFER = 64 * 1024 * 1024;

async function gitOut(repoRoot: string, args: string[]): Promise<string> {
  const run = await runGit(repoRoot, args, { timeoutMs: REPO_GIT_TIMEOUT_MS, maxBuffer: LIST_MAX_BUFFER });
  if (run.stdout === undefined) throw new Error(`git ${args[0]} failed (${run.failure ?? "error"})`);
  return run.stdout;
}

/** The working tree versus `commit`, as rows. Throws when git cannot list it (the caller reports it). */
export async function rowsAgainstCommit(repoRoot: string, commit: string, scope: SessionScope, signal?: AbortSignal): Promise<ChangeSetFileView[]> {
  const [tracked, others] = await Promise.all([
    gitOut(repoRoot, ["diff", "--name-status", "-z", "--no-renames", commit]),
    gitOut(repoRoot, ["ls-files", "--others", "--exclude-standard", "-z"]),
  ]);
  signal?.throwIfAborted();
  const untracked = parseUntrackedZ(others).filter((c) => scope.has(c.relativePath));
  const changes = mergeChanges(parseNameStatusZ(tracked), untracked);
  // Only the session's own files are read: everything else is `outside-run` and needs no hash.
  const present = changes.filter((c) => c.status !== "deleted" && scope.has(c.relativePath));
  const hashes = await fingerprintFiles(present.map((c) => repoFilePath(repoRoot, c.relativePath)));
  signal?.throwIfAborted();
  const fingerprints = new Map(present.map((c, i) => [c.relativePath, hashes[i]] as const));
  return sessionRows(changes, fingerprints, scope.has);
}

/** The working tree versus a run's own baseline, exactly as finalization attributes it. Throws when git cannot list it. */
export async function rowsAgainstBaseline(
  repoRoot: string, baseline: Pick<ChangeSetRepoBaseline, "files">, scope: SessionScope, signal?: AbortSignal,
): Promise<ChangeSetFileView[]> {
  const status = await gitOut(repoRoot, ["status", "--porcelain=v1", "--untracked-files=all"]);
  signal?.throwIfAborted();
  const pending = parsePorcelain(status, repoRoot);
  const hashes = await fingerprintFiles(pending.map((c) => c.path));
  signal?.throwIfAborted();
  const changes = attributeRunChanges(
    baseline.files, pending.map((c, i) => ({ relativePath: c.relativePath, status: c.status, hash: hashes[i] })),
  );
  return changes.map((c): ChangeSetFileView => ({
    path: c.relativePath, status: c.status,
    ...(c.beforeHash ? { beforeHash: c.beforeHash } : {}), ...(c.afterHash ? { afterHash: c.afterHash } : {}),
    attribution: !scope.has(c.relativePath) ? "outside-run" : c.attribution,
  }));
}
