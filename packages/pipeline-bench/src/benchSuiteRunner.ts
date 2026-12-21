/**
 * The ONE way a surface runs the prompt sample: inside that surface's OWN vitest, so every driver loads exactly as its unit
 * tests do (its aliases, its mocks: the cloud driver's PGlite database only exists under vitest). A surface's
 * `bench.suite.test.ts` is one line, `defineBenchSuite('<surface>', () => driver, { describe, it })`. The test API is handed in
 * (not imported here) so `vitest` resolves from the surface's own install: this package installs nothing.
 *
 * The suite registers only when `PIPELINE_BENCH_OUT` is set (`bin/bench.mjs` sets it), so a normal `vitest run` skips it.
 * Each run of each prompt that applies to the surface is written to `$PIPELINE_BENCH_OUT/<surface>/<promptId>/<n>.json` as a
 * `BenchRecord` (the run and its request drift); the CLI reads them back and does every comparison and gate itself.
 *
 * Env: `PIPELINE_BENCH_RUNS` (repeats, default 5), `PIPELINE_BENCH_MODE` (`replay` default | `record` | `live`),
 * `PIPELINE_BENCH_CASSETTES` (default this package's `cassettes/`), `PIPELINE_BENCH_PROMPTS` (comma-separated ids),
 * `PIPELINE_BENCH_MODEL` (the pinned model for record/live).
 */

import { createRng } from "@seanhogg/builderforce-memory/stats";
import { AsyncLocalStorage } from "node:async_hooks";
import { ROUTING_RANDOM_PORT, type RandomSource } from "@builderforce/learned-routing";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BENCH_SUITE_URL } from "./benchWorkdir.js";
import { createBenchModel } from "./cassette.js";
import { fileCassetteStore, type CassetteStore } from "./cassetteStore.js";
import type { SurfaceProfile } from "./consistency.js";
import { BENCH_LANES, CANONICAL_VOCABULARY, type BenchDriver, type BenchMode, type BenchPrompt, type BenchRun } from "./contract.js";
import { messageOf } from "./errors.js";
import type { BenchRecord } from "./report.js";
import { stopTrigger } from "./stopTrigger.js";
import { loadSuite, runsOn } from "./suite.js";
import { vocabularyOf } from "./vocabulary.js";
import { runStandardsScope } from "./standardsScope.js";

export const BENCH_ENV = {
  out: "PIPELINE_BENCH_OUT",
  runs: "PIPELINE_BENCH_RUNS",
  mode: "PIPELINE_BENCH_MODE",
  cassettes: "PIPELINE_BENCH_CASSETTES",
  prompts: "PIPELINE_BENCH_PROMPTS",
  model: "PIPELINE_BENCH_MODEL",
} as const;

export const DEFAULT_RUNS = 5;
/** One run may take this long before the test fails (a live turn is slow; a hung run must still end). */
const RUN_TIMEOUT_MS = 300_000;

export const SUITE_DIR = fileURLToPath(BENCH_SUITE_URL.href);
export const CASSETTE_DIR = fileURLToPath(new URL("../cassettes", import.meta.url).href);
// Pin exploration only in a bench run. Tool ids, timers and concurrent application
// work keep their own randomness. Bundled and source routers share this async context.
const host = globalThis as { [ROUTING_RANDOM_PORT]?: AsyncLocalStorage<RandomSource> };
const routing = host[ROUTING_RANDOM_PORT] ??= new AsyncLocalStorage<RandomSource>();
const SURFACE_PROFILE_FILE = fileURLToPath(new URL("./surfaceProfile.json", import.meta.url).href);

export interface BenchSuiteEnv {
  out?: string;
  runs: number;
  mode: BenchMode;
  cassettes: string;
  prompts?: string[];
  pin?: string;
}

const MODES: readonly BenchMode[] = ["replay", "record", "live"];

/** The suite's settings from the environment; a bad value fails loudly rather than benchmarking the wrong thing. */
export function benchSuiteEnv(env: Readonly<Record<string, string | undefined>> = process.env): BenchSuiteEnv {
  const runs = env[BENCH_ENV.runs] === undefined ? DEFAULT_RUNS : Number(env[BENCH_ENV.runs]);
  if (!Number.isInteger(runs) || runs < 1) throw new Error(`${BENCH_ENV.runs} must be a whole number of at least 1`);
  const mode = (env[BENCH_ENV.mode] ?? "replay") as BenchMode;
  if (!MODES.includes(mode)) throw new Error(`${BENCH_ENV.mode} must be one of ${MODES.join(", ")}`);
  const prompts = env[BENCH_ENV.prompts]?.split(",").map((p) => p.trim()).filter(Boolean);
  return {
    ...(env[BENCH_ENV.out] ? { out: env[BENCH_ENV.out] } : {}),
    runs, mode,
    cassettes: env[BENCH_ENV.cassettes] || CASSETTE_DIR,
    ...(prompts?.length ? { prompts } : {}),
    ...(env[BENCH_ENV.model] ? { pin: env[BENCH_ENV.model] } : {}),
  };
}

/** The prompts of the sample that run on `surface`, narrowed to the selected ids. */
export function promptsFor(surface: string, prompts: readonly BenchPrompt[], selected?: readonly string[]): BenchPrompt[] {
  return prompts.filter((p) => runsOn(p, surface) && (!selected || selected.includes(p.id)));
}

const failedRun = (surface: string, prompt: BenchPrompt, error: unknown, elapsedMs: number): BenchRun => ({
  surface, promptId: prompt.id, workflow: [], toolCalls: [], modelTurns: {}, outcomeText: "",
  usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 }, endToEndMs: elapsedMs,
  error: messageOf(error),
});

/**
 * One run of one prompt: the driver with a fresh bench model; a thrown driver is recorded as a failed run, never lost. A prompt
 * with `stop` has its signal aborted by the bench (`stopTrigger`) and the stop recorded beside the run.
 */
export async function runBenchPrompt(
  surface: string, driver: BenchDriver, prompt: BenchPrompt, settings: Pick<BenchSuiteEnv, "mode" | "pin"> & { vocabulary?: string }, store: CassetteStore,
  now: () => number = Date.now,
): Promise<BenchRecord> {
  // Replay the same model choice that recorded the lane. A transport-only pin leaves
  // the planner unaware that its coding model is already serving the request.
  const pin = settings.mode === "replay"
    ? store.read(prompt.id, settings.vocabulary ?? CANONICAL_VOCABULARY, BENCH_LANES.main, "0")?.response.model ?? settings.pin
    : settings.pin;
  const model = createBenchModel({ mode: settings.mode, promptId: prompt.id, surface, store, ...(pin ? { pin } : {}), ...(settings.vocabulary ? { vocabulary: settings.vocabulary } : {}) });
  const controller = new AbortController();
  const trigger = stopTrigger(model, prompt.stop, controller);
  const started = now();
  // The run's engineering-standards ledger, measured on its workdir when the kit disposes it (informational, never gated).
  const standards = runStandardsScope();
  let run: BenchRun;
  try {
    run = await routing.run(createRng(42), () => standards.run(() => driver.start(prompt, trigger.model, controller.signal)));
  } catch (error) {
    run = failedRun(surface, prompt, error, now() - started);
  }
  // A plain read of what the run's disposed workdir measured (a failed measurement was reported then): it cannot reject.
  const ledger = standards.ledger();
  return { run: ledger ? { ...run, standards: ledger } : run, drift: model.requests(), ...(prompt.stop ? { stop: trigger.outcome() } : {}) };
}

/** Where run `n` of a prompt on a surface is written. */
export const recordPath = (out: string, surface: string, promptId: string, n: number): string => join(out, surface, promptId, `${n}.json`);

export function writeRecord(out: string, surface: string, promptId: string, n: number, record: BenchRecord): void {
  const file = recordPath(out, surface, promptId, n);
  mkdirSync(join(out, surface, promptId), { recursive: true });
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
}

/** The two vitest functions the suite registers with, as the surface's own vitest provides them. */
export interface BenchTestApi {
  describe: { runIf(condition: boolean): (name: string, factory: () => void) => void };
  it(name: string, fn: () => Promise<void>, timeout?: number): void;
}

/** Register the surface's bench suite (skipped unless `PIPELINE_BENCH_OUT` is set). */
export function defineBenchSuite(
  surface: string, makeDriver: () => BenchDriver | Promise<BenchDriver>, { describe, it }: BenchTestApi, env: BenchSuiteEnv = benchSuiteEnv(),
): void {
  describe.runIf(Boolean(env.out))(`pipeline bench: ${surface}`, () => {
    if (!env.out) return;
    const out = env.out;
    const store = fileCassetteStore(env.cassettes);
    // The surface reads and records only its own tool vocabulary's turns (surfaceProfile.json).
    const vocabulary = vocabularyOf(surface, JSON.parse(readFileSync(SURFACE_PROFILE_FILE, "utf8")) as SurfaceProfile);
    for (const prompt of promptsFor(surface, loadSuite(SUITE_DIR), env.prompts)) {
      for (let n = 0; n < env.runs; n += 1) {
        it(`${prompt.id} #${n}`, async () => {
          const record = await runBenchPrompt(surface, await makeDriver(), prompt, { ...env, vocabulary }, store);
          writeRecord(out, surface, prompt.id, n, record);
        }, RUN_TIMEOUT_MS);
      }
    }
  });
}
