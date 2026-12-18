import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspaceSymbolIndex } from "./node-symbols.js";

describe("WorkspaceSymbolIndex ordering", () => {
  let root: string | undefined;
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
    root = undefined;
  });

  it("regression: find() breaks a full tie by code-unit path order, not the host locale", async () => {
    root = await mkdtemp(join(tmpdir(), "bf-symbols-order-"));
    for (const dir of ["a", "B"]) {
      await mkdir(join(root, dir), { recursive: true });
      await writeFile(join(root, dir, "x.ts"), "export function widget() {}\n");
    }
    const r = await new WorkspaceSymbolIndex(root).find("widget");
    // Same score, export, kind and path length: `localeCompare` puts a/x.ts first under ICU; code-unit order puts 'B' (0x42) first.
    expect(r.matches?.map((m) => m.path)).toEqual(["B/x.ts", "a/x.ts"]);
  });
});
