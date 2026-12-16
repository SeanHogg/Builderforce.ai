/**
 * Work effects (M:1951-1966, M:3634-3640): a burst of sparks rises where an agent writes a file, and an envelope flies
 * in an arc from an agent to each agent it messages. Pure: a host keeps the live lists, adds to them when an agent's
 * `edits` / `sent` counter grows (`effectTriggers`), and steps them every frame. Units are the mockup's.
 */
import type { Point3 } from "./motion.js";
import type { LayerAgent } from "./types.js";

/** Cubes in one burst, the spread they start across, and how fast they fade (×/s). */
export const SPARKS_PER_BURST = 4;
export const SPARK_SPREAD = 1.6;
export const SPARK_FADE = 1.1;
/** An envelope's flight time (s) and the height of its arc above its start. */
export const ENVELOPE_SECONDS = 1.4;
export const ENVELOPE_LIFT = 2.4;
export const ENVELOPE_ARC = 2.5;

export interface Spark extends Point3 {
  /** Rise speed, units/s. */
  vy: number;
  /** 1 when born, 0 when gone. */
  life: number;
  spin: number;
  colorIndex: number;
}

export interface Flight {
  from: string;
  to: string;
  /** 0 at the sender, 1 at the recipient. */
  t: number;
  colorIndex: number;
}

/** The golden angle and ratio: successive sparks (and bursts) fan out evenly without a random source. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const GOLDEN_RATIO = (Math.sqrt(5) - 1) / 2;
const fraction = (n: number): number => n - Math.floor(n);

/** One burst of sparks around `at`, in the writer's colour: deterministic per `seed`, so a burst is testable. */
export function sparkBurst(at: Point3, colorIndex: number, seed: number): Spark[] {
  return Array.from({ length: SPARKS_PER_BURST }, (_, i) => {
    const n = seed * SPARKS_PER_BURST + i;
    const angle = n * GOLDEN_ANGLE, radius = Math.sqrt(fraction(n * GOLDEN_RATIO)) * SPARK_SPREAD / 2;
    return {
      x: at.x + Math.cos(angle) * radius,
      y: at.y,
      z: at.z + Math.sin(angle) * radius,
      vy: 1.2 + fraction((n + 1) * GOLDEN_RATIO * 7) * 1.3,
      life: 1,
      spin: 0,
      colorIndex,
    };
  });
}

/** Sparks after `dt` seconds: risen, turned and faded; the spent ones gone. `unit` scales the rise to the world. */
export function stepSparks(sparks: readonly Spark[], dt: number, unit = 1): Spark[] {
  const next: Spark[] = [];
  for (const spark of sparks) {
    const life = spark.life - dt * SPARK_FADE;
    if (life <= 0) continue;
    next.push({ ...spark, life, y: spark.y + spark.vy * dt * unit, spin: spark.spin + dt * 3 });
  }
  return next;
}

/** Flights after `dt` seconds; landed ones gone. */
export function stepFlights(flights: readonly Flight[], dt: number): Flight[] {
  const next: Flight[] = [];
  for (const flight of flights) {
    const t = flight.t + dt / ENVELOPE_SECONDS;
    if (t < 1) next.push({ ...flight, t });
  }
  return next;
}

/** Where an envelope is at `t`: along the line from sender to recipient, on an arc above them. */
export function envelopePoint(from: Point3, to: Point3, t: number, unit = 1): Point3 {
  const k = Math.min(1, Math.max(0, t));
  const base = from.y + (to.y - from.y) * k;
  return { x: from.x + (to.x - from.x) * k, y: base + (ENVELOPE_LIFT + Math.sin(k * Math.PI) * ENVELOPE_ARC) * unit, z: from.z + (to.z - from.z) * k };
}

/** What changed between two readings of the agents' counters: who wrote a file (a burst), who sent a message (envelopes). */
export interface EffectTriggers {
  wrote: string[];
  sent: { from: string; to: readonly string[] }[];
}

/**
 * Compare each agent's `edits` / `sent` with the last reading `seen` (updated in place). An agent seen for the first
 * time only records its counters: history already on screen does not replay as effects.
 */
export function effectTriggers(agents: readonly LayerAgent[], seen: Map<string, { edits: number; sent: number }>): EffectTriggers {
  const out: EffectTriggers = { wrote: [], sent: [] };
  for (const agent of agents) {
    const edits = agent.edits ?? 0, sent = agent.sent ?? 0, last = seen.get(agent.id);
    seen.set(agent.id, { edits, sent });
    if (!last) continue;
    if (edits > last.edits) out.wrote.push(agent.id);
    if (sent > last.sent && agent.sentTo?.length) out.sent.push({ from: agent.id, to: agent.sentTo });
  }
  return out;
}
