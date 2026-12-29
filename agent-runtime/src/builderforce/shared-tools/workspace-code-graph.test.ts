import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initWorkspaceGit } from "../../test-helpers/workspace.js";

const logWarn = vi.hoisted(() => vi.fn());
vi.mock("../../logger.js", () => ({ logWarn }));

import { matchingFiles } from "./workspace-code-graph.js";

let root: string;

async function put(rel: string, content = ""): Promise<void> {
  const full = path.join(root, ...rel.split("/"));
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content);
}

beforeEach(async () => {
  logWarn.mockClear();
  root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-code-graph-"));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("matchingFiles", () => {
  it("regression: matches by glob, skips non-indexed dirs, returns depth-first name order", async () => {
    await put("src/b.ts");
    await put("src/a.ts");
    await put("src/deep/c.ts");
    await put("src/readme.md");
    await put("z.ts");
    await put("node_modules/pkg/index.ts");
    await initWorkspaceGit(root);
    await put(".git/hooks/x.ts");
    expect(await matchingFiles(root, ["**/*.ts"])).toEqual(["src/a.ts", "src/b.ts", "src/deep/c.ts", "z.ts"]);
  });

  it("regression: is not capped at the list_files budget", async () => {
    await Promise.all(Array.from({ length: 1200 }, (_, i) => put(`f/${String(i).padStart(4, "0")}.ts`)));
    expect((await matchingFiles(root, ["**/*.ts"])).length).toBe(1200);
  });

  it("regression: an unreadable root is reported and yields nothing", async () => {
    expect(await matchingFiles(path.join(root, "missing"), ["**/*.ts"])).toEqual([]);
    expect(logWarn).toHaveBeenCalledTimes(1);
    expect(String(logWarn.mock.calls[0]![0])).toContain("[code_analysis] cannot list");
  });
});
