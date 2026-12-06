import { afterEach, describe, expect, it } from "vitest";
import { forgetRunBaseline, rememberRunBaseline, runBaselineRepoOf } from "./runBaselines";
import type { ChangeSetRepoBaseline } from "./runChangeBaseline";

const repo = (root: string): ChangeSetRepoBaseline => ({ root, name: root, repository: root, files: {} });

describe("runBaselines", () => {
  afterEach(() => forgetRunBaseline("r1"));

  it("finds the repository the root is inside, deepest first", () => {
    rememberRunBaseline("r1", { capturedAt: "t", repos: [repo("C:/ws"), repo("C:/ws/pkg")] });
    expect(runBaselineRepoOf("r1", "C:/ws/pkg/src")?.root).toBe("C:/ws/pkg");
    expect(runBaselineRepoOf("r1", "c:\\ws")?.root).toBe("C:/ws");
  });

  it("is undefined for an unknown run, an outside root, or a forgotten run", () => {
    rememberRunBaseline("r1", { capturedAt: "t", repos: [repo("C:/ws")] });
    expect(runBaselineRepoOf("other", "C:/ws")).toBeUndefined();
    expect(runBaselineRepoOf("r1", "C:/elsewhere")).toBeUndefined();
    forgetRunBaseline("r1");
    expect(runBaselineRepoOf("r1", "C:/ws")).toBeUndefined();
  });
});
