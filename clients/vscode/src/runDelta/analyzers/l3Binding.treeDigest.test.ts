/**
 * AE-G077 Phase 3: a root outside any repository has an on-disk L3 key when the plan's digest names its tree, so an unchanged tree is a
 * cache hit after a host restart (a second binding, as a new process makes one). Inside a repository git's blob ids stay the key.
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { indexerL3Binding } from "./l3Binding";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
const plainFolder = (): string => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "bf-no-git-")));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, "a.ts"), "export {};\n");
  return dir;
};

describe("indexerL3Binding outside a repository", () => {
  it("has no key without a digest (nothing names the tree), as before", async () => {
    expect(await indexerL3Binding(plainFolder()).keyOf("knip")).toBeUndefined();
  });

  it("regression: the same digest gives the same key across bindings (a restart), a changed digest a different one", async () => {
    const folder = plainFolder();
    const before = await indexerL3Binding(folder, "merkle-1").keyOf("knip");
    expect(before).toEqual(expect.any(String));
    expect(await indexerL3Binding(folder, "merkle-1").keyOf("knip")).toBe(before);
    expect(await indexerL3Binding(folder, "merkle-2").keyOf("knip")).not.toBe(before);
    expect(await indexerL3Binding(folder, "merkle-1").keyOf("jscpd")).not.toBe(before);
  });
});
