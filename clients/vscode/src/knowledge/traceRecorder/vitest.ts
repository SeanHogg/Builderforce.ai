/**
 * traceRecorder/vitest.ts — the Vite plugin (bundled to `out/traceRecorderVitest.mjs`) that records a project's
 * vitest run: it instruments the project's own source as Vite loads it, and `setup.ts` (a worker setup file)
 * installs the recorder in each test worker. Scoped by the same `BUILDERFORCE_TRACE_*` env as the Node preload.
 */

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { instrumentSource } from './instrumentSource.js';
import { relativeTraceFile, traceScopeFromEnv } from './traceFilter.js';

export interface BuilderforceTracePlugin {
    name: string;
    enforce: 'pre';
    transform(code: string, id: string): { code: string; map: null } | null;
}

export function builderforceTrace(): BuilderforceTracePlugin {
    const scope = traceScopeFromEnv(process.env, dirname(fileURLToPath(import.meta.url)));
    return {
        name: 'builderforce-trace',
        enforce: 'pre',
        transform(code, id) {
            if (!scope || id.startsWith('\0')) return null;
            const file = relativeTraceFile(id.split('?')[0]!, scope);
            if (!file) return null;
            try {
                const out = instrumentSource(code, { file });
                // `map: null` keeps the module's own source map: text is only inserted on existing lines (no line moves; only columns on edited lines shift), so a rewritten map would add nothing.
                return out ? { code: out.code, map: null } : null;
            } catch {
                return null;
            }
        },
    };
}
