import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { WorkspaceSymbolIndex } from "./node-symbols.js";

it("regression: full refresh and watcher updates skip marker-defined dependency folders but include same-named source folders", async () => {
  const root = await mkdtemp(join(tmpdir(), "bf-symbol-markers-"));
  try {
    for (const sub of ["app", "lib"]) {
      await mkdir(join(root, sub, "packages"), { recursive: true });
      await writeFile(join(root, sub, "packages", "a.ts"), "export function packageSymbol() {}");
    }
    await writeFile(join(root, "app", "packages.config"), "<packages />");
    const index = new WorkspaceSymbolIndex(root);
    expect((await index.find("packageSymbol")).matches?.map(hit => hit.path)).toEqual(["lib/packages/a.ts"]);
    index.markDirty("app/packages/a.ts");
    expect((await index.find("packageSymbol")).matches?.map(hit => hit.path)).toEqual(["lib/packages/a.ts"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
