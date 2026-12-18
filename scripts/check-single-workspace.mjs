#!/usr/bin/env node
/**
 * Single-workspace guard: the repo is ONE pnpm workspace, rooted at the repo root, with ONE lockfile.
 *
 * It used to be ~55 separately installed pnpm projects joined by `link:`/`file:` specifiers, each with its own lockfile,
 * overrides and install. Every rule below is a way that shape grows back one file at a time:
 *
 *  1. ONE LOCKFILE, ONE CONFIG. No `pnpm-lock.yaml` or `pnpm-workspace.yaml` below the root: a nested one makes pnpm treat
 *     that directory as its own workspace, which installs from a lockfile CI never reads.
 *  2. NO NPM LOCKFILES. No `package-lock.json`, except `clients/vscode/analyzers` — a standalone npm project whose
 *     installed tree ships inside the VSIX (`esbuild.mjs` installBundledAnalyzers runs `npm ci` from it).
 *  3. EVERY PROJECT IS A MEMBER. Every `package.json` is matched by the root `pnpm-workspace.yaml` globs, except the
 *     directories deliberately installed some other way ({@link OUTSIDE_WORKSPACE}).
 *  4. SETTINGS LIVE AT THE ROOT. No member manifest carries a `pnpm` field or a `packageManager`: pnpm reads overrides,
 *     patches and build permissions from the workspace root only, so a member's copy is silently ignored.
 *  5. LOCAL PACKAGES BY NAME. No member depends on an in-repo package by `link:`/`file:` path — `workspace:*` is the one
 *     way — except {@link PATH_DEPENDENCY_ALLOWED}.
 *
 * Run: `node scripts/check-single-workspace.mjs` from anywhere in the repo.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listRepoFiles } from './lib/repoFiles.mjs';
import { SKIP_DIRS } from './lib/skipDirs.mjs';
import { matchesWorkspace, readWorkspaceConfig, workspaceGlobRegExp } from './lib/workspacePackages.mjs';

/**
 * The subtrees never inspected, read from the workspace's own `!<dir>/**` exclusions (every `node_modules`, vendored
 * third-party code, build output): what pnpm skips, this guard skips. A bare `!<dir>` (clients/vscode/analyzers)
 * excludes only that project, whose files are still checked.
 *
 * @param {string[]} patterns The `packages:` globs.
 * @returns {RegExp[]} Over a file's repo-relative POSIX directory.
 */
export function ignoredSubtrees(patterns) {
  return patterns.filter((p) => p.startsWith('!') && p.endsWith('/**')).map((p) => workspaceGlobRegExp(p.slice(1)));
}

/** Projects that are deliberately NOT workspace members, with why. */
export const OUTSIDE_WORKSPACE = new Map([
  ['clients/vscode/analyzers', 'standalone npm project; its installed node_modules ships inside the VSIX'],
  ['api/container', 'container-local npm install (its Dockerfile)'],
  ['api/qa-container', 'container-local npm install (its Dockerfile)'],
  ['api/session-container', 'container-local npm install (its Dockerfile)'],
  ['api/stage-sandbox', 'container-local npm install (its Dockerfile)'],
  ['api/media-render', 'container-local npm install (its Dockerfile)'],
  ['agent-runtime/test/jest-shim-package', "agent-runtime's local `jest` alias, installed by its file: dependency"],
]);

/** The only `package-lock.json` allowed. */
export const NPM_LOCKFILES_ALLOWED = new Set(['clients/vscode/analyzers/package-lock.json']);

/** `<project dir>\0<dependency>` pairs allowed to keep a path specifier. */
export const PATH_DEPENDENCY_ALLOWED = new Set(['agent-runtime\0jest']);

const PATH_SPEC = /^(?:link|file):/;
const DEP_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];

/**
 * Every rule's findings over a file list. Pure: the caller supplies the listing and the reader.
 *
 * @param {{ files: string[], patterns: string[], readManifest: (file: string) => Record<string, unknown> }} input
 *   `files`: repo-relative POSIX paths of the files that exist. `patterns`: the root workspace's `packages:` globs.
 * @returns {{ rule: string, file: string, detail: string }[]}
 */
export function singleWorkspaceProblems({ files, patterns, readManifest }) {
  const problems = [];
  const skipped = ignoredSubtrees(patterns);
  for (const file of files) {
    const parts = file.split('/');
    const base = parts.pop();
    const dir = parts.join('/');
    if (skipped.some((re) => re.test(dir))) continue;
    if ((base === 'pnpm-lock.yaml' || base === 'pnpm-workspace.yaml') && dir !== '') {
      problems.push({ rule: 'one lockfile', file, detail: `${base} below the repo root; the root workspace owns the only one. Delete it and install from the root.` });
      continue;
    }
    if (base === 'package-lock.json' && !NPM_LOCKFILES_ALLOWED.has(file)) {
      problems.push({ rule: 'no npm lockfiles', file, detail: 'an npm lockfile in the pnpm workspace; delete it and install with `pnpm install` at the repo root.' });
      continue;
    }
    if (base !== 'package.json' || dir === '') continue;
    if (OUTSIDE_WORKSPACE.has(dir)) continue;
    if (!matchesWorkspace(dir, patterns)) {
      problems.push({ rule: 'every project is a member', file, detail: `${dir} is not matched by pnpm-workspace.yaml \`packages:\`; add it there, or to OUTSIDE_WORKSPACE in scripts/check-single-workspace.mjs with the reason.` });
      continue;
    }
    const manifest = readManifest(file);
    if (manifest.pnpm !== undefined) {
      problems.push({ rule: 'settings live at the root', file, detail: 'a "pnpm" field in a member manifest is ignored by pnpm; move its overrides/patches/build settings to pnpm-workspace.yaml.' });
    }
    if (manifest.packageManager !== undefined) {
      problems.push({ rule: 'settings live at the root', file, detail: '"packageManager" belongs to the root package.json only.' });
    }
    for (const field of DEP_FIELDS) {
      for (const [name, spec] of Object.entries(manifest[field] ?? {})) {
        if (typeof spec !== 'string' || !PATH_SPEC.test(spec) || PATH_DEPENDENCY_ALLOWED.has(`${dir}\0${name}`)) continue;
        problems.push({ rule: 'local packages by name', file, detail: `${field}["${name}"] = "${spec}"; depend on a workspace package with "workspace:*".` });
      }
    }
  }
  return problems;
}

/** The root's files the rules read: every manifest and lockfile git knows of that still exists on disk. */
function listCandidateFiles(root) {
  return listRepoFiles(root, {
    pathspecs: ['*package.json', '*pnpm-lock.yaml', '*pnpm-workspace.yaml', '*package-lock.json'],
    skipDirs: SKIP_DIRS,
    tolerateVanished: true,
    emptyMeansUnknown: true,
  }).filter((file) => /(?:^|\/)(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|package-lock\.json)$/.test(file)
    && existsSync(join(root, file)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const patterns = readWorkspaceConfig(root).packages;
  if (!Array.isArray(patterns) || patterns.length === 0) {
    console.error('check-single-workspace: the root pnpm-workspace.yaml declares no `packages:`.');
    process.exit(1);
  }
  const files = listCandidateFiles(root);
  const problems = singleWorkspaceProblems({
    files,
    patterns,
    readManifest: (file) => JSON.parse(readFileSync(join(root, file), 'utf8')),
  });
  if (problems.length) {
    console.error(`check-single-workspace: ${problems.length} problem(s)`);
    for (const { rule, file, detail } of problems) console.error(`  ${file} · ${rule}\n    ${detail}`);
    process.exit(1);
  }
  console.log(`check-single-workspace: one workspace, one lockfile (${files.length} manifest/lock files checked).`);
}
