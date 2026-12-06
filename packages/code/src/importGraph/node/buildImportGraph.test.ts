import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildImportGraph, listSourceFiles } from "./buildImportGraph";
import { extractImports } from "./extract";

describe("extractImports (oxc)", () => {
  it("reads static, type-only, re-exported, dynamic and CommonJS imports", () => {
    const code = [
      "import type { A } from './a.js';",
      "import { type B, c } from './b';",
      "import { type D } from './d';",
      "import './side';",
      "export { e } from './e.js';",
      "export type { F } from './f';",
      "export * from './g';",
      "const h = await import('./h');",
      "const i = import(name);",
      "import x = require('./cjs');",
      "const r = require('./req');",
    ].join("\n");
    const { imports, parseErrors } = extractImports("x.ts", code);
    expect(parseErrors).toBe(0);
    expect(imports).toEqual([
      { module: "./a.js", typeOnly: true, dynamic: false },
      { module: "./b", typeOnly: false, dynamic: false },
      { module: "./d", typeOnly: true, dynamic: false },
      { module: "./side", typeOnly: false, dynamic: false },
      { module: "./e.js", typeOnly: false, dynamic: false },
      { module: "./f", typeOnly: true, dynamic: false },
      { module: "./g", typeOnly: false, dynamic: false },
      { module: "./h", typeOnly: false, dynamic: true },
      { module: "./cjs", typeOnly: false, dynamic: false },
      { module: "./req", typeOnly: false, dynamic: false },
    ]);
  });

  it("regression: re-exporting an imported binding, or importing a module twice, is ONE edge (type-only / dynamic only if every use is)", () => {
    const { imports } = extractImports("x.ts", [
      "import { x } from './m';",
      "export { x };",
      "import type { T } from './t';",
      "import { v } from './t';",
      "const lazy = await import('./m');",
    ].join("\n"));
    expect(imports).toEqual([
      { module: "./m", typeOnly: false, dynamic: false },
      { module: "./t", typeOnly: false, dynamic: false },
    ]);
  });

  it("regression: a dynamic import after non-ASCII text is still read (spans are UTF-16 offsets)", () => {
    const { imports } = extractImports("x.ts", "const s = '— é 漢字 😀';\nconst m = await import('./later');");
    expect(imports).toEqual([{ module: "./later", typeOnly: false, dynamic: true }]);
  });
});

describe("buildImportGraph (oxc parse + resolve, on disk)", () => {
  let root: string;
  const write = (rel: string, text: string) => {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), text);
  };

  beforeAll(() => {
    root = mkdtempSync(path.join(tmpdir(), "import-graph-"));
    write("tsconfig.json", JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "@lib/*": ["lib/*"] } } }));
    write("src/a.ts", "import { b } from './b.js';\nexport const a = b;\n");
    write("src/b.ts", "import { a } from './a.js';\nexport const b = 1; void a;\n");
    write("src/types1.ts", "import type { T2 } from './types2';\nexport type T1 = T2;\n");
    write("src/types2.ts", "import type { T1 } from './types1';\nexport type T2 = T1 | 1;\n");
    write("src/alias.ts", "import { x } from '@lib/x';\nimport fs from 'node:fs';\nimport gone from './gone.js';\nexport { x, fs, gone };\n");
    write("lib/x.ts", "export const x = 1;\n");
    write("src/types.d.ts", "export type Never = never;\n");
    write("node_modules/pkg/index.js", "module.exports = 1;\n");
    write("dist/out.js", "import './nothing';\n");
    write(".hidden/h.ts", "import './nothing';\n");
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("walks source files only: no node_modules, build output, dot-directories or declaration files", () => {
    expect(listSourceFiles(root, ".")).toEqual(["lib/x.ts", "src/a.ts", "src/alias.ts", "src/b.ts", "src/types1.ts", "src/types2.ts"]);
    expect(listSourceFiles(root, "src", /(^|\/)alias\.ts$/)).toEqual(["src/a.ts", "src/b.ts", "src/types1.ts", "src/types2.ts"]);
  });

  it("resolves `.js` to `.ts`, tsconfig paths and built-ins; reports runtime and type-only cycles apart", () => {
    const { report, parseErrors } = buildImportGraph(root, "src");
    expect(parseErrors).toEqual([]);
    const deps = Object.fromEntries(report.modules.map((m) => [m.source, m.dependencies]));
    expect(deps["src/a.ts"]![0]).toMatchObject({ resolved: "src/b.ts", circular: true });
    expect(deps["src/types1.ts"]![0]).toMatchObject({ resolved: "src/types2.ts", circular: false, typeOnlyCycle: true });
    expect(deps["src/alias.ts"]!.map((d) => [d.resolved, d.dependencyTypes[0], d.couldNotResolve])).toEqual([
      ["lib/x.ts", "local", false],
      ["node:fs", "core", false],
      ["./gone.js", "local", true],
    ]);
    expect(report.summary.cycles).toEqual({ runtime: 1, typeOnly: 1 });
    // Only the scope's files are sources; an edge out of it (lib/x.ts) is still drawn.
    expect(report.modules.map((m) => m.source)).toEqual(["src/a.ts", "src/alias.ts", "src/b.ts", "src/types1.ts", "src/types2.ts"]);
  });

  it("applies the configuration's layer rules and exclusions", () => {
    const { report } = buildImportGraph(root, ".", {
      forbidden: [{ name: "src-to-lib", severity: "warn", from: { path: "^src/" }, to: { path: "^lib/" } }],
      options: { exclude: { path: "(^|/)types[12]\\.ts$" } },
    });
    expect(report.modules.map((m) => m.source)).not.toContain("src/types1.ts");
    expect(report.summary.violations).toEqual([{ type: "dependency", from: "src/alias.ts", to: "lib/x.ts", rule: { name: "src-to-lib", severity: "warn" } }]);
  });
});
