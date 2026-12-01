import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import JSON5 from "json5";
import { describe, expect, it } from "vitest";

const packageRoot = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const MEMORY = "@seanhogg/builderforce-memory";

async function memoryPathTargets(): Promise<Array<[string, string[]]>> {
  const tsconfig = JSON5.parse(await readFile(join(packageRoot, "tsconfig.json"), "utf8")) as {
    compilerOptions?: { paths?: Record<string, string[]> };
  };
  return Object.entries(tsconfig.compilerOptions?.paths ?? {}).filter(([key]) => key.startsWith(`${MEMORY}/`));
}

describe("the memory subpath mappings tsdown bundles through", () => {
  it("regression: every memory subpath target is extensionless, so tsc finds index.d.ts and tsdown finds the runtime index.js", async () => {
    const entries = await memoryPathTargets();
    expect(entries.length).toBeGreaterThan(0);
    const installed = existsSync(join(packageRoot, "node_modules", MEMORY, "package.json"));
    for (const [key, targets] of entries) {
      expect(targets.length, key).toBeGreaterThan(0);
      for (const target of targets) {
        expect(/\.(d\.ts|js)$/.test(target), `${key} -> ${target}`).toBe(false);
        // Checked on disk only where memory is installed: an absent install proves nothing about the mapping.
        if (installed && !target.includes("*")) {
          expect(existsSync(join(packageRoot, `${target}.js`)), `${key} -> ${target}.js`).toBe(true);
          expect(existsSync(join(packageRoot, `${target}.d.ts`)), `${key} -> ${target}.d.ts`).toBe(true);
        }
      }
    }
  });

  it("regression: /tokens (CHARS_PER_TOKEN, read by packages/tool-output-policy) lands on its runtime file", async () => {
    const wildcard = new Map(await memoryPathTargets()).get(`${MEMORY}/*`);
    expect(wildcard).toBeDefined();
    const target = join(packageRoot, `${wildcard![0]!.replace("*", "tokens")}.js`);
    expect(target.endsWith(join("dist", "tokens", "index.js"))).toBe(true);
    // Checked on disk only where memory is installed: an absent install proves nothing about the mapping.
    if (existsSync(join(packageRoot, "node_modules", MEMORY, "package.json"))) {
      expect(existsSync(target)).toBe(true);
      const tokens = (await import(pathToFileURL(target).href)) as { CHARS_PER_TOKEN?: unknown };
      expect(typeof tokens.CHARS_PER_TOKEN).toBe("number");
    }
  });
});
