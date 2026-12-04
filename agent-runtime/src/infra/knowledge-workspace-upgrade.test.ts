import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const upgrade = vi.hoisted(() => vi.fn());
vi.mock("@seanhogg/builderforce-memory/workspace", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  upgradeWorkspace: upgrade,
}));
const warn = vi.hoisted(() => vi.fn());
vi.mock("../logger.js", () => ({ logDebug: vi.fn(), logWarn: warn }));

import { upgradeKnowledgeWorkspace } from "./knowledge-workspace-upgrade.js";

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-kl-upg-"));
  upgrade.mockReset();
  warn.mockReset();
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("upgradeKnowledgeWorkspace", () => {
  it("upgrades the workspace's .builderforce folder through the node adapter", async () => {
    upgrade.mockResolvedValue({ from: 1, to: 2, steps: [], newer: false, applied: [] });
    await upgradeKnowledgeWorkspace(root);
    expect(upgrade).toHaveBeenCalledTimes(1);
    // The adapter is rooted at <workspace>/.builderforce: a write lands there.
    const fsArg = upgrade.mock.calls[0]![0] as { writeText(rel: string, t: string): Promise<void> };
    await fsArg.writeText("manifest.json", "{}");
    expect(await fs.readFile(path.join(root, ".builderforce", "manifest.json"), "utf-8")).toBe("{}");
  });

  it("regression: a failed upgrade is reported and never thrown, so the loop still starts", async () => {
    upgrade.mockRejectedValue(new Error("disk full"));
    await expect(upgradeKnowledgeWorkspace(root)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("disk full"));
  });
});
