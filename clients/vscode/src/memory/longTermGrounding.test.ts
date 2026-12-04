import { describe, expect, it, vi } from "vitest";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { renderLongTermArea } from "@seanhogg/builderforce-memory/workspace";

vi.mock("../workspace/builderforceScopes", () => ({
  builderforceScopes: async (root: string) => [
    { root, rel: "", kind: "folder" },
    { root: `${root}/apps/web`, rel: "apps/web", kind: "checkout" },
  ],
}));
vi.mock("../host/hostLog", () => ({ hostLog: () => undefined }));
vi.mock("../contextPack/workspaceMapScan", () => ({ workspaceMapFor: async () => "" }));
vi.mock("../context/desktopContext", () => ({ desktopRepoMapSection: async () => "" }));
vi.mock("../workspace/workspaceSymbols", () => ({ symbolIndexGrounding: async () => "" }));
vi.mock("../host/hostCostLevers", () => ({ hostCostLeverOn: () => false }));
vi.mock("./sessionNotes", () => ({ readRecentSessionNotes: async () => "" }));

import { LONG_TERM_GROUNDING_CHARS, orderAreas, readGroundingAreas, renderLongTermGrounding, type GroundingArea } from "./longTermGrounding";
import { getGroundingWithHistory, setGroundingSummary } from "./grounding";

const area = (p: string, updatedAt: string, facts: string[] = [], map = "- a.ts"): GroundingArea => ({
  key: `codemap:${p}`, area: p, path: p, map, facts: facts.map((text) => ({ text, at: "" })), updatedAt,
});

describe("orderAreas", () => {
  it("puts areas around the touched paths first, then newest first", () => {
    const ordered = orderAreas([area("a", "2026-01-01"), area("b", "2026-03-01"), area("c/d", "2026-02-01")], ["c/d/x.ts"]);
    expect(ordered.map((a) => a.path)).toEqual(["c/d", "b", "a"]);
  });
  it("orders by recency alone when no paths are known", () => {
    expect(orderAreas([area("a", "2026-01-01"), area("b", "2026-03-01")]).map((a) => a.path)).toEqual(["b", "a"]);
  });
});

describe("renderLongTermGrounding", () => {
  it("is empty without areas and compact with them", () => {
    expect(renderLongTermGrounding([])).toBe("");
    const text = renderLongTermGrounding([area("web/src", "2026-01-01", ["Scans upgrade first."])]);
    expect(text).toContain("### web/src");
    expect(text).toContain("- Scans upgrade first.");
  });
  it("regression: never exceeds the cap, keeping whole blocks that fit", () => {
    const many = Array.from({ length: 60 }, (_, i) => area(`pkg/${i}`, `2026-01-${String((i % 28) + 1).padStart(2, "0")}`, ["x".repeat(120)]));
    const text = renderLongTermGrounding(many);
    expect(text.length).toBeLessThanOrEqual(LONG_TERM_GROUNDING_CHARS);
    expect(text.endsWith("x".repeat(120))).toBe(true);
  });
});

describe("grounding from disk", () => {
  async function repo(): Promise<string> {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-ltg-"));
    const dir = path.join(root, ".builderforce", "memory", "long-term");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "clients--vscode--src.md"), renderLongTermArea({
      key: "codemap:clients/vscode/src", area: "clients/vscode/src", map: "- clients/vscode/src/a.ts", facts: [{ text: "Upgrade runs per scope.", at: "2026-12-01" }], updatedAt: "2026-12-01",
    }));
    return root;
  }

  it("readGroundingAreas prefixes a checkout's areas with its path", async () => {
    const root = await repo();
    const checkout = path.join(root, "apps", "web", ".builderforce", "memory", "long-term");
    await fs.mkdir(checkout, { recursive: true });
    await fs.writeFile(path.join(checkout, "_root.md"), renderLongTermArea({ key: "codemap:(root)", area: "(root)", map: "- package.json", facts: [], updatedAt: "2026-12-02" }));
    const paths = (await readGroundingAreas(root)).map((a) => a.path).sort();
    expect(paths).toEqual(["apps/web", "clients/vscode/src"]);
  });

  it("regression: a run's grounding includes the committed long-term areas", async () => {
    const root = await repo();
    setGroundingSummary("## Map");
    const text = await getGroundingWithHistory(root);
    expect(text).toContain("## Long-term memory");
    expect(text).toContain("Upgrade runs per scope.");
  });

  it("regression: a folder without long-term memory grounds exactly as before", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-ltg-"));
    setGroundingSummary("## Map");
    expect(await getGroundingWithHistory(root)).toBe("## Map");
  });

  it("regression: getGroundingWithHistory orders long-term areas by the touched paths it is given", async () => {
    const root = await repo();
    const dir = path.join(root, ".builderforce", "memory", "long-term");
    await fs.writeFile(path.join(dir, "docs.md"), renderLongTermArea({ key: "codemap:docs", area: "docs", map: "- docs/a.md", facts: [], updatedAt: "2026-12-09" }));
    setGroundingSummary("## Map");
    const newestFirst = (await getGroundingWithHistory(root))!;
    expect(newestFirst.indexOf("### docs")).toBeLessThan(newestFirst.indexOf("### clients/vscode/src"));
    const touchedFirst = (await getGroundingWithHistory(root, { touched: ["clients/vscode/src/a.ts"] }))!;
    expect(touchedFirst.indexOf("### clients/vscode/src")).toBeLessThan(touchedFirst.indexOf("### docs"));
  });
});
