/**
 * rules/support/scripts.ts — what counts as a "script" for the C7 safety rules: shell files, anything
 * under a `scripts/` directory, GitHub workflows, package manifests, Makefiles and Dockerfiles.
 */

import { isShellPath } from './files.js';

export function isScriptPath(path: string): boolean {
    return isShellPath(path)
        || /(^|\/)scripts\//.test(path)
        || /(^|\/)\.github\/workflows\//.test(path)
        || /(^|\/)package\.json$/.test(path)
        || /(^|\/)(?:Makefile|Dockerfile)(?:\.[\w-]+)?$/.test(path);
}

export const isEntryScriptPath = (path: string): boolean =>
    isScriptPath(path) || /(^|\/)(?:bin|cli)\//.test(path) || /(^|\/)(?:cli|main|bin)\.[cm]?[jt]s$/.test(path);
