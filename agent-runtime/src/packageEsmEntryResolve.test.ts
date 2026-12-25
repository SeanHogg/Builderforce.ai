import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { declarationPathPackages } from "../scripts/declarationPathPackages.ts";
import { packageEsmEntry, packageEsmEntryResolve } from "../scripts/packageEsmEntryResolve.ts";

const packageRoot = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
// The real importer whose `web-tree-sitter` the CLI bundle inlines (it loads the runtime lazily).
const treeSitterImporter = join(packageRoot, "..", "packages", "code", "src", "parse", "node", "wasmLoader.ts");
const treeSitterInstalled = existsSync(
  join(packageRoot, "..", "packages", "code", "node_modules", "web-tree-sitter", "package.json"),
);

/** A fake install of `name` under `root`, with the given manifest fields and every file they name. */
function writePackage(root: string, name: string, manifest: Record<string, unknown>, files: string[]): string {
  const dir = join(root, "node_modules", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name, ...manifest }));
  for (const file of files) writeFileSync(join(dir, file), "export const value = 1;\n");
  return dir;
}

describe("packageEsmEntryResolve: a bare package bundles from its runtime ESM entry, never a .d.ts", () => {
  let root: string;
  let importer: string;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "package-esm-entry-"));
    importer = join(root, "src", "importer.js");
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it.runIf(treeSitterInstalled)(
    "regression: web-tree-sitter resolves to its runtime .js, not web-tree-sitter.d.ts (the 55 'Getters and setters must have an implementation' parse errors)",
    () => {
      const entry = packageEsmEntry("web-tree-sitter", treeSitterImporter);
      expect(entry).toMatch(/\.m?js$/);
      expect(entry).not.toMatch(/\.d\.[cm]?ts$/);
      expect(existsSync(entry)).toBe(true);
      const plugin = packageEsmEntryResolve("test", ["web-tree-sitter"]);
      expect(plugin.resolveId("web-tree-sitter", treeSitterImporter)).toBe(entry);
    },
  );

  it("regression: web-tree-sitter is one of the packages the bundle resolves past its tsconfig .d.ts path", () => {
    const packages = declarationPathPackages(packageRoot);
    expect(packages).toContain("web-tree-sitter");
    // `.ts` source paths and runtime dependencies (kept external by tsdown) are not in the set.
    expect(packages).not.toContain("@builderforce/agent-tools");
    expect(packages).not.toContain("@modelcontextprotocol/sdk");
  });

  it("picks the `.` export's import default over its types and require targets", () => {
    const dir = writePackage(
      root,
      "exports-pkg",
      {
        exports: {
          ".": {
            import: { types: "./index.d.ts", default: "./index.js" },
            require: { types: "./index.d.cts", default: "./index.cjs" },
          },
        },
      },
      ["index.js", "index.cjs", "index.d.ts", "index.d.cts"],
    );
    expect(packageEsmEntry("exports-pkg", importer)).toBe(join(dir, "index.js"));
  });

  it("falls back to `module`, then `main`, when there is no exports map", () => {
    const esm = writePackage(root, "module-pkg", { main: "./umd.js", module: "./esm.js" }, ["umd.js", "esm.js"]);
    expect(packageEsmEntry("module-pkg", importer)).toBe(join(esm, "esm.js"));
    const main = writePackage(root, "main-pkg", { main: "./main.js" }, ["main.js"]);
    expect(packageEsmEntry("main-pkg", importer)).toBe(join(main, "main.js"));
  });

  it("refuses a runtime entry that is a declaration file", () => {
    writePackage(root, "types-only", { main: "./index.d.ts" }, ["index.d.ts"]);
    expect(() => packageEsmEntry("types-only", importer)).toThrow(/declaration file/);
  });

  it("leaves unlisted packages and importer-less ids to the bundler", () => {
    const plugin = packageEsmEntryResolve("test", ["exports-pkg"]);
    expect(plugin.resolveId("exports-pkg", undefined)).toBeNull();
    expect(plugin.resolveId("other", importer)).toBeNull();
  });
});

describe("declarationPathPackages", () => {
  let root: string;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "declaration-path-packages-"));
    writeFileSync(
      join(root, "tsconfig.json"),
      `{
        // comments are allowed: tsconfig is JSONC
        "compilerOptions": { "paths": {
          "types-pkg": ["./node_modules/types-pkg/index.d.ts"],
          "@scope/types-pkg": ["./node_modules/@scope/types-pkg/index.d.mts"],
          "dep-pkg": ["./node_modules/dep-pkg/index.d.ts"],
          "source-pkg": ["../source/src/index.ts"],
          "sub-pkg/sub": ["./node_modules/sub-pkg/sub.d.ts"],
          "wild/*": ["./node_modules/wild/*.d.ts"],
        } },
      }`,
    );
    writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies: { "dep-pkg": "1.0.0" } }));
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("lists only bare, bundled packages whose path targets a declaration file", () => {
    expect(declarationPathPackages(root)).toEqual(["@scope/types-pkg", "types-pkg"]);
  });
});
