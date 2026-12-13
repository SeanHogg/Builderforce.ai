import { describe, expect, it, vi } from "vitest";
import { SPAWN_AGENT_MUTATES } from "@seanhogg/builderforce-brain-embedded";
import { subagentToolDef } from "./subagentTool";
import type { ChildControls } from "../child/childRunContract";

describe("spawn_agent approval on the editor", () => {
  it("regression: the editor's spawn_agent asks like a mutation, in agreement with the shared verdict the web binds", () => {
    const children = { canSpawn: true, spawn: vi.fn() } as unknown as ChildControls;
    const def = subagentToolDef({ children });
    expect(SPAWN_AGENT_MUTATES).toBe(true);
    expect(def.mutating).toBe(SPAWN_AGENT_MUTATES);
  });
});
