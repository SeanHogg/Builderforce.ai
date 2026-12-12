/**
 * `node scripts/validate-kits.mjs [--kit <name>] [--keep] [--interactive] [--out <dir>]`
 *
 * Exports every starter kit, then runs builderforce-webcontainers' scenario harness on the
 * LOCAL runtime build (its checkout: `BFWC_REPO`, default the sibling of the Builderforce.ai
 * folder). Nothing is published.
 */
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportKits } from './exportKits.mjs';
import { parseArgs, shellQuote } from './validateKitsArgs.mjs';

const builderforceDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/**
 * Runs `pnpm <args>` in `cwd` through the shell (pnpm is a .cmd on Windows, which Node refuses to spawn without one) as ONE
 * command string, so no argument array is handed to a shell (DEP0190).
 */
function run(cwd, pnpmArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(['pnpm', ...pnpmArgs.map(shellQuote)].join(' '), { cwd, stdio: 'inherit', shell: true });
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const repo = path.resolve(process.env.BFWC_REPO ?? path.join(builderforceDir, '..', 'builderforce-webcontainers'));
  if (!existsSync(repo)) {
    console.error(`builderforce-webcontainers checkout not found at ${repo}. Set BFWC_REPO to its path.`);
    return 1;
  }
  const out = args.out ? path.resolve(args.out) : await mkdtemp(path.join(os.tmpdir(), 'bf-kits-'));
  const temporary = !args.out && !args.keep;
  // Ctrl+C: the terminal delivers SIGINT to the whole foreground process group, so the child already got it and shuts its browser
  // down. Forwarding it would double-signal on POSIX, and with shell:true on Windows it would kill cmd.exe, not the tree. This
  // handler only records it: wait for the child to end, clean up, then leave with 130.
  // Before the child exists (the export phase) nothing is shutting down gracefully, so a second Ctrl+C leaves at once.
  let interrupted = false;
  let childStarted = false;
  const onSigint = () => {
    if (interrupted && !childStarted) {
      // Leaving mid-export skips the `finally`: remove the temp folder here, best effort (never for --keep / --out).
      if (temporary) {
        try {
          rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        } catch (error) {
          console.warn(`could not remove ${out}: ${error instanceof Error ? error.message : error}`);
        }
      }
      process.exit(130);
    }
    interrupted = true;
  };
  process.on('SIGINT', onSigint);
  try {
    const pnpmArgs = args.interactive ? ['dev', '--scenarios', out] : ['dev', 'check', args.kit, '--scenarios', out];
    try {
      pnpmArgs.forEach(shellQuote);
    } catch (error) {
      throw new Error(`${error.message}. Pass --out <a folder whose path has no such characters>.`, { cause: error });
    }
    const { count, issues } = await exportKits(out);
    for (const issue of issues) console.warn(`issue  ${issue}`);
    console.log(`Exported ${count} starter kits to ${out}`);
    if (interrupted) return 130;
    childStarted = true;
    const code = await run(repo, pnpmArgs);
    return interrupted ? 130 : code;
  } finally {
    process.off('SIGINT', onSigint);
    // A cleanup failure (a browser still releasing files on Windows) is a warning: it must not mask the exit code.
    if (temporary) await rm(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch((error) => console.warn(`could not remove ${out}: ${error instanceof Error ? error.message : error}`));
    else console.log(`Kits kept at ${out}`);
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
