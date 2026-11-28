import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadWebMedia } from "./media.js";

// A valid 1x1 PNG.
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const REFUSED = /not under an allowed directory/;

describe("loadWebMedia local root containment", () => {
  let base: string;
  let root: string;
  beforeEach(async () => {
    base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-media-contain-")));
    root = path.join(base, "b");
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(path.join(root, "in.png"), TINY_PNG);
    await fs.writeFile(path.join(base, "out.png"), TINY_PNG);
    await fs.mkdir(path.join(base, "bc"), { recursive: true });
    await fs.writeFile(path.join(base, "bc", "sib.png"), TINY_PNG);
  });
  afterEach(() => fs.rm(base, { recursive: true, force: true }));

  const load = (file: string) => loadWebMedia(file, 1024 * 1024, { localRoots: [root] });

  it("regression: a file inside the allowed root loads", async () => {
    const result = await load(path.join(root, "in.png"));
    expect(result.buffer.length).toBeGreaterThan(0);
  });

  it("regression: a ../ escape and a prefix-sibling (b vs bc) are refused", async () => {
    await expect(load(path.join(root, "..", "out.png"))).rejects.toThrow(REFUSED);
    await expect(load(path.join(base, "bc", "sib.png"))).rejects.toThrow(REFUSED);
  });

  it("regression: a link inside the root that points outside it is refused", async () => {
    const outside = path.join(base, "elsewhere");
    await fs.mkdir(outside, { recursive: true });
    await fs.writeFile(path.join(outside, "secret.png"), TINY_PNG);
    // A junction on Windows (no symlink privilege needed); a plain directory symlink elsewhere.
    await fs.symlink(outside, path.join(root, "link"), "junction");
    await expect(load(path.join(root, "link", "secret.png"))).rejects.toThrow(REFUSED);
  });
});
