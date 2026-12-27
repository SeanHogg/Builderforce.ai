/**
 * The editor's binding of the duplicate detector's parse port (`ParseProgram`, `@builderforce/code/duplicates`): oxc's NATIVE
 * parser, the same version (0.161.0) the Worker's wasm build and the CLI run, so every host counts identically. The ONE place
 * the VSIX names oxc for duplicates. Loaded on first use: a host that never measures duplicates never loads the native addon, and a
 * missing install fails the measurement (reported through `onError`), never reads as zero findings.
 *
 * `oxc-parser` is EXTERNAL in every esbuild bundle (a native addon cannot be bundled) and an installed VSIX has no
 * `node_modules` beside `out/extension.js`, so it is loaded from the pinned copy the VSIX ships in `out/analyzers/node_modules`
 * (`bundledAnalyzers.ts`). Without that install (unit tests, a dev checkout) it resolves normally from `fallbackDir`. The package is
 * ESM-only, so it is resolved with `require.resolve` and IMPORTED by file URL, never `require()`d.
 */

import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import type { ParseProgram } from "@builderforce/agent-tools/run-delta";
import { bundledAnalyzersDir } from "../../diagnostics/bundledAnalyzers";

type OxcModule = typeof import("oxc-parser");

/** What the loader reads from its host: injected so a test needs no `out/`. */
export interface OxcLoadDeps {
  /** The bundled analyzers folder (`out/analyzers`). */
  analyzersDir: string;
  /** Where normal resolution is anchored when there is no bundled install. */
  fallbackDir: string;
  exists(file: string): boolean;
  /** `require.resolve` anchored at a file in `dir`. */
  resolveFrom(dir: string): (id: string) => string;
  importUrl(url: string): Promise<unknown>;
}

const hostDeps: OxcLoadDeps = {
  // Every bundle runs from `out/`, so `__dirname` is the folder `out/analyzers` sits in.
  analyzersDir: bundledAnalyzersDir(__dirname),
  fallbackDir: __dirname,
  exists: existsSync,
  resolveFrom: (dir) => createRequire(path.join(dir, "noop.js")).resolve,
  importUrl: (url) => import(url),
};

/** `oxc-parser` from the bundled install when it is there, else resolved from `fallbackDir`. Rejects when it cannot be loaded. */
export async function loadOxc(deps: OxcLoadDeps): Promise<OxcModule> {
  const installed = deps.exists(path.join(deps.analyzersDir, "node_modules", "oxc-parser", "package.json"));
  const file = deps.resolveFrom(installed ? deps.analyzersDir : deps.fallbackDir)("oxc-parser");
  return (await deps.importUrl(pathToFileURL(file).href)) as OxcModule;
}

export function createOxcParse(deps: OxcLoadDeps = hostDeps): ParseProgram {
  let parser: Promise<OxcModule> | undefined;
  return async (file, source) => {
    // A REJECTED load is not kept: the next measurement retries (and reports) rather than failing until the window reloads.
    parser ??= loadOxc(deps).catch((error: unknown) => {
      parser = undefined;
      throw error;
    });
    return (await parser).parseSync(file, source);
  };
}

export const oxcParse: ParseProgram = createOxcParse();
