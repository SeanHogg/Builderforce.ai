/**
 * The pure half of a SESSION's change set (`sessionDelta.ts`): git's name-status and file-list output as changes, and each
 * change attributed the way the engine reads it. No I/O.
 *
 * A session's files are those in its scope (`sessionPaths.ts`); every other file changed since the base is `outside-run`, so
 * the delta excludes it from the verdicts.
 */

import type { ChangeSetFileView } from "./sideTexts";

/** One changed file: repo-relative POSIX path and a status in the change-set vocabulary (`PendingChangeStatus`). */
export interface SessionChange {
  relativePath: string;
  status: "added" | "modified" | "deleted" | "typechange" | "conflict" | "untracked";
}

const NAME_STATUS: Readonly<Record<string, SessionChange["status"]>> = {
  A: "added", M: "modified", D: "deleted", T: "typechange", U: "conflict",
};

/** `git diff --name-status -z --no-renames` output: `<status>\0<path>\0` pairs. A letter git adds later reads as `modified`. */
export function parseNameStatusZ(out: string): SessionChange[] {
  const tokens = out.split("\0");
  const changes: SessionChange[] = [];
  for (let i = 0; i + 1 < tokens.length; i += 2) {
    const status = tokens[i]!.trim();
    const relativePath = tokens[i + 1]!;
    if (!status || !relativePath) continue;
    changes.push({ relativePath, status: NAME_STATUS[status[0]!] ?? "modified" });
  }
  return changes;
}

/** `git ls-files --others --exclude-standard -z` output as untracked changes. */
export function parseUntrackedZ(out: string): SessionChange[] {
  return out.split("\0").filter(Boolean).map((relativePath) => ({ relativePath, status: "untracked" as const }));
}

/**
 * Tracked and untracked changes as one sorted list, one row per path (the tracked row wins). A path git reports deleted AND
 * untracked (`git rm --cached`: gone from the index, still on disk) is present: it is `modified` against the base.
 */
export function mergeChanges(tracked: readonly SessionChange[], untracked: readonly SessionChange[]): SessionChange[] {
  const byPath = new Map<string, SessionChange>();
  for (const change of untracked) byPath.set(change.relativePath, change);
  for (const change of tracked) {
    byPath.set(change.relativePath, change.status === "deleted" && byPath.has(change.relativePath)
      ? { relativePath: change.relativePath, status: "modified" } : change);
  }
  return [...byPath.values()].sort((a, b) => (a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0));
}

/**
 * A change as the engine's file row. `fingerprints` carries each file's AFTER fingerprint (`sha256:<hex>`, absent for a deleted
 * file); the before hash is read from the base commit by `SideTexts.inputs`. Absent at base (added, untracked) is
 * `run-authored`; present is `run-modified-existing`; outside the session's scope is `outside-run`.
 */
export function sessionRows(
  changes: readonly SessionChange[], fingerprints: ReadonlyMap<string, string | undefined>, inScope: (relativePath: string) => boolean,
): ChangeSetFileView[] {
  return changes.map(({ relativePath, status }) => {
    const afterHash = fingerprints.get(relativePath);
    return {
      path: relativePath, status,
      ...(afterHash ? { afterHash } : {}),
      attribution: !inScope(relativePath) ? "outside-run"
        : status === "untracked" || status === "added" ? "run-authored" : "run-modified-existing",
    };
  });
}
