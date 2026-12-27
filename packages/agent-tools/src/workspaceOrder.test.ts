import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { scanFiles } from "@builderforce/code/scan";
import { memoryWorkspaceFs, snapshotWorkspaceFs } from "./memoryWorkspaceFs.js";
import { nodeWorkspaceFs } from "./node-workspace.js";
import { createRepoCapabilities } from "./workspace.js";

it("gives disk, mutable and attached workspaces the same files before either search limit", async () => {
  const root = await mkdtemp(join(tmpdir(), "workspace-order-"));
  try {
    const files = new Map<string, string>();
    for (const dir of ["z", "a"]) {
      await mkdir(join(root, dir));
      for (let i = 19; i >= 0; i--) {
        const path = `${dir}/file${i}.ts`;
        files.set(path, "found");
        await writeFile(join(root, path), "found");
      }
    }
    const disk = nodeWorkspaceFs(root);
    const reference = await createRepoCapabilities(disk).repoRead.listFiles();
    for (const fs of [snapshotWorkspaceFs(files), memoryWorkspaceFs(files), disk]) {
      const read = createRepoCapabilities(fs).repoRead;
      expect(await read.listFiles()).toEqual(reference);
      for (const cap of [{ maxMatches: 2 }, { maxFiles: 2 }]) {
        const result = await scanFiles(fs, "found", "", { ...cap, concurrency: 4 });
        expect(result.matches?.map(m => m.path)).toEqual(["a/file0.ts", "a/file1.ts"]);
        expect(result.truncated).toBe(true);
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("isolates an attachment from edits and never shares directory entries with callers", async () => {
  const files = new Map(Array.from({ length: 40 }, (_, i) => [`src/f${i}`, "original"] as const));
  const fs = snapshotWorkspaceFs(files);
  files.clear();
  for await (const entry of fs.list("", {})) entry.path = "changed";
  expect(await createRepoCapabilities(fs).repoRead.listFiles()).toMatchObject({ ok: true, paths: expect.arrayContaining(["src/f0"]) });
  expect(await fs.read("src/f0", { maxBytes: 3 })).toMatchObject({ content: "ori", truncated: true });
  await expect(fs.write("src/f0", "edit")).rejects.toThrow();
  await expect(fs.remove("src/f0")).rejects.toThrow();
});
