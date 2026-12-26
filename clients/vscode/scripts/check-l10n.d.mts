export interface L10nPorts {
  files: string[];
  read: (file: string) => string;
  parse: (file: string, text: string) => unknown;
  resolveImport: (specifier: string, fromFile: string) => string | null;
  label?: (file: string) => string;
}
export interface L10nStrings {
  calls: number;
  used: Map<string, string[]>;
  unresolved: Array<{ at: string; text: string }>;
}
export interface BundleEntry { bundle: string; key: string; text: string }
export interface BundleReport {
  missing: Array<{ key: string; at: string[]; bundles: string[] }>;
  uneven: Array<{ key: string; bundles: string[] }>;
  empty: BundleEntry[];
  placeholderMismatch: BundleEntry[];
  unused: string[];
}
export const BUNDLES: readonly string[];
export function collectL10nStrings(ports: L10nPorts): L10nStrings;
export function compareBundles(used: Map<string, string[]>, bundles: Record<string, Record<string, string>>): BundleReport;
export function createImportResolver(repoRoot: string, projectDir: string): (specifier: string, fromFile: string) => string | null;
