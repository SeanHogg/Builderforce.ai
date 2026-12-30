import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { linkedTargets, readManifest } from '../../scripts/linkedPackages.mjs';
import { listWorkspacePackages } from '../../scripts/lib/workspacePackages.mjs';
import { readSourcePackages } from '../../scripts/sourcePackages.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const npmPackages = [
  { dir: 'packages/insights-sdk', package: '@seanhogg/builderforce-insights', 'stage-on-oidc-denial': true },
  { dir: 'packages/sdk', package: '@seanhogg/builderforce-sdk' },
  { dir: 'packages/studio', package: '@seanhogg/builderforce-studio' },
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
  {
    dir: 'packages/builderforce-agent-tools',
    package: '@seanhogg/builderforce-agent-tools',
    'stage-on-oidc-denial': true,
    // Source-only packages bundled into dist, plus the two siblings its declarations are built against;
    // their npm imports resolve from their own installs.
    sources: [
      'packages/agent-tools', 'packages/code', 'packages/asset-limits', 'packages/diagnostics-report',
      'packages/document-contract', 'packages/learned-routing', 'packages/model-artifact', 'packages/model-catalog',
      'packages/sarif', 'packages/secret-redaction', 'packages/spend-contract', 'packages/tool-output-policy',
      'packages/builderforce-mcp', 'packages/local-inference',
      'packages/creation-canvas-contract', 'packages/resume-ai', 'packages/score-math',
    ],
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
/** The manifest fields whose `workspace:` specifiers only pnpm pack replaces with the real version. */
export const WORKSPACE_SPEC_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
export function needsPnpmPack(manifest) {
  const config = manifest?.publishConfig;
  if (Boolean(config) && PUBLISH_REWRITE_KEYS.some((key) => config[key] !== undefined)) return true;
  // npm publishes a `workspace:*` specifier verbatim, which no registry install can resolve.
  return WORKSPACE_SPEC_FIELDS.some((field) =>
    Object.values(manifest?.[field] ?? {}).some((spec) => typeof spec === 'string' && spec.startsWith('workspace:')));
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

/**
 * True when a change to `file` can reach consumers that compile SHARED SOURCE (api, documents, kernel, agent): it lies under
 * `packages/` and not inside a BUILT package. A built package (a `package.json` whose `exports` do not point at `src/`, per
 * `readSourcePackages`) ships a `dist/` and reaches its consumers through `workspace:` dependencies, which `dependencyDirs`
 * already follows, so it selects exactly its dependents. Anything under `packages/` that is not a known built package stays
 * shared source.
 */
export function isSharedSourcePath(file, builtDirs) {
  if (!file.startsWith('packages/')) return false;
  const dir = file.split('/').slice(0, 2).join('/');
  return !builtDirs.has(dir);
}

/** The workspace projects under `packages/` that are BUILT: not source-only. */
function builtPackageDirs() {
  const sourceDirs = new Set(readSourcePackages(root).map(({ relative }) => relative.split('/src/')[0]));
  return new Set(
    listWorkspacePackages(root)
      .map(({ dir }) => dir)
      .filter((dir) => /^packages\/[^/]+$/.test(dir) && !sourceDirs.has(dir)),
  );
}

/**
 * The root workspace's install inputs: ONE lockfile and ONE workspace config resolve every project's dependencies (and
 * the root manifest pins the package manager), so a change to any of them can change what every build installs.
 */
export const WORKSPACE_INSTALL_FILES = ['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'package.json'];

export function affectedBuilds(files, full = false) {
  const touches = (...paths) => full || pathTouches(files, paths);
  const sharedBuild = touches('.github', 'scripts', '.nvmrc', '.dockerignore', ...WORKSPACE_INSTALL_FILES);
  // These consumers compile source aliases and enforce the shared package registry.
  const builtDirs = builtPackageDirs();
  const sharedSource = full || files.some((file) => isSharedSourcePath(file, builtDirs));
  const api = sharedBuild || sharedSource || touches('api', 'documents', 'Dockerfile.api', 'infra');
  const frontend = sharedBuild || sharedSource || touches('Dockerfile.frontend', ...dependencyDirs(['frontend']));
  const distribution = sharedBuild || touches('distribution', 'server.json');
  const extension = frontend || distribution || touches(...dependencyDirs(['clients/vscode']));
  const agent = sharedBuild || sharedSource || touches(...dependencyDirs(['agent-runtime']), 'apps/shared/BuilderforceKit/Tools/CanvasA2UI');
  const webdit = sharedBuild || touches('webdit/torch', 'packages/code/src/hash');
  const cdn = sharedBuild || touches('packages/insights-sdk', 'infra/cdn');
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
    // The webcontainers version the frontend installed lives in its manifest and the root lockfile (a sharedBuild input).
    dotnet: sharedBuild || touches('frontend/package.json', 'infra/cdn'),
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
