import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listWorkingSet } from "./folderWorkingSet";

let root: string;

async function put(rel: string): Promise<void> {
  const full = path.join(root, ...rel.split("/"));
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, "x");
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "working-set-"));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("listWorkingSet (shared walkWorkspace)", () => {
  it("regression: lists sorted files, skips dependency folders and nested checkouts, caps with truncated", async () => {
    await put("b.ts");
    await put("a.ts");
    await put("src/c.ts");
    await put("node_modules/dep/index.js");
    await put("nested/.git/HEAD");
    await put("nested/n.ts");

    const all = await listWorkingSet(root);
    expect(all.files.map((f) => f.relativePath)).toEqual(["a.ts", "b.ts", "src/c.ts"]);
    expect(all.truncated).toBe(false);

    const capped = await listWorkingSet(root, 1);
    expect(capped.files).toHaveLength(1);
    expect(capped.truncated).toBe(true);
  });

  it("regression: an unreadable root is an empty, untruncated listing", async () => {
    expect(await listWorkingSet(path.join(root, "missing"))).toEqual({ files: [], truncated: false });
  });
});
