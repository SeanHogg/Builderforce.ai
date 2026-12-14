import { mkdtemp, mkdir, rm, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it, vi } from "vitest";
import { rememberWorkspaceMap, workspaceMapFor } from "./workspaceMapScan";

const symbols = vi.hoisted(() => vi.fn(async () => ""));
const walk = vi.hoisted(() => vi.fn(() => { throw Error("unexpected workspace walk"); }));
vi.mock("@builderforce/agent-tools/workspace", () => ({ walkWorkspace: walk }));
vi.mock("../context/desktopContext", () => ({ desktopRepoMapSection: async () => "" }));
vi.mock("../workspace/workspaceSymbols", () => ({ symbolIndexGrounding: symbols }));
vi.mock("../memory/longTermGrounding", () => ({ longTermGroundingSection: async () => "" }));
vi.mock("../memory/sessionNotes", () => ({ readRecentSessionNotes: async () => "" }));
vi.mock("../host/hostCostLevers", () => ({ hostCostLeverOn: () => false }));
import { getStableGrounding } from "../memory/grounding";

it("regression: chat performs zero package walks before and after an explicit plan and sees the new map on its next turn", async () => {
  const root = await mkdtemp(join(tmpdir(), "bf-map-explicit-"));
  try {
    await mkdir(join(root, "api"));
    await writeFile(join(root, "api", "package.json"), JSON.stringify({ scripts: { test: "vitest" } }));
    expect(await getStableGrounding(root)).toBeUndefined();
    expect(await workspaceMapFor(root, "last-scan")).toBe("");
    await rememberWorkspaceMap(root, [{ path: "api/package.json" }]);
    expect(await getStableGrounding(root)).toContain("api");
    expect(await workspaceMapFor(root, "last-scan")).toContain("test");
    expect(walk).not.toHaveBeenCalled();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("regression: both normal chat entry points request only the last explicitly scanned workspace map", async () => {
  const sources = await Promise.all(["./buildContextPack.ts", "../memory/grounding.ts"].map(file => readFile(new URL(file, import.meta.url), "utf8")));
  for (const source of sources) expect(source).toMatch(/workspaceMapFor\([^,]+, "last-scan"\)/);
});

it("regression: a scan with no package manifests refreshes previously cached empty grounding when it adds symbols", async () => {
  const root = "/explicit-empty-package-map";
  symbols.mockResolvedValueOnce("").mockResolvedValueOnce("## Symbols updated by scan");
  expect(await getStableGrounding(root)).toBeUndefined();
  await rememberWorkspaceMap(root, []);
  expect(await workspaceMapFor(root, "last-scan")).toBe("");
  expect(await getStableGrounding(root)).toBe("## Symbols updated by scan");
  expect(walk).not.toHaveBeenCalled();
});
