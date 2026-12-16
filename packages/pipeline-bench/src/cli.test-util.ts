/** Test ports for the CLI: the real repo's data files, with each "suite" writing canned records instead of spawning vitest. Test-only. */

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { benchRun, spans } from "./benchRun.test-util.js";
import { SUITE_DIR, writeRecord } from "./benchSuiteRunner.js";
import type { CassetteStaging } from "./cassetteStore.js";
import type { CliPorts } from "./cli.js";
import type { BenchPrompt, BenchRun } from "./contract.js";
import type { BenchRecord } from "./report.js";
import { loadSuite, runsOn } from "./suite.js";

export const REPO = resolve(fileURLToPath(new URL("../../..", import.meta.url)));

/** One staged recording as the fake staging port saw it: its committed root, what was promoted, whether it was discarded. */
interface StagedRecording {
  committed: string;
  root: string;
  promoted: string[];
  discarded: boolean;
}

/** Ports over the real repo's data files, with each "suite" writing canned records instead of spawning vitest. */
export function ports(out: string, writeFor: (surface: string) => void, exitCode = 0, extra: Partial<CliPorts> = {}) {
  const written = new Map<string, string>();
  const runs: { cwd: string; args: readonly string[]; env: Record<string, string> }[] = [];
  const staged: StagedRecording[] = [];
  const p: CliPorts = {
    repoRoot: REPO,
    cwd: out,
    env: {},
    run: (_cmd, args, { cwd, env }) => { runs.push({ cwd, args, env }); writeFor(cwd.split(/[\\/]/).pop()!); return exitCode; },
    readJson: (file) => JSON.parse(readFileSync(file, "utf8")),
    writeText: (file, text) => { written.set(file, text); },
    resetDir: () => {},
    stageRecording: (committed): CassetteStaging => {
      const s: StagedRecording = { committed, root: join(out, ".staged"), promoted: [], discarded: false };
      staged.push(s);
      return { root: s.root, promote: (promptId, vocabulary) => { s.promoted.push(`${promptId}/${vocabulary}`); return { promoted: true }; }, discard: () => { s.discarded = true; } };
    },
    log: () => {},
    ...extra,
  };
  return { p, written, runs, staged };
}

export const goodRun = (surface: string) => benchRun({
  surface, workflow: spans([["start", undefined, 1], ["kernel", "model_request", 1]]), outcomeText: "Hello! Done.",
});

/**
 * `readJson` over a matrix of the cloud surface alone: the real data files, with `benchTargets.json` cut to its cloud row. A run
 * with no `--surface`/`--prompt` is then the whole matrix, which `--update-baseline` requires.
 */
export const cloudOnlyMatrix = <T>(file: string): T => {
  const json = JSON.parse(readFileSync(file, "utf8"));
  return (file.endsWith("benchTargets.json") ? { surfaces: { cloud: json.surfaces.cloud } } : json) as T;
};

/** Every prompt the cloud surface runs: the cells of {@link cloudOnlyMatrix}. */
const cloudPrompts = (): BenchPrompt[] => loadSuite(SUITE_DIR).filter((p) => runsOn(p, "cloud"));

/**
 * A record that meets `prompt`'s acceptance, built from the prompt's own data: who answers, the tools it must use, the text it
 * must show, a passing verify, and for a `stop` prompt a Stop that fired cleanly. Read alone, it is no finding.
 */
export function acceptedRecord(prompt: BenchPrompt, surface: string): BenchRecord {
  const answered = prompt.expect.answeredBy === "prefetch" ? "answered_prefetch" : prompt.expect.answeredBy === "memory" ? "answered_memory" : undefined;
  const steps: Parameters<typeof spans>[0][number][] = [["start", undefined, 1], answered ? ["outcome", answered, 1] : ["kernel", "model_request", 1]];
  if (prompt.stop) steps.push(["finish", "user_stop", 1]);
  const run = benchRun({
    surface, promptId: prompt.id,
    workflow: spans(steps),
    toolCalls: (prompt.accept.tools ?? []).map((name, ordinal) => ({ ordinal, name })),
    modelTurns: answered ? {} : { code: 1 },
    outcomeText: [...(prompt.accept.finalIncludes ?? []), "Done."].join(" "),
    ...(prompt.accept.verify ? { verified: true } : {}),
  });
  return { run, drift: [], ...(prompt.stop ? { stop: { aborted: true, toolCallsAtAbort: run.toolCalls.length, requestsAfterAbort: 0 } } : {}) };
}

/** Write an accepted cloud record for every cell of {@link cloudOnlyMatrix}, with `override` applied to the run for `promptId`. */
export function writeCloudMatrix(out: string, promptId?: string, override: Partial<BenchRun> = {}): void {
  for (const prompt of cloudPrompts()) {
    const record = acceptedRecord(prompt, "cloud");
    writeRecord(out, "cloud", prompt.id, 0, { ...record, run: { ...record.run, ...(prompt.id === promptId ? override : {}) } });
  }
}
