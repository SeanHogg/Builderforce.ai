/**
 * Build the container's launcher `agents` plugin (`plugin/agentsPlugin.mjs`) into `plugins/agents.js`, the browser ES
 * module the runtime's launcher serves from its page origin (`workforceRun.mjs` reads it). Run BEFORE the image is built
 * (the Dockerfile COPYs `plugins/`): the plugin imports the shared source-only packages
 * (`@builderforce/agent-workforce`), which only the monorepo can resolve — the image has no build step and no monorepo.
 *
 *   node api/session-container/buildPlugin.mjs
 *
 * The same recipe as the VS Code host's plugin bundle (`clients/vscode/esbuild.mjs`): every source-only package is
 * aliased through `scripts/sourcePackages.mjs` (never a hand-kept list), `@seanhogg/builderforce-webcontainers` and the
 * memory engine resolve from the api's own pinned install, and the output is minified for the page to download.
 */
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runtimePinProblem } from './pinCheck.mjs';
import { syncShared } from './syncShared.mjs';
import { bundleNotices, NOTICES_FILE } from '../../scripts/lib/bundleNotices.mjs';
import { pinnedInstallResolve, sourcePackageAliasMap, sourcePackageRoots } from '../../scripts/sourcePackages.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const apiRoot = path.resolve(here, '..');
const roots = sourcePackageRoots(repoRoot);

/**
 * esbuild is not a direct dependency of the api (it is pinned only through `pnpm.overrides`, and wrangler brings it), so
 * pnpm's strict layout hides it from a bare `import 'esbuild'` here. Resolve it the way the api already has it: through
 * wrangler, the devDependency that ships it — no new dependency, so no lockfile change.
 */
const esbuild = createRequire(createRequire(path.join(apiRoot, 'package.json')).resolve('wrangler/package.json'))('esbuild');

/** NodeNext `./x.js` imports inside a source-only package are `./x.ts` on disk; esbuild does not map them on its own. */
const sourcePackageTsResolve = {
  name: 'shared-package-ts-resolve',
  setup(build) {
    build.onResolve({ filter: /\.js$/ }, (args) => {
      if (!roots.some((root) => args.importer.startsWith(root))) return undefined;
      const tsPath = path.resolve(path.dirname(args.importer), args.path.replace(/\.js$/, '.ts'));
      return fs.existsSync(tsPath) ? { path: tsPath } : undefined;
    });
  },
};

export const PLUGIN_ENTRY = path.join(here, 'plugin', 'agentsPlugin.mjs');
export const PLUGIN_OUT = path.join(here, 'plugins', 'agents.js');

/** The Node-side bundle of agent-workforce's `readJsonResponse` for the unbundled host code (`modelRelay.mjs`). */
export const READ_JSON_ENTRY = path.join(here, 'plugin', 'readJson.entry.mjs');
export const READ_JSON_OUT = path.join(here, 'plugins', 'readJson.mjs');

/** The Node-side host of the session's assigned agents (`sessionAgents.mjs` loads it). */
export const SESSION_AGENTS_ENTRY = path.join(here, 'plugin', 'sessionAgents.entry.mjs');
export const SESSION_AGENTS_OUT = path.join(here, 'plugins', 'sessionAgents.mjs');

/** The notices of what the bundles contain; the Dockerfile refuses an image without them. */
export const NOTICES_OUT = path.join(here, 'plugins', NOTICES_FILE);

const readVersion = (file) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).version; } catch { return undefined; }
};

/** Refuse to bundle against a runtime other than the one the container installs (`pinCheck.mjs`). */
function assertOneRuntime() {
  const installed = readVersion(path.join(apiRoot, 'node_modules', '@seanhogg', 'builderforce-webcontainers', 'package.json'));
  const pinned = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8')).dependencies?.['@seanhogg/builderforce-webcontainers'];
  const problem = runtimePinProblem({ installed, pinned });
  if (problem) throw new Error(problem);
}

export async function buildPlugin() {
  assertOneRuntime();
  syncShared();
  const notices = bundleNotices({ product: "The session container's plugins" });
  const shared = {
    bundle: true,
    format: 'esm',
    alias: sourcePackageAliasMap(repoRoot),
    // The pinned runtime and memory engine come from the api's install, whoever imports them.
    nodePaths: [path.join(apiRoot, 'node_modules')],
    plugins: [sourcePackageTsResolve, pinnedInstallResolve(apiRoot), notices.plugin],
    minify: true,
    treeShaking: true,
    legalComments: 'none',
    logLevel: 'warning',
  };
  await esbuild.build({ ...shared, entryPoints: [PLUGIN_ENTRY], outfile: PLUGIN_OUT, platform: 'browser', target: 'es2022' });
  await esbuild.build({ ...shared, entryPoints: [READ_JSON_ENTRY], outfile: READ_JSON_OUT, platform: 'node', target: 'node24' });
  await esbuild.build({ ...shared, entryPoints: [SESSION_AGENTS_ENTRY], outfile: SESSION_AGENTS_OUT, platform: 'node', target: 'node24' });
  notices.write(NOTICES_OUT);
  return PLUGIN_OUT;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildPlugin().then((out) => console.log(`[session-runner] built ${out}`), (error) => {
    console.error(`[session-runner] plugin build failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
