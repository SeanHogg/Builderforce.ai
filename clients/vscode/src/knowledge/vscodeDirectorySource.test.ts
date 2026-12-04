import { describe, expect, it, vi } from "vitest";
import { memoryHashCache, sha256Hex } from "@seanhogg/builderforce-memory/knowledge";
import { createDirectorySource, EVENT_LOOP_YIELD_EVERY, withEventLoopYield, type KnowledgeFs } from "./vscodeDirectorySource";

const enc = new TextEncoder();

/** An in-memory tree under /ws: path → content, with mtimes and a read counter. */
function fakeFs(files: Record<string, string>) {
  const state = { reads: 0, mtime: 1, files: { ...files } };
  let watcher: ((paths: string[]) => void) | undefined;
  const fs: KnowledgeFs = {
    async readDirectory(dir) {
      const prefix = `${dir}/`;
      const out = new Map<string, "file" | "dir">();
      for (const p of Object.keys(state.files)) {
        if (!p.startsWith(prefix)) continue;
        const [head, ...rest] = p.slice(prefix.length).split("/");
        out.set(head!, rest.length > 0 ? "dir" : "file");
      }
      return [...out];
    },
    async stat(path) {
      return { mtime: state.mtime, size: enc.encode(state.files[path] ?? "").length };
    },
    async readFile(path) {
      state.reads += 1;
      return enc.encode(state.files[path] ?? "");
    },
    watch(_base, cb) {
      watcher = cb;
      return () => { watcher = undefined; };
    },
  };
  return { fs, state, emit: (paths: string[]) => watcher?.(paths) };
}

async function listAll(source: ReturnType<typeof createDirectorySource>) {
  const out: Array<{ path: string; hash: string; size: number }> = [];
  for await (const e of source.list()) out.push(e);
  return out;
}

describe("the editor's DirectorySource", () => {
  const tree = {
    "/ws/README.md": "# Hi",
    "/ws/src/a.ts": "export const a = 1;",
    "/ws/node_modules/x/index.js": "nope",
    "/ws/.git/HEAD": "ref",
    "/ws/.builderforce/ignore": "dist/",
    "/ws/.builderforce/knowledge/snap.json": "{}",
    "/ws/.builderforce/symbols.json": "{}",
  };

  it("lists files with their SHA-256, skipping install, VCS and our own state", async () => {
    const { fs } = fakeFs(tree);
    const listed = await listAll(createDirectorySource({ fs, rootPath: "/ws", rootId: "ws", title: "ws" }));
    expect(listed.map((e) => e.path).sort()).toEqual([".builderforce/ignore", "README.md", "src/a.ts"]);
    expect(listed.find((e) => e.path === "README.md")?.hash).toBe(sha256Hex(enc.encode("# Hi")));
  });

  it("re-hashes only files whose mtime or size changed", async () => {
    const { fs, state } = fakeFs(tree);
    const cache = memoryHashCache();
    const source = createDirectorySource({ fs, rootPath: "/ws", rootId: "ws", title: "ws", hashCache: cache });
    await listAll(source);
    const first = state.reads;
    expect(first).toBe(3);
    await listAll(source);
    expect(state.reads).toBe(first);
    state.mtime = 2;
    await listAll(source);
    expect(state.reads).toBe(first * 2);
  });

  it("reads a file as a text document named by its root-relative path", async () => {
    const { fs } = fakeFs(tree);
    const doc = await createDirectorySource({ fs, rootPath: "/ws", rootId: "ws", title: "ws" }).read("src/a.ts");
    expect(doc).toMatchObject({ id: "src/a.ts", content: { kind: "text", text: "export const a = 1;" } });
  });

  it("yields a macrotask to the event loop every yieldEvery files, so a plan walk never freezes the host", async () => {
    // A plan walk hashes in this thread; without a yield between batches the extension host's UI starves
    // until the whole repo is counted. The injected delay stands in for the real macrotask yield: it must
    // run between batches (mid-walk), not only after the last file.
    const files: Record<string, string> = {};
    for (let i = 0; i < EVENT_LOOP_YIELD_EVERY + 5; i++) files[`/big/f${i}.ts`] = `export const f${i} = ${i};`;
    const yields: number[] = [];
    const source = createDirectorySource({
      fs: fakeFs(files).fs, rootPath: "/big", rootId: "big", title: "big",
      yieldDelay: () => { yields.push(0); return Promise.resolve(); },
    });
    const out = await listAll(source);
    expect(out.length).toBe(EVENT_LOOP_YIELD_EVERY + 5);
    // One yield after file 250 (EVENT_LOOP_YIELD_EVERY), none after the final 5 files.
    expect(yields).toHaveLength(1);
  });

  it("does not yield when yieldEvery is 0 (tests walk synchronously)", async () => {
    const { fs } = fakeFs(tree);
    const source = createDirectorySource({ fs, rootPath: "/ws", rootId: "ws", title: "ws", yieldEvery: 0 });
    const out = await listAll(source);
    expect(out.map((e) => e.path).sort()).toEqual([".builderforce/ignore", "README.md", "src/a.ts"]);
  });

  it("withEventLoopYield(0) returns the source untouched", () => {
    const { fs } = fakeFs(tree);
    const source = createDirectorySource({ fs, rootPath: "/ws", rootId: "ws", title: "ws", yieldEvery: 0 });
    expect(withEventLoopYield(source, 0)).toBe(source);
  });

  it("reviews a sub-folder with paths relative to it, and watches only what it lists", async () => {
    const { fs, emit } = fakeFs(tree);
    const source = createDirectorySource({ fs, rootPath: "/ws/src", rootId: "ws/src", title: "src" });
    expect((await listAll(source)).map((e) => e.path)).toEqual(["a.ts"]);
    const seen: string[][] = [];
    const stop = source.watch!((paths) => seen.push(paths));
    emit(["/ws/src/a.ts", "/ws/src/node_modules/y.js", "/ws/README.md"]);
    stop();
    expect(seen).toEqual([["a.ts"]]);
  });
});

describe("the editor's DirectorySource with nested workspace folders", () => {
  const tree = {
    "/ws/README.md": "# Hi",
    "/ws/src/a.ts": "export const a = 1;",
    "/ws/pkg/b.ts": "export const b = 2;",
    "/ws/pkg/deep/c.ts": "export const c = 3;",
    "/ws/pkg2/d.ts": "export const d = 4;",
  };
  const folders = () => [{ path: "/ws" }, { path: "/ws/pkg" }];

  it("regression: the parent root's plan does not list files under a nested workspace folder (its own root indexes it)", async () => {
    const { fs } = fakeFs(tree);
    const source = createDirectorySource({ fs, rootPath: "/ws", rootId: "ws", title: "ws", yieldEvery: 0, workspaceFolders: folders });
    expect((await listAll(source)).map((e) => e.path).sort()).toEqual(["README.md", "pkg2/d.ts", "src/a.ts"]);
  });

  it("regression: the nested folder is reported in skippedFolders() with a reason; a look-alike sibling is walked", async () => {
    const { fs } = fakeFs(tree);
    const source = createDirectorySource({ fs, rootPath: "/ws", rootId: "ws", title: "ws", yieldEvery: 0, workspaceFolders: folders });
    await listAll(source);
    expect(source.skippedFolders()).toEqual([{ path: "pkg", reason: "nested-checkout" }]);
  });

  it("regression: a watch event under a nested workspace folder is dropped for the parent and still delivered for the nested root", () => {
    const { fs, emit } = fakeFs(tree);
    const parent = createDirectorySource({ fs, rootPath: "/ws", rootId: "ws", title: "ws", yieldEvery: 0, workspaceFolders: folders });
    const seenParent: string[][] = [];
    const stopParent = parent.watch!((paths) => seenParent.push(paths));
    emit(["/ws/src/a.ts", "/ws/pkg/b.ts"]);
    emit(["/ws/pkg/deep/c.ts"]);
    stopParent();
    expect(seenParent).toEqual([["src/a.ts"]]);

    const own = createDirectorySource({ fs, rootPath: "/ws/pkg", rootId: "pkg", title: "pkg", yieldEvery: 0, workspaceFolders: folders });
    const seenOwn: string[][] = [];
    own.watch!((paths) => seenOwn.push(paths));
    emit(["/ws/src/a.ts", "/ws/pkg/b.ts"]);
    expect(seenOwn).toEqual([["b.ts"]]);
  });

  it("regression: a watch batch builds the nested-folder matcher once, not once per path", () => {
    const { fs, emit } = fakeFs(tree);
    const asked = vi.fn(folders);
    const source = createDirectorySource({ fs, rootPath: "/ws", rootId: "ws", title: "ws", yieldEvery: 0, workspaceFolders: asked });
    const seen: string[][] = [];
    source.watch!((paths) => seen.push(paths));
    emit(Array.from({ length: 300 }, (_, i) => `/ws/src/f${i}.ts`));
    expect(asked).toHaveBeenCalledTimes(1);
    expect(seen[0]).toHaveLength(300);
  });

  it("the nested folder's own root still lists its files, and a root with no nested folders is unchanged", async () => {
    const { fs } = fakeFs(tree);
    const own = createDirectorySource({ fs, rootPath: "/ws/pkg", rootId: "pkg", title: "pkg", yieldEvery: 0, workspaceFolders: folders });
    expect((await listAll(own)).map((e) => e.path).sort()).toEqual(["b.ts", "deep/c.ts"]);
    const plain = createDirectorySource({ fs, rootPath: "/ws", rootId: "ws", title: "ws", yieldEvery: 0, workspaceFolders: () => [{ path: "/ws" }] });
    expect((await listAll(plain)).length).toBe(5);
    expect(plain.skippedFolders()).toEqual([]);
  });
});
