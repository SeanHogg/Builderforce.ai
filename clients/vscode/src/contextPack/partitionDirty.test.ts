import { describe, expect, it } from "vitest";
import { partitionDirty, qualifyDirtyPath } from "./partitionDirty";
import { CHAT_OWN_DIRTY_NOTE, PREEXISTING_DIRTY_NOTE, renderContextPack, type ContextPackRepo } from "./renderContextPack";

const render = (repo: ContextPackRepo): string => renderContextPack({ focus: [], facts: [], repos: [repo] }).block;

describe("partitionDirty", () => {
  it("splits pre-existing files from the chat's own, normalising separators", () => {
    const r = partitionDirty(["a.ts", "src\\b.ts", "c.ts"], ["./a.ts", "src/b.ts"]);
    expect(r).toEqual({ dirty: ["c.ts"], dirtyTotal: 1, chatDirty: ["a.ts", "src\\b.ts"], chatDirtyTotal: 2 });
  });

  it("with no touched paths every dirty file is pre-existing", () => {
    expect(partitionDirty(["a.ts"], undefined)).toEqual({ dirty: ["a.ts"], dirtyTotal: 1, chatDirty: [], chatDirtyTotal: 0 });
  });
});

describe("git state notes", () => {
  it("regression: files this chat's earlier run changed are not called pre-existing", () => {
    const p = partitionDirty(["src/a.ts"], ["src/a.ts"]);
    const block = render({ repo: "app", branch: "main", dirty: p.dirty, dirtyTotal: p.dirtyTotal, chatDirty: p.chatDirty, chatDirtyTotal: p.chatDirtyTotal });
    expect(block).toContain("1 changed by this chat's earlier runs: src/a.ts");
    expect(block).not.toContain(PREEXISTING_DIRTY_NOTE);
    expect(block).toContain(CHAT_OWN_DIRTY_NOTE);
  });

  it("a mix lists both and keeps the pre-existing note for the others", () => {
    const p = partitionDirty(["src/a.ts", "other.ts"], ["src/a.ts"]);
    const block = render({ repo: "app", branch: "main", dirty: p.dirty, dirtyTotal: p.dirtyTotal, chatDirty: p.chatDirty, chatDirtyTotal: p.chatDirtyTotal });
    expect(block).toContain("1 uncommitted: other.ts; 1 changed by this chat's earlier runs: src/a.ts");
    expect(block).toContain(PREEXISTING_DIRTY_NOTE);
    expect(block).toContain(CHAT_OWN_DIRTY_NOTE);
  });
});

describe("partitionDirty - repo-qualified", () => {
  it("regression: a same-named file in ANOTHER checkout is not called this chat's own", () => {
    const touched = [qualifyDirtyPath("repoA", "src/a.ts")];
    expect(partitionDirty(["src/a.ts"], touched, "repoA")).toMatchObject({ chatDirty: ["src/a.ts"], dirtyTotal: 0 });
    expect(partitionDirty(["src/a.ts"], touched, "repoB")).toMatchObject({ chatDirty: [], dirty: ["src/a.ts"] });
  });
});
