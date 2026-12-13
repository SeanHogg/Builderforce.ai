/** The checked-in `perf-baseline.json`, loaded for the `*.perfBudget.test.ts` suites: one read, one parse, shared by all of them. */

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { parsePerfBaseline, type PerfBaseline } from "./perfBaseline";

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../perf-baseline.json");

let loaded: PerfBaseline | undefined;

export function perfBaselineForTests(): PerfBaseline {
  loaded ??= parsePerfBaseline(fs.readFileSync(FILE, "utf8"));
  return loaded;
}
