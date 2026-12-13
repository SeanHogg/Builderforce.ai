/**
 * The editor's binding of the duplicate detector's parse port (`ParseProgram`, `@builderforce/code/duplicates`): oxc's NATIVE
 * parser, the same version (0.161.0) the Worker's wasm build and the CLI run, so every host counts identically. The ONE place
 * the VSIX names oxc for duplicates. Loaded on first use: a host that never measures duplicates never loads the native addon, and a
 * missing install fails the measurement (reported through `onError`), never reads as zero findings.
 */

import type { ParseProgram } from "@builderforce/run-delta";

let parser: Promise<typeof import("oxc-parser")> | undefined;

export const oxcParse: ParseProgram = async (path, source) => {
  parser ??= import("oxc-parser");
  return (await parser).parseSync(path, source);
};
