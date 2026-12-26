#!/usr/bin/env node
/**
 * Publish guard: a packed CLI must install from the registry into an empty folder, and start.
 *
 *   node scripts/check-installable-tarball.mjs <tarball> <command>
 *
 * 1. Every dependency range of the packed manifest has a version on the registry.
 * 2. `npm install <tarball>` works in an empty folder, transitive dependencies included.
 * 3. The installed bundle imports nothing that install did not bring (`dist/`).
 * 4. `<command> --version` prints the packed version.
 *
 * Needs the network, an install of the repository (its parser reads the bundle) and npm as a program on PATH (CI's Linux
 * runners).
 */
import { execFile, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectSourceFiles } from './lib/collectSourceFiles.mjs';
import { installedDependencies, resolvedByRegistry, uninstalledImports, unresolvedDependencies } from './lib/installableTarball.mjs';
import { loadParser, parseModuleSpecifiers } from './lib/moduleImports.mjs';

const ATTEMPTS = 4;
const PARALLEL = 8;
/** What a step of a publishing job may hold and a freshly downloaded package must not see. */
const WITHHELD = /TOKEN|SECRET|^ACTIONS_|^GITHUB_(ENV|PATH|OUTPUT|STATE)$/i;

const [tarballArg, command] = process.argv.slice(2);
if (!tarballArg || !command) {
  console.error('usage: check-installable-tarball.mjs <tarball> <command>');
  process.exit(2);
}
const tarball = resolve(tarballArg);
const scratch = mkdtempSync(join(tmpdir(), 'installable-'));
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }));

function fail(problems) {
  console.error(`check-installable-tarball: ${problems.length} problem(s)\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}

const env = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !WITHHELD.test(name))), HOME: scratch };
const run = (program, args, cwd) => spawnSync(program, args, { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const npmView = (query) => new Promise((done) => {
  execFile('npm', ['view', query, 'version', '--json'], { env }, (error, stdout) => done({ status: error ? 1 : 0, stdout }));
});

let active = 0;
const waiting = [];
/** Ask the registry, at most PARALLEL at a time, again when it gives no answer. */
async function lookup(query) {
  if (active >= PARALLEL) await new Promise((next) => waiting.push(next));
  active++;
  try {
    for (let attempt = 1; ; attempt++) {
      const answer = resolvedByRegistry(await npmView(query));
      if (answer !== null || attempt === ATTEMPTS) return answer;
      await new Promise((next) => setTimeout(next, attempt * 5000));
    }
  } finally {
    active--;
    waiting.shift()?.();
  }
}

const packed = run('tar', ['-xOf', tarball, 'package/package.json'], scratch);
if (packed.status !== 0) fail([`${tarball} has no package/package.json: ${packed.stderr}`]);
const manifest = JSON.parse(packed.stdout);

const unresolved = await unresolvedDependencies(manifest, lookup);
if (unresolved.length > 0) fail(unresolved);
console.log(`${installedDependencies(manifest).length} dependency ranges resolve on the registry`);

const folder = join(scratch, 'install');
mkdirSync(folder);
writeFileSync(join(folder, 'package.json'), '{ "private": true }\n');
// No install scripts: this runs in the job that publishes, and starting the CLI needs none.
const installed = run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball], folder);
if (installed.status !== 0) fail([`npm install of the tarball failed:\n${installed.stdout}${installed.stderr}`]);

const root = join(folder, 'node_modules', manifest.name);
const parser = loadParser(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const built = collectSourceFiles(join(root, 'dist'), { match: /\.[cm]?js$/ }).map((file) => ({
  file: relative(root, file),
  specifiers: parseModuleSpecifiers(parser, file, readFileSync(file, 'utf8')).map(({ specifier }) => specifier),
}));
const missing = uninstalledImports(manifest, built);
if (missing.length > 0) fail(missing);

const started = run(join(folder, 'node_modules', '.bin', command), ['--version'], folder);
if (started.status !== 0 || !started.stdout.includes(manifest.version)) {
  fail([`${command} --version did not print ${manifest.version} (exit ${started.status}):\n${started.stdout}${started.stderr}`]);
}
console.log(`check-installable-tarball: ${manifest.name}@${manifest.version} installs into an empty folder and starts`);
