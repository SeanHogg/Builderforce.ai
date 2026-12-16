/** Types for github-env.mjs, for TypeScript consumers (qa-e2e has no `allowJs`). */
export interface ExportMaskedEnvIo {
  /** $GITHUB_ENV; empty or undefined outside GitHub Actions, which is refused. */
  envPath: string | undefined;
  /** Prints a workflow command (stdout). */
  write: (s: string) => void;
  /** Appends to $GITHUB_ENV; defaults to `fs.appendFileSync`. */
  append?: (path: string, data: string) => void;
}

export function exportMaskedEnv(name: string, value: string, io: ExportMaskedEnvIo): void;
