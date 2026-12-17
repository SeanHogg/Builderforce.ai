import { describe, expect, it } from "vitest";
import { LOCAL_AGENT_CATALOG, findLocalAgent } from "./index";

describe("LOCAL_AGENT_CATALOG", () => {
  it("has unique ids", () => {
    const ids = LOCAL_AGENT_CATALOG.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives every entry a launch command", () => {
    for (const a of LOCAL_AGENT_CATALOG) expect(a.launch.command.trim()).not.toBe("");
  });

  it("finds an agent by id", () => {
    expect(findLocalAgent("kimi")?.launch).toEqual({ command: "kimi", args: ["acp"] });
    expect(findLocalAgent("builderforce")).toBeUndefined();
  });
});
