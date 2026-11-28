import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hostLog = vi.hoisted(() => vi.fn());
vi.mock("../host/hostLog", () => ({ hostLog }));
vi.mock("vscode", () => ({ workspace: { workspaceFolders: [] } }));
vi.mock("../models/modelRouting", () => ({ routeComplete: async () => "" }));

import { scanTree } from "./codebaseScan";

let root: string;

async function put(rel: string, content = "x"): Promise<void> {
  const full = path.join(root, ...rel.split("/"));
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content);
}

beforeEach(async () => {
  hostLog.mockClear();
  root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-scantree-"));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("scanTree walk", () => {
  it("regression: skips ignored and dependency dirs, drops files past seven segments, indexes root files and shallow docs", async () => {
    await put(".gitignore", "secret.txt\nbuild-out/\n");
    await put("package.json", "{}");
    await put("README.md");
    await put("secret.txt");
    await put("docs/guide.md");
    await put("docs/notes.txt");
    await put("src/a.ts");
    await put("node_modules/dep/index.js");
    await put("build-out/x.js");
    await put("a/b/c/d/e/f/seven.ts"); // 7 segments: kept
    await put("a/b/c/d/e/f/g/eight.ts"); // 8 segments: dropped
    const data = await scanTree(root);
    expect(data.manifests).toEqual(["package.json"]);
    expect(data.rootFiles).toEqual(expect.arrayContaining(["README.md", "package.json", "docs/guide.md"]));
    expect(data.rootFiles).not.toContain("docs/notes.txt");
    expect(data.rootFiles).not.toContain("secret.txt");
    expect(data.dirs).not.toContain("node_modules");
    expect(data.dirs).not.toContain("build-out");
    expect(data.dirs).toContain("a/b/c/d/e/f/g"); // the folder is named, its files are not
    expect(data.extCounts.get(".ts")).toBe(2); // src/a.ts + seven.ts
    expect(data.fileCount).toBe(data.extCounts.size > 0 ? [...data.extCounts.values()].reduce((a, b) => a + b, 0) : 0);
    expect(data.truncated).toBe(false);
    expect(hostLog).not.toHaveBeenCalled();
  });

  it("regression: stops at the folder cap and says so", async () => {
    await Promise.all(Array.from({ length: 3100 }, (_, i) => fs.mkdir(path.join(root, `d${String(i).padStart(4, "0")}`))));
    const data = await scanTree(root);
    expect(data.truncated).toBe(true);
  });

  it("regression: an unreadable root is reported and yields an empty scan", async () => {
    const data = await scanTree(path.join(root, "missing"));
    expect(data.fileCount).toBe(0);
    expect(data.dirs).toEqual([]);
    expect(data.truncated).toBe(false);
    expect(hostLog).toHaveBeenCalledTimes(1);
    expect(String(hostLog.mock.calls[0]![0])).toContain("[codebase-scan] cannot list");
  });
});
