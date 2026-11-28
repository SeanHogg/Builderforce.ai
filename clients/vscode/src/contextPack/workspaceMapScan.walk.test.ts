import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hostLog = vi.hoisted(() => vi.fn());
vi.mock("../host/hostLog", () => ({ hostLog }));

import { scanWorkspacePackages } from "./workspaceMapScan";

let root: string;

async function put(rel: string, content = "{}"): Promise<void> {
  const full = path.join(root, ...rel.split("/"));
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content);
}

beforeEach(async () => {
  hostLog.mockClear();
  root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-wmscan-"));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("scanWorkspacePackages walk", () => {
  it("regression: skips dot dirs, dependency dirs and a package's internal dirs; honours the depth cap", async () => {
    await put("package.json");
    await put("pnpm-lock.yaml", "");
    await put("src/inner/package.json"); // inside a package's src: not another package
    await put("apps/web/package.json");
    await put(".hidden/package.json");
    await put("node_modules/dep/package.json");
    await put("a/b/c/d/e/f/package.json"); // six levels deep, past the default cap of five
    const { dirs, stamps } = await scanWorkspacePackages(root);
    expect(dirs.map((d) => d.path)).toEqual(["", "apps/web"]);
    expect(dirs[0]!.lockfiles.length).toBe(1);
    expect(stamps.has(path.join(root, "package.json"))).toBe(true);
    expect(stamps.has(root)).toBe(true);
    expect(hostLog).not.toHaveBeenCalled();
  });

  it("regression: stops listing at the folder cap", async () => {
    await Promise.all(Array.from({ length: 5100 }, (_, i) => fs.mkdir(path.join(root, `d${String(i).padStart(4, "0")}`))));
    await put("d0000/package.json");
    await put("zpkg/package.json"); // sorts after every d-folder: queued but never listed
    const { dirs } = await scanWorkspacePackages(root);
    expect(dirs.map((d) => d.path)).toEqual(["d0000"]);
  });

  it("regression: an unreadable root is reported and yields an empty snapshot", async () => {
    const snapshot = await scanWorkspacePackages(path.join(root, "missing"));
    expect(snapshot.dirs).toEqual([]);
    expect(snapshot.stamps.size).toBe(0);
    expect(hostLog).toHaveBeenCalledTimes(1);
    expect(String(hostLog.mock.calls[0]![0])).toContain("[workspace-map] cannot walk");
  });
});
