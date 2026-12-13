/**
 * The Worker's binding of the duplicate detector's parse port (`ParseProgram`, `@builderforce/code/duplicates`): oxc's WASM build
 * (`oxc-parser/workerd`), the same version (0.161.0) the editor and the CLI run natively, so every host counts identically. The ONE
 * place the API names oxc.
 *
 * The workerd entry is the raw binding: its `program` is the AST as a JSON string (what `oxc-parser`'s own `wrap` parses, minus the
 * BigInt / RegExp value fix-ups, which the detector never reads: it only asks a literal for its string value or its `regex`). Loaded on
 * first use, so the wasm module is instantiated only when a duplicates measurement runs; a failed load fails that measurement
 * (reported through `onError`), never reads as zero findings.
 */

import type { ParseProgram } from '@builderforce/run-delta';

interface RawParse {
  program: string;
  comments: ReadonlyArray<{ start: number; end: number }>;
  errors: ReadonlyArray<{ message: string }>;
}

type RawBinding = { parseSync(path: string, source: string): unknown };

let binding: Promise<RawBinding> | undefined;

export const oxcParse: ParseProgram = async (path, source) => {
  binding ??= import('oxc-parser/workerd') as Promise<RawBinding>;
  const raw = (await binding).parseSync(path, source) as RawParse;
  return { program: (JSON.parse(raw.program) as { node: unknown }).node, comments: raw.comments, errors: raw.errors };
};
