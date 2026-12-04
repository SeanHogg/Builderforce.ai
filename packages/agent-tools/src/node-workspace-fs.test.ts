import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nodeBuilderforceFs } from "./node-workspace-fs.js";
import { PathEscapesRootError } from "./node-path.js";

let root: string;
let bf: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "bf-wsfs-"));
  bf = join(root, ".builderforce");
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("nodeBuilderforceFs", () => {
  it("returns null for a missing file and [] for a missing directory", async () => {
    const fs = nodeBuilderforceFs(bf);
    expect(await fs.readText("manifest.json")).toBeNull();
    expect(await fs.list("memory/long-term")).toEqual([]);
  });

  it("writeText creates parent directories and readText round-trips", async () => {
    const fs = nodeBuilderforceFs(bf);
    await fs.writeText("memory/session/maps.jsonl", "a\n");
    expect(await fs.readText("memory/session/maps.jsonl")).toBe("a\n");
    expect(await readFile(join(bf, "memory", "session", "maps.jsonl"), "utf-8")).toBe("a\n");
  });

  it("list returns file names only, not sub-directories", async () => {
    const fs = nodeBuilderforceFs(bf);
    await fs.writeText("memory/a.md", "1");
    await fs.writeText("memory/b.md", "2");
    await fs.writeText("memory/session/c.md", "3");
    expect((await fs.list("memory")).sort()).toEqual(["a.md", "b.md"]);
  });

  it("move creates the target's parent directories and removes the source", async () => {
    const fs = nodeBuilderforceFs(bf);
    await fs.writeText("memory/2026-01-01.md", "note");
    await fs.move("memory/2026-01-01.md", "memory/session/2026-01-01.md");
    expect(await fs.readText("memory/2026-01-01.md")).toBeNull();
    expect(await fs.readText("memory/session/2026-01-01.md")).toBe("note");
  });

  it("remove deletes a file and is a no-op for a missing one", async () => {
    const fs = nodeBuilderforceFs(bf);
    await fs.writeText("x.txt", "x");
    await fs.remove("x.txt");
    await fs.remove("x.txt");
    await expect(stat(join(bf, "x.txt"))).rejects.toThrow();
  });

  it("rejects a path that escapes the .builderforce folder, on every operation", async () => {
    const fs = nodeBuilderforceFs(bf);
    await expect(fs.readText("../secret.txt")).rejects.toBeInstanceOf(PathEscapesRootError);
    await expect(fs.writeText("../escape.txt", "x")).rejects.toBeInstanceOf(PathEscapesRootError);
    await expect(fs.list("..")).rejects.toBeInstanceOf(PathEscapesRootError);
    await expect(fs.move("a", "../b")).rejects.toBeInstanceOf(PathEscapesRootError);
    await expect(fs.remove("../../x")).rejects.toBeInstanceOf(PathEscapesRootError);
    await expect(stat(join(root, "escape.txt"))).rejects.toThrow();
  });
});
