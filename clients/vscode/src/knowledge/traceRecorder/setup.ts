/**
 * traceRecorder/setup.ts — the vitest worker setup file (bundled to `out/traceRecorderSetup.mjs`): installs the
 * trace recorder in the test worker, so modules instrumented by `vitest.ts` have a recorder to call. Vitest ends
 * its workers without a process `exit` event, so every test file closes the trace file itself when it is done.
 *
 * This file lives in the extension's directory, where `vitest` does not resolve, so `afterAll` comes from the
 * PROJECT's vitest entry, whose path the wrapper config puts in `BUILDERFORCE_TRACE_VITEST`.
 */

import { toFileUrl } from './paths.js';
import { installTraceRuntime } from './traceRuntime.js';
import { ENV_VITEST_ENTRY } from './vitestWrapper.js';

const runtime = installTraceRuntime(process.env);
const entry = process.env[ENV_VITEST_ENTRY];
if (runtime && entry) {
    try {
        const { afterAll } = (await import(toFileUrl(entry))) as { afterAll: (fn: () => void) => void };
        afterAll(() => runtime.close());
    } catch {
        // Without the hook the interval flush still writes; only the last moments of a worker can be lost.
    }
}
