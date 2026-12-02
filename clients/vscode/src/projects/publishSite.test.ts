import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchAuthed = vi.fn();

vi.mock("vscode", () => ({
  FileType: { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 },
  Uri: {
    joinPath: (base: { path: string }, ...parts: string[]) => ({ path: [base.path, ...parts].join("/") }),
  },
}));
vi.mock("../bfApi", () => ({ fetchAuthed: (...a: unknown[]) => fetchAuthed(...a) }));

import {
  collectPublishAssets,
  MAX_PUBLISH_FILES,
  publishSite,
  PublishTooLargeError,
  resolveBuildFolder,
  type PublishFsPort,
} from "./publishSite";

const FILE = 1;
const DIR = 2;
const LINK = 64;
type Tree = Record<string, [string, number][]>;

const uri = (path: string) => ({ path }) as never;

function fakeFs(tree: Tree, contents: Record<string, Uint8Array> = {}): PublishFsPort {
  return {
    readDirectory: async (u) => tree[(u as unknown as { path: string }).path] ?? [],
    readFile: async (u) => contents[(u as unknown as { path: string }).path] ?? new Uint8Array([1]),
  };
}

beforeEach(() => fetchAuthed.mockReset());

describe("collectPublishAssets", () => {
  it("walks nested directories and returns POSIX relative paths", async () => {
    const fs = fakeFs({
      "/dist": [["index.html", FILE], ["assets", DIR]],
      "/dist/assets": [["app.js", FILE]],
    });
    const assets = await collectPublishAssets(fs, uri("/dist"));
    expect(assets.map((a) => a.path).sort()).toEqual(["assets/app.js", "index.html"]);
  });

  it("skips symlinks", async () => {
    const fs = fakeFs({ "/dist": [["index.html", FILE], ["linked", LINK], ["linkedFile", LINK | FILE]] });
    expect((await collectPublishAssets(fs, uri("/dist"))).map((a) => a.path)).toEqual(["index.html"]);
  });

  it("throws PublishTooLargeError past the file cap", async () => {
    const entries: [string, number][] = Array.from({ length: MAX_PUBLISH_FILES + 1 }, (_, i) => [`f${i}.js`, FILE]);
    await expect(collectPublishAssets(fakeFs({ "/dist": entries }), uri("/dist"))).rejects.toBeInstanceOf(PublishTooLargeError);
  });

  it("throws PublishTooLargeError past the byte cap", async () => {
    const big = new Uint8Array(21 * 1024 * 1024);
    const fs = fakeFs({ "/dist": [["big.bin", FILE]] }, { "/dist/big.bin": big });
    await expect(collectPublishAssets(fs, uri("/dist"))).rejects.toMatchObject({ limit: "bytes" });
  });
});

describe("resolveBuildFolder", () => {
  it("prefers dist over build and out", async () => {
    const fs = fakeFs({ "/app": [["out", DIR], ["build", DIR], ["dist", DIR]] });
    expect(await resolveBuildFolder(fs, uri("/app"))).toEqual({ path: "/app/dist" });
  });

  it("returns undefined when there is no build output", async () => {
    expect(await resolveBuildFolder(fakeFs({ "/app": [["src", DIR]] }), uri("/app"))).toBeUndefined();
  });
});

describe("publishSite", () => {
  it("sends a FormData whose part names are the asset paths", async () => {
    fetchAuthed.mockResolvedValue(new Response(JSON.stringify({ url: "https://x.builderforce.ai", subdomain: "x" }), { status: 200 }));
    const result = await publishSite({} as never, 5, [{ path: "assets/app.js", bytes: new Uint8Array([1]) }], "x");
    const [, path, init] = fetchAuthed.mock.calls[0];
    expect(path).toBe("/api/ide/projects/5/publish");
    expect([...(init.body as FormData).keys()]).toEqual(["assets/app.js", "subdomain"]);
    expect(result?.url).toBe("https://x.builderforce.ai");
  });

  it("throws the route's error message on a failure", async () => {
    fetchAuthed.mockResolvedValue(new Response(JSON.stringify({ error: "Subdomain taken" }), { status: 409 }));
    await expect(publishSite({} as never, 5, [])).rejects.toThrow("Subdomain taken");
  });

  it("resolves undefined when signed out", async () => {
    fetchAuthed.mockResolvedValue(undefined);
    expect(await publishSite({} as never, 5, [])).toBeUndefined();
  });
});
