import { describe, expect, it } from "vitest";
import { ownerOfRun } from "./childRunHost";

describe("ownerOfRun", () => {
  it("regression: a minimal sub-agent spec (bare lineage, no agent) falls back to the owner name instead of throwing", () => {
    const owner = ownerOfRun({ chatId: 7302, child: { lineage: {} } } as never, "Builderforce");
    expect(owner.key).toBe(7302);
    expect(owner.name).toBe("Builderforce");
    expect(owner.depth).toBe(0);
  });

  it("a top-level run is its own root under the owner name", () => {
    const owner = ownerOfRun({ chatId: 5 } as never, "Builderforce");
    expect(owner).toMatchObject({ key: 5, rootChatId: 5, name: "Builderforce", depth: 0 });
  });

  it("a full lineage names the owner by its agent", () => {
    const owner = ownerOfRun({ chatId: 9, child: { lineage: { rootChatId: 5, depth: 2, agent: { name: "Coder", ref: "c" } } } } as never, "Builderforce");
    expect(owner).toMatchObject({ key: 9, rootChatId: 5, name: "Coder", depth: 2 });
  });
});
