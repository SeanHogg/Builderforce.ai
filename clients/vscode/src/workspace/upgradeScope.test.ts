import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetUpgradeScopeLog, upgradeBuilderforceScope } from "./upgradeScope";

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-upg-"));
  resetUpgradeScopeLog();
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const bf = (...p: string[]) => path.join(root, ".builderforce", ...p);

describe("upgradeBuilderforceScope", () => {
  it("moves a v1 memory/<date>.md into memory/session/ and stamps manifest.json", async () => {
    await fs.mkdir(bf("memory"), { recursive: true });
    await fs.writeFile(bf("memory", "2026-08-20.md"), "note", "utf-8");
    await upgradeBuilderforceScope(root, () => undefined);
    expect(await fs.readFile(bf("memory", "session", "2026-08-20.md"), "utf-8")).toBe("note");
    expect(JSON.parse(await fs.readFile(bf("manifest.json"), "utf-8")).version).toBeGreaterThanOrEqual(2);
  });

  it("logs a newer folder exactly once and leaves it untouched", async () => {
    await fs.mkdir(bf(), { recursive: true });
    await fs.writeFile(bf("manifest.json"), JSON.stringify({ version: 999, entries: {} }), "utf-8");
    const logs: string[] = [];
    await upgradeBuilderforceScope(root, (l) => logs.push(l));
    await upgradeBuilderforceScope(root, (l) => logs.push(l));
    expect(logs).toHaveLength(1);
    expect(JSON.parse(await fs.readFile(bf("manifest.json"), "utf-8")).version).toBe(999);
  });
});
