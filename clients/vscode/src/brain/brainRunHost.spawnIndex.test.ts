/**
 * The host's ONE spawn index is taken lazily, once a sub-agent's setup reaches its model step (`brainRunHost.ts`,
 * `hostEventSeam.ts`): a sub-agent stopped earlier in its setup takes none, so the next sub-agent's lanes start at `child:0`.
 */
import { expect, it } from "vitest";
import { resetBrainRunStore } from "@seanhogg/builderforce-brain-embedded";
import { createBrainRunHost } from "./brainRunHost";
import { ports, start } from "./brainRunHostTestKit";
import type { RunSpec } from "../child/childRunHost";

/**
 * A sub-agent's spec: a bare lineage under the owner chat (the owner's name stands in for a missing agent). The host's start
 * takes the full `RunSpec` (`brainRunHost.ts`), the child door's shape; its public contract names only the webview fields.
 */
const asChild: Partial<RunSpec> = { child: { lineage: { rootChatId: 9100, agent: { ref: "a1", name: "Ada" } } } as never };

it("regression: a sub-agent stopped during its setup consumes no spawn index; the next sub-agent's model is handed index 0", async () => {
  resetBrainRunStore();
  let entered!: () => void;
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { entered = resolve; });
  const held = new Promise<[]>(resolve => { release = () => resolve([]); });
  let policyReads = 0;
  const handed: Array<number | undefined> = [];
  const host = createBrainRunHost(ports({
    script: [],
    // The bench's binding: the host numbers its sub-agents only while the event seam is bound (`hostEventSeam.ts`).
    decorateEvents: (events) => events,
    // The first sub-agent's setup is held at its first step, where it is stopped; every later read answers at once.
    policyGates: () => {
      policyReads += 1;
      if (policyReads > 1) return Promise.resolve([]);
      entered();
      return held;
    },
    // The model step: record the index the stream port is handed, then end the run (it never needs a loop here).
    stream: async (_onFallback, _choice, _policy, run) => {
      handed.push(run?.child);
      throw new Error("model setup reached");
    },
  }));
  try {
    const stopped = start(-9101, host, asChild);
    await waiting;
    host.stop(-9101);
    release();
    await stopped;
    await start(-9102, host, asChild);
    expect(handed).toEqual([0]);
  } finally {
    host.dispose();
  }
});
