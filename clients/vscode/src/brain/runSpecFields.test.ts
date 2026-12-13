import { describe, expect, it } from "vitest";
import { specRequestFields } from "./runSpecFields";
import type { RunSpec } from "../child/childRunHost";

const spec = (extra: Record<string, unknown> = {}) => ({ ...extra }) as unknown as RunSpec;

describe("specRequestFields", () => {
  it("an empty spec carries only the project (null when absent)", () => {
    expect(specRequestFields(spec())).toEqual({ projectId: null });
  });

  it("regression: a reviewer child's excluded models reach the run request, and an empty list adds nothing", () => {
    expect(specRequestFields(spec({ excludeModels: ["a/x"] }))).toEqual({ projectId: null, excludeModels: ["a/x"] });
    expect(specRequestFields(spec({ excludeModels: [] }))).toEqual({ projectId: null });
  });

  it("regression: a reviewer's binding exclusion and its served-model callback reach the run request", () => {
    const onExcludedModelServed = () => undefined;
    expect(specRequestFields(spec({ excludeModels: ["a/x"], excludeModelsBinding: true, onExcludedModelServed }))).toEqual({
      projectId: null, excludeModels: ["a/x"], excludeModelsBinding: true, onExcludedModelServed,
    });
    expect(specRequestFields(spec({ excludeModelsBinding: false }))).toEqual({ projectId: null });
  });

  it("carries the data fields the spec holds, unchanged", () => {
    const out = specRequestFields(spec({
      maxTokens: 4000,
      reasoning: "high",
      seed: "s",
      priorResearch: "r",
      userTurn: 0,
      seedIds: [1],
      injectedTurnIds: [2],
      userTurnMessageId: 9,
      projectId: 7,
      chatMode: "agent",
      child: { lineage: ["a"] },
      childWorkRefs: [{ id: "w" }],
    }));
    expect(out).toEqual({
      maxTokens: 4000,
      reasoning: "high",
      seed: "s",
      priorResearch: "r",
      userTurn: 0,
      seedIds: [1],
      injectedTurnIds: [2],
      userTurnMessageId: 9,
      projectId: 7,
      chatMode: "agent",
      lineage: ["a"],
      childWorkRefs: [{ id: "w" }],
    });
  });

  it("regression: a userTurn of 0 is kept (only null/undefined drop it) and empty lists are dropped", () => {
    const out = specRequestFields(spec({ userTurn: 0, injectedTurnIds: [], childWorkRefs: [] }));
    expect(out).toEqual({ userTurn: 0, projectId: null });
  });
});
