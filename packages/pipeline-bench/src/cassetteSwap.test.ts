/** The staging's promote: refused when the staged cassette is incomplete, and a swap that never leaves a half-deleted cassette (spec §4 Modes). */
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { fileCassetteStaging, fileCassetteStore, stagedCassetteGap, type CassetteEntry, type SwapFs } from "./cassetteStore.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const temp = (prefix: string) => { const dir = mkdtempSync(join(tmpdir(), prefix)); dirs.push(dir); return dir; };

const turn = (text: string, turnId = "0", lane = "main"): CassetteEntry => ({
  promptId: "read-only", vocabulary: "canonical", lane, turn: turnId, requestHashes: { cloud: "h" }, response: { text, toolCalls: [], finishReason: "stop", model: "m" },
});
const fileOf = (root: string, turnId = "0") => join(root, "read-only", "canonical", "main", `${turnId}.json`);
const promptDir = (root: string) => join(root, "read-only");

/** The node fs, with `fail` deciding which call throws (an EBUSY, as Windows does on a locked directory). */
const failingFs = (fail: (op: keyof SwapFs, from: string, to?: string) => boolean): SwapFs => {
  const busy = (op: string) => Object.assign(new Error(`EBUSY: resource busy or locked, ${op}`), { code: "EBUSY" });
  return {
    copy: (from, to) => { if (fail("copy", from, to)) throw busy("copy"); cpSync(from, to, { recursive: true }); },
    rename: (from, to) => { if (fail("rename", from, to)) throw busy("rename"); renameSync(from, to); },
    remove: (path) => { if (fail("remove", path)) throw busy("remove"); rmSync(path, { recursive: true, force: true }); },
  };
};

/** A committed cassette holding turn 0 "old", and a staging (over `fs`) holding turns 0 and 1 "new". */
const setUp = (fs?: SwapFs) => {
  const committed = temp("bench-swap-committed-");
  fileCassetteStore(committed).write(turn("old"));
  const before = readFileSync(fileOf(committed));
  const staging = fileCassetteStaging(committed, () => temp("bench-swap-root-"), fs);
  fileCassetteStore(staging.root).write(turn("new"));
  fileCassetteStore(staging.root).write(turn("new", "1"));
  return { committed, before, staging };
};

describe("fileCassetteStaging promote — the swap", () => {
  it("swaps the staged cassette in and leaves no .new or .old beside it", () => {
    const { committed, staging } = setUp();
    expect(staging.promote("read-only", "canonical")).toEqual({ promoted: true });
    expect(fileCassetteStore(committed).read("read-only", "canonical", "main", "1")?.response.text).toBe("new");
    expect(readdirSync(promptDir(committed))).toEqual(["canonical"]);
    staging.discard();
    expect(existsSync(staging.root)).toBe(false);
  });

  it("regression: a copy that fails leaves the committed cassette byte-identical and keeps the staging root, naming it", () => {
    const { committed, before, staging } = setUp(failingFs((op) => op === "copy"));
    const result = staging.promote("read-only", "canonical");
    expect(result.promoted).toBe(false);
    expect(result.message).toContain(staging.root);
    expect(result.message).toMatch(/EBUSY/);
    expect(readFileSync(fileOf(committed)).equals(before)).toBe(true);
    expect(readdirSync(promptDir(committed))).toEqual(["canonical"]);
    staging.discard();
    expect(existsSync(fileOf(staging.root, "1"))).toBe(true);
    rmSync(staging.root, { recursive: true, force: true });
  });

  it("regression: a rename into place that fails restores the committed cassette and keeps the staging root", () => {
    const { committed, before, staging } = setUp(failingFs((op, from) => op === "rename" && from.endsWith(".new")));
    const result = staging.promote("read-only", "canonical");
    expect(result.promoted).toBe(false);
    expect(result.message).toContain(staging.root);
    expect(readFileSync(fileOf(committed)).equals(before)).toBe(true);
    expect(existsSync(fileOf(committed, "1"))).toBe(false);
    expect(readdirSync(promptDir(committed))).toEqual(["canonical"]);
    staging.discard();
    expect(existsSync(fileOf(staging.root, "1"))).toBe(true);
    rmSync(staging.root, { recursive: true, force: true });
  });

  it("regression: a rename into place AND its restore that both fail leave the original bytes in .old, and the message names it", () => {
    const { committed, before, staging } = setUp(failingFs((op, from) => op === "rename" && (from.endsWith(".new") || from.endsWith(".old"))));
    const dir = join(promptDir(committed), "canonical");
    const result = staging.promote("read-only", "canonical");
    expect(result.promoted).toBe(false);
    expect(readFileSync(join(`${dir}.old`, "main", "0.json")).equals(before)).toBe(true);
    expect(result.message).toContain(`its committed cassette is at ${dir}.old and must be moved back`);
    expect(result.message).not.toMatch(/as it was/);
    expect(result.message).toContain(staging.root);
    staging.discard();
    expect(existsSync(staging.root)).toBe(true);
    rmSync(staging.root, { recursive: true, force: true });
  });

  it("regression: the swap's existence checks go through the injected fs", () => {
    const checked: string[] = [];
    const { committed, staging } = setUp({ ...failingFs(() => false), exists: (path) => { checked.push(path); return existsSync(path); } });
    expect(staging.promote("read-only", "canonical")).toEqual({ promoted: true });
    const dir = join(promptDir(committed), "canonical");
    expect(checked).toEqual(expect.arrayContaining([`${dir}.old`, dir]));
    staging.discard();
  });

  it("regression: a rename aside that fails leaves the committed cassette byte-identical and keeps the staging root", () => {
    const { committed, before, staging } = setUp(failingFs((op, _from, to) => op === "rename" && (to ?? "").endsWith(".old")));
    expect(staging.promote("read-only", "canonical").promoted).toBe(false);
    expect(readFileSync(fileOf(committed)).equals(before)).toBe(true);
    expect(readdirSync(promptDir(committed))).toEqual(["canonical"]);
    staging.discard();
    expect(existsSync(staging.root)).toBe(true);
    rmSync(staging.root, { recursive: true, force: true });
  });
});

describe("fileCassetteStaging promote — an earlier failed swap", () => {
  it("regression: an .old left as the only copy of the committed cassette is never deleted, and the staging root is kept", () => {
    const { committed, before, staging } = setUp();
    const dir = join(promptDir(committed), "canonical");
    renameSync(dir, `${dir}.old`);
    const result = staging.promote("read-only", "canonical");
    expect(result).toEqual({ promoted: false, message: expect.stringMatching(/only copy of the committed cassette/) });
    expect(readFileSync(join(`${dir}.old`, "main", "0.json")).equals(before)).toBe(true);
    staging.discard();
    expect(existsSync(staging.root)).toBe(true);
  });
});

describe("fileCassetteStaging promote — an incomplete staged cassette is refused", () => {
  it("regression: a lane whose ordinals have a gap is not promoted and the committed cassette stays byte-identical", () => {
    const { committed, before, staging } = setUp();
    fileCassetteStore(staging.root).write(turn("new", "3"));
    const result = staging.promote("read-only", "canonical");
    expect(result).toEqual({ promoted: false, message: expect.stringMatching(/lane main has no turn 2/) });
    expect(readFileSync(fileOf(committed)).equals(before)).toBe(true);
  });

  it("regression: promoting a group with nothing staged is refused and does not delete the committed cassette", () => {
    const committed = temp("bench-swap-committed-");
    fileCassetteStore(committed).write(turn("old"));
    const before = readFileSync(fileOf(committed));
    const staging = fileCassetteStaging(committed, () => temp("bench-swap-root-"));
    expect(staging.promote("read-only", "canonical")).toEqual({ promoted: false, message: expect.stringMatching(/nothing was staged/) });
    expect(readFileSync(fileOf(committed)).equals(before)).toBe(true);
  });
});

describe("stagedCassetteGap", () => {
  it("passes every lane whose ordinals run from 0 with no gap, child lanes included", () => {
    const root = temp("bench-gap-");
    for (const entry of [turn("a"), turn("b", "1"), turn("c", "0", "child:0"), turn("d", "0", "summary")]) fileCassetteStore(root).write(entry);
    expect(stagedCassetteGap(join(root, "read-only", "canonical"))).toBeUndefined();
  });

  it("names a lane that does not start at 0, and a directory with no lane", () => {
    const root = temp("bench-gap-");
    fileCassetteStore(root).write(turn("a", "1", "child:0"));
    expect(stagedCassetteGap(join(root, "read-only", "canonical"))).toMatch(/lane child_0 has no turn 0/);
    expect(stagedCassetteGap(join(root, "nope"))).toMatch(/nothing was staged/);
  });
});
