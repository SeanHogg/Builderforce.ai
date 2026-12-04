import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { knowledgeRootId, legacyRootIdOf, nestedFolderMatcher, nestedFolderRels, rootById } from "./knowledgeRoots";

let dir = "";
let outside = "";
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "kg-roots-"));
  outside = await mkdtemp(join(tmpdir(), "kg-roots-out-"));
  await mkdir(join(dir, "pkg", "inner"), { recursive: true });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
});

const folders = () => [{ path: dir }];

describe("rootById", () => {
  it("resolves the folder itself and a folder inside it, in the new id form and the legacy one", () => {
    const base = knowledgeRootId(dir);
    const legacy = legacyRootIdOf({ folderPath: dir.replace(/\\/g, "/"), rel: "" });
    expect(rootById(base, folders())?.rel).toBe("");
    expect(rootById(`${base}:pkg/inner`, folders())?.rel).toBe("pkg/inner");
    expect(rootById(legacy, folders())?.rel).toBe("");
    expect(rootById(`${legacy}/pkg/inner`, folders())?.rel).toBe("pkg/inner");
  });

  it("refuses a root id whose relative part leaves the workspace folder, in both forms", () => {
    const base = knowledgeRootId(dir);
    const legacy = legacyRootIdOf({ folderPath: dir.replace(/\\/g, "/"), rel: "" });
    const rels = ["../../x", "..\\x", "pkg/../..", "folder/../..", "C:/x", "C:\\x", "/etc", "\\\\server\\share", "pkg/..", "a\0b"];
    for (const rel of rels) {
      expect(rootById(`${base}:${rel}`, folders()), `new form: ${JSON.stringify(rel)}`).toBeUndefined();
      expect(rootById(`${legacy}/${rel}`, folders()), `legacy form: ${JSON.stringify(rel)}`).toBeUndefined();
    }
  });

  it("refuses a folder reached through a link that points outside the workspace folder", async () => {
    const linked = await symlink(outside, join(dir, "escape"), "junction").then(() => true, () => false);
    if (!linked) return; // links cannot be made here; the textual cases above still hold
    expect(rootById(`${knowledgeRootId(dir)}:escape`, folders())).toBeUndefined();
    expect(rootById(`${legacyRootIdOf({ folderPath: dir.replace(/\\/g, "/"), rel: "" })}/escape`, folders())).toBeUndefined();
  });

  it("still names a folder that does not exist yet", () => {
    expect(rootById(`${knowledgeRootId(dir)}:not/yet`, folders())?.rel).toBe("not/yet");
  });
});

describe("nestedFolderRels", () => {
  const at = (...paths: string[]) => paths.map((path) => ({ path }));

  it("regression: a parent root gets the root-relative paths of the open folders nested inside it", () => {
    expect(nestedFolderRels("/code/agentic", at("/code/agentic", "/code/agentic/Builderforce.ai", "/code/agentic/packages/memory"))).toEqual(["Builderforce.ai", "packages/memory"]);
  });

  it("regression: the root itself, siblings and prefix look-alikes (`/root2` beside `/root`) are not nested", () => {
    expect(nestedFolderRels("/root", at("/root", "/root2", "/root2/inner", "/other/root", "/roo"))).toEqual([]);
  });

  it("regression: slash and trailing-slash differences are ignored, and case differences are ignored only where paths are case-insensitive", () => {
    expect(nestedFolderRels("/code/agentic/", at("\\code\\agentic\\Sub\\"), false)).toEqual(["Sub"]);
    expect(nestedFolderRels("/code/Agentic", at("/code/agentic/Sub"), true)).toEqual(["Sub"]);
    expect(nestedFolderRels("/code/Agentic", at("/code/agentic/Sub"), false)).toEqual([]);
  });

  it("regression: a folder under another returned one is dropped (the walk never reaches it)", () => {
    expect(nestedFolderRels("/r", at("/r", "/r/a", "/r/a/b", "/r/a/b/c", "/r/x/y"))).toEqual(["a", "x/y"]);
    expect(nestedFolderRels("/r", at("/r/ab", "/r/a"))).toEqual(["a", "ab"]); // a look-alike prefix is not "under"
  });
});

describe("nestedFolderMatcher", () => {
  const folders = [{ path: "/ws" }, { path: "/ws/pkg" }, { path: "/ws/other" }];

  it("regression: one matcher answers every path of a batch (nested, own, outside)", () => {
    const matcher = nestedFolderMatcher("/ws", folders, false);
    const paths = ["/ws/pkg/a.ts", "/ws/other/deep/b.ts", "/ws/src/c.ts", "/elsewhere/d.ts", "/ws/pkgx/e.ts"];
    expect(paths.map(matcher)).toEqual([true, true, false, false, false]);
  });

  it("regression: a root with no nested folders matches nothing", () => {
    expect(nestedFolderMatcher("/ws/pkg", folders, false)("/ws/pkg/a.ts")).toBe(false);
  });
});

describe("nestedFolderMatcher: which paths belong to a nested root", () => {
  const at = (...paths: string[]) => paths.map((path) => ({ path }));
  const folders = at("/ws", "/ws/pkg");

  it("regression: a path at or under a nested workspace folder belongs to that folder's root, not the parent's", () => {
    expect(nestedFolderMatcher("/ws", folders, false)("/ws/pkg")).toBe(true);
    expect(nestedFolderMatcher("/ws", folders, false)("/ws/pkg/src/a.ts")).toBe(true);
    expect(nestedFolderMatcher("/ws", folders, false)("/ws/src/a.ts")).toBe(false);
    expect(nestedFolderMatcher("/ws", folders, false)("/ws/pkg2/a.ts")).toBe(false);
  });

  it("regression: the nested folder's own root keeps its paths, and slash and case follow nestedFolderRels", () => {
    expect(nestedFolderMatcher("/ws/pkg", folders, false)("/ws/pkg/src/a.ts")).toBe(false);
    expect(nestedFolderMatcher("/ws", folders, false)("\\ws\\pkg\\src\\a.ts")).toBe(true);
    expect(nestedFolderMatcher("/ws", folders, true)("/ws/PKG/a.ts")).toBe(true);
    expect(nestedFolderMatcher("/ws", folders, false)("/ws/PKG/a.ts")).toBe(false);
  });
});
