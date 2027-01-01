import { expect, it } from "vitest";
import { agentPersonaChoice, resetBrainRunStore } from "@seanhogg/builderforce-brain-embedded";
import type { RunSpec } from "../child/childRunHost";
import { createBrainRunHost } from "./brainRunHost";
import { freshChatId, ports, start } from "./brainRunHostTestKit";
import { runAgentRef } from "./runAgentRef";

/** Whom a run works as: what stands its figure at the desk given to that agent. */
const ada = { kind: "workforce", ref: "a1", name: "Ada" };
const as = (choice: string): Partial<RunSpec> => ({ opening: { persona: { choice, agents: [ada] } } });
const asChild = { child: { lineage: { rootChatId: 9200, agent: { ref: "a2", name: "Bo" } } } } as unknown as Partial<RunSpec>;

it("is the persona picked for the chat, or a sub-agent's delegate, and else nobody", () => {
  expect(runAgentRef(as(agentPersonaChoice(ada)))).toBe("a1");
  expect(runAgentRef(as("default"))).toBeUndefined();
  expect(runAgentRef(asChild)).toBe("a2");
  // A sub-agent of a chat with a persona is not that persona.
  expect(runAgentRef({ ...as(agentPersonaChoice(ada)), child: { lineage: { rootChatId: 9200 } } } as unknown as RunSpec)).toBeUndefined();
  expect(runAgentRef(undefined)).toBeUndefined();
});

it("regression: the run host names it for each of its runs, and not for another engine's run on the same chat", async () => {
  resetBrainRunStore();
  const host = createBrainRunHost(ports({ script: [], stream: async () => { throw new Error("model setup reached"); } }));
  const chat = freshChatId();
  try {
    await start(chat, host, as(agentPersonaChoice(ada)));
    await start(-9201, host, asChild);
    expect([host.agentRefOf!(chat), host.agentRefOf!(-9201), host.agentRefOf!(freshChatId())]).toEqual(["a1", "a2", undefined]);
    const engine = host.relayEngineRun(chat);
    expect(host.agentRefOf!(chat)).toBeUndefined();
    engine.release();
    expect(host.agentRefOf!(chat)).toBe("a1");
  } finally {
    host.dispose();
  }
});
