import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { memoryBundleAlias } from "../scripts/memoryBundleAlias.ts";
import { isDeclarationMissingExport, memoryBundleResolve } from "../scripts/memoryBundleResolve.ts";

const packageRoot = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const MEMORY = "@seanhogg/builderforce-memory";

/** A fake memory install: a package.json `exports` map plus each runtime `.js` and its `.d.ts`. */
function writeFakeInstall(root: string): string {
  const installDir = join(root, "node_modules", MEMORY);
  const entries: Record<string, string> = {
    ".": "dist/index",
    "./tool-contract": "dist/tool-contract/index",
    "./tokens": "dist/tokens/index",
    "./idb": "dist/storage/idbStore",
  };
  const exportsMap: Record<string, { types: string; import: string }> = {};
  for (const [key, base] of Object.entries(entries)) {
    exportsMap[key] = { types: `./${base}.d.ts`, import: `./${base}.js` };
    mkdirSync(dirname(join(installDir, base)), { recursive: true });
    writeFileSync(join(installDir, `${base}.js`), "export const value = 1;\n");
    writeFileSync(join(installDir, `${base}.d.ts`), "export declare const value: number;\n");
  }
  writeFileSync(join(installDir, "package.json"), JSON.stringify({ name: MEMORY, exports: exportsMap }));
  return installDir;
}

describe("memoryBundleResolve: memory imports bundle from runtime files, never the tsconfig .d.ts paths", () => {
  let root: string;
  let installDir: string;
  let plugin: ReturnType<typeof memoryBundleResolve>;
  const resolveId = (source: string) => plugin.resolveId.handler(source);

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "memory-bundle-resolve-"));
    installDir = writeFakeInstall(root);
    plugin = memoryBundleResolve(memoryBundleAlias(installDir));
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("regression: /tool-contract, /tokens and /idb resolve to their runtime .js (the memoryJsonSchema / estimateTokens / lazyIdbStore crash)", () => {
    const expected: Record<string, string> = {
      [`${MEMORY}/tool-contract`]: join(installDir, "dist", "tool-contract", "index.js"),
      [`${MEMORY}/tokens`]: join(installDir, "dist", "tokens", "index.js"),
      [`${MEMORY}/idb`]: join(installDir, "dist", "storage", "idbStore.js"),
    };
    for (const [specifier, file] of Object.entries(expected)) {
      const resolved = resolveId(specifier);
      expect(resolved, specifier).toBe(file);
      expect(resolved!.endsWith(".js"), specifier).toBe(true);
      expect(resolved!.endsWith(".d.ts"), specifier).toBe(false);
    }
  });

  it("regression: the bare package resolves to its exported runtime entry", () => {
    expect(resolveId(MEMORY)).toBe(join(installDir, "dist", "index.js"));
  });

  it("regression: an unmapped memory subpath fails the build instead of falling back to a .d.ts", () => {
    expect(() => resolveId(`${MEMORY}/not-a-subpath`)).toThrow(/not-a-subpath is not an exported runtime entry/);
  });

  it("regression: non-memory specifiers are left to the other resolvers", () => {
    for (const source of [
      "jsonc-parser",
      "./local.js",
      "@seanhogg/builderforce-memory-engine",
      "@seanhogg/builderforce-memory-mcp/server",
      "@builderforce/knowledge-client",
    ]) {
      expect(resolveId(source), source).toBeNull();
    }
  });

  it("regression: the hook runs before tsdown's plugins and is filtered to memory specifiers", () => {
    expect(plugin.resolveId.order).toBe("pre");
    const filter = plugin.resolveId.filter.id;
    expect(filter.test(`${MEMORY}/tokens`)).toBe(true);
    expect(filter.test(MEMORY)).toBe(true);
    expect(filter.test("@seanhogg/builderforce-memory-engine")).toBe(false);
  });

  it("regression: a MISSING_EXPORT from memory or any declaration file fails the build; other logs pass", () => {
    const memoryLog = {
      code: "MISSING_EXPORT",
      message: `"memoryJsonSchema" is not exported by "../node_modules/${MEMORY}/dist/tool-contract/index.d.ts".`,
    };
    const windowsDtsLog = {
      code: "MISSING_EXPORT",
      message: '"x" is not exported by "..\\packages\\other\\dist\\index.d.ts".',
    };
    expect(isDeclarationMissingExport(memoryLog)).toBe(true);
    expect(isDeclarationMissingExport(windowsDtsLog)).toBe(true);
    expect(() => plugin.onLog("warn", memoryLog)).toThrow(/memoryJsonSchema/);

    const otherWarning = { code: "CIRCULAR_DEPENDENCY", message: `cycle through ${MEMORY}/dist/index.js` };
    const runtimeMissingExport = { code: "MISSING_EXPORT", message: '"y" is not exported by "src/foo.ts".' };
    expect(isDeclarationMissingExport(otherWarning)).toBe(false);
    expect(isDeclarationMissingExport(runtimeMissingExport)).toBe(false);
    expect(() => plugin.onLog("warn", otherWarning)).not.toThrow();
  });

  it("regression: tsdown.config.ts registers the plugin in the shared base config and no longer relies on alias", async () => {
    const source = await readFile(join(packageRoot, "tsdown.config.ts"), "utf8");
    expect(source).toMatch(/import \{ memoryBundleResolve \} from "\.\/scripts\/memoryBundleResolve\.ts";/);
    const base = source.slice(source.indexOf("const base = {"), source.indexOf("} satisfies UserConfig;"));
    expect(base).toMatch(/plugins: \[memoryBundleResolve\(\),/);
    expect(base).not.toMatch(/^\s*alias:/m);
  });
});
