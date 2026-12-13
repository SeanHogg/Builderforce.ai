/**
 * The top self-time functions of a V8 `.cpuprofile` (the `Profiler.stop` result): what a stall diagnosis needs to name
 * the code that held the event loop, without opening the profile in a viewer. Pure.
 */

export interface CpuProfileNode {
  id: number;
  callFrame: { functionName?: string; url?: string; lineNumber?: number };
}

export interface CpuProfile {
  nodes?: CpuProfileNode[];
  /** The node id of each sample. */
  samples?: number[];
  /** Microseconds since the previous sample, one per sample. */
  timeDeltas?: number[];
}

export interface SelfTimeEntry {
  functionName: string;
  url: string;
  /** 1-based; 0 when V8 gave none. */
  line: number;
  selfMs: number;
}

/** Frames that are the host waiting or V8's own bookkeeping, never "the code that stalled". */
const IDLE_FRAMES = new Set(["(idle)", "(program)", "(root)"]);

/** The `n` functions with the most self time, largest first. A malformed or empty profile yields `[]`. */
export function topSelfTime(profile: CpuProfile | undefined, n = 5): SelfTimeEntry[] {
  const nodes = profile?.nodes;
  const samples = profile?.samples;
  if (!Array.isArray(nodes) || !Array.isArray(samples)) return [];
  const byId = new Map<number, CpuProfileNode>(nodes.map((node) => [node.id, node]));
  const deltas = profile?.timeDeltas;
  const totals = new Map<string, SelfTimeEntry>();
  samples.forEach((id, i) => {
    const frame = byId.get(id)?.callFrame;
    if (!frame) return;
    const functionName = frame.functionName || "(anonymous)";
    if (IDLE_FRAMES.has(functionName)) return;
    const url = frame.url ?? "";
    const line = typeof frame.lineNumber === "number" && frame.lineNumber >= 0 ? frame.lineNumber + 1 : 0;
    const micros = Array.isArray(deltas) && typeof deltas[i] === "number" ? deltas[i]! : 1000;
    const key = `${functionName}\u0000${url}\u0000${line}`;
    const entry = totals.get(key) ?? { functionName, url, line, selfMs: 0 };
    entry.selfMs += micros / 1000;
    totals.set(key, entry);
  });
  return [...totals.values()].sort((a, b) => b.selfMs - a.selfMs).slice(0, n).map((e) => ({ ...e, selfMs: Math.round(e.selfMs) }));
}

/** `parse (file:///x/y.js:12) 4200ms` */
export const selfTimeText = (e: SelfTimeEntry): string => `${e.functionName} (${e.url || "native"}${e.line ? `:${e.line}` : ""}) ${e.selfMs}ms`;
