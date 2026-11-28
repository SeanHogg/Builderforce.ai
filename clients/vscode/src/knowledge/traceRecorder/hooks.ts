/**
 * traceRecorder/hooks.ts — the `module.register` hooks module (bundled to `out/traceRecorderHooks.mjs`), the
 * fallback for a Node without `module.registerHooks`: a `load` hook that lets Node load the module, then
 * instruments its source. It runs on the loader thread; the recorder itself runs in the main thread.
 */

import { transformLoadResult, type LoadResult } from './moduleTransform.js';
import type { TraceScope } from './traceFilter.js';

let scope: TraceScope | undefined;

export function initialize(data: TraceScope | undefined): void {
    scope = data;
}

type NextLoad = (url: string, context: unknown) => Promise<LoadResult>;

export async function load(url: string, context: unknown, nextLoad: NextLoad): Promise<LoadResult> {
    const result = await nextLoad(url, context);
    return scope ? transformLoadResult(url, result, scope, { skipCommonjs: true }) : result;
}
