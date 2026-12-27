/**
 * The Worker's binding of the duplicate detector's parse port (`ParseProgram`, `@builderforce/code/duplicates`): oxc's WASM build
 * (`@oxc-parser/binding-wasm32-wasip1`), the same version (0.161.0) the editor and the CLI run natively, so every host counts
 * identically. The ONE place the API names oxc.
 *
 * The workerd entry is the raw binding: its `program` is the AST as a JSON string (what `oxc-parser`'s own `wrap` parses, minus the
 * BigInt / RegExp value fix-ups, which the detector never reads: it only asks a literal for its string value or its `regex`).
 *
 * Memory: the wasm module DECLARES an imported memory of at least 980 pages (about 61 MiB), so a smaller `initialMemoryPages` fails to
 * link (`memory import has N pages which is smaller than the declared initial of 980`). That is the module's own floor, not a setting:
 * the loader's default is used as is.
 *
 * Loaded on first use, so the wasm module is instantiated only when a duplicates measurement runs. A load that REJECTS is not
 * remembered: the next call retries, and the failure reaches `onError` (a failed load fails that measurement, never reads as zero findings).
 */

import type { ParseProgram } from '@builderforce/agent-tools/run-delta';

interface RawParse {
  program: unknown;
  comments: ReadonlyArray<{ start: number; end: number }>;
  errors: ReadonlyArray<{ message: string }>;
}

/** What a load yields: the loader's `createInstance` and the compiled wasm module it instantiates. */
export interface WasmParserLoad {
  createInstance(
    module: WebAssembly.Module | PromiseLike<WebAssembly.Module>,
  ): Promise<{ exports: { parseSync(path: string, source: string): RawParse } }>;
  module: WebAssembly.Module | PromiseLike<WebAssembly.Module>;
}

/** The real load: the workerd loader and the wasm module wrangler bundles (`**\/*.wasm` is a default CompiledWasm rule). */
async function loadWorkerd(): Promise<WasmParserLoad> {
  const [{ createInstance }, wasm] = await Promise.all([
    import('@oxc-parser/binding-wasm32-wasip1/workerd'),
    import('@oxc-parser/binding-wasm32-wasip1/wasm.wasm'),
  ]);
  return { createInstance, module: wasm.default };
}

/** A parse port over `load`: one small instance, created on first use, retried after a rejected load. */
export function createOxcParse(load: () => Promise<WasmParserLoad> = loadWorkerd): ParseProgram {
  let parser: Promise<{ exports: { parseSync(path: string, source: string): RawParse } }> | undefined;
  const instance = (): NonNullable<typeof parser> => {
    parser ??= load()
      .then(({ createInstance, module }) => createInstance(module))
      .catch((error: unknown) => {
        parser = undefined; // a rejected load is never cached
        throw error;
      });
    return parser;
  };
  return async (path, source) => {
    const { program, comments, errors } = (await instance()).exports.parseSync(path, source);
    return { program: typeof program === 'string' ? (JSON.parse(program) as { node: unknown }).node : program, comments, errors };
  };
}

export const oxcParse: ParseProgram = createOxcParse();
