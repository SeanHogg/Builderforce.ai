import { describe, expect, it } from "vitest";
import { foldProtocol } from "./reduceAgents.js";
import { isReviewCrewRole } from "./protocol.js";
import type { WorldState } from "./worldModel.js";
import { initialWorld } from "./worldModel.js";

const activityAgentsCrew = (state: WorldState): [string, boolean][] => state.agents.map((agent) => [agent.id, agent.crew === true]);

describe("a review's crew", () => {
  it("regression: an agent that joins as crew carries the crew flag; any other does not", () => {
    let state = foldProtocol(initialWorld(), { type: "agent.joined", agentId: "r1", role: "reviewer", source: "workforce", crew: true }, { seq: 1, ts: 1 });
    state = foldProtocol(state, { type: "agent.joined", agentId: "c1", role: "chat", source: "chat" }, { seq: 2, ts: 2 });
    expect(activityAgentsCrew(state)).toEqual([["r1", true], ["c1", false]]);
    // A second join (another source naming it) never clears the flag.
    state = foldProtocol(state, { type: "agent.joined", agentId: "r1", role: "reviewer", source: "acp" }, { seq: 3, ts: 3 });
    expect(activityAgentsCrew(state)).toEqual([["r1", true], ["c1", false]]);
  });
});

describe("the review crew role rule", () => {
  it("regression: review and verify slices are a review's crew; code, plan, an unknown or absent role are not", () => {
    expect(["review", "verify", "code", "plan", "chat", "", undefined].map(isReviewCrewRole)).toEqual([true, true, false, false, false, false, false]);
  });
});
