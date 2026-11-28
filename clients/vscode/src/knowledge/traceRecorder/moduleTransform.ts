/**
 * traceRecorder/moduleTransform.ts — the Node-side transform of one loaded module, shared by the in-thread
 * `registerHooks` load hook, the `register`ed hooks module (`hooks.ts`) and the CommonJS `_compile` patch.
 *
 * The source may be raw TypeScript (the recorder sits INNER to tsx) or already transpiled JavaScript with an
 * inline source map (OUTER to tsx); in the second case each function's line is mapped back to the original
 * source with Node's own `module.SourceMap`.
 */

import { SourceMap } from 'node:module';
import { fileURLToPath } from 'node:url';
import { instrumentSource } from './instrumentSource.js';
import { relativeTraceFile, type TraceScope } from './traceFilter.js';

/** The formats Node reports for modules this recorder transforms (the `*-typescript` ones are Node's own type stripping). */
const FORMATS = new Set(['module', 'commonjs', 'module-typescript', 'commonjs-typescript']);

const INLINE_MAP = /\/\/[#@] sourceMappingURL=data:application\/json(?:;charset=[^;,]+)?;base64,([A-Za-z0-9+/=]+)\s*$/;

/** A position mapper for the inline source map of `code`, or undefined when it has none (or it cannot be read). */
function inlineLineMapper(code: string): ((line: number, column: number) => number | undefined) | undefined {
    const tail = code.slice(-200_000);
    const match = INLINE_MAP.exec(tail);
    if (!match) return undefined;
    try {
        const map = new SourceMap(JSON.parse(Buffer.from(match[1]!, 'base64').toString('utf8')));
        return (line, column) => {
            const entry = map.findEntry(line - 1, column) as { originalLine?: unknown };
            return typeof entry.originalLine === 'number' && Number.isFinite(entry.originalLine) ? entry.originalLine + 1 : undefined;
        };
    } catch {
        return undefined;
    }
}

/** The instrumented source of the module at `absPath`, or null when it is left untouched. */
export function transformModuleSource(absPath: string, code: string, scope: TraceScope): string | null {
    const file = relativeTraceFile(absPath, scope);
    if (!file) return null;
    try {
        const mapLine = inlineLineMapper(code);
        return instrumentSource(code, { file, ...(mapLine ? { mapLine } : {}) })?.code ?? null;
    } catch {
        return null;
    }
}

const SOURCE_TEXT = new TextDecoder('utf-8');

/** A loaded module as Node's `load` hooks hand it around. */
export interface LoadResult { format?: string | null; source?: string | ArrayBuffer | ArrayBufferView | null; [key: string]: unknown }

/** `result` with its source instrumented when its URL is a `file:` module under the scope; otherwise `result` itself. */
export function transformLoadResult<R extends LoadResult>(url: string, result: R, scope: TraceScope, options: { skipCommonjs?: boolean } = {}): R {
    if (!url.startsWith('file:') || result.source == null) return result;
    if (result.format && !FORMATS.has(result.format)) return result;
    // The async `module.register` path leaves CommonJS to the `_compile` patch (it would be instrumented twice).
    if (options.skipCommonjs && (result.format === 'commonjs' || result.format === 'commonjs-typescript')) return result;
    try {
        const source = result.source;
        const text = typeof source === 'string' ? source : SOURCE_TEXT.decode(source as ArrayBuffer | ArrayBufferView);
        const out = transformModuleSource(fileURLToPath(url), text, scope);
        return out === null ? result : { ...result, source: out };
    } catch {
        return result;
    }
}
