/**
 * The ONE way a repo script loads package TypeScript source (`packages/*\/src/*.ts`, which import each other as `./x.js`):
 * through tsx, as `benchmark-code-index.mjs` does. A script that is run as a plain `node` guard (the api's
 * `checks.manifest.mjs` passes no `--import`) calls {@link rerunWithTsx} first; when tsx is not already loaded it re-runs
 * itself under it and exits with the child's code. tsx is found in the caller's directory, else in `agent-runtime/`
 * (where the repo installs it). Not found is a FAILURE, never a silent pass.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ALREADY = 'BUILDERFORCE_TSX';

/** The directory whose `node_modules` holds tsx, or undefined. */
export function findTsxRoot(candidates) {
  return candidates.find((dir) => existsSync(join(dir, 'node_modules', 'tsx', 'package.json')));
}

/**
 * @param {string} scriptUrl  the calling script's `import.meta.url`
 * @param {{ repoRoot?: string }} [options]
 */
export function rerunWithTsx(scriptUrl, options = {}) {
  if (process.env[ALREADY] === '1' || process.execArgv.some((arg) => arg.includes('tsx'))) return;
  const script = fileURLToPath(scriptUrl);
  const repoRoot = options.repoRoot ?? resolve(dirname(script), '..');
  const cwd = findTsxRoot([process.cwd(), join(repoRoot, 'agent-runtime')]);
  if (!cwd) {
    process.stderr.write(`${script}: tsx is not installed (looked in the working directory and agent-runtime/); install agent-runtime's dependencies\n`);
    process.exit(1);
  }
  const child = spawnSync(process.execPath, ['--import', 'tsx', script, ...process.argv.slice(2)], {
    cwd, stdio: 'inherit', env: { ...process.env, [ALREADY]: '1' },
  });
  process.exit(child.status ?? 1);
}
