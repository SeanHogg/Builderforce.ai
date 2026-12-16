/**
 * `pnpm --dir packages/pipeline-bench bench [--mode replay|record|live] [--surface …] [--prompt …] [--runs N] [--out dir] [--model id] [--update-baseline [--triage]]`
 *
 * For each selected surface (rows of `benchTargets.json`, DATA, no branch per surface) the CLI runs that package's OWN vitest on
 * its one-line bench suite with the bench env set, then reads every record the suites wrote and hands them to `analyze`:
 * fingerprints, consistency, p50/p95, budget gate. It writes `bench-report.json` and `bench-report.md` and exits non-zero on a
 * consistency finding `baseline.json` does not already know, a budget breach, a suite that could not run or a surface that
 * wrote no record. Relative `--out` and `PIPELINE_BENCH_CASSETTES` are resolved against the caller's cwd before any suite is
 * spawned (each suite runs in its own package dir). All I/O is a port, so the orchestration is tested whole.
 */

import { parseArgs } from "node:util";
import { join, resolve } from "node:path";
import { analyze, readRecords, type BenchTarget } from "./analyze.js";
import { updatedBaseline, type Baseline } from "./baseline.js";
import { BENCH_ENV, CASSETTE_DIR, DEFAULT_RUNS, SUITE_DIR } from "./benchSuiteRunner.js";
import type { CassetteStore } from "./cassetteStore.js";
import { consistencyRules, type StepOwners, type SurfaceProfile } from "./consistency.js";
import type { BenchMode } from "./contract.js";
import { updatedKnownFindings } from "./knownFindings.js";
import { loadSuite, runsOn } from "./suite.js";

export interface CliOptions {
  mode: BenchMode;
  surfaces?: string[];
  prompts?: string[];
  runs: number;
  out: string;
  model?: string;
  updateBaseline: boolean;
  /** With `updateBaseline`: write findings with no divergence id (empty, for the coordinator to triage) instead of refusing. */
  triage?: boolean;
  /** Absolute: where every suite reads and writes cassettes. */
  cassettes?: string;
}

export interface CliPorts {
  repoRoot: string;
  /** The caller's working directory: relative paths are resolved against it. */
  cwd: string;
  /** The caller's environment (`PIPELINE_BENCH_CASSETTES`). */
  env: Readonly<Record<string, string | undefined>>;
  /** Run one command in `cwd` with `env` added; resolves to its exit code. */
  run(command: string, args: readonly string[], options: { cwd: string; env: Record<string, string> }): Promise<number> | number;
  readJson<T>(file: string): T;
  writeText(file: string, text: string): void;
  /** Empty `dir` (the run's output) before the suites write into it. */
  resetDir(dir: string): void;
  /** The cassette store at an (absolute) root. */
  cassettes(root: string): CassetteStore;
  log(line: string): void;
}

const MODES: readonly BenchMode[] = ["replay", "record", "live"];
const list = (values: string[] | undefined): string[] | undefined => {
  const flat = values?.flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean);
  return flat?.length ? flat : undefined;
};

export function parseCliArgs(argv: readonly string[], defaultOut: string): CliOptions {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      mode: { type: "string", default: "replay" },
      surface: { type: "string", multiple: true },
      prompt: { type: "string", multiple: true },
      runs: { type: "string" },
      repeat: { type: "string" },
      out: { type: "string" },
      model: { type: "string" },
      "update-baseline": { type: "boolean", default: false },
      triage: { type: "boolean", default: false },
    },
  });
  const mode = values.mode as BenchMode;
  if (!MODES.includes(mode)) throw new Error(`--mode must be one of ${MODES.join(", ")}`);
  const runs = Number(values.runs ?? values.repeat ?? DEFAULT_RUNS);
  if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs must be a whole number of at least 1");
  if (values["update-baseline"] && mode !== "replay") throw new Error("--update-baseline writes replay budgets; run it with --mode replay");
  if (values.triage && !values["update-baseline"]) throw new Error("--triage only applies to --update-baseline");
  const surfaces = list(values.surface);
  const prompts = list(values.prompt);
  return {
    mode, runs, out: values.out ?? defaultOut, updateBaseline: values["update-baseline"] ?? false,
    ...(surfaces ? { surfaces } : {}), ...(prompts ? { prompts } : {}), ...(values.model ? { model: values.model } : {}),
    ...(values.triage ? { triage: true } : {}),
  };
}

/** The selected targets, in `benchTargets.json` order; an unknown surface is an error, never a silent skip. */
export function selectTargets(targets: Record<string, BenchTarget>, selected?: readonly string[]): [string, BenchTarget][] {
  const unknown = (selected ?? []).filter((s) => !targets[s]);
  if (unknown.length) throw new Error(`unknown surface(s): ${unknown.join(", ")} (known: ${Object.keys(targets).join(", ")})`);
  return Object.entries(targets).filter(([surface]) => !selected || selected.includes(surface));
}

/** The env each surface's vitest runs its bench suite with. */
export function suiteEnv(options: CliOptions): Record<string, string> {
  return {
    [BENCH_ENV.out]: options.out,
    [BENCH_ENV.runs]: String(options.runs),
    [BENCH_ENV.mode]: options.mode,
    ...(options.prompts ? { [BENCH_ENV.prompts]: options.prompts.join(",") } : {}),
    ...(options.model ? { [BENCH_ENV.model]: options.model } : {}),
    ...(options.cassettes ? { [BENCH_ENV.cassettes]: options.cassettes } : {}),
  };
}

const pkg = (ports: CliPorts, ...parts: string[]) => join(ports.repoRoot, "packages", "pipeline-bench", ...parts);

/** Run the bench; resolves to the process exit code. */
export async function main(argv: readonly string[], ports: CliPorts): Promise<number> {
  const parsed = parseCliArgs(argv, pkg(ports, ".bench-out"));
  const cassetteRoot = resolve(ports.cwd, ports.env[BENCH_ENV.cassettes] || CASSETTE_DIR);
  const options: CliOptions = { ...parsed, out: resolve(ports.cwd, parsed.out), cassettes: cassetteRoot };
  const cassettes = ports.cassettes(cassetteRoot);
  if (options.mode === "record" && !options.model) throw new Error("--mode record needs --model <id>: a recording is pinned to ONE model");
  const prompts = loadSuite(SUITE_DIR).filter((p) => !options.prompts || options.prompts.includes(p.id));
  const targets = selectTargets(ports.readJson<{ surfaces: Record<string, BenchTarget> }>(pkg(ports, "src", "benchTargets.json")).surfaces, options.surfaces);

  if (options.mode === "record") for (const p of prompts) cassettes.clear(p.id);
  ports.resetDir(options.out);

  const env = suiteEnv(options);
  const suiteFailures: string[] = [];
  for (const [surface, target] of targets) {
    ports.log(`pipeline-bench: ${surface} (${target.dir}, ${options.mode}, ${options.runs} run(s))`);
    const code = await ports.run("pnpm", ["exec", "vitest", "run", target.suite, "--maxWorkers=1"], { cwd: join(ports.repoRoot, target.dir), env });
    if (code !== 0) suiteFailures.push(`${surface}: its bench suite exited ${code} (${target.dir}/${target.suite})`);
  }

  const baselineFile = pkg(ports, "baseline.json");
  const baseline = ports.readJson<Baseline>(baselineFile);
  const rules = consistencyRules(ports.readJson<SurfaceProfile>(pkg(ports, "src", "surfaceProfile.json")), ports.readJson<StepOwners>(pkg(ports, "src", "stepOwners.json")));
  const nonParity = new Set(targets.filter(([, t]) => t.parity === false).map(([s]) => s));
  const records = readRecords(options.out);
  // A suite that exits 0 having written nothing (skipped, filtered, mis-wired) ran nothing: that is a failure, never a pass.
  for (const [surface, target] of targets) {
    const expected = prompts.some((p) => runsOn(p, surface));
    if (expected && !records.some((r) => r.run.surface === surface)) suiteFailures.push(`${surface}: suite ran nothing (no record in ${options.out}; ${target.dir}/${target.suite})`);
  }
  const surfaces = targets.map(([s]) => s);
  const verdict = analyze({ mode: options.mode, records, prompts, rules, baseline, nonParity, surfaces });

  const markdown = suiteFailures.length ? `${verdict.markdown}\n## Suites that did not run\n\n${suiteFailures.map((f) => `- ${f}`).join("\n")}\n` : verdict.markdown;
  const { known, unknown, closed } = verdict.ratchet;
  ports.writeText(join(options.out, "bench-report.json"), `${JSON.stringify({ ...verdict.report, findings: verdict.findings, newFindings: unknown, knownFindings: known, closedFindings: closed, breaches: verdict.breaches, suiteFailures }, null, 2)}\n`);
  ports.writeText(join(options.out, "bench-report.md"), markdown);
  ports.log(markdown);

  if (options.updateBaseline) {
    const knownFindings = updatedKnownFindings(verdict.findings, baseline.knownFindings, options.triage);
    ports.writeText(baselineFile, `${JSON.stringify({ ...updatedBaseline(verdict.report, baseline), knownFindings }, null, 2)}\n`);
    ports.log(`pipeline-bench: baseline.json rewritten from this run (p95 + ${Math.round(baseline.headroom * 100)}%, ${knownFindings.length} known finding(s), ${closed.length} closed dropped); review it in the diff`);
    return suiteFailures.length ? 1 : 0;
  }
  return verdict.failed || suiteFailures.length ? 1 : 0;
}
