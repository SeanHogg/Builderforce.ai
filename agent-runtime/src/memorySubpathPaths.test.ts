import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import JSON5 from "json5";
import { describe, expect, it } from "vitest";
import { memoryBundleAlias } from "../scripts/memoryBundleAlias.ts";

const packageRoot = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const MEMORY = "@seanhogg/builderforce-memory";

async function memoryPathTargets(): Promise<Array<[string, string[]]>> {
  const tsconfig = JSON5.parse(await readFile(join(packageRoot, "tsconfig.json"), "utf8")) as {
    compilerOptions?: { paths?: Record<string, string[]> };
  };
  return Object.entries(tsconfig.compilerOptions?.paths ?? {}).filter(([key]) => key.startsWith(`${MEMORY}/`));
}

const installDir = join(packageRoot, "node_modules", MEMORY);
const installed = existsSync(join(installDir, "package.json"));

describe("the memory subpath mappings: types for tsc, runtime files for the bundle", () => {
  it("regression: every tsconfig memory target is a .d.ts (a .js target is untyped to tsc, TS7016; extensionless is TS2307 under TS 6)", async () => {
    const entries = await memoryPathTargets();
    expect(entries.length).toBeGreaterThan(0);
    for (const [key, targets] of entries) {
      expect(targets.length, key).toBeGreaterThan(0);
      for (const target of targets) {
        expect(target.endsWith(".d.ts"), `${key} -> ${target}`).toBe(true);
        // Checked on disk only where memory is installed: an absent install proves nothing about the mapping.
        if (installed && !target.includes("*")) {
          expect(existsSync(join(packageRoot, target)), `${key} -> ${target}`).toBe(true);
        }
      }
    }
  });

  it.runIf(installed)("regression: the bundler alias maps every exported subpath to an existing runtime .js, and tsconfig maps the same subpath to its declaration", async () => {
    const alias = memoryBundleAlias(installDir);
    expect(Object.keys(alias).length).toBeGreaterThan(0);
    const paths = new Map(await memoryPathTargets());
    const wildcard = paths.get(`${MEMORY}/*`)![0]!;
    for (const [specifier, file] of Object.entries(alias)) {
      expect(file.endsWith(".js"), specifier).toBe(true);
      expect(existsSync(file), specifier).toBe(true);
      const sub = specifier.slice(MEMORY.length + 1);
      const declared = paths.get(specifier)?.[0] ?? wildcard.replace("*", sub);
      expect(existsSync(join(packageRoot, declared)), `${specifier} -> ${declared}`).toBe(true);
      expect(resolve(packageRoot, declared)).toBe(file.replace(/\.js$/, ".d.ts"));
    }
  });

  it.runIf(installed)("regression: /tokens (CHARS_PER_TOKEN, read by packages/tool-output-policy) bundles from its runtime file", async () => {
    const target = memoryBundleAlias(installDir)[`${MEMORY}/tokens`];
    expect(target).toBeDefined();
    expect(target!.endsWith(join("dist", "tokens", "index.js"))).toBe(true);
    const tokens = (await import(pathToFileURL(target!).href)) as { CHARS_PER_TOKEN?: unknown };
    expect(typeof tokens.CHARS_PER_TOKEN).toBe("number");
  });
});
