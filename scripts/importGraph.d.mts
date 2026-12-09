export type ImportResolver = (specifier: string, from: string) => string | null;
export function isAssetSpecifier(specifier: string): boolean;
export function staticSpecifiers(source: string, file?: string): string[];
export function resolveSourceFile(base: string): string | null;
export function unresolved(from: string, specifier: string): Error;
export const resolveRelativeOnly: ImportResolver;
export function walkStaticGraph(
  entry: string,
  options?: { resolve?: ImportResolver; forbidden?: RegExp; label?: (file: string) => string },
): { chain: string[] | null; reached: Set<string> };
export function reachableFiles(entry: string, resolve?: ImportResolver): string[];
