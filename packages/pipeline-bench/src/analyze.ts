/**
 * Everything the CLI does after the surfaces have run: read the records each surface's suite wrote, fingerprint them,
 * compare surfaces (§6) and each surface's repeats (D5), name a selected surface missing from a cell, aggregate (§7), gate
 * against the baseline (budgets, and findings not already known), and render. One pure step (`analyze`) behind one I/O step
 * (`readRecords`), so the whole verdict is testable without running a surface.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkBudgets, type Baseline, type BudgetBreach } from "./baseline.js";
import { consistencyFindings, durableStoreFindings, missingSurfaceFindings, recordingFindings, repeatPathFindings, stepBoundaryFindings, type ConsistencyFinding, type ConsistencyRules } from "./consistency.js";
import type { BenchMode, BenchPrompt, Fingerprint } from "./contract.js";
import { fingerprint } from "./fingerprint.js";
import { ratchetFindings, type FindingRatchet } from "./knownFindings.js";
import type { MachineSpeed } from "./machineSpeed.js";
import { buildReport, recordCells, type BenchRecord, type BenchReport } from "./report.js";
import { renderMarkdown } from "./reportMarkdown.js";
import { runsOn } from "./suite.js";

/** A surface's row in `benchTargets.json`. */
export interface BenchTarget {
  dir: string;
  suite: string;
  /** `false`: reported, not held to the consistency check. */
  parity?: boolean;
}

const sortedDirs = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : []);

/** Every record under `<out>/<surface>/<promptId>/<n>.json`, in surface, prompt, run order. */
export function readRecords(out: string): BenchRecord[] {
  const records: BenchRecord[] = [];
  for (const surface of sortedDirs(out)) {
    for (const prompt of sortedDirs(join(out, surface))) {
      const dir = join(out, surface, prompt);
      const files = readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
      for (const file of files) records.push(JSON.parse(readFileSync(join(dir, file), "utf8")) as BenchRecord);
    }
  }
  return records;
}

/** Every repeat of every cell fingerprinted, in the surface's canonical tool names. */
function repeatFingerprints(records: readonly BenchRecord[], prompts: readonly BenchPrompt[], rules?: Pick<ConsistencyRules, "surfaces">): Fingerprint[][] {
  const byId = new Map(prompts.map((p) => [p.id, p]));
  return recordCells(records).flatMap((cell) => {
    const prompt = byId.get(cell[0]!.run.promptId);
    if (!prompt) return [];
    const toolNames = rules?.surfaces[cell[0]!.run.surface]?.toolNames;
    return [cell.map((r) => fingerprint(prompt, r.run, r.stop, toolNames))];
  });
}

/**
 * A cell's fingerprint: the first repeat's path and helpers, accepted only when EVERY repeat was, with the WORST repeat's count of
 * missing durable saves (absent when no repeat missed one).
 */
function cellFingerprint(repeats: readonly Fingerprint[]): Fingerprint {
  const missing = Math.max(...repeats.map((fp) => fp.missingDurableSaves ?? 0));
  return { ...repeats[0]!, accepted: repeats.every((fp) => fp.accepted), ...(missing > 0 ? { missingDurableSaves: missing } : {}) };
}

/** One fingerprint per (prompt, surface). */
export function cellFingerprints(records: readonly BenchRecord[], prompts: readonly BenchPrompt[], rules?: Pick<ConsistencyRules, "surfaces">): Fingerprint[] {
  return repeatFingerprints(records, prompts, rules).map(cellFingerprint);
}

export interface BenchVerdict {
  report: BenchReport;
  fingerprints: Fingerprint[];
  /** Every finding of the run: across surfaces, across repeats, and missing cells. */
  findings: ConsistencyFinding[];
  /** The findings split against `baseline.json` `knownFindings`: only `unknown` ones fail. */
  ratchet: FindingRatchet;
  breaches: BudgetBreach[];
  markdown: string;
  /** An unknown finding or a budget breach fails the bench; live mode is reported only and never fails. */
  failed: boolean;
}

export function analyze(input: {
  mode: BenchMode;
  records: readonly BenchRecord[];
  prompts: readonly BenchPrompt[];
  rules: ConsistencyRules;
  baseline: Baseline;
  /** Surfaces reported but not compared (`parity: false`). */
  nonParity?: ReadonlySet<string>;
  /** The surfaces that were selected to run: each must have a cell for every prompt it runs. */
  surfaces?: readonly string[];
  /** The machine the run was measured on: its speed factor scales the ms budgets. */
  machine?: MachineSpeed;
}): BenchVerdict {
  const compared = (surface: string) => !input.nonParity?.has(surface);
  const report: BenchReport = { ...buildReport(input.mode, input.records), ...(input.machine ? { machine: input.machine } : {}) };
  const repeats = repeatFingerprints(input.records, input.prompts, input.rules);
  const fingerprints = repeats.map(cellFingerprint);
  const parityFingerprints = fingerprints.filter((fp) => compared(fp.surface));
  const expected = Object.fromEntries(input.prompts.map((p) => [p.id, (input.surfaces ?? []).filter((s) => compared(s) && runsOn(p, s))]));
  const comparedRuns = input.records.map((r) => r.run).filter((run) => compared(run.surface));
  const findings = [
    ...consistencyFindings(parityFingerprints, input.rules),
    ...repeats.filter((cell) => compared(cell[0]!.surface)).flatMap((cell) => repeatPathFindings(cell, input.rules)),
    ...missingSurfaceFindings(parityFingerprints, expected),
    ...recordingFindings(comparedRuns, input.rules),
    ...durableStoreFindings(comparedRuns, input.rules),
    ...stepBoundaryFindings(comparedRuns, input.rules),
  ];
  const ratchet = ratchetFindings(findings, input.baseline.knownFindings);
  const breaches = checkBudgets(report, input.baseline);
  return {
    report, fingerprints, findings, ratchet, breaches,
    markdown: renderMarkdown(report, findings, breaches, ratchet, input.baseline),
    failed: input.mode !== "live" && (ratchet.unknown.length > 0 || breaches.length > 0),
  };
}
