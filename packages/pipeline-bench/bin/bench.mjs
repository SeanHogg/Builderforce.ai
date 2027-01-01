#!/usr/bin/env node
/**
 * `pnpm --dir packages/pipeline-bench bench` — the pipeline bench's entry (docs/specs/pipeline-bench.md). Loads the package's TypeScript through tsx (the
 * repo's one way a script loads package source, `scripts/lib/rerunWithTsx.mjs`) with this package's tsconfig `paths`, then
 * hands `src/cli.ts` its real ports: child processes, the file system and the on-disk cassette staging.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rerunWithTsx } from '../../../scripts/lib/rerunWithTsx.mjs';

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(PACKAGE, '..', '..');
process.env.TSX_TSCONFIG_PATH ??= join(PACKAGE, 'tsconfig.json');
rerunWithTsx(import.meta.url, { repoRoot: REPO });

// Performance checks do not need cassette staging, model drivers or the full runtime.
const cwd = process.env.INIT_CWD || process.cwd();
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const log = (line) => console.log(line);
if (process.argv[2] === 'performance') {
  const { performanceMain } = await import('../src/performanceMain.ts');
  process.exit(await performanceMain(process.argv.slice(3), { cwd, readJson, log }));
}

const { main } = await import(pathToFileURL(join(PACKAGE, 'src', 'cli.ts')).href);
const { fileCassetteStaging } = await import(pathToFileURL(join(PACKAGE, 'src', 'cassetteStore.ts')).href);
const { messageOf } = await import(pathToFileURL(join(PACKAGE, 'src', 'errors.ts')).href);

/** This process's env without the tsx re-run's own settings: a surface's vitest resolves through ITS tsconfig, not this package's. */
const { TSX_TSCONFIG_PATH: _tsconfig, BUILDERFORCE_TSX: _tsx, ...baseEnv } = process.env;

/** One child, output streamed through; resolves to its exit code. `shell` on Windows, where `pnpm` is a `.cmd`. */
const run = (command, args, { cwd, env }) => new Promise((done) => {
  const child = spawn(command, args, { cwd, env: { ...baseEnv, ...env }, stdio: 'inherit', shell: process.platform === 'win32' });
  child.on('error', (error) => { console.error(`pipeline-bench: ${command} failed to start in ${cwd}: ${error.message}`); done(1); });
  child.on('exit', (code) => done(code ?? 1));
});

const ports = {
  repoRoot: REPO,
  // Where the person ran the command (pnpm --dir changes cwd to this package; INIT_CWD keeps theirs).
  cwd,
  env: process.env,
  run,
  readJson,
  writeText: (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); },
  resetDir: (dir) => { rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); },
  stageRecording: (root) => fileCassetteStaging(root),
  log,
  machine: { now: () => performance.now(), cpuModel: () => cpus()[0]?.model.trim() || 'unknown CPU' },
};

try {
  process.exit(await main(process.argv.slice(2), ports));
} catch (error) {
  console.error(`pipeline-bench: ${messageOf(error)}`);
  process.exit(2);
}
