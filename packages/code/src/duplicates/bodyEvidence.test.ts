import { describe, expect, it } from "vitest";
import { duplicateFingerprint } from "./fingerprint.js";
import { findDuplicateGroups } from "./group.js";
import { nativeParse } from "./testParse.js";

async function compare(a: string, b: string, path = "b.ts", includeTests = false) {
  const files = await Promise.all([a, b].map((source, index) =>
    duplicateFingerprint(index ? path : "a.ts", source, String(index), nativeParse)));
  for (const file of files) {
    expect(file.parseErrors).toBeUndefined();
    expect(file.units.length).toBeGreaterThan(0);
  }
  return findDuplicateGroups(files, { includeTests });
}

const handler = (body: string) => `export async function processRequest(
  db: Database, actor: Actor, input: {
    tenant: string; workspace: string; status: string; reviewer: string;
    source: string; policy: string; task: string; release: string;
  },
): Promise<unknown> {
  ${body}
}`;

describe("executable evidence for duplicate candidates", () => {
  const load = handler("const rows = await db.find(input.tenant); return rows.map(row => row.name);");
  it("compares bodies beyond multiline parameter types", async () => {
    const store = handler("if (!actor.canWrite) throw new Error('denied'); await db.save(input); return true;");
    expect(await compare(load, store)).toEqual([]);
    expect(await compare(load, load.replaceAll("rows", "results"))).toHaveLength(1);
  });

  it("distinguishes embedded queries while keeping copies with renamed parameters", async () => {
    const query = (sql: string) => handler("return db.execute(sql`" + sql + "`);");
    const totals = query("SELECT project, COUNT(*) FROM installations GROUP BY project ORDER BY project");
    const alerts = query("DELETE FROM alerts WHERE severity IS NULL AND muted IS TRUE RETURNING id");
    expect(await compare(totals, alerts)).toEqual([]);
    expect(await compare(totals, totals.replaceAll("actor", "caller"))).toHaveLength(1);
  });

  it("recognizes fixture modules and includes them on request", async () => {
    expect(await compare(load, load, "fixtures.test-util.ts")).toEqual([]);
    expect(await compare(load, load, "fixtures.test-util.ts", true)).toHaveLength(1);
  });

  it("does not infer duplicate logic from a typed call to the same shared helper", async () => {
    const welcome = handler('return sendTemplate(db, "welcome", { name: input.source, recipient: actor });');
    const receipt = handler('return sendTemplate(db, "receipt", { name: input.source, recipient: actor });');
    expect(await compare(welcome, receipt)).toEqual([]);
    expect(await compare(welcome, welcome.replaceAll("actor", "user"))).toHaveLength(1);
  });

  it("distinguishes inverse formulas while retaining exact short copies", async () => {
    const convert = (sign: string) => `export const convert = (u: Unit, v: number): number =>
      (u.one.endsWith("Celsius") ? v ${sign} 273.15 : u.one.endsWith("Fahrenheit") ? (v - 32) * (5 / 9) ${sign} 273.15 : v);`;
    expect(await compare(convert("+"), convert("-"))).toEqual([]);
    expect(await compare(convert("+"), convert("+"))).toHaveLength(1);
  });

  it("keeps homonyms with different tokenization policies separate", async () => {
    const split = `export function terms(title: string): Set<string> {
      return new Set(title.toLowerCase().replace(/[^a-z]/g, " ").split(/\\s+/).filter(t => t.length > 1 && !STOP.has(t)));
    }`;
    const stem = `export function terms(title: string): Set<string> {
      const words = (title.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(t => t.length >= 2 && !FILLER.has(t)).map(stemWord);
      return new Set(words);
    }`;
    expect(await compare(split, stem)).toEqual([]);
    expect(await compare(stem, stem.replaceAll("words", "tokens"))).toHaveLength(1);
  });
});
