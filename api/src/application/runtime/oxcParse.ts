/**
 * The Worker's binding of the duplicate detector's parse port (`ParseProgram`, `@builderforce/code/duplicates`): oxc's WASM build
 * (`@oxc-parser/binding-wasm32-wasip1`), the same version (0.161.0) the editor and the CLI run natively, so every host counts identically. The ONE
 * place the API names oxc.
 *
 * The workerd entry is the raw binding: its `program` is the AST as a JSON string (what `oxc-parser`'s own `wrap` parses, minus the
 * BigInt / RegExp value fix-ups, which the detector never reads: it only asks a literal for its string value or its `regex`). Loaded on
 * first use, so the wasm module is instantiated only when a duplicates measurement runs; a failed load fails that measurement
 * (reported through `onError`), never reads as zero findings.
 */

import type { ParseProgram } from '@builderforce/run-delta';

async function loadParser() {
  const [{ instantiate }, wasm] = await Promise.all([
    import('@oxc-parser/binding-wasm32-wasip1/workerd'),
    import('@oxc-parser/binding-wasm32-wasip1/wasm.wasm'),
  ]);
  return instantiate(wasm.default);
}

let binding: ReturnType<typeof loadParser> | undefined;

export const oxcParse: ParseProgram = async (path, source) => {
  binding ??= loadParser();
  const { program, comments, errors } = (await binding).parseSync(path, source);
  return { program: typeof program === 'string' ? JSON.parse(program).node : program, comments, errors };
};
