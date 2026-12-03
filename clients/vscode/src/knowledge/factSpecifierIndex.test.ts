import { describe, expect, it } from "vitest";
import { importResolver } from "@builderforce/agent-tools/knowledge";
import type { FileFacts } from "@seanhogg/builderforce-memory/knowledge";
import { SpecifierIndex, specifierGroupKey, stemOf } from "./factSpecifierIndex";

const facts = (...imports: Array<{ specifier: string; resolved?: string }>): FileFacts => ({ imports } as unknown as FileFacts);
const resolverOver = (files: string[]) => importResolver((f) => files.includes(f));

describe("stemOf", () => {
  it("names one module across its spellings", () => {
    expect(stemOf("a/b.ts")).toBe("a/b");
    expect(stemOf("a/b.tsx")).toBe("a/b");
    expect(stemOf("a/b/index.ts")).toBe("a/b");
    expect(stemOf("pkg/__init__.py")).toBe("pkg");
    expect(stemOf("pkg/mod.py")).toBe("pkg/mod");
  });
});

describe("specifierGroupKey", () => {
  it("is shared by importers in one directory and language family, and differs across them", () => {
    expect(specifierGroupKey("src/a.ts", "./x")).toBe(specifierGroupKey("src/b.tsx", "./x"));
    expect(specifierGroupKey("src/a.ts", "./x")).not.toBe(specifierGroupKey("lib/a.ts", "./x"));
    expect(specifierGroupKey("src/a.ts", "./x")).not.toBe(specifierGroupKey("src/a.py", "./x"));
  });
});

describe("SpecifierIndex", () => {
  it("an added path satisfies an unresolved specifier: its importers (and only them) are named", () => {
    const index = new SpecifierIndex();
    index.add("a.ts", facts({ specifier: "./x" }));
    index.add("b.ts", facts({ specifier: "./y" }));
    index.add("c.ts", facts({ specifier: "./a", resolved: "a.ts" }));
    expect([...index.affected(["x.ts"], [], resolverOver(["a.ts", "b.ts", "c.ts", "x.ts"]))]).toEqual(["a.ts"]);
  });

  it("a removed path names the importers resolved to it", () => {
    const index = new SpecifierIndex();
    index.add("c.ts", facts({ specifier: "./a", resolved: "a.ts" }));
    index.add("d.ts", facts({ specifier: "./b", resolved: "b.ts" }));
    expect([...index.affected([], ["a.ts"], resolverOver(["b.ts", "c.ts", "d.ts"]))]).toEqual(["c.ts"]);
  });

  it("an added path with the same module stem as a resolved target (shadowing) names its importers", () => {
    const index = new SpecifierIndex();
    index.add("main.ts", facts({ specifier: "./a", resolved: "a/index.ts" }));
    expect([...index.affected(["a.ts"], [], resolverOver(["main.ts", "a/index.ts", "a.ts"]))]).toEqual(["main.ts"]);
  });

  it("nothing is named when no path was added and none resolved to the removed ones", () => {
    const index = new SpecifierIndex();
    index.add("a.ts", facts({ specifier: "./x" }));
    expect(index.affected([], ["zzz.ts"], resolverOver(["a.ts"])).size).toBe(0);
  });

  it("remove undoes add: a file that was re-applied no longer holds its old specifiers", () => {
    const index = new SpecifierIndex();
    const f = facts({ specifier: "./x" }, { specifier: "./a", resolved: "a.ts" });
    index.add("m.ts", f);
    expect(index.sizes).toEqual({ unresolved: 1, stems: 1 });
    index.remove("m.ts", f);
    expect(index.sizes).toEqual({ unresolved: 0, stems: 0 });
  });

  it("regression: a bare package with no added path of its name is never put to the resolver", () => {
    const index = new SpecifierIndex();
    index.add("a.ts", facts({ specifier: "react" }, { specifier: "lodash/get" }));
    const asked: string[] = [];
    const resolve = (_from: string, spec: string) => { asked.push(spec); return undefined; };
    expect(index.affected(["x.ts"], [], resolve).size).toBe(0);
    expect(asked).toEqual([]);
  });

  it("a specifier is put to the resolver when an added path bears its name (an alias can map it), and a directory specifier always is", () => {
    const index = new SpecifierIndex();
    index.add("a.ts", facts({ specifier: "@/x" }));
    index.add("b.ts", facts({ specifier: "../" }));
    index.add("c.ts", facts({ specifier: "pkg.mod" }));
    const asked: string[] = [];
    const resolve = (_from: string, spec: string) => { asked.push(spec); return undefined; };
    index.affected(["src/x.ts", "pkg/mod.py"], [], resolve);
    expect(asked.sort()).toEqual(["../", "@/x", "pkg.mod"]);
    expect([...index.affected(["src/x.ts"], [], (_f, s) => (s === "@/x" ? "src/x.ts" : undefined))]).toEqual(["a.ts"]);
  });

  it("an unresolved group is answered once for all its importers (one resolver call per group, not per file)", () => {
    const index = new SpecifierIndex();
    for (const n of ["a", "b", "c"]) index.add(`${n}.ts`, facts({ specifier: "./x" }));
    let calls = 0;
    const resolve = (from: string, spec: string) => { calls += 1; return importResolver((f) => f === "x.ts")(from, spec); };
    expect([...index.affected(["x.ts"], [], resolve)].sort()).toEqual(["a.ts", "b.ts", "c.ts"]);
    expect(calls).toBe(1);
  });
});
