/**
 * A spawn_agents fan-out on the VSIX bench (pipeline-bench §4): each sub-agent's model lane and event lane come from the host's
 * ONE spawn index (`runSpawnIndexes`), so they match whatever order the children's model setups and run starts interleave in.
 */
import { describe, expect, it } from "vitest";
import type { RunEvent } from "@builderforce/agent-run";
import { scriptedBenchModel } from "@builderforce/pipeline-bench/scripted-model";
import { BENCH_LANES, type BenchModel } from "@builderforce/pipeline-bench/contract";
import { BENCH_READ_ONLY_PROMPT, benchRecorder } from "@builderforce/pipeline-bench/driver-kit";
import type { RunSpec } from "../child/childRunHost";
import { benchStreamPort } from "./benchDriver";
import { hostEventFields, runSpawnIndexes } from "./hostEventSeam";

const child = (chatId: number): Pick<RunSpec, "chatId" | "child"> => ({ chatId, child: {} as NonNullable<RunSpec["child"]> });
const dispatched = (tool: string): RunEvent => ({ kind: "tool.dispatched", step: 1, tool, ok: true, callId: tool });

/** A bench model that reports the lane of each stream it hands out. */
function lanes(onStream: (lane: string) => void): BenchModel {
  const laned = (lane: string): BenchModel => ({
    ...scriptedBenchModel(),
    lane,
    forLane: (other) => laned(other),
    decorateStream: () => { onStream(lane); return scriptedBenchModel().decorateStream(); },
  });
  return laned(BENCH_LANES.main);
}

describe("the VSIX bench's sub-agent lanes", () => {
  it("regression: three children in one fan-out get matching model and event lanes whatever order model setup and run start interleave in", async () => {
    const recorder = benchRecorder("vscode", BENCH_READ_ONLY_PROMPT);
    const modelLanes: string[] = [];
    const port = benchStreamPort(lanes((lane) => modelLanes.push(lane)), recorder);
    const ports = { decorateEvents: (events: Parameters<typeof recorder.events>[0], index?: number) => recorder.events(events, index === undefined ? BENCH_LANES.main : BENCH_LANES.child(index)) };
    const indexOf = runSpawnIndexes(ports);
    const keys = [11, 12, 13];
    // Run start: each child's index is taken in the order its run starts.
    const indexes = new Map(keys.map((key) => [key, indexOf(child(key))!] as const));
    // Model setup finishes in another order: each child's model lane is read from its own index.
    const modelLaneOf = new Map<number, string>();
    for (const key of [13, 11, 12]) {
      await port(undefined, undefined, undefined, { child: indexes.get(key)! });
      modelLaneOf.set(key, modelLanes.at(-1)!);
    }
    // The event seams are bound, and the children's calls dispatch, in a third order (a resumed child re-reads its index).
    for (const key of [12, 13, 11, 12]) hostEventFields(ports, indexOf(child(key))).decorateEvents!({ emit: () => undefined }).emit(dispatched(`t${key}`));
    const calls = recorder.finish({ outcomeText: "" }).toolCalls;
    for (const key of keys) {
      const eventLanes = new Set(calls.filter((c) => c.name === `t${key}`).map((c) => c.lane));
      expect(eventLanes).toEqual(new Set([modelLaneOf.get(key)]));
    }
    expect(new Set(modelLaneOf.values())).toEqual(new Set([0, 1, 2].map((n) => BENCH_LANES.child(n))));
  });
});
