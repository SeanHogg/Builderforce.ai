import { describe, expect, it, vi } from "vitest";
import { collectDetectionFiles, isDetectionDirectory, isDetectionFile, type DetectionEntry, type DetectionFileSource } from "./detectionFiles";

/** A tree of files (path → text) as a source; `unlistable` directories fail to list. */
function treeSource(tree: Record<string, string>, unlistable: string[] = []): DetectionFileSource {
  return {
    list: async (dir) => {
      if (unlistable.includes(dir)) throw new Error(`cannot list ${dir}`);
      const prefix = dir === "" ? "" : `${dir}/`;
      const entries = new Map<string, DetectionEntry>();
      for (const path of Object.keys(tree)) {
        if (!path.startsWith(prefix)) continue;
        const rest = path.slice(prefix.length);
        const [first] = rest.split("/");
        entries.set(first!, { name: first!, kind: rest.includes("/") ? "directory" : "file" });
      }
      return [...entries.values()];
    },
    size: async (relative) => (relative in tree ? new TextEncoder().encode(tree[relative]).length : undefined),
    read: async (relative) => tree[relative]!,
  };
}

const none = (): void => undefined;

describe("collectDetectionFiles", () => {
  it("reads source files and never dependencies, build output or .builderforce/ beyond the manifest", async () => {
    const files = await collectDetectionFiles(treeSource({
      "package.json": "{}",
      "src/app.ts": "x",
      "node_modules/a/index.js": "x",
      "dist/out.js": "x",
      ".builderforce/builderforce.json": "{\"version\":1}",
      ".builderforce/hooks/h.sh": "x",
    }), none);
    expect([...files.keys()].sort()).toEqual([".builderforce/builderforce.json", "package.json", "src/app.ts"]);
  });

  it("reads the manifest first so a cap never cuts it", async () => {
    const files = await collectDetectionFiles(treeSource({ "a.txt": "1", "b.txt": "2", ".builderforce/builderforce.json": "{}" }), none, {
      limits: { maxFiles: 1, maxFileBytes: 100, maxTotalBytes: 100 },
    });
    expect([...files.keys()]).toEqual([".builderforce/builderforce.json"]);
  });

  it("skips binary files and files over the per-file and total caps", async () => {
    const files = await collectDetectionFiles(treeSource({ "bin.dat": "a\u0000b", "big.txt": "x".repeat(50), "a.txt": "1234", "b.txt": "1234" }), none, {
      limits: { maxFiles: 100, maxFileBytes: 10, maxTotalBytes: 6 },
    });
    expect([...files.keys()]).toEqual(["a.txt"]);
  });

  it("regression: a file count over the cap stops the walk instead of reading everything", async () => {
    const tree = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`f${i}.txt`, "x"]));
    const files = await collectDetectionFiles(treeSource(tree), none, { limits: { maxFiles: 5, maxFileBytes: 10, maxTotalBytes: 1000 } });
    expect(files.size).toBe(5);
  });

  it("reports an unreadable subdirectory and goes on; an unreadable root rejects", async () => {
    const report = vi.fn();
    const files = await collectDetectionFiles(treeSource({ "a.txt": "1", "sub/b.txt": "2" }, ["sub"]), report);
    expect([...files.keys()]).toEqual(["a.txt"]);
    expect(report).toHaveBeenCalledWith(expect.any(Error), "sub");
    await expect(collectDetectionFiles(treeSource({}, [""]), none)).rejects.toThrow('cannot list ');
  });
});

describe("selection predicates", () => {
  it("decide which directories and files detection may read", () => {
    expect(isDetectionDirectory("src")).toBe(true);
    expect(isDetectionDirectory("web/node_modules")).toBe(false);
    expect(isDetectionDirectory(".builderforce")).toBe(false);
    expect(isDetectionFile("src/a.ts")).toBe(true);
    expect(isDetectionFile("web/node_modules/x.js")).toBe(false);
    expect(isDetectionFile(".builderforce/builderforce.json")).toBe(true);
    expect(isDetectionFile(".builderforce/cache/x")).toBe(false);
  });
});
