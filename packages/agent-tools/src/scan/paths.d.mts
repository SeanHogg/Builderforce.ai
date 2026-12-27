export const SKIP_DIR_NAMES: readonly string[];
export const SKIP_FILES: RegExp;
export const SKIP_PATH_PREFIXES: readonly string[];
export function excludedPath(path: string): boolean;
export function hasGeneratedLine(text: string): boolean;
