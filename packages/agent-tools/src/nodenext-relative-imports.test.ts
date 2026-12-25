/**
 * Guard: every relative import in this package's source names its file extension.
 *
 * `agent-runtime` compiles this source under `moduleResolution: NodeNext`, where an extensionless
 * relative specifier (`from './partFile'`) does not resolve (TS2835). The unresolved module is then
 * `any`, so every callback handed to it also fails as an implicit `any` (TS7006). The bundler-resolution
 * hosts (api, clients/vscode, frontend) accept both spellings, so only the `.js` form works everywhere.
 */

import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = dirname(fileURLToPath(import.meta.url));

/** A static `import`/`export ... from` statement (spanning lines), a side-effect `import '...'`, or a dynamic/type `import("...")`. */
const STATIC_RELATIVE = /^\s*(?:import|export)\b[^;'"`]*?\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]/gm;
const SIDE_EFFECT_RELATIVE = /^\s*import\s*['"](\.{1,2}\/[^'"]+)['"]/gm;
const DYNAMIC_RELATIVE = /\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
const HAS_EXTENSION = /\.(?:js|mjs|cjs|json)$/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules") return [];
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [full] : [];
  });
}

/** `file: specifier` for every relative specifier in `text` that names no extension. */
function extensionlessRelativeImports(file: string, text: string): string[] {
  const specifiers = [STATIC_RELATIVE, SIDE_EFFECT_RELATIVE, DYNAMIC_RELATIVE].flatMap((pattern) => [...text.matchAll(pattern)].map((m) => m[1]!));
  return specifiers.filter((s) => !HAS_EXTENSION.test(s)).map((s) => `${file}: ${s}`);
}

describe("agent-tools relative imports resolve under NodeNext", () => {
  it("regression: every relative import in a non-test source file names its .js extension (bfi-host/modelFiles.ts shipped './adapterOpen')", () => {
    const offenders = sourceFiles(SRC).flatMap((file) =>
      extensionlessRelativeImports(relative(SRC, file).split("\\").join("/"), readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("flags extensionless static, multi-line and dynamic specifiers and passes the .js form", () => {
    const text = [
      "import { a } from './a';",
      "import {",
      "  b,",
      "} from '../b';",
      "export * from './c.js';",
      "import './e';",
      "type D = import('./d').D;",
      "const f = \"import { x } from './fixture'\";",
      "export const MODEL_DIR = './models';",
    ].join("\n");
    expect(extensionlessRelativeImports("f.ts", text)).toEqual(["f.ts: ./a", "f.ts: ../b", "f.ts: ./e", "f.ts: ./d"]);
  });
});
