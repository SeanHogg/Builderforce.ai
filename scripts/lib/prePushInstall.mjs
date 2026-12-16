/**
 * Is an area's pnpm install usable and current? Neither answer ever blocks a push: both are WARNINGS with the fix, and the
 * area's checks that depend on the install are demoted to warnings too (a stale tree fails on exports CI's fresh install has).
 *
 * The repo is ONE pnpm workspace: one root `pnpm-lock.yaml`, installed by `pnpm install` at the repo root, which records
 * what it installed in the root `node_modules/.pnpm/lock.yaml`. Each project is an importer keyed by its directory.
 *
 *   missing: `<dir>/node_modules/.bin` does not exist (never installed).
 *   stale:   the project's `importers[<dir>]` entry (the specifiers and versions it asked for) in the root `pnpm-lock.yaml`
 *            differs from the same entry in `node_modules/.pnpm/lock.yaml`, the lockfile pnpm last installed from. Only that
 *            importer is compared: pnpm's copy legitimately omits other fields, so a whole-file diff, or an mtime test alone,
 *            flags a plain checkout, stash or editor save. The (cheap) mtime test is only a prefilter that skips the parse
 *            when nothing is newer. Needs the `yaml` package from any installed project; without it nothing can be said and
 *            nothing is reported.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const SKEW_MS = 2000;
const YAML_FROM = ['frontend', 'api', 'clients/vscode'];
const FIX = 'run pnpm install at the repo root';

function loadYaml(root, dir) {
  for (const base of [dir, ...YAML_FROM]) {
    try { return createRequire(join(root, base, 'package.json'))('yaml'); } catch { /* try the next project's install */ }
  }
  return undefined;
}

const stable = (value) => JSON.stringify(value, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));

/** `importers[<dir>]` of a lockfile, keyed the way pnpm keys a workspace project (`.` for the root). */
export function importerOf(doc, dir) {
  return doc?.importers?.[dir.replace(/\\/g, '/').replace(/^\.\/|\/$/g, '') || '.'];
}

/** @returns {{ missing?: string, stale?: string }} one-line reasons, each naming the fix. */
export function installIssues(root, dir) {
  if (!existsSync(join(root, dir, 'node_modules', '.bin'))) return { missing: `${dir}: no node_modules/.bin; ${FIX}` };
  const lock = join(root, 'pnpm-lock.yaml');
  const modules = join(root, 'node_modules', '.modules.yaml');
  const installed = join(root, 'node_modules', '.pnpm', 'lock.yaml');
  if (![lock, modules, installed].every(existsSync) || statSync(lock).mtimeMs <= statSync(modules).mtimeMs + SKEW_MS) return {};
  try {
    const yaml = loadYaml(root, dir);
    if (!yaml) return {};
    const wanted = importerOf(yaml.parse(readFileSync(lock, 'utf8')), dir);
    const had = importerOf(yaml.parse(readFileSync(installed, 'utf8')), dir);
    if (wanted && stable(wanted) !== stable(had)) return { stale: `${dir}: stale install (its pnpm-lock.yaml importer differs from the install); ${FIX}` };
  } catch { /* an unparseable lockfile says nothing about staleness */ }
  return {};
}
