/**
 * cli.ts — the `import-graph` analyzer entry the hosts launch like any bundled analyzer:
 *
 *   node import-graph.mjs [--config=<file>] [<scope>]
 *
 * It runs in the repository root (the working directory), reads the optional configuration (`ImportGraphConfig`: the
 * layer rules and the excluded paths), graphs `<scope>` (default `.`) and prints the JSON report on stdout. Exit 0 with a
 * report; exit 2 with the reason on stderr when it cannot run (a bad argument or configuration).
 */

import { readFileSync } from "node:fs";
import type { ImportGraphConfig } from "../importGraph.js";
import { buildImportGraph } from "./buildImportGraph.js";

function main(argv: readonly string[]): number {
  let config: ImportGraphConfig = {};
  const positional: string[] = [];
  for (const arg of argv) {
    if (arg.startsWith("--config=")) config = JSON.parse(readFileSync(arg.slice("--config=".length), "utf8")) as ImportGraphConfig;
    else if (arg.startsWith("--")) throw new Error(`unknown option ${arg}`);
    else positional.push(arg);
  }
  if (positional.length > 1) throw new Error(`one scope at most, got ${positional.length}`);
  const { report, parseErrors } = buildImportGraph(process.cwd(), positional[0] ?? ".", config);
  process.stdout.write(JSON.stringify({ ...report, summary: { ...report.summary, parseErrors } }));
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`import-graph: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 2;
}
