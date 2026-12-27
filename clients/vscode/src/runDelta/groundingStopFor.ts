/**
 * One top-level run's GROUNDING stop hook (`@builderforce/agent-tools/run-delta` `createGroundingStop`), bound to the editor: every file,
 * file:line and `symbol` the run's final answer cites is resolved against the workspace at `root`, and an answer citing what
 * does not exist gets one repair turn. The answer is model output, so every cited path goes through the root containment check.
 */

import { readFile, stat } from "node:fs/promises";
import * as path from "node:path";
import { resolveInsideRoot } from "@builderforce/agent-tools/node-path";
import { createGroundingStop, type GroundingSources } from "@builderforce/agent-tools/run-delta";
import type { RunStopHook } from "@seanhogg/builderforce-brain-embedded";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { workspaceSymbolIndex } from "../workspace/workspaceSymbols";

/** Touched files read for names the run itself added (the index may not have re-parsed them yet); bounds the reads. */
const MAX_TOUCHED_READ = 100;

// error-logging: a path that cannot be stat-ed (missing, no access) is simply not there — that IS the finding.
const isFile = (abs: string): Promise<boolean> => stat(abs).then((s) => s.isFile(), () => false);

/** The workspace data one grounding check resolves against, built once per check. */
async function groundingSources(root: string, touched: readonly string[]): Promise<GroundingSources> {
  const files = await workspaceSymbolIndex(root, "snapshot").filesUnder();
  const byName = new Map<string, string[]>();
  const declared = new Set<string>();
  for (const file of files) {
    const name = file.path.slice(file.path.lastIndexOf("/") + 1);
    const same = byName.get(name);
    if (same) same.push(path.join(root, file.path));
    else byName.set(name, [path.join(root, file.path)]);
    for (const symbol of file.symbols) declared.add(symbol.name);
  }
  const touchedText = (await Promise.all(
    touched.slice(0, MAX_TOUCHED_READ).flatMap((rel) => {
      const abs = resolveInsideRoot(root, rel);
      // error-logging: a touched file the run deleted has no text to add; its citations are already accepted as touched.
      return abs ? [readFile(abs, "utf8").catch(() => "")] : [];
    }),
  )).join("\n");
  const inside = async (p: string): Promise<string[]> => {
    const abs = resolveInsideRoot(root, p);
    return abs && (await isFile(abs)) ? [abs] : [];
  };
  return {
    // A bare file name may mean any indexed file of that name, or one at the root (non-source files are not indexed).
    resolveFiles: async (p) => (p.includes("/") ? inside(p) : byName.get(p) ?? inside(p)),
    lineCount: async (abs) => (await readFile(abs, "utf8")).replace(/\r?\n$/, "").split(/\r?\n/).length,
    // An empty index cannot vouch for anything: no findings rather than false ones.
    symbolKnown: (name) => (declared.size === 0 ? undefined : declared.has(name) || touchedText.includes(name)),
  };
}

export function groundingStopFor(root: string | undefined): RunStopHook {
  return createGroundingStop({
    sources: async (touched) => (root ? groundingSources(root, touched) : undefined),
    onError: (error) => hostLog(`[grounding] citation check: ${messageOf(error)}`),
  });
}
