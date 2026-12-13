import { describe, expect, it } from "vitest";
import { duplicateFingerprint } from "./fingerprint.js";
import { findDuplicateGroups } from "./group.js";
import { classImpl, impl, implMid, NAMES_A, NAMES_B, other } from "./testFixtures.js";
import { nativeParse } from "./testParse.js";

const fp = (path: string, source: string) => duplicateFingerprint(path, source, `hash:${path}`, nativeParse);
/** The fingerprints of `files` (`[path, source]`), in order. */
const prints = (...files: Array<[string, string]>) => Promise.all(files.map(([path, source]) => fp(path, source)));

describe("findDuplicateGroups", () => {
  it("groups a renamed copy as exact, with sorted members and the duplicated lines", async () => {
    const groups = findDuplicateGroups(await prints(["src/b.ts", impl(NAMES_B)], ["src/a.ts", impl(NAMES_A)]));
    expect(groups).toHaveLength(1);
    const g = groups[0]!;
    expect(g.match).toBe("exact");
    expect(g.id).toBe(`exact:${g.anchor}`);
    expect(g.members.map((m) => m.path)).toEqual(["src/a.ts", "src/b.ts"]);
    expect(g.lines).toBe(g.members[0]!.endLine - g.members[0]!.startLine + 1);
    expect(g.name).toBeUndefined();
  });

  it("groups a rewritten copy (renamed, one extra statement) as near", async () => {
    const groups = findDuplicateGroups(await prints(["src/a.ts", impl(NAMES_A)], ["src/c.ts", impl(NAMES_B, true)]));
    expect(groups.map((g) => g.match)).toEqual(["near"]);
    expect(groups[0]!.members).toHaveLength(2);
  });

  it("puts an exact copy of a near member in the one near group, not a second group", async () => {
    const groups = findDuplicateGroups(await prints(
      ["src/a.ts", impl(NAMES_A)], ["src/b.ts", impl(NAMES_B)], ["src/c.ts", impl(NAMES_B, true)],
    ));
    expect(groups.filter((g) => g.match !== "same-name")).toHaveLength(1);
    expect(groups.find((g) => g.match === "near")!.members).toHaveLength(3);
  });

  it("is independent of the input order", async () => {
    const files = await prints(["src/a.ts", impl(NAMES_A)], ["src/b.ts", impl(NAMES_B)], ["src/c.ts", other("wrap")]);
    expect(findDuplicateGroups([...files].reverse())).toEqual(findDuplicateGroups(files));
  });

  it("reports one exported name implemented alike in two modules as same-name", async () => {
    const groups = findDuplicateGroups(await prints(["src/a.ts", impl({ ...NAMES_A, fn: "format" })], ["src/b.ts", implMid({ ...NAMES_B, fn: "format" })]));
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ match: "same-name", anchor: "name:format", id: "same-name:name:format", name: "format" });
  });

  it("does not report a conventional per-module name", async () => {
    const groups = findDuplicateGroups(await prints(["src/a.ts", impl({ ...NAMES_A, fn: "handler" })], ["src/b.ts", other("handler")]));
    expect(groups).toEqual([]);
  });

  it("does not report a same-name pair already in one exact group a second time", async () => {
    const groups = findDuplicateGroups(await prints(["src/a.ts", impl(NAMES_A)], ["src/b.ts", impl(NAMES_A)]));
    expect(groups.map((g) => g.match)).toEqual(["exact"]);
  });

  it("leaves test files out unless asked", async () => {
    const files = await prints(["src/a.ts", impl(NAMES_A)], ["src/a.test.ts", impl(NAMES_B)]);
    expect(findDuplicateGroups(files)).toEqual([]);
    expect(findDuplicateGroups(files, { includeTests: true })).toHaveLength(1);
  });

  it("regression: a consolidation that adds a shared helper but leaves the old copy behind still reports the group", async () => {
    const before = await prints(["src/a.ts", impl(NAMES_A)], ["src/b.ts", impl(NAMES_B)]);
    expect(findDuplicateGroups(before)).toHaveLength(1);
    // After: the shared helper exists and a.ts now uses it, but b.ts still carries its own copy.
    const after = await prints(["src/shared.ts", impl({ ...NAMES_A, fn: "sharedSummary" })], ["src/b.ts", impl(NAMES_B)]);
    const groups = findDuplicateGroups(after);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.members.map((m) => m.path)).toEqual(["src/b.ts", "src/shared.ts"]);
    // Once the old copy is deleted the group is gone.
    expect(findDuplicateGroups(await prints(["src/shared.ts", impl(NAMES_A)]))).toEqual([]);
  });

  it("regression: a parameter inserted EARLY in a copy is still grouped near", async () => {
    const groups = findDuplicateGroups(await prints(["src/a.ts", impl(NAMES_A)], ["src/c.ts", impl(NAMES_B, false, true)]));
    expect(groups.map((g) => g.match)).toEqual(["near"]);
    expect(groups[0]!.members).toHaveLength(2);
  });

  it("regression: two identical classes give ONE group (the class), not the class plus a group per method", async () => {
    const groups = findDuplicateGroups(await prints(
      ["src/a.ts", classImpl("Alpha", NAMES_A)], ["src/b.ts", classImpl("Beta", NAMES_B)],
    ));
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ match: "exact" });
    expect(groups[0]!.members.map((m) => m.name)).toEqual(["Alpha", "Beta"]);
  });

  it("regression: a class and a component with the same name are not same-name", async () => {
    const groups = findDuplicateGroups(await prints(
      ["src/host.ts", classImpl("VisualizationPanel", NAMES_A)], ["src/webview.ts", other("VisualizationPanel")],
    ));
    expect(groups).toEqual([]);
  });

  it("does not report the new conventional names", async () => {
    const groups = findDuplicateGroups(await prints(["src/a.ts", impl({ ...NAMES_A, fn: "activate" })], ["src/b.ts", other("activate")]));
    expect(groups).toEqual([]);
  });

  /** A lookup table whose labels and member names are all its own: same shape as another table, different content. */
  const table = (fn: string, keys: string[], members: string[]): string => [
    `export const ${fn} = (id: string) => ({`,
    ...keys.map((k, i) => `  ${k}: wiring.${members[i]},`),
    `})[id];`,
    "",
  ].join("\n");
  const KEYS_A = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa", "lambda", "omicron"];
  const KEYS_B = ["north", "south", "east", "west", "up", "down", "left", "right", "front", "back", "inner", "outer"];
  const MEMBERS_A = ["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9", "a10", "a11", "a12"];
  const MEMBERS_B = ["b1", "b2", "b3", "b4", "b5", "b6", "b7", "b8", "b9", "b10", "b11", "b12"];

  it("regression: two lookup tables of the same shape over different labels are NOT near", async () => {
    // One entry fewer, so the exact (renamed-copy) hash differs; before member names and keys stayed literal the ID streams were near.
    const groups = findDuplicateGroups(await prints(
      ["src/a.ts", table("labelsA", KEYS_A, MEMBERS_A)], ["src/b.ts", table("labelsB", KEYS_B.slice(1), MEMBERS_B.slice(1))],
    ));
    expect(groups).toEqual([]);
  });

  it("regression: two option objects built from different hook calls are NOT near", async () => {
    const hooks = (fn: string, calls: string[]): string => [
      `export function ${fn}(props: Props) {`,
      "  return {",
      ...calls.map((c) => `    ${c}Slot: ${c}(props.${c}Value, props.${c}Options),`),
      "  };",
      "}",
      "",
    ].join("\n");
    const a = ["useAlpha", "useBeta", "useGamma", "useDelta", "useEpsilon", "useZeta", "useEta", "useTheta", "useIota", "useKappa"];
    const b = ["useNorth", "useSouth", "useEast", "useWest", "useUp", "useDown", "useLeft", "useRight", "useFront", "useBack"];
    const groups = findDuplicateGroups(await prints(["src/a.tsx", hooks("buildA", a)], ["src/b.tsx", hooks("buildB", b.slice(1))]));
    expect(groups.filter((g) => g.match === "near")).toEqual([]);
  });

  it("regression: homonyms with different bodies are not same-name", async () => {
    const groups = findDuplicateGroups(await prints(["src/a.ts", impl({ ...NAMES_A, fn: "format" })], ["src/b.ts", other("format")]));
    expect(groups).toEqual([]);
  });

  it("regression: a wrapper over an imported same-named function is not same-name", async () => {
    const wrapped = `import { format as inner } from "./a";\n${implMid({ ...NAMES_B, fn: "format" })}`;
    const control = await prints(["src/a.ts", impl({ ...NAMES_A, fn: "format" })], ["src/b.ts", implMid({ ...NAMES_B, fn: "format" })]);
    expect(findDuplicateGroups(control).map((g) => g.match)).toEqual(["same-name"]);
    expect(findDuplicateGroups([control[0]!, await fp("src/b.ts", wrapped)])).toEqual([]);
  });

  it("regression: the early-inserted-parameter copy is still near with member names and keys kept literal", async () => {
    const groups = findDuplicateGroups(await prints(["src/a.ts", impl(NAMES_A)], ["src/c.ts", impl(NAMES_B, true, true)]));
    expect(groups.map((g) => g.match)).toEqual(["near"]);
  });

  it("regression: two unrelated functions of equal length are not grouped", async () => {
    const groups = findDuplicateGroups(await prints(["src/a.ts", impl(NAMES_A)], ["src/b.ts", other("wrapText")]));
    expect(groups).toEqual([]);
  });
});
