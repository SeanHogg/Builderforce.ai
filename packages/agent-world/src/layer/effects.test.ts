import { describe, expect, it } from "vitest";
import {
  ENVELOPE_ARC, ENVELOPE_LIFT, ENVELOPE_SECONDS, SPARKS_PER_BURST, SPARK_SPREAD, effectTriggers, envelopePoint,
  sparkBurst, stepFlights, stepSparks,
} from "./effects.js";
import type { LayerAgent } from "./types.js";

describe("sparks", () => {
  it("bursts a fixed number of sparks around the point, the same for the same seed", () => {
    const burst = sparkBurst({ x: 10, y: 1, z: -4 }, 3, 42);
    expect(burst).toHaveLength(SPARKS_PER_BURST);
    for (const spark of burst) {
      expect(Math.abs(spark.x - 10)).toBeLessThanOrEqual(SPARK_SPREAD / 2);
      expect(Math.abs(spark.z + 4)).toBeLessThanOrEqual(SPARK_SPREAD / 2);
      expect(spark).toMatchObject({ y: 1, life: 1, colorIndex: 3 });
    }
    expect(sparkBurst({ x: 10, y: 1, z: -4 }, 3, 42)).toEqual(burst);
    expect(sparkBurst({ x: 10, y: 1, z: -4 }, 3, 43)).not.toEqual(burst);
    expect(new Set(burst.map((spark) => `${spark.x},${spark.z}`)).size).toBe(SPARKS_PER_BURST);
  });

  it("rises and fades, and drops spent sparks", () => {
    const [spark] = sparkBurst({ x: 0, y: 0, z: 0 }, 0, 1);
    const [risen] = stepSparks([spark!], 0.1);
    expect(risen!.y).toBeCloseTo(spark!.vy * 0.1);
    expect(risen!.life).toBeLessThan(1);
    expect(stepSparks([spark!], 2)).toEqual([]);
  });
});

describe("envelopes", () => {
  it("fly in an arc from sender to recipient and land after their flight time", () => {
    const from = { x: 0, y: 0, z: 0 }, to = { x: 10, y: 0, z: 0 };
    expect(envelopePoint(from, to, 0)).toEqual({ x: 0, y: ENVELOPE_LIFT, z: 0 });
    expect(envelopePoint(from, to, 0.5).y).toBeCloseTo(ENVELOPE_LIFT + ENVELOPE_ARC);
    expect(envelopePoint(from, to, 1).x).toBe(10);
    const flight = { from: "a", to: "b", t: 0, colorIndex: 0 };
    expect(stepFlights([flight], ENVELOPE_SECONDS / 2)[0]!.t).toBeCloseTo(0.5);
    expect(stepFlights([flight], ENVELOPE_SECONDS)).toEqual([]);
  });
});

describe("effectTriggers", () => {
  it("fires on a counter that grew, never on history already on screen", () => {
    const seen = new Map<string, { edits: number; sent: number }>();
    const first: LayerAgent[] = [{ id: "a", role: "r", edits: 3, sent: 1, sentTo: ["b"] }, { id: "b", role: "r" }];
    expect(effectTriggers(first, seen)).toEqual({ wrote: [], sent: [] });
    const next: LayerAgent[] = [{ id: "a", role: "r", edits: 4, sent: 2, sentTo: ["b"] }, { id: "b", role: "r" }];
    expect(effectTriggers(next, seen)).toEqual({ wrote: ["a"], sent: [{ from: "a", to: ["b"] }] });
    expect(effectTriggers(next, seen)).toEqual({ wrote: [], sent: [] });
  });
});
