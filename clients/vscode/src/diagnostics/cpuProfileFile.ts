/**
 * Saving a `.cpuprofile` without adding to a stall: the profile is BOUNDED (the newest samples only, and none at all when the
 * node table alone is huge) and written ASYNCHRONOUSLY in slices, so no single `JSON.stringify` of the whole profile ever
 * runs on the event loop that just stalled. The file is the same JSON a `JSON.stringify(profile)` would give.
 */

import { open } from "node:fs/promises";
import type { CpuProfile } from "./cpuProfileSummary";

/** The newest samples kept when a window holds more (a 20 s window at 5 ms is ~4000). */
export const MAX_PROFILE_SAMPLES = 20_000;
/** A profile with more call-tree nodes than this is not written (the summary is still taken). */
export const MAX_PROFILE_NODES = 20_000;
/** Array elements serialised per slice. */
const SLICE = 1_000;

/** The profile with at most {@link MAX_PROFILE_SAMPLES} newest samples (and their time deltas). The same object when within bounds. */
export function boundProfile(profile: CpuProfile): CpuProfile {
  const { samples, timeDeltas } = profile;
  if (!Array.isArray(samples) || samples.length <= MAX_PROFILE_SAMPLES) return profile;
  return { ...profile, samples: samples.slice(-MAX_PROFILE_SAMPLES), ...(Array.isArray(timeDeltas) ? { timeDeltas: timeDeltas.slice(-MAX_PROFILE_SAMPLES) } : {}) };
}

/** True when the call-tree table alone is too large to write. */
export const profileTooLarge = (profile: CpuProfile): boolean => Array.isArray(profile.nodes) && profile.nodes.length > MAX_PROFILE_NODES;

interface Sink { write(text: string): Promise<unknown> }

async function writeArray(sink: Sink, key: string, values: readonly unknown[]): Promise<void> {
  await sink.write(`${JSON.stringify(key)}:[`);
  for (let i = 0; i < values.length; i += SLICE) {
    await sink.write(`${i > 0 ? "," : ""}${JSON.stringify(values.slice(i, i + SLICE)).slice(1, -1)}`);
  }
  await sink.write("]");
}

/** Writes `profile` to `file` slice by slice; every slice is its own async write, so the loop breathes between them. */
export async function writeProfileFile(file: string, profile: CpuProfile): Promise<void> {
  const { nodes, samples, timeDeltas, ...rest } = profile as CpuProfile & Record<string, unknown>;
  const handle = await open(file, "w");
  try {
    const sink: Sink = { write: (text) => handle.write(text) };
    const head = JSON.stringify(rest);
    await sink.write(head.slice(0, -1));
    const arrays: Array<[string, readonly unknown[] | undefined]> = [["nodes", nodes], ["samples", samples], ["timeDeltas", timeDeltas]];
    let first = head.length <= 2;
    for (const [key, values] of arrays) {
      if (!Array.isArray(values)) continue;
      if (!first) await sink.write(",");
      first = false;
      await writeArray(sink, key, values);
    }
    await sink.write("}");
  } finally {
    await handle.close();
  }
}
