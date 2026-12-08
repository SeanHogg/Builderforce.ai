/**
 * The browser entry (`agent-workforce/browser`, the launcher's `agents` plugin) must not pull the MCP SDK or zod into the
 * page: it is downloaded on every `/launch` and held to a size budget (clients/vscode `pluginBundleBudget.test.ts`). A static
 * scan of the entry's module graph — relative imports, and the workspace packages it names resolved to their source — finds
 * any import of `@seanhogg/builderforce-mcp/server` (and its other SDK-bound entries), the SDK itself, or zod.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const PACKAGES = resolve(here, "../..");
const ENTRY = join(here, "browser.ts");

/** Specifiers a browser bundle must never reach. */
const FORBIDDEN = /^(@seanhogg\/builderforce-mcp\/(server|protocol|client|stdio)|@modelcontextprotocol\/|zod(\/|$))/;

const IMPORT = /(?:^|\n)\s*(?:import|export)\s[^"'`;]*?from\s*["']([^"']+)["']|(?:^|\n)\s*import\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

function specifiersOf(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(IMPORT)) found.push((match[1] ?? match[2] ?? match[3])!);
  return found;
}

/** Where installed npm packages live for this repo: the frontend's install is the one copy every consumer pins to. A package absent from it (CI installs no packages/*) is simply not crawled. */
const INSTALLS = [resolve(PACKAGES, "../frontend/node_modules"), join(PACKAGES, "node_modules")];

/** The file an `exports` entry names for an import: a string, or the `import`/`default` condition of an object. */
function exportTarget(entry: unknown): string | undefined {
  if (typeof entry === "string") return entry;
  if (entry && typeof entry === "object") {
    for (const condition of ["import", "default"]) {
      const found = exportTarget((entry as Record<string, unknown>)[condition]);
      if (found) return found;
    }
  }
  return undefined;
}

/** The file a package's `exports` map gives `subpath` ("" is the root); a package with no map gives its `main` for the root. */
function fromPackage(packageDir: string, subpath: string): string | undefined {
  const manifest = join(packageDir, "package.json");
  if (!existsSync(manifest)) return undefined;
  const pkg = JSON.parse(readFileSync(manifest, "utf8")) as { exports?: Record<string, unknown> | string; main?: string };
  const key = subpath ? `./${subpath}` : ".";
  const entry = typeof pkg.exports === "string" ? (subpath ? undefined : pkg.exports) : pkg.exports?.[key];
  const target = exportTarget(entry) ?? (subpath ? undefined : pkg.main);
  const file = target ? join(packageDir, target) : undefined;
  return file && existsSync(file) ? file : undefined;
}

/** `@scope/name` and the subpath after it, for a bare specifier. */
const splitSpecifier = (specifier: string): { name: string; subpath: string } | undefined => {
  const match = /^(@[^/]+\/[^/]+)(?:\/(.+))?$/.exec(specifier);
  return match ? { name: match[1]!, subpath: match[2] ?? "" } : undefined;
};

/** A source file for a relative, workspace-package (`@builderforce/x`, `@builderforce/x/subpath`) or installed `@seanhogg/*` specifier; undefined for anything else. */
function resolveSource(from: string, specifier: string): string | undefined {
  if (specifier.startsWith(".")) {
    const base = resolve(dirname(from), specifier);
    return [base.replace(/\.js$/, ".ts"), `${base}.ts`, join(base, "index.ts"), base, `${base}.js`, join(base, "index.js")].find((file) => existsSync(file) && statSync(file).isFile());
  }
  const parts = splitSpecifier(specifier);
  if (!parts) return undefined;
  if (parts.name.startsWith("@builderforce/")) {
    const dir = join(PACKAGES, parts.name.slice("@builderforce/".length));
    return fromPackage(dir, parts.subpath) ?? (parts.subpath ? undefined : [join(dir, "src", "index.ts")].find((file) => existsSync(file)));
  }
  if (parts.name.startsWith("@seanhogg/")) {
    // The in-repo MCP package is crawled from source; every other `@seanhogg/*` package from the install it is pinned to.
    if (parts.name === "@seanhogg/builderforce-mcp" && !parts.subpath) return [join(PACKAGES, "builderforce-mcp", "src", "index.ts")].find((file) => existsSync(file));
    for (const install of INSTALLS) {
      const found = fromPackage(join(install, parts.name), parts.subpath);
      if (found) return found;
    }
  }
  return undefined;
}

function crawl(entry: string): { files: string[]; offenders: string[] } {
  const seen = new Set<string>();
  const offenders: string[] = [];
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of specifiersOf(readFileSync(file, "utf8"))) {
      if (FORBIDDEN.test(specifier)) offenders.push(`${file} imports ${specifier}`);
      const next = resolveSource(file, specifier);
      if (next) queue.push(next);
    }
  }
  return { files: [...seen], offenders };
}

describe("the browser entry's module graph", () => {
  const { files, offenders } = crawl(ENTRY);

  it("reaches agent-env's env capabilities, so the scan covers the file that used the MCP server", () => {
    expect(files.some((file) => file.replace(/\\/g, "/").endsWith("agent-env/src/envCapabilities.ts"))).toBe(true);
  });

  it("regression: imports neither @seanhogg/builderforce-mcp/server nor the MCP SDK nor zod", () => {
    expect(offenders).toEqual([]);
  });

  it("the scan itself flags a forbidden import", () => {
    expect(specifiersOf(`import { createMcpServer } from "@seanhogg/builderforce-mcp/server";`).some((s) => FORBIDDEN.test(s))).toBe(true);
    expect(specifiersOf(`const m = await import("@modelcontextprotocol/sdk/types.js");`).some((s) => FORBIDDEN.test(s))).toBe(true);
    expect(specifiersOf(`import { normalizeInputSchema } from "@seanhogg/builderforce-mcp";`).some((s) => FORBIDDEN.test(s))).toBe(false);
  });
});
