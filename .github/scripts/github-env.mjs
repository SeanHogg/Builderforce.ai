import { appendFileSync } from 'node:fs';

const ENV_NAME = /^[A-Z_][A-Z0-9_]*$/;

/**
 * Exports a secret to later GitHub Actions steps: masks it in the log FIRST, then appends `NAME=value` to $GITHUB_ENV.
 * Error messages name the variable, never the value. A value with a line break is refused: it would inject extra lines
 * into $GITHUB_ENV.
 *
 * @param {string} name The environment variable to export (upper-case, digits and underscores).
 * @param {string} value The secret value.
 * @param {{ envPath: string | undefined, write: (s: string) => void, append?: (path: string, data: string) => void }} io
 *   `envPath` is $GITHUB_ENV; `write` prints a workflow command (stdout); `append` defaults to `fs.appendFileSync`.
 */
export function exportMaskedEnv(name, value, { envPath, write, append = appendFileSync }) {
  if (!envPath) throw new Error(`GITHUB_ENV is not set: exporting ${name} only runs inside GitHub Actions.`);
  if (typeof name !== 'string' || !ENV_NAME.test(name)) throw new Error('exportMaskedEnv: invalid environment variable name.');
  if (typeof value !== 'string' || value.length === 0) throw new Error(`exportMaskedEnv: ${name} is empty.`);
  if (/[\r\n]/.test(value)) throw new Error(`exportMaskedEnv: ${name} contains a line break and was not exported.`);
  write(`::add-mask::${value}\n`);
  append(envPath, `${name}=${value}\n`);
}
