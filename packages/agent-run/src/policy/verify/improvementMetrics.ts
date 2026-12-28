import { evaluateImprovement, percentile } from "@builderforce/code/measure";
import { fnv1a64Hex } from "@builderforce/code/hash";
import { shellCommandOf } from "@builderforce/agent-tools/run-guards";
import { resultRecord } from "./specValidation.js";

// Only foreground benchmark output is evidence. Never persist stdout or a command containing secrets.
export interface Measurements {
  scope: string;
  samples: Record<string, number[]>;
}

const METRIC = /^(?:latencyMs|loadMs|elapsedMs|peakBytes|allocatedBytes|retainedBytes|operations|tokens|modelTurns|toolCalls|reReads|retries|fullScans)$/;
const RUNNER = /^(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?[\w:./-]*(?:bench|perf|measure)[\w:./-]*|(?:node|tsx|python3?|bun)\s+[\w./-]+\.(?:[cm]?[jt]s|py)|cargo\s+bench|go\s+test)(?:\s+[\w.:/=+-]+)*$/;

export function measurementScope(args: Record<string, unknown>, data: Record<string, unknown>) {
  return fnv1a64Hex(JSON.stringify([shellCommandOf(args).trim(), args.cwd ?? args.workdir ?? data.cwd ?? "", args.repo ?? data.repo ?? ""]));
}

function validSamples(key: string, values: unknown): values is number[] {
  return METRIC.test(key) && Array.isArray(values) && values.length <= 100 && values.length >= (key.endsWith("Ms") ? 5 : 1)
    && values.every(v => typeof v === "number" && Number.isFinite(v) && v >= 0);
}

export function measurements(args: Record<string, unknown>, data: Record<string, unknown>, details: Record<string, unknown>): Measurements | undefined {
  const command = shellCommandOf(args).trim();
  const output = data.stdout ?? data.output ?? details.stdout ?? details.output;
  if (!RUNNER.test(command) || typeof output !== "string" || output.length > 65536) return;
  const line = output.trimEnd().split("\n").at(-1);
  if (!line?.startsWith("BF_METRICS ") || line.length > 16384) return;
  let parsed: unknown;
  try { parsed = JSON.parse(line.slice(11)); } catch { return; }
  const samples: Record<string, number[]> = {};
  for (const [key, values] of Object.entries(resultRecord(parsed))) {
    if (!validSamples(key, values)) return;
    samples[key] = values;
  }
  if (!Object.keys(samples).length) return;
  return { scope: measurementScope(args, data), samples };
}

export function compareMeasurements(before: Measurements, after: Measurements) {
  const keys = Object.keys(before.samples);
  if (before.scope !== after.scope || keys.length !== Object.keys(after.samples).length
      || keys.some(k => before.samples[k]!.length !== after.samples[k]?.length)) return;
  const metrics = keys.flatMap(name => {
    const a = before.samples[name]!, b = after.samples[name]!;
    return [
      { name, before: a, after: b },
      { name: name + ".p95", before: percentile(a, 95), after: percentile(b, 95) },
    ];
  });
  const verdict = evaluateImprovement(metrics, 1);
  return {
    improved: verdict.next === "accept" && verdict.results.some(r => r.delta < 0),
    rows: verdict.results.map(({ name, before, after }) => ({ name, before, after })),
  };
}
