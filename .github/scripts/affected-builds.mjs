import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { linkedTargets, readManifest } from '../../scripts/linkedPackages.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const npmPackages = [
  { dir: 'insights-sdk', package: '@seanhogg/builderforce-insights', 'stage-on-oidc-denial': true },
  { dir: 'sdk', package: '@seanhogg/builderforce-sdk' },
  { dir: 'studio', package: '@seanhogg/builderforce-studio' },
  {
    dir: 'packages/builderforce-mcp',
    package: '@seanhogg/builderforce-mcp',
    'stage-on-oidc-denial': true,
    sources: ['packages/secret-redaction', 'packages/tool-output-policy'],
  },
  {
    dir: 'packages/local-inference',
    package: '@seanhogg/builderforce-local-inference',
    'stage-on-oidc-denial': true,
    // Type-only source package bundled into the published types/bundle (see tsup.config.ts).
    sources: ['packages/model-catalog'],
  },
];

/**
 * npm ignores `publishConfig.exports/main/module/types`; only pnpm pack applies them. A package that
 * rewrites any of those at publish time must therefore be packed with pnpm, or the tarball ships
 * manifest entries pointing at files (src/*) that are not in it. Derived, never hand-set.
 */
// Mirrors pnpm's PUBLISH_CONFIG_WHITELIST (the manifest fields pnpm lets publishConfig override).
export const PUBLISH_REWRITE_KEYS = [
  'bin', 'engines', 'type', 'imports', 'main', 'module', 'typings', 'types', 'exports', 'browser',
  'esnext', 'es2015', 'unpkg', 'umd:main', 'os', 'cpu', 'libc', 'typesVersions',
];
export function needsPnpmPack(manifest) {
  const config = manifest?.publishConfig;
  return Boolean(config) && PUBLISH_REWRITE_KEYS.some((key) => config[key] !== undefined);
}

function withDerivedPack(entry) {
  const manifest = readManifest(path.resolve(root, entry.dir));
  // Fail closed: an unreadable manifest must not silently fall back to a plain npm publish.
  if (!manifest) throw new Error(`affected-builds: cannot read package.json for npm package dir "${entry.dir}"`);
  return needsPnpmPack(manifest) ? { ...entry, 'pack-with-pnpm': true } : entry;
}

function dependencyDirs(roots) {
  const visited = new Set();
  function visit(dir) {
    if (visited.has(dir)) return;
    visited.add(dir);
    const manifest = readManifest(dir);
    if (manifest) linkedTargets(dir, manifest).forEach(visit);
  }
  roots.forEach((dir) => visit(path.resolve(root, dir)));
  return [...visited].map((dir) => path.relative(root, dir).split(path.sep).join('/'));
}

/** True when any of `files` is one of `prefixes` or lies under one (repo-relative POSIX paths). */
export function pathTouches(files, prefixes) {
  return files.some((file) => prefixes.some((name) => file === name || file.startsWith(`${name}/`)));
}

export function affectedBuilds(files, full = false) {
  const touches = (...paths) => full || pathTouches(files, paths);
  const sharedBuild = touches('.github', 'scripts', '.nvmrc', '.dockerignore');
  // These consumers compile source aliases and enforce the shared package registry.
  const sharedSource = touches('packages');
  const api = sharedBuild || sharedSource || touches('api', 'documents', 'Dockerfile.api', 'infra', 'worker');
  const frontend = sharedBuild || sharedSource || touches('Dockerfile.frontend', ...dependencyDirs(['frontend']));
  const distribution = sharedBuild || touches('distribution', 'server.json');
  const extension = frontend || distribution || touches(...dependencyDirs(['clients/vscode']));
  const agent = sharedBuild || sharedSource || touches(...dependencyDirs(['agent-runtime']), 'apps/shared/BuilderforceKit/Tools/CanvasA2UI');
  const webdit = sharedBuild || touches('webdit/torch');
  const cdn = sharedBuild || touches('insights-sdk', 'infra/cdn');
  return {
    api,
    documents: sharedBuild || sharedSource || touches('documents'),
    frontend,
    'verify-frontend': frontend || touches('clients/chrome'),
    extension,
    agent,
    kernel: sharedBuild || sharedSource,
    webdit,
    distribution,
    mcp: api || distribution,
    cdn,
    dotnet: sharedBuild || touches('frontend/package.json', 'frontend/pnpm-lock.yaml', 'infra/cdn'),
    action: sharedBuild || distribution || touches('actions'),
    help: sharedBuild || touches('docs-site'),
    npm: {
      include: npmPackages
        .filter(({ dir, sources = [] }) => sharedBuild || touches(...dependencyDirs([dir]), ...sources))
        .map(withDerivedPack),
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = process.argv[2];
  // Optional end of the range (default HEAD): plan-base.sh asks "did this component change between two
  // commits" with the same path rules, instead of keeping a second copy of them.
  const head = process.argv[3] || 'HEAD';
  // --no-renames keeps both sides of a move in the affected set.
  const files = base ? execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', base, head], {
    cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  }).split('\0').filter(Boolean) : [];
  const plan = affectedBuilds(files, !base || process.env.FULL_BUILD === 'true');
  const output = { ...plan, 'has-npm': plan.npm.include.length > 0 };
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(output).map(([key, value]) => `${key}=${JSON.stringify(value)}\n`).join(''));
  }
  console.log(JSON.stringify(output, null, 2));
}
