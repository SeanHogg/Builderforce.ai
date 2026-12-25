/**
 * Guard: the `@builderforce/agent-tools` package ROOT must stay node-builtin-free.
 *
 * The Cloudflare Worker (`api`) imports the package index, so a `node:*` import anywhere
 * in the module graph reachable from `index.ts` breaks the Worker bundle. Node-only
 * helpers are allowed, but ONLY behind their own export condition (`./node-path`), which
 * the Worker never imports — this test is what keeps that boundary from eroding the next
 * time someone reaches for `node:path`.
 */

import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = dirname(fileURLToPath(import.meta.url));

/** Modules published behind a node-only export condition (see package.json `exports`). */
const NODE_ONLY_MODULES = new Set(["node-path.ts", "node-symbols.ts", "node-git-ignore.ts", "node-desktop.ts", "node-research.ts", "node-git-remote.ts", "node-prefetch.ts", "node-posix-shell.ts", "node-git-history.ts", "node-local-sqlite.ts", "node-knowledge-store.ts", "node-process.ts", "node-text-search.ts", "node-index-layout.ts", "node-watch-port.ts", "node-workspace.ts", "node-workspace-fs.ts", "node-bfi-host.ts", "node-file-facts.ts", "node-git-start-gate.ts"]);

function sourceFiles(): string[] {
  return readdirSync(SRC)
    .filter((f: string) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .filter((f: string) => !NODE_ONLY_MODULES.has(f));
}

/**
 * `@builderforce/code`: every subpath is Worker- and browser-safe except its node-only ones: `./parse/node` (the
 * tree-sitter loader) and `./importGraph/node` (the oxc import graph the hosts bundle as an analyzer).
 */
const CODE_SRC = join(SRC, "..", "..", "code", "src");
const CODE_NODE_ONLY = { "./parse/node": join(CODE_SRC, "parse", "node"), "./importGraph/node": join(CODE_SRC, "importGraph", "node") } as const;
const CODE_NODE_ONLY_DIRS = Object.values(CODE_NODE_ONLY);
const inNodeOnlyDir = (file: string): boolean => CODE_NODE_ONLY_DIRS.some((dir) => isWithin(dir, file));
/** A node-only subpath, or one nested under it (`./parse/node/testing` is as node-only as `./parse/node`). */
const isNodeOnlySubpath = (subpath: string): boolean =>
  Object.keys(CODE_NODE_ONLY).some((sub) => subpath === sub || subpath.startsWith(`${sub}/`));

function codeSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return codeSourceFiles(full);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [full] : [];
  });
}

function isWithin(root: string, target: string): boolean {
  const path = relative(root, target);
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function codeImports(file: string): string[] {
  const source = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  return Array.from(source.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)["']([^"']+)["']/g), ([, specifier]) => specifier!);
}

describe("worker safety: @builderforce/code", () => {
  it("keeps the Node parser and builtins out of every Worker-safe subpath", () => {
    const offenders: string[] = [];
    for (const file of codeSourceFiles(CODE_SRC)) {
      if (inNodeOnlyDir(file)) continue;
      for (const specifier of codeImports(file)) {
        const usesNodeParser = (specifier.startsWith("@builderforce/code/") && isNodeOnlySubpath(`.${specifier.slice("@builderforce/code".length)}`))
          || (specifier.startsWith(".") && inNodeOnlyDir(resolve(dirname(file), specifier)));
        if (isBuiltin(specifier) || usesNodeParser) offenders.push(`${file}: ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("regression: a subpath nested under a node-only one is node-only too, and a look-alike sibling is not", () => {
    expect(isNodeOnlySubpath("./parse/node/testing")).toBe(true);
    expect(isNodeOnlySubpath("./parse/node")).toBe(true);
    expect(isNodeOnlySubpath("./parse/nodeish")).toBe(false);
    expect(isNodeOnlySubpath("./parse")).toBe(false);
  });

  it("imports nothing from agent-tools, workspace-mcp or a host (it sits below them)", () => {
    const offenders: string[] = [];
    for (const file of codeSourceFiles(CODE_SRC)) {
      for (const specifier of codeImports(file)) {
        if (/^@builderforce\/(?:agent-tools|workspace-mcp)(?:\/|$)/.test(specifier)
          || (specifier.startsWith(".") && !isWithin(CODE_SRC, resolve(dirname(file), specifier)))) {
          offenders.push(`${file}: ${specifier}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("exports its node-only folders only through their own node-only subpaths", () => {
    const pkg = JSON.parse(readFileSync(join(CODE_SRC, "..", "package.json"), "utf8")) as { exports: Record<string, string> };
    for (const sub of Object.keys(CODE_NODE_ONLY)) expect(Object.keys(pkg.exports)).toContain(sub);
    for (const [subpath, target] of Object.entries(pkg.exports)) {
      if (isNodeOnlySubpath(subpath)) continue;
      for (const sub of Object.keys(CODE_NODE_ONLY)) expect(target.startsWith(`./src${sub.slice(1)}/`), subpath).toBe(false);
    }
  });
});

const DOCUMENT_CONTRACT_SRC = join(SRC, "..", "..", "document-contract", "src");

/** Every file reachable from `entry` by relative import, plus the zod-free `document-contract/mediaTypes` subpath. */
function reachableFiles(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of codeImports(file)) {
      if (specifier === "@builderforce/document-contract/mediaTypes") {
        queue.push(join(DOCUMENT_CONTRACT_SRC, "mediaTypes.ts"));
        continue;
      }
      if (!specifier.startsWith(".")) continue;
      const base = resolve(dirname(file), specifier.replace(/\.js$/, ""));
      const target = [`${base}.ts`, join(base, "index.ts")].find((candidate) => existsSync(candidate));
      if (target) queue.push(target);
    }
  }
  return seen;
}

describe("worker safety: document-contract stays zod-free", () => {
  // regression: documentMediaTypes imported the document-contract ROOT for two string constants, so every bundle
  // containing agent-tools (brain-embedded, the VS Code extension, the frontend) needed `zod`, which those hosts do not install.
  it.each([["index.ts"], ["documents.ts"]])("regression: %s reaches no module that imports zod through document-contract", (entry) => {
    const offenders: string[] = [];
    for (const file of reachableFiles(join(SRC, entry))) {
      for (const specifier of codeImports(file)) {
        if (specifier === "zod" || specifier.startsWith("zod/") || specifier === "@builderforce/document-contract") {
          offenders.push(`${relative(SRC, file)}: ${specifier}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("worker safety: the package root's whole import graph", () => {
  // regression: sourcePerformance imported `#performance-parser`, which the `node` condition (Next's server build) resolved to the
  // Node-only tree parser. The scan below reads top-level files for `node:` only, so neither that nor a `node-*/` folder was seen.
  it("regression: reaches no Node-only parser, no `node-*` module and no conditional `#` import", () => {
    const offenders: string[] = [];
    for (const file of reachableFiles(join(SRC, "index.ts"))) {
      const path = relative(SRC, file).split(sep).join("/");
      if (/^node-/.test(path)) offenders.push(path);
      for (const specifier of codeImports(file)) {
        const nodeParser = specifier.startsWith("@builderforce/code/") && isNodeOnlySubpath(`.${specifier.slice("@builderforce/code".length)}`);
        if (nodeParser || specifier.startsWith("#")) offenders.push(`${path}: ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("worker safety", () => {
  it("has no `node:` import outside the node-only export condition", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      const text = readFileSync(join(SRC, file), "utf8");
      // Strip block/line comments so the doc-comments that NAME `node:*` don't trip this.
      const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      if (/from\s+["']node:/.test(code) || /require\(\s*["']node:/.test(code)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("does not re-export the node-only module from the package index", () => {
    const index = readFileSync(join(SRC, "index.ts"), "utf8");
    for (const mod of NODE_ONLY_MODULES) {
      expect(index).not.toContain(mod.replace(/\.ts$/, ""));
    }
  });

  it("declares every node-only module as its own export condition", () => {
    const pkg = JSON.parse(readFileSync(join(SRC, "..", "package.json"), "utf8")) as {
      exports: Record<string, string>;
    };
    for (const mod of NODE_ONLY_MODULES) {
      expect(Object.values(pkg.exports)).toContain(`./src/${mod}`);
    }
  });
});
