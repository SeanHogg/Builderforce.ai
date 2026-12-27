/**
 * workdirStandards — the measurement behind one bench run's engineering-standards ledger (docs/specs/engineering-standards.md §2.5
 * item 3): the run's fixture workdir is compared with the suite's fixture through run-delta's public static entry
 * (`staticSessionDelta`, the cloud's code-health measure), and the ledger is built by run-delta's `sessionStandardsLedger` over
 * agent-tools' `ENGINEERING_STANDARDS` (its pure `./standards` subpath, so the bench never loads the tool contract's root and
 * its `@seanhogg/builderforce-memory/tool-contract` import), the same report → ledger step `summarizeRunDelta` stores. Every finding is kept
 * (`ALL_SESSION_FINDINGS`), as the stored summary keeps them: a standard whose only finding is past the session's page is never
 * read as passed. Loaded only by `standardsScope.ts`, inside a suite run. Node-only.
 */

import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { ENGINEERING_STANDARDS } from "@builderforce/agent-tools/standards";
import { isInSkippedDir, toPosixPath } from "@builderforce/code/walk";
import { ALL_SESSION_FINDINGS, ledgerRuleIds, sessionStandardsLedger, staticSessionDelta, type StandardsLedgerRow } from "@builderforce/agent-tools/run-delta";

/** Every file under `root`, as a posix path relative to it, outside the one workspace skip list. */
async function filesUnder(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => toPosixPath(relative(root, join(entry.parentPath, entry.name))))
    .filter((path) => !isInSkippedDir(path));
}

/** A file's text, or null when that side has no such file (added or deleted by the run). */
async function textOf(root: string, path: string): Promise<string | null> {
  try {
    return await readFile(join(root, path), "utf8");
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === "ENOENT") return null;
    throw error;
  }
}

/** The ledger of the run that turned `fixtureRoot` into `root`: every file on either side, measured by run-delta. */
export async function workdirLedger(fixtureRoot: string, root: string): Promise<StandardsLedgerRow[]> {
  const [before, after] = await Promise.all([filesUnder(fixtureRoot), filesUnder(root)]);
  const paths = [...new Set([...before, ...after])].sort();
  const report = await staticSessionDelta(
    paths, { before: (path) => textOf(fixtureRoot, path), after: (path) => textOf(root, path) }, undefined,
    { limit: ALL_SESSION_FINDINGS, coverage: ledgerRuleIds(ENGINEERING_STANDARDS) },
  );
  return sessionStandardsLedger(report, ENGINEERING_STANDARDS);
}
