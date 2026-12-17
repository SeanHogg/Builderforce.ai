import { describe, expect, it } from "vitest";
import type { WorldActivityState, WorldAgent } from "./activityModel.js";
import { reviewCrewAgents, reviewCrewId, withReviewCrew, type ReviewCrewRun } from "./reviewCrew.js";

const run: ReviewCrewRun = { runId: "r1", lanes: [{ phase: "extract", id: 0, path: "src/a.ts" }, { phase: "extract", id: 1 }] };
const name = (lane: { id: number }) => `Reviewer ${lane.id + 1}`;

describe("reviewCrewAgents (a live review run's workers as crew)", () => {
  it("has no crew without a live run", () => {
    expect(reviewCrewAgents(null, name)).toEqual([]);
  });

  it("stands each worker in the World as crew, at the file it reads, with a stable id", () => {
    const crew = reviewCrewAgents(run, name);
    expect(crew).toHaveLength(2);
    expect(crew.every((agent) => agent.crew && agent.role === "review")).toBe(true);
    expect(crew[0]).toMatchObject({ id: "review:r1:extract:0", name: "Reviewer 1", focus: "src/a.ts", task: "src/a.ts" });
    expect(crew[1]!.focus).toBeUndefined();
    expect(reviewCrewAgents(run, name).map((agent) => agent.id)).toEqual(crew.map((agent) => agent.id));
    expect(reviewCrewId("r1", run.lanes[1]!)).toBe("review:r1:extract:1");
  });
});

describe("withReviewCrew", () => {
  const world: WorldActivityState = { agents: [], asks: [] };

  it("returns the same world when there is no crew", () => {
    expect(withReviewCrew(world, [])).toBe(world);
  });

  it("gives a world holding only the crew when the host has none", () => {
    const crew = reviewCrewAgents(run, name);
    expect(withReviewCrew(undefined, crew)).toEqual({ agents: crew, asks: [] });
  });

  it("replaces an agent with the same id instead of doubling it", () => {
    const crew = reviewCrewAgents(run, name);
    const stale: WorldAgent = { ...crew[0]!, name: "old" };
    const merged = withReviewCrew({ ...world, agents: [stale] }, crew);
    expect(merged?.agents.map((agent) => agent.name)).toEqual(["Reviewer 1", "Reviewer 2"]);
  });
});
