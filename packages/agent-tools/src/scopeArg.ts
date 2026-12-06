/**
 * scopeArg.ts — THE validator of a tool's `path` scope argument (a relative project directory that is safe to put in a
 * shell command): shared by `analyze_codebase` and `measure_code_size`. Pure.
 */

const SAFE_SCOPE = /^[a-zA-Z0-9_.][a-zA-Z0-9_./-]*$/;

/** The refusal for a scope that is not a plain relative directory (no traversal, no shell syntax), or null when it is fine. */
export function scopeArgError(scope: string): string | null {
  return !SAFE_SCOPE.test(scope) || scope.split('/').includes('..')
    ? 'path must be a relative project directory without traversal or shell syntax'
    : null;
}
