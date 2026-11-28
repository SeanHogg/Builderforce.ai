import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readChangedExcerpt } from "./changedExcerpt";

describe("readChangedExcerpt containment", () => {
  let base: string;
  let root: string;
  beforeEach(async () => {
    base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "bf-excerpt-")));
    root = path.join(base, "b");
    await fs.mkdir(path.join(root, "src"), { recursive: true });
    await fs.writeFile(path.join(root, "src", "in.ts"), "INSIDE_MARKER\n", "utf8");
    await fs.mkdir(path.join(base, "bc"), { recursive: true });
    await fs.writeFile(path.join(base, "bc", "sib.ts"), "SIBLING_SECRET\n", "utf8");
    await fs.writeFile(path.join(base, "out.ts"), "OUTSIDE_SECRET\n", "utf8");
  });
  afterEach(() => fs.rm(base, { recursive: true, force: true }));

  it("regression: reads inside the root; never a ../ escape, an absolute outside path or a prefix-sibling (b vs bc)", async () => {
    const excerpt = await readChangedExcerpt(root, [
      "src/in.ts",
      "../out.ts",
      path.join(base, "out.ts"),
      "../bc/sib.ts",
      path.join(base, "bc", "sib.ts"),
    ]);
    expect(excerpt).toContain("INSIDE_MARKER");
    expect(excerpt).not.toContain("OUTSIDE_SECRET");
    expect(excerpt).not.toContain("SIBLING_SECRET");
  });
});
