/**
 * traceRecorder/preload.ts — the `--import` target (bundled to `out/traceRecorderPreload.mjs`) that records a
 * user's Node process with NO change to their code: the host starts the project's own command with
 * `NODE_OPTIONS=--import=<this file>` and the `BUILDERFORCE_TRACE_*` variables (see `traceRuntime.ts`).
 *
 * It installs the runtime, then the load transform: `module.registerHooks` (synchronous, in-thread, covers
 * `import` AND `require`) where Node has it; otherwise `module.register` with `hooks.ts` plus a CommonJS
 * `Module.prototype._compile` patch. Without the root and the output directory it does nothing.
 */

import * as nodeModule from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRACE_BINDER } from './instrumentSource.js';
import { transformLoadResult, transformModuleSource, type LoadResult } from './moduleTransform.js';
import { traceScopeFromEnv, type TraceScope } from './traceFilter.js';
import { ENV_DIR, ENV_ROOT, installTraceRuntime } from './traceRuntime.js';

type LoadHook = (url: string, context: unknown, nextLoad: (url: string, context: unknown) => LoadResult) => LoadResult;
interface ModuleWithHooks {
    registerHooks?: (hooks: { load: LoadHook }) => unknown;
    register?: (specifier: string | URL, parent?: string | URL, options?: { data?: unknown }) => void;
}

function installTransform(scope: TraceScope): void {
    const mod = nodeModule as unknown as ModuleWithHooks;
    if (typeof mod.registerHooks === 'function') {
        mod.registerHooks({ load: (url, context, nextLoad) => transformLoadResult(url, nextLoad(url, context), scope) });
    } else if (typeof mod.register === 'function') {
        mod.register(new URL('./traceRecorderHooks.mjs', import.meta.url), { parentURL: import.meta.url, data: scope } as never);
    }
    patchCompile(scope);
}

/**
 * CommonJS modules reach `Module.prototype._compile` as source text whichever loader read them (a tsx-transpiled
 * `.ts`, a hook-less `require`), so this catches what the load hooks cannot. A module a hook already
 * instrumented carries the binder and is passed through untouched.
 */
function patchCompile(scope: TraceScope): void {
    const proto = (nodeModule as unknown as { Module: { prototype: { _compile: (content: string, filename: string, ...rest: unknown[]) => unknown } } }).Module.prototype;
    const original = proto._compile;
    proto._compile = function patchedCompile(this: unknown, content: string, filename: string, ...rest: unknown[]): unknown {
        const out = typeof content === 'string' && !content.includes(`function ${TRACE_BINDER}(`) ? transformModuleSource(filename, content, scope) : null;
        return original.call(this, out ?? content, filename, ...rest);
    };
}

const env = process.env;
if (env[ENV_ROOT] && env[ENV_DIR]) {
    const scope = traceScopeFromEnv(env, dirname(fileURLToPath(import.meta.url)));
    if (scope && installTraceRuntime(env)) installTransform(scope);
}

