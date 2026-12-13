import { describe, expect, it } from "vitest";
import { duplicateFingerprint } from "./fingerprint.js";
import { impl, NAMES_A, NAMES_B } from "./testFixtures.js";
import { nativeParse } from "./testParse.js";
import { extractUnits } from "./units.js";

const SOURCE = [
  "export function alpha(a: number) {",
  "  return a + 1;",
  "}",
  "",
  "export const beta = (x: number) => {",
  "  return x * 2;",
  "};",
  "class Gamma {",
  "  run(v: number) {",
  "    return v;",
  "  }",
  "}",
  "",
].join("\n");

describe("extractUnits", () => {
  it("finds functions, arrow constants, classes and methods with their line spans", () => {
    const found = extractUnits("src/x.ts", SOURCE).map((u) => `${u.name}:${u.kind}:${u.startLine}-${u.endLine}`);
    expect(found).toEqual(["alpha:function:1-3", "beta:arrow:5-7", "Gamma:class:8-12", "run:method:9-11"]);
  });

  it("marks a method as not exported", () => {
    expect(extractUnits("src/x.ts", SOURCE).find((u) => u.name === "run")?.exported).toBe(false);
  });

  it("reads nothing from a language it does not handle", () => {
    expect(extractUnits("a.py", "def f():\n    return 1\n")).toEqual([]);
  });

  it("regression: callback handlers (route handlers, listeners) are not units", () => {
    const source = [
      'routes.post("/me/items", async (c) => {',
      "  const rows = await db.select().from(items).where(eq(items.owner, c.get(user)));",
      "  const kept = rows.filter((row) => row.active && row.count > 0).map((row) => row.count * 2);",
      "  const total = kept.reduce((sum, value) => sum + value, 0);",
      "  if (total > limit) {",
      "    return c.json({ error: tooMany, total, limit }, 400);",
      "  }",
      "  return c.json({ kept, total, count: kept.length });",
      "});",
      "",
    ].join("\n");
    expect(extractUnits("src/routes.ts", source)).toEqual([]);
  });

  it("regression: a constant initialised by a call that takes a callback (zod, config) is not a unit", () => {
    const source = [
      "export const schema = z.object({",
      "  name: z.string().min(1).max(100),",
      "  tags: z.array(z.string()).default([]),",
      "  count: z.number().int().nonnegative().optional(),",
      "}).refine((value) => value.name.length > 0, { message: required });",
      "export const config = defineConfig((env) => ({ mode: env.mode, plugins: [a(), b()] }));",
      "",
    ].join("\n");
    expect(extractUnits("src/schema.ts", source)).toEqual([]);
  });

  it("keeps a constant initialised by a generic or typed arrow function", () => {
    const source = [
      "export const pick = <T>(items: T[], index: number): T => {",
      "  return items[index];",
      "};",
      "",
    ].join("\n");
    expect(extractUnits("src/pick.ts", source).map((u) => `${u.name}:${u.kind}`)).toEqual(["pick:arrow"]);
  });

  it("regression: declaration files and minified sources yield no units", () => {
    expect(extractUnits("src/api.d.ts", impl(NAMES_A))).toEqual([]);
    expect(extractUnits("src/api.ts", impl(NAMES_A) + "var m=" + "a+".repeat(300) + "1;\n")).toEqual([]);
    expect(extractUnits("src/api.ts", impl(NAMES_A))).toHaveLength(1);
  });
});

/** The fingerprint through the native oxc binding (the same parse port every host binds). */
const fingerprint = (path: string, source: string, contentHash: string) => duplicateFingerprint(path, source, contentHash, nativeParse);

describe("duplicateFingerprint", () => {
  it("drops units under the token floor", async () => {
    expect((await fingerprint("src/x.ts", SOURCE, "h")).units).toEqual([]);
  });

  it("gives a renamed copy the same unit hash and carries the caller's content hash", async () => {
    const a = await fingerprint("src/a.ts", impl(NAMES_A), "content-a");
    const b = await fingerprint("src/b.ts", impl(NAMES_B), "content-b");
    expect(a.units).toHaveLength(1);
    expect(a.units[0]!.hash).toBe(b.units[0]!.hash);
    expect(a.contentHash).toBe("content-a");
    expect(b.contentHash).toBe("content-b");
    expect(a.units[0]!.name).toBe("summarize");
    expect(a.units[0]!.exported).toBe(true);
  });

  it("regression: a renamed copy whose local shares a name with a member/key stays exact", async () => {
    // `count` is both a local here and a member (`.count`); `skipped` is both a local and an object key.
    const shared = await fingerprint("src/a.ts", impl({ ...NAMES_A, item: "count" }), "a");
    const renamed = await fingerprint("src/b.ts", impl(NAMES_B), "b");
    expect(shared.units).toHaveLength(1);
    expect(shared.units[0]!.hash).toBe(renamed.units[0]!.hash);
    expect((await fingerprint("src/c.ts", impl(NAMES_A), "c")).units[0]!.hash).toBe(renamed.units[0]!.hash);
  });

  it("is deterministic", async () => {
    expect(await fingerprint("src/a.ts", impl(NAMES_A), "h")).toEqual(await fingerprint("src/a.ts", impl(NAMES_A), "h"));
  });

  it("regression: minified source yields no units", async () => {
    const minified = impl(NAMES_A) + "var m=" + "a+".repeat(300) + "1;\n";
    expect((await fingerprint("src/bundle.js", minified, "h")).units).toEqual([]);
    expect((await fingerprint("src/types.d.ts", impl(NAMES_A), "h")).units).toEqual([]);
  });
});
