import { describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { BuilderforceScope } from "../workspace/builderforceScopes";
import { promoteSessionToLongTerm, relativizePaths, routeAreasToScopes } from "./longTermPromotion";
import { stashPath, STASH_FACTS_FILE, STASH_MAPS_FILE, stashRunKnowledge } from "./sessionStash";

const scopesFor = (root: string): BuilderforceScope[] => [
  { root, rel: "", kind: "folder" },
  { root: path.join(root, "apps", "web"), rel: "apps/web", kind: "checkout" },
  { root: path.join(root, "apps"), rel: "apps", kind: "checkout" },
];

describe("routeAreasToScopes", () => {
  const scopes = scopesFor("/r");
  it("routes to the longest checkout prefix and rewrites the area relative to it", () => {
    const [a, b, c] = routeAreasToScopes(["apps/web/src/ui", "apps/api/src", "apps/web"], scopes);
    expect(a).toMatchObject({ to: "src/ui", scope: { rel: "apps/web" } });
    expect(b).toMatchObject({ to: "api/src", scope: { rel: "apps" } });
    expect(c).toMatchObject({ to: "(root)", scope: { rel: "apps/web" } });
  });
  it("sends everything else (and (root)) to the open folder unchanged", () => {
    const [a, b, c] = routeAreasToScopes(["clients/vscode/src", "(root)", "apps-extra/x"], scopes);
    expect([a!.scope.rel, b!.scope.rel, c!.scope.rel]).toEqual(["", "", ""]);
    expect([a!.to, b!.to, c!.to]).toEqual(["clients/vscode/src", "(root)", "apps-extra/x"]);
  });
  it("falls back to the open folder when no folder scope is listed", () => {
    expect(routeAreasToScopes(["x"], [], "/open")[0]!.scope).toEqual({ root: "/open", rel: "", kind: "folder" });
  });
});

describe("relativizePaths", () => {
  it("strips the checkout prefix from path tokens, keeping everything else", () => {
    const text = "# apps/web/src\n- apps/web/src/a.ts\n- `apps/web/src/b.ts` and (apps/web/c.ts) not apps/website/x.ts or other/apps/web/y.ts";
    expect(relativizePaths(text, "apps/web")).toBe("# src\n- src/a.ts\n- `src/b.ts` and (c.ts) not apps/website/x.ts or other/apps/web/y.ts");
  });
  it("is the identity for the open folder and escapes regex characters in the prefix", () => {
    expect(relativizePaths("- apps/web/a.ts", "")).toBe("- apps/web/a.ts");
    expect(relativizePaths("- a.b/c.ts", "a.b")).toBe("- c.ts");
    expect(relativizePaths("- axb/c.ts", "a.b")).toBe("- axb/c.ts");
  });
});

async function tmp(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "bf-promote-"));
}
const longTermDir = (root: string) => path.join(root, ".builderforce", "memory", "long-term");
const NOW = () => new Date("2026-12-04T10:00:00.000Z");

describe("promoteSessionToLongTerm", () => {
  it("promotes stashed maps and facts to long-term files and truncates the stash", async () => {
    const root = await tmp();
    await stashRunKnowledge(root, {
      key: "codemap:clients/vscode/src",
      content: "# clients/vscode/src\n- clients/vscode/src/a.ts",
      facts: [{ content: "The scan upgrades each scope before writing to it." }],
      at: "2026-12-04T09:00:00.000Z",
    });
    const logs: string[] = [];
    const result = await promoteSessionToLongTerm(root, { scopes: async () => scopesFor(root).slice(0, 1), now: NOW, log: (l) => logs.push(l) });
    expect(result).toMatchObject({ maps: 1, facts: 1, areas: 1, failed: 0 });
    const files = await fs.readdir(longTermDir(root));
    expect(files).toHaveLength(1);
    const text = await fs.readFile(path.join(longTermDir(root), files[0]!), "utf-8");
    expect(text).toContain("key: codemap:clients/vscode/src");
    expect(text).toContain("The scan upgrades each scope before writing to it.");
    await expect(fs.stat(stashPath(root, STASH_MAPS_FILE))).rejects.toThrow();
    await expect(fs.stat(stashPath(root, STASH_FACTS_FILE))).rejects.toThrow();
    expect(logs).toEqual([]);
  });

  it("regression: an area under a checkout is written in that checkout's own .builderforce", async () => {
    const root = await tmp();
    const scopes = scopesFor(root).slice(0, 2);
    await stashRunKnowledge(root, { key: "codemap:apps/web/src", content: "# src\n- apps/web/src/a.ts", facts: [], at: "2026-12-04T09:00:00.000Z" });
    await promoteSessionToLongTerm(root, { scopes: async () => scopes, now: NOW, log: () => undefined });
    const dirInCheckout = path.join(scopes[1]!.root, ".builderforce", "memory", "long-term");
    const inCheckout = await fs.readdir(dirInCheckout);
    expect(inCheckout).toHaveLength(1);
    // regression: the committed file names paths relative to the checkout, not the open folder.
    const text = await fs.readFile(path.join(dirInCheckout, inCheckout[0]!), "utf-8");
    expect(text).toContain("- src/a.ts");
    expect(text).not.toContain("apps/web/src/a.ts");
    await expect(fs.stat(longTermDir(root))).rejects.toThrow();
  });

  it("does nothing, and writes nothing, when the stash is empty", async () => {
    const root = await tmp();
    expect(await promoteSessionToLongTerm(root, { scopes: async () => [], log: () => undefined })).toEqual({ maps: 0, facts: 0, areas: 0, failed: 0 });
    await expect(fs.stat(longTermDir(root))).rejects.toThrow();
  });

  it("regression: lines stashed while promoting survive; promoting twice does not repeat a fact", async () => {
    const root = await tmp();
    const entry = { facts: [{ content: "Facts are deduplicated case-insensitively per area." }], at: "2026-12-04T09:00:00.000Z" };
    await stashRunKnowledge(root, entry);
    await promoteSessionToLongTerm(root, { scopes: async () => [], now: NOW, log: () => undefined });
    await stashRunKnowledge(root, entry);
    await promoteSessionToLongTerm(root, { scopes: async () => [], now: NOW, log: () => undefined });
    const dir = longTermDir(root);
    const text = await fs.readFile(path.join(dir, (await fs.readdir(dir))[0]!), "utf-8");
    expect(text.match(/Facts are deduplicated/g)).toHaveLength(1);
  });

  it("keeps the stash and reports when a scope fails", async () => {
    const root = await tmp();
    await stashRunKnowledge(root, { key: "codemap:x", content: "# x\n- x/a.ts", facts: [], at: "2026-12-04T09:00:00.000Z" });
    // A FILE where the long-term directory must go makes the write fail.
    await fs.mkdir(path.join(root, ".builderforce", "memory"), { recursive: true });
    await fs.writeFile(longTermDir(root), "not a directory");
    const logs: string[] = [];
    const result = await promoteSessionToLongTerm(root, { scopes: async () => [], now: NOW, log: (l) => logs.push(l) });
    expect(result.failed).toBe(1);
    expect(logs.join("\n")).toContain("long-term promotion failed");
    expect((await fs.stat(stashPath(root, STASH_MAPS_FILE))).isFile()).toBe(true);
  });
});
