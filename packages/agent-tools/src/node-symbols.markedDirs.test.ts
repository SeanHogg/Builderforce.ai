import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { WorkspaceSymbolIndex } from "./node-symbols.js";

it("regression: full refresh and watcher updates skip marker-defined dependency folders but include same-named source folders", async () => {
  const root = await mkdtemp(join(tmpdir(), "bf-symbol-markers-"));
  try {
    for (const sub of ["app", "lib"]) {
      await mkdir(join(root, sub, "vendor"), { recursive: true });
      await writeFile(join(root, sub, "vendor", "a.ts"), "export function vendorSymbol() {}");
    }
    await writeFile(join(root, "app", "go.mod"), "module app");
    const index = new WorkspaceSymbolIndex(root);
    expect((await index.find("vendorSymbol")).matches?.map(hit => hit.path)).toEqual(["lib/vendor/a.ts"]);
    index.markDirty("app/vendor/a.ts");
    expect((await index.find("vendorSymbol")).matches?.map(hit => hit.path)).toEqual(["lib/vendor/a.ts"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
