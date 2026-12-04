import { beforeEach, describe, expect, it, vi } from "vitest";

const enc = new TextEncoder();
const mocks = vi.hoisted(() => ({
  tree: {} as Record<string, string>,
  asked: [] as string[],
}));

const folders = () => [{ path: "/ws" }, { path: "/ws/pkg" }];
vi.mock("./knowledgeFs", () => ({
  vscodeKnowledgeFs: () => ({
    async readDirectory(dir: string) {
      mocks.asked.push(dir);
      const prefix = `${dir}/`;
      const out = new Map<string, "file" | "dir">();
      for (const p of Object.keys(mocks.tree)) {
        if (!p.startsWith(prefix)) continue;
        const [head, ...rest] = p.slice(prefix.length).split("/");
        out.set(head!, rest.length > 0 ? "dir" : "file");
      }
      return [...out];
    },
    async stat(path: string) { return { mtime: 1, size: (mocks.tree[path] ?? "").length }; },
    async readFile(path: string) { mocks.asked.push(path); return enc.encode(mocks.tree[path] ?? ""); },
  }),
}));

import { rootModules } from "./rootModules";

beforeEach(() => {
  mocks.asked.length = 0;
  mocks.tree = {
    "/ws/tsconfig.json": JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "@top/*": ["src/*"] } } }),
    "/ws/src/a.ts": "export const a = 1;",
    "/ws/node_modules/x/tsconfig.json": "{}",
    "/ws/pkg/tsconfig.json": JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "@inner/*": ["src/*"] } } }),
    "/ws/pkg/src/b.ts": "export const b = 1;",
  };
});

describe("rootModules", () => {
  it("regression: the parent root never reads the folders nested inside it as its own (their tsconfig aliases belong to their roots)", async () => {
    const modules = await rootModules({ rootId: "rm-parent", rootPath: "/ws", title: "ws" }, folders);
    expect(mocks.asked.some((p) => p === "/ws/pkg" || p.startsWith("/ws/pkg/"))).toBe(false);
    expect(JSON.stringify(modules.aliases)).not.toContain("@inner");
  });

  it("regression: the editor's skip list applies (no install tree is listed or read)", async () => {
    await rootModules({ rootId: "rm-skip", rootPath: "/ws", title: "ws" }, folders);
    expect(mocks.asked.some((p) => p.startsWith("/ws/node_modules"))).toBe(false);
  });

  it("the nested folder's own root still reads its own tsconfig", async () => {
    const modules = await rootModules({ rootId: "rm-own", rootPath: "/ws/pkg", title: "pkg" }, folders);
    expect(mocks.asked).toContain("/ws/pkg/tsconfig.json");
    expect(JSON.stringify(modules.aliases)).toContain("@inner");
  });
});
