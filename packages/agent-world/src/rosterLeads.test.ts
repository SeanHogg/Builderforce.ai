import { describe, expect, it } from "vitest";
import { foldProtocol, initialWorld } from "./index.js";
import { builtinAgentOf } from "./agentIdentity.js";
import type { AgentSource } from "./protocol.js";
import { withLeads, type AreaLead } from "./rosterLeads.js";

type Joined = [id: string, source: AgentSource, agentRef?: string];
const at = { seq: 0, ts: 0 };
const world = (...agents: Joined[]) => agents.reduce(
  (state, [agentId, source, agentRef]) => foldProtocol(state, { type: "agent.joined", agentId, role: agentId, source, ...(agentRef && { agentRef }) }, at),
  initialWorld(),
);
const working = (state: ReturnType<typeof world>, agentId: string) => foldProtocol(state, { type: "agent.status", agentId, state: "executing" }, at);
const asking = (state: ReturnType<typeof world>, agentId: string) =>
  foldProtocol(state, { type: "agent.waiting", kind: "approval", agentId, askId: "a", question: "Go on?", options: [] }, at);
const ids = (state: { agents: readonly { id: string }[] }) => state.agents.map(({ id }) => id);

const lead = (id: string, name: string, area: AreaLead["area"], kind: string): AreaLead => ({ id, name, area, is: (ref) => builtinAgentOf(ref)?.kind === kind });
const cfo = lead("cfo-t12", "CFO", "measure", "cfo"), cto = lead("cto-t12", "CTO", "make", "cto");
const SEAT = "seat:finance", ROW = "cfo-t12";

describe("withLeads", () => {
  it("regression: a lead nobody works as joins at rest, in its area, after everybody who is there", () => {
    const shown = withLeads(world(["chat:1", "chat"]), [cto, cfo]);
    expect(ids(shown)).toEqual(["chat:1", "cto-t12", "cfo-t12"]);
    expect(shown.agents[1]).toMatchObject({ name: "CTO", area: "make", source: "roster", state: "idle" });
  });

  it.each([[SEAT, ROW], [ROW, SEAT]])("regression: %s and %s are one agent, whichever joined first and whichever is at work", (first, second) => {
    const both = world([first, "workforce"], [second, "workforce"]);
    expect(ids(withLeads(both, [cfo]))).toEqual([first]);
    expect(ids(withLeads(working(both, first), [cfo]))).toEqual([first]);
    expect(ids(withLeads(working(both, second), [cfo]))).toEqual([second]);
  });

  it.each([SEAT, ROW])("regression: a run named by %s is the lead: none stands at the town beside it", (ref) => {
    expect(ids(withLeads(working(world([ref, "workforce"]), ref), [cfo]))).toEqual([ref]);
  });

  describe.each([SEAT, ROW])("a chat that works as %s", (ref) => {
    const chat: Joined = ["chat:1", "chat", ref];

    it.each([SEAT, ROW])("regression: is the lead, before or after %s joined", (own) => {
      expect(ids(withLeads(world(chat), [cfo]))).toEqual(["chat:1"]);
      expect(ids(withLeads(world(chat, [own, "workforce"]), [cfo]))).toEqual(["chat:1"]);
      expect(ids(withLeads(world([own, "workforce"], chat), [cfo]))).toEqual(["chat:1"]);
    });
  });

  it("regression: what was asked, and what was started, under the id that is left out is the lead's that stays", () => {
    const both = asking(working(world([ROW, "workforce"], [SEAT, "workforce"]), ROW), SEAT);
    const state = foldProtocol(both, { type: "agent.joined", agentId: "child:1", role: "Helper", parentId: SEAT, source: "child" }, at);
    const shown = withLeads(state, [cfo]);
    expect(ids(shown)).toEqual([ROW, "child:1"]);
    expect(shown.asks.map(({ agentId }) => agentId)).toEqual([ROW]);
    expect(shown.agents[1]!.parentId).toBe(ROW);
  });

  it("two chats that work as one lead are two pieces of work: both stay, and nobody stands at the town", () => {
    const chats = world(["chat:1", "chat", ROW], ["chat:2", "chat", SEAT]);
    expect(withLeads(chats, [cfo])).toBe(chats);
  });

  it("nothing to change is the same world", () => {
    const shown = withLeads(world(["chat:1", "chat"]), [cto, cfo]);
    expect(withLeads(shown, [cto, cfo])).toBe(shown);
    expect(withLeads(shown, [])).toBe(shown);
  });
});
