#!/usr/bin/env node
/**
 * api's `prepare` (runs on every `pnpm install`, local and CI): install the git hooks,
 * then generate the gitignored container bundles (`npm run gen:container`) so typecheck,
 * tests and `deploy:worker` always see them. A failure here fails the install.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const run = (script) => execFileSync(process.execPath, [script], { stdio: 'inherit', cwd: resolve(HERE, '..') });

const hooks = resolve(HERE, '..', '..', 'scripts', 'install-git-hooks.mjs');
if (existsSync(hooks)) run(hooks);

run(join(HERE, 'gen-container-shared.mjs'));
run(join(HERE, 'gen-sandbox-core-source.mjs'));
