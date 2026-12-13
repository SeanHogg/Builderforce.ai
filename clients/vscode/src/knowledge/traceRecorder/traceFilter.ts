/**
 * traceRecorder/traceFilter.ts — which modules the recorder instruments, and the env that scopes it.
 *
 * Only source under the trace ROOT is instrumented; `node_modules`, build output and caches (`dist`, `build`,
 * `out`, `.next`, `coverage`, `.turbo`, `.cache`, `.builderforce`), minified files, the recorder's own files,
 * declaration files and test files are not. Shared by the Node load hooks, the `_compile` patch and the Vite plugin so
 * every path through the recorder agrees on one rule.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { isDependencyOrBuildPath } from '@builderforce/code/walk';
import { slashPath } from './paths.js';
import { ENV_ROOT, type TraceRuntimeEnv } from './traceRuntime.js';

export interface TraceScope {
    /** Absolute roots (as given and as the file system resolves them), forward slashes, no trailing slash. */
    roots: string[];
    /** Absolute directory of the recorder's own files, forward slashes; modules under it are never instrumented. */
    selfDir?: string;
}

const CODE_FILE = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const DECLARATION_FILE = /\.d\.[cm]?ts$/i;
const TEST_FILE = /\.(?:test|spec)\.[^/]+$/i;
const TEST_DIR = /(?:^|\/)(?:__tests__|__testing__|test|tests)\//i;
/** The host's own state folder: not the project's behaviour (every other generated folder is the ONE shared skip list's, `isDependencyOrBuildPath`). */
const HOST_STATE_DIR = '.builderforce';
const MINIFIED_FILE = /\.min\.[cm]?js$/i;
const slash = slashPath;
const caseInsensitive = process.platform === 'win32';
const sameCase = (s: string): string => (caseInsensitive ? s.toLowerCase() : s);

/** The scope an env asks for; undefined when the env names no root. */
export function traceScopeFromEnv(env: TraceRuntimeEnv, selfDir?: string): TraceScope | undefined {
    const root = env[ENV_ROOT];
    if (!root) return undefined;
    const roots = new Set<string>([slash(path.resolve(root))]);
    try { roots.add(slash(fs.realpathSync.native(root))); } catch { /* an unresolvable root keeps its given spelling */ }
    return { roots: [...roots], ...(selfDir ? { selfDir: slash(selfDir) } : {}) };
}

/** The root-relative, forward-slash path of an instrumentable module; undefined when it must be left alone. */
export function relativeTraceFile(absPath: string, scope: TraceScope): string | undefined {
    const file = slash(absPath);
    if (!CODE_FILE.test(file) || DECLARATION_FILE.test(file)) return undefined;
    if (scope.selfDir && sameCase(file).startsWith(`${sameCase(scope.selfDir)}/`)) return undefined;
    for (const root of scope.roots) {
        if (!sameCase(file).startsWith(`${sameCase(root)}/`)) continue;
        const rel = file.slice(root.length + 1);
        const segments = rel.split('/');
        if (segments.slice(0, -1).includes(HOST_STATE_DIR) || isDependencyOrBuildPath(rel) || MINIFIED_FILE.test(rel) || TEST_FILE.test(rel) || TEST_DIR.test(rel)) return undefined;
        return rel;
    }
    return undefined;
}
