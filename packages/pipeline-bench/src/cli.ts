/**
 * `pnpm --dir packages/pipeline-bench bench [--mode replay|record|live] [--surface …] [--prompt …] [--runs N] [--out dir] [--model id] [--update-baseline [--triage]]`
 * `pnpm --dir packages/pipeline-bench bench compare --before <bench-report.json> --after <bench-report.json> [--remaining N]` (`compareCli.ts`)
 *
 * For each selected surface (rows of `benchTargets.json`, DATA, no branch per surface) the CLI runs that package's OWN vitest on
 * its one-line bench suite with the bench env set, then reads every record the suites wrote and hands them to `analyze`:
 * fingerprints, consistency, p50/p95, budget gate. It writes `bench-report.json` and `bench-report.md` and exits non-zero on a
 * consistency finding `baseline.json` does not already know, a budget breach, a suite that could not run or a surface that
 * wrote no record. Relative `--out` and `PIPELINE_BENCH_CASSETTES` are resolved against the caller's cwd before any suite is
 * spawned (each suite runs in its own package dir). `--repeat N` is an alias of `--runs N`. Record mode re-records a prompt's
 * cassette per tool vocabulary (`vocabulary.ts`): a vocabulary with a reference surface (`surfaceProfile.json` `reference`, the
 * VSIX for `canonical`) is recorded from that surface alone and its other surfaces replay it, so selecting one of them is refused;
 * a vocabulary with no reference refuses a selection that covers its surfaces only in part. It records into a staging root and
 * swaps a (prompt, vocabulary) cassette into place only when its whole group recorded cleanly (accepted task, no run or turn error, no gap in a
 * lane's ordinals), so a failed recording leaves the committed cassette as it was. `--update-baseline` refuses a
 * `--surface`/`--prompt` that narrows the matrix, and refuses to write after any suite failed or on a machine too slow to normalise.
 * The machine's speed is sampled around the suites and scales the ms budgets (`machineSpeed.ts`). All I/O is a port, so the
 * orchestration is tested whole.
 */

import { performanceMain } from "./performanceMain.js";
import { parseArgs } from "node:util";
import { join, resolve } from "node:path";
import { analyze, readRecords, type BenchTarget } from "./analyze.js";
import { updatedBaseline, type Baseline } from "./baseline.js";
import { BENCH_ENV, CASSETTE_DIR, DEFAULT_RUNS, SUITE_DIR } from "./benchSuiteRunner.js";
import type { CassetteStaging } from "./cassetteStore.js";
import { compareMain } from "./compareCli.js";
import { consistencyRules, type StepOwners, type SurfaceProfile } from "./consistency.js";
import type { BenchMode, BenchPrompt } from "./contract.js";
import { acceptanceFailures } from "./fingerprint.js";
import { updatedKnownFindings } from "./knownFindings.js";
import { machineReference, machineSampler, machineSpeed, pastMachineCap, type MachinePort } from "./machineSpeed.js";
import type { BenchRecord } from "./report.js";
import { loadSuite, runsOn } from "./suite.js";
import { recordingPlan, type RecordingGroup } from "./vocabulary.js";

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
  /** Record mode: stage a recording for the committed cassettes at the (absolute) `root` (`fileCassetteStaging`). */
  stageRecording(root: string): CassetteStaging;
  log(line: string): void;
  /** The machine's clock and CPU name; without it the run is reported as not measured and its ms budgets are not scaled. */
  machine?: MachinePort;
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

/**
 * An abort's message: our own Stop (`DOMException("Aborted")`), a platform abort of an in-flight request, or the kernel's
 * cancelled-run reason (`RUN_CANCELLED_REASON` in agent-run, which a surface such as the workforce reports as its run's error).
 */
const ABORT_MESSAGE = /^(aborted|(this|the) operation was aborted\.?|cancelled)$/i;
/** An error that is an abort: recorded with the name `AbortError` (any message), or with one of the abort messages. */
const isAbortError = (name: string | undefined, message: string | undefined): boolean => name === "AbortError" || ABORT_MESSAGE.test(message ?? "");

/**
 * Why one recorded run cannot be promoted, or `undefined`: the run failed, or ANY turn of it threw, even one the surface swallowed
 * (a pin mismatch consumes its ordinal and records nothing, so a run can end ok with a hole in its cassette). The one exemption
 * is a `stop` prompt's own abort: an abort error (by its name or its message), on the run or on a turn, in a run whose Stop fired
 * (`BenchRecord.stop.aborted`). A surface that reports its Stop as a run error is a consistency finding, not a recording fault:
 * the cassette holds only model turns.
 */
export function recordingFault(record: BenchRecord, prompt: Pick<BenchPrompt, "stop"> | undefined): string | undefined {
  const stopped = prompt?.stop !== undefined && record.stop?.aborted === true;
  if (record.run.error !== undefined && !(stopped && isAbortError(undefined, record.run.error))) return record.run.error;
  return record.run.turns?.find((t) => t.error !== undefined && !(stopped && isAbortError(t.errorName, t.error)))?.error;
}

/**
 * Record mode: swap in each (prompt, vocabulary) cassette whose every surface ran the prompt cleanly (its suite passed, it wrote
 * an accepted task outcome, and no run or turn of it failed, {@link recordingFault}). A group that did not, or whose staged
 * cassette the staging refuses (nothing staged, a gap in a lane's ordinals), keeps its committed cassette.
 */
function promoteRecorded(
  staging: CassetteStaging, groups: readonly RecordingGroup[], records: readonly BenchRecord[], prompts: readonly BenchPrompt[],
  failed: ReadonlySet<string>, log: (line: string) => void,
): boolean {
  let clean = true;
  for (const group of groups) {
    const label = `pipeline-bench: ${group.promptId} (${group.vocabulary} vocabulary)`;
    const prompt = prompts.find((p) => p.id === group.promptId);
    const unclean = group.surfaces.flatMap((surface) => {
      if (failed.has(surface)) return [`${surface} (its suite failed)`];
      const runs = records.filter((r) => r.run.surface === surface && r.run.promptId === group.promptId);
      if (!runs.length) return [`${surface} (no record)`];
      return runs.flatMap((record) => {
        const fault = recordingFault(record, prompt);
        if (fault !== undefined) return [`${surface} (${fault})`];
        // Stop measures the host's cancellation behaviour separately from the captured response.
        if (!prompt || prompt.stop) return [];
        return acceptanceFailures(prompt, record.run, record.stop).map(reason => `${surface} (${reason})`);
      });
    });
    if (unclean.length) {
      clean = false;
      log(`${label} not re-recorded: ${unclean.join(", ")} did not record it cleanly; its committed cassette is unchanged`);
      continue;
    }
    const result = staging.promote(group.promptId, group.vocabulary);
    if (!result.promoted && prompt?.expect.answeredBy === "kernel") clean = false;
    if (result.message) log(`${label} ${result.promoted ? "re-recorded, but" : "not re-recorded:"} ${result.message}`);
  }
  return clean;
}

/** Run the bench; resolves to the process exit code. */
export async function main(argv: readonly string[], ports: CliPorts): Promise<number> {
  if (argv[0] === "performance") return performanceMain(argv.slice(1),ports);
  // `bench compare --before … --after …`: compare two written reports; nothing runs.
  if (argv[0] === "compare") return compareMain(argv.slice(1), ports);
  const parsed = parseCliArgs(argv, pkg(ports, ".bench-out"));
  const committedCassettes = resolve(ports.cwd, ports.env[BENCH_ENV.cassettes] || CASSETTE_DIR);
  if (parsed.mode === "record" && !parsed.model) throw new Error("--mode record needs --model <id>: a recording is pinned to ONE model");
  const suite = loadSuite(SUITE_DIR);
  const prompts = suite.filter((p) => !parsed.prompts || parsed.prompts.includes(p.id));
  const allTargets = ports.readJson<{ surfaces: Record<string, BenchTarget> }>(pkg(ports, "src", "benchTargets.json")).surfaces;
  const targets = selectTargets(allTargets, parsed.surfaces);
  const profile = ports.readJson<SurfaceProfile>(pkg(ports, "src", "surfaceProfile.json"));

  // A baseline is measured from the whole matrix: budgets and known findings from a slice would drop every other cell's.
  const allSurfaces = Object.keys(allTargets).length;
  if (parsed.updateBaseline && (targets.length < allSurfaces || prompts.length < suite.length)) {
    ports.log(`pipeline-bench: --update-baseline refused: --surface/--prompt narrow the matrix to ${targets.length} of ${allSurfaces} surface(s) and ${prompts.length} of ${suite.length} prompt(s), so baseline.json is unchanged. Drop them and re-run.`);
    return 1;
  }

  let staging: CassetteStaging | undefined;
  let recording: RecordingGroup[] = [];
  if (parsed.mode === "record") {
    // A vocabulary's cassette is shared by its surfaces: re-record it from its reference surface alone, or, with no reference,
    // only when every surface of the group that runs the prompt is selected.
    const plan = recordingPlan(prompts, Object.keys(allTargets), targets.map(([s]) => s), profile);
    if (plan.partial.length) {
      ports.log(`pipeline-bench: refusing to record: these selections would write a vocabulary's shared cassette from the wrong surfaces (a surface that replays the reference recording, or only part of a group with no reference), and re-recording would wipe the others' turns:\n${plan.partial.map((p) => `- ${p}`).join("\n")}`);
      return 1;
    }
    recording = plan.replace;
    // The suites record into a staging root; the committed cassettes change only by `promoteRecorded`, after the suites ran.
    staging = ports.stageRecording(committedCassettes);
  }
  try {
    return await measure({ ...parsed, out: resolve(ports.cwd, parsed.out), cassettes: staging?.root ?? committedCassettes }, ports, { prompts, targets, profile, staging, recording });
  } finally {
    staging?.discard();
  }
}

/** Run the selected suites, read their records, promote a clean recording, gate and report. */
async function measure(
  options: CliOptions, ports: CliPorts,
  { prompts, targets, profile, staging, recording }: { prompts: BenchPrompt[]; targets: [string, BenchTarget][]; profile: SurfaceProfile; staging?: CassetteStaging; recording: RecordingGroup[] },
): Promise<number> {
  // Read and checked first: a bad reference must fail before a suite runs or a cassette is swapped.
  const baselineFile = pkg(ports, "baseline.json");
  const baseline = ports.readJson<Baseline>(baselineFile);
  const referenceMs = machineReference(baseline.machineReferenceMs);
  ports.resetDir(options.out);

  const env = suiteEnv(options);
  const suiteFailures: string[] = [];
  const failedSurfaces = new Set<string>();
  const { machine: machinePort } = ports;
  const sampleMachine = machinePort && machineSampler(machinePort.now);
  const machineSamples: number[] = sampleMachine ? [sampleMachine()] : [];
  for (const [surface, target] of targets) {
    ports.log(`pipeline-bench: ${surface} (${target.dir}, ${options.mode}, ${options.runs} run(s))`);
    const code = await ports.run("pnpm", ["exec", "vitest", "run", target.suite, "--maxWorkers=1"], { cwd: join(ports.repoRoot, target.dir), env });
    if (sampleMachine) machineSamples.push(sampleMachine());
    if (code !== 0) {
      failedSurfaces.add(surface);
      suiteFailures.push(`${surface}: its bench suite exited ${code} (${target.dir}/${target.suite})`);
    }
  }

  const rules = consistencyRules(profile, ports.readJson<StepOwners>(pkg(ports, "src", "stepOwners.json")));
  const nonParity = new Set(targets.filter(([, t]) => t.parity === false).map(([s]) => s));
  const records = readRecords(options.out);
  // A suite that exits 0 having written nothing (skipped, filtered, mis-wired) ran nothing: that is a failure, never a pass.
  for (const [surface, target] of targets) {
    const expected = prompts.some((p) => runsOn(p, surface));
    if (expected && !records.some((r) => r.run.surface === surface)) {
      failedSurfaces.add(surface);
      suiteFailures.push(`${surface}: suite ran nothing (no record in ${options.out}; ${target.dir}/${target.suite})`);
    }
  }
  const recordingFailed = staging && !promoteRecorded(staging, recording, records, prompts, failedSurfaces, ports.log);
  const surfaces = targets.map(([s]) => s);
  const machine = machinePort && machineSpeed(machineSamples, machinePort.cpuModel(), referenceMs);
  const verdict = analyze({ mode: options.mode, records, prompts, rules, baseline, nonParity, surfaces, ...(machine ? { machine } : {}) });

  const markdown = suiteFailures.length ? `${verdict.markdown}\n## Suites that did not run\n\n${suiteFailures.map((f) => `- ${f}`).join("\n")}\n` : verdict.markdown;
  const { known, unknown, closed } = verdict.ratchet;
  ports.writeText(join(options.out, "bench-report.json"), `${JSON.stringify({ ...verdict.report, findings: verdict.findings, newFindings: unknown, knownFindings: known, closedFindings: closed, breaches: verdict.breaches, suiteFailures }, null, 2)}\n`);
  ports.writeText(join(options.out, "bench-report.md"), markdown);
  ports.log(markdown);

  if (options.updateBaseline) {
    // A baseline is measured from a whole run: a suite that failed would write budgets and findings from a partial one.
    if (suiteFailures.length) {
      ports.log(`pipeline-bench: --update-baseline refused: ${suiteFailures.length} suite(s) failed, so baseline.json is unchanged. Fix them and re-run.`);
      return 1;
    }
    // Past the cap the stage times no longer follow the workload's ratio closely enough to normalise by it.
    if (pastMachineCap(machine)) {
      ports.log("pipeline-bench: --update-baseline refused: this machine is slower than the cap the budgets can be normalised for (see the report's Budget section), so baseline.json is unchanged. Re-run on a faster machine.");
      return 1;
    }
    const knownFindings = updatedKnownFindings(verdict.findings, baseline.knownFindings, options.triage);
    ports.writeText(baselineFile, `${JSON.stringify({ ...updatedBaseline(verdict.report, baseline), knownFindings }, null, 2)}\n`);
    ports.log(`pipeline-bench: baseline.json rewritten from this run (stage p50 + ${Math.round(baseline.headroom * 100)}%, ${knownFindings.length} known finding(s), ${closed.length} closed dropped); review it in the diff`);
    return 0;
  }
  return recordingFailed || verdict.failed || suiteFailures.length ? 1 : 0;
}
