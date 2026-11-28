import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openFileWithinRoot, SafeOpenError } from "./fs-safe.js";

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "fs-safe-"));
  await fs.writeFile(path.join(root, "ok.txt"), "hi");
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("openFileWithinRoot containment (isPathInside)", () => {
  it("regression: opens a file inside the root", async () => {
    const opened = await openFileWithinRoot({ rootDir: root, relativePath: "ok.txt" });
    await opened.handle.close();
    expect(path.basename(opened.realPath)).toBe("ok.txt");
  });

  it("regression: a traversal out of the root is refused as invalid-path", async () => {
    await expect(openFileWithinRoot({ rootDir: root, relativePath: "../outside.txt" })).rejects.toMatchObject({
      name: "SafeOpenError",
      code: "invalid-path",
    });
    expect(SafeOpenError).toBeDefined();
  });
});
