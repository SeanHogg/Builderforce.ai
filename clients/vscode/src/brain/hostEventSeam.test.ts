/** The VSIX host's ONE spawn numbering and its event seam: inert when unbound; bound, each run's sink is handed its index (pipeline-bench §4). */
import { describe, expect, it } from "vitest";
import type { EventSink } from "@builderforce/agent-run";
import { hostEventFields, runSpawnIndexes } from "./hostEventSeam";
import type { RunSpec } from "../child/childRunHost";

const owner = (chatId: number): Pick<RunSpec, "chatId" | "child"> => ({ chatId });
const child = (chatId: number): Pick<RunSpec, "chatId" | "child"> => ({ chatId, child: {} as NonNullable<RunSpec["child"]> });
const SINK: EventSink = { emit: () => undefined };

/** The bench's binding: a decorateEvents port, so the host numbers its sub-agents. */
const BOUND = { decorateEvents: (events: EventSink) => events };

describe("runSpawnIndexes", () => {
  it("regression: an owner has no index; each sub-agent its index in first-run order, kept when the same sub-agent runs again", () => {
    const indexOf = runSpawnIndexes(BOUND);
    expect([owner(1), child(10), child(11), child(10), owner(1), child(12)].map(indexOf)).toEqual([undefined, 0, 1, 0, undefined, 2]);
  });

  it("regression: each host numbers its own sub-agents from 0", () => {
    const a = runSpawnIndexes(BOUND);
    const b = runSpawnIndexes(BOUND);
    expect([a(child(10)), a(child(11)), b(child(20))]).toEqual([0, 1, 0]);
  });

  it("regression: with no decorateEvents port bound (production) nothing is recorded and every run reads no index", () => {
    const ports: { decorateEvents?: (events: EventSink) => EventSink } = {};
    const indexOf = runSpawnIndexes(ports);
    expect([child(10), child(11), owner(1), child(10)].map(indexOf)).toEqual([undefined, undefined, undefined, undefined]);
    // Bound later, numbering starts at 0: the unbound runs recorded nothing.
    ports.decorateEvents = BOUND.decorateEvents;
    expect([child(12), child(10)].map(indexOf)).toEqual([0, 1]);
  });
});

describe("hostEventFields", () => {
  it("regression: with no decorateEvents port (production) a run's request carries no seam at all", () => {
    expect(hostEventFields({}, undefined)).toEqual({});
    expect(hostEventFields({}, 0)).toEqual({});
  });

  it("regression: the bound port is handed the run's spawn index, undefined for an owner", () => {
    const handed: Array<number | undefined> = [];
    const ports = { decorateEvents: (events: EventSink, index?: number) => { handed.push(index); return events; } };
    for (const index of [undefined, 0, 2]) expect(hostEventFields(ports, index).decorateEvents!(SINK)).toBe(SINK);
    expect(handed).toEqual([undefined, 0, 2]);
  });
});
