/**
 * The typed loader of `clients/vscode/perf-baseline.json`: THE one source of every performance budget of the VSIX.
 * Both gates read it through here - the deterministic `*.perfBudget.test.ts` suites (vitest) and the measured scenario
 * against the packaged VSIX (`test-integration/perfBaseline.scenario.ts`) - so a number is changed in one place, with its `why`.
 *
 * Pure: it parses and judges; reading the file is the caller's job (a test reads it from disk, the scenario from the path the
 * launcher passes in `BF_PERF_BASELINE`).
 */

/** Every budget the baseline declares. A new budget is added here and in the JSON together; the loader rejects a mismatch. */
export const BUDGET_NAMES = [
  "hostHeapPeakMB", "hostHeapIdleGrowthMB", "eventLoopP99Ms", "eventLoopMaxStallMs", "activationMs",
  "walkExtraFilesVisited", "walkDependencyReads", "planMaxListedFiles", "planHeapAdmitMB",
  "acpLogLinesPer1000", "journalBytesAfterRetention10k", "typingDuringRunP99Ms",
  "eventLoopOverallP99Ms", "activationMaxStallMs", "scanStepP99Ms", "scanMaxStallMs",
  "duplicatesMaxStallMs", "duplicatesMultiLanguageMs", "wasmGrammarBytes",
] as const;

export type BudgetName = typeof BUDGET_NAMES[number];

export interface Budget {
  /** The ceiling: a measured value above it fails. */
  readonly max: number;
  readonly exclusive?: boolean;
  readonly unit: string;
  /** The incident this budget guards. */
  readonly why: string;
}

export interface PerfBaseline {
  readonly version: number;
  readonly budgets: Readonly<Record<BudgetName, Budget>>;
}

/** Parses the baseline's text; throws a message naming the first thing wrong (a gate must never run against a half-read budget). */
export function parsePerfBaseline(text: string): PerfBaseline {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`perf-baseline.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  const root = raw as { version?: unknown; budgets?: Record<string, Partial<Budget> | undefined> } | null;
  if (!root || typeof root !== "object" || typeof root.version !== "number" || !root.budgets || typeof root.budgets !== "object") {
    throw new Error("perf-baseline.json needs a numeric `version` and a `budgets` object");
  }
  const budgets = {} as Record<BudgetName, Budget>;
  for (const name of BUDGET_NAMES) {
    const budget = root.budgets[name];
    if (!budget) throw new Error(`perf-baseline.json is missing the budget "${name}"`);
    if (typeof budget.max !== "number" || !Number.isFinite(budget.max) || budget.max < 0) throw new Error(`budget "${name}" needs a finite \`max\` >= 0`);
    if (typeof budget.unit !== "string" || !budget.unit) throw new Error(`budget "${name}" needs a \`unit\``);
    if (typeof budget.why !== "string" || budget.why.trim().length === 0) throw new Error(`budget "${name}" needs a \`why\` naming the incident it guards`);
    if (budget.exclusive !== undefined && typeof budget.exclusive !== "boolean") throw new Error(`budget "${name}" needs a boolean exclusive flag`);
    budgets[name] = { ...(budget.exclusive ? { exclusive: true } : {}), max: budget.max, unit: budget.unit, why: budget.why };
  }
  const unknown = Object.keys(root.budgets).filter((name) => !(BUDGET_NAMES as readonly string[]).includes(name));
  if (unknown.length > 0) throw new Error(`perf-baseline.json declares budgets the loader does not know: ${unknown.join(", ")}`);
  return { version: root.version, budgets };
}

export interface BudgetRow {
  readonly name: BudgetName;
  readonly measured: number;
  readonly max: number;
  readonly exclusive?: boolean;
  readonly unit: string;
  readonly pass: boolean;
}

/** Judges each measured value against its budget (NaN fails). */
export function judgeBudgets(baseline: PerfBaseline, measured: Partial<Record<BudgetName, number>>): BudgetRow[] {
  const rows: BudgetRow[] = [];
  for (const name of BUDGET_NAMES) {
    const value = measured[name];
    if (value === undefined) continue;
    const { max, unit, exclusive } = baseline.budgets[name];
    rows.push({ name, measured: value, max, unit, exclusive, pass: exclusive ? value < max : value <= max });
  }
  return rows;
}

/**
 * The aggregate of a budget measured over several repetitions of the same phase: the MEDIAN (the mean of the two middle values for
 * an even count). One noisy slice of a shared runner moves one repetition; a real regression moves every one, so it still fails.
 * A NaN repetition (nothing sampled) makes the whole aggregate NaN, which judges as a failure: missing evidence never passes.
 */
export function medianOfRepetitions(samples: readonly number[]): number {
  if (samples.length === 0 || samples.some((value) => !Number.isFinite(value))) return Number.NaN;
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** One table of measured vs budget, pass or fail, for a CI log (printed whether or not the run passes). */
export function formatBudgetTable(rows: readonly BudgetRow[]): string {
  const width = Math.max(6, ...rows.map((row) => row.name.length));
  const line = (a: string, b: string, c: string, d: string): string => `${a.padEnd(width)}  ${b.padStart(12)}  ${c.padStart(12)}  ${d}`;
  const body = rows.map((row) => line(row.name, `${round(row.measured)} ${row.unit}`, `${row.exclusive ? "<" : "<="} ${round(row.max)}`, row.pass ? "PASS" : "FAIL"));
  return [line("budget", "measured", "ceiling", "result"), ...body].join("\n");
}

const round = (value: number): string => String(Math.round(value * 10) / 10);

/** Every failing row of `rows`; empty when the run is within budget. */
export const failedBudgets = (rows: readonly BudgetRow[]): BudgetRow[] => rows.filter((row) => !row.pass);
