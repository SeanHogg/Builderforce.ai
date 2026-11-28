import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { writesInRepo } from "./attribution";

const BASE = path.resolve(path.parse(process.cwd()).root, "bf-attribution");
const ROOT = path.join(BASE, "b");

describe("writesInRepo containment", () => {
  it("regression: keeps a write inside the repository as a repo-relative POSIX path", () => {
    expect([...writesInRepo([path.join(ROOT, "src", "a.ts"), "src/b.ts"], ROOT, undefined)].sort()).toEqual(["src/a.ts", "src/b.ts"]);
  });

  it("regression: drops the root itself, a ../ escape and a prefix-sibling (b vs bc)", () => {
    const written = [ROOT, path.join(ROOT, "..", "x.ts"), "../x.ts", path.join(BASE, "bc", "x.ts")];
    expect([...writesInRepo(written, ROOT, undefined)]).toEqual([]);
  });

  it("regression: a relative write resolves against the workspace folder, which may sit inside the repository", () => {
    expect([...writesInRepo(["a.ts"], ROOT, path.join(ROOT, "pkg"))]).toEqual(["pkg/a.ts"]);
    expect([...writesInRepo(["../a.ts"], ROOT, path.join(ROOT, "pkg"))]).toEqual(["a.ts"]);
  });
});
