/**
 * The built workspace packages the frontend links, resolved to their SOURCE instead of `dist` (WC-G025).
 *
 * `@seanhogg/builderforce-brain-embedded`, `-brain-ui`, `-sdk` and `-studio` publish a tsup-built `dist`,
 * which is git-ignored. The in-browser runtime (`builderforce-webcontainers`) launches the app from
 * `.builderforce/builderforce.json`, installs with `--ignore-scripts` (so no `prepare` build runs) and never
 * reads a git-ignored file, so in that runtime there is no `dist` to resolve and the `web` service could not
 * start. The manifest's `web` service sets `BF_LINKED_SOURCE=1`; with it, every export subpath of these
 * packages resolves to the source file its tsup `entry` compiles, and Next compiles that source itself.
 * Without it (local dev, Docker, CI, production) nothing here applies and `dist` resolves exactly as before.
 *
 * What the source path does in place of each tsup build step:
 *   - entries: the table below mirrors every `entry` of the four `tsup.config.ts` files, one row per
 *     `exports` subpath (held to the manifests by `src/lib/linkedSourceAliases.test.ts`).
 *   - studio `styles.css`: tsup's `onSuccess` copies `src/react/styles.css` verbatim, so the alias names
 *     that file. brain-ui's `styles.css` is not built at all (its export already points at the package root).
 *   - `noExternal` / devDependency bundling and esbuild's `alias` (the source-only registry:
 *     `@builderforce/*`, `@webdit/*`, `-local-inference`): each is a `workspace:`/`link:` dependency of the
 *     package, so the workspace install links it under the package's own `node_modules`, and the compiled
 *     `src` reaches it THERE (webpack's `symlinks:false` keeps that path). The frontend's tsconfig `paths` do
 *     NOT cover them: they omit subpaths such as `@builderforce/agent-run/recall` and all of `@webdit/runtime`,
 *     and Next applies `paths` to no issuer under `node_modules` anyway. Next's SWC rule also skips every file
 *     under `node_modules` that `transpilePackages` does not name, so `transpilePackages` carries the whole
 *     transitive closure of those workspace links (`linkedWorkspaceClosure`, walking the links the install created).
 *   - `-webcontainers/ml`: a published package (built `dist`), installed like any dependency.
 *   - no `define`, `banner`, injected env or asset loader exists in any of the four builds.
 *
 * Data, not branches: a new export subpath is one row here.
 *
 * `linkedPackageUnmanagedPaths` is the one part that applies without BF_LINKED_SOURCE (webpack snapshot freshness).
 */

const fs = require('fs');
const path = require('path');

/** The ONE signal (set by the manifest's `web` service). */
const LINKED_SOURCE_ENV = 'BF_LINKED_SOURCE';

/** Package name → its directory under `packages/` and, per `exports` subpath, the source file it is built from. */
const LINKED_SOURCE_PACKAGES = {
  '@seanhogg/builderforce-brain-embedded': {
    dir: 'brain-embedded',
    entries: {
      '.': 'src/index.ts',
      './chatError': 'src/chatError.ts',
      './bfi': 'src/pageEngines/bfiLoader.ts',
      './pendingWords': 'src/pendingWords.ts',
      './runFindings': 'src/runFindings/index.ts',
      './composerCommands': 'src/composerCommands/index.ts',
    },
  },
  '@seanhogg/builderforce-brain-ui': {
    dir: 'brain-ui',
    entries: {
      '.': 'src/index.ts',
      './diagrams': 'src/diagrams/index.ts',
      './styles.css': 'styles.css',
    },
  },
  '@seanhogg/builderforce-sdk': {
    dir: 'sdk',
    entries: { '.': 'src/index.ts' },
  },
  '@seanhogg/builderforce-studio': {
    dir: 'studio',
    entries: {
      '.': 'src/index.ts',
      './capabilities': 'src/engine/device-router.ts',
      './voice': 'src/voice/index.ts',
      './react': 'src/react/index.ts',
      './styles.css': 'src/react/styles.css',
    },
  },
};

/** The bare specifier of export `subpath` (`.` or `./x`) of package `name`. */
function exportSpecifier(name, subpath) {
  return subpath === '.' ? name : `${name}${subpath.slice(1)}`;
}

/**
 * The manifest sections whose `workspace:`/`link:` entries the install links — the in-browser launcher's
 * `DEPENDENCY_FIELDS` (builderforce-webcontainers `packages/browser/src/shared/localLinks.ts`).
 */
const LINK_SECTIONS = ['dependencies', 'devDependencies', 'optionalDependencies'];

/**
 * The names of the packages at `startDirs` and of every package they reach through a `workspace:`/`link:`
 * entry, transitively, following the links the INSTALL created (`<dir>/node_modules/<name>`): the same path
 * webpack follows under `symlinks:false`, and the path `transpilePackages`' `node_modules/<name>/` match keys on.
 * A link the install did not create is skipped (webpack could not resolve it either). Directories are
 * deduplicated by their real path. Sorted.
 *
 * @param {string[]} startDirs Absolute package directories.
 * @returns {string[]}
 */
function linkedWorkspaceClosure(startDirs) {
  const names = new Set();
  const seen = new Set();
  const queue = [...startDirs];
  while (queue.length > 0) {
    const dir = queue.shift();
    const manifestFile = path.join(dir, 'package.json');
    if (!fs.existsSync(manifestFile)) continue;
    const real = fs.realpathSync(dir);
    if (seen.has(real)) continue;
    seen.add(real);
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    if (typeof manifest.name === 'string') names.add(manifest.name);
    for (const section of LINK_SECTIONS) {
      for (const [name, spec] of Object.entries(manifest[section] ?? {})) {
        if (typeof spec === 'string' && /^(workspace|link):/.test(spec)) queue.push(path.join(dir, 'node_modules', ...name.split('/')));
      }
    }
  }
  return [...names].sort();
}

/** The four packages' directories, from the frontend's. */
const linkedSourceDirs = (frontendDir) =>
  Object.values(LINKED_SOURCE_PACKAGES).map(({ dir }) => path.join(frontendDir, '..', 'packages', dir));

/**
 * The aliases for `next.config.js`: `turbopack` (project-relative values, as `turbopack.resolveAlias` requires),
 * `webpack` (exact-match `$` keys, absolute values) and the `transpilePackages` to add (the four packages and
 * their transitive workspace links, `linkedWorkspaceClosure`). All empty unless `env[BF_LINKED_SOURCE]` is `"1"`.
 *
 * @param {string} frontendDir Absolute path of the frontend (the directory holding `next.config.js`).
 * @param {Record<string, string | undefined>} [env]
 */
function linkedSourceAliases(frontendDir, env = process.env) {
  const turbopack = {};
  const webpack = {};
  if (env[LINKED_SOURCE_ENV] !== '1') return { turbopack, webpack, transpilePackages: [] };
  for (const [name, { dir, entries }] of Object.entries(LINKED_SOURCE_PACKAGES)) {
    for (const [subpath, file] of Object.entries(entries)) {
      const relative = `../packages/${dir}/${file}`;
      turbopack[exportSpecifier(name, subpath)] = relative;
      webpack[`${exportSpecifier(name, subpath)}$`] = path.join(frontendDir, ...relative.split('/'));
    }
  }
  return { turbopack, webpack, transpilePackages: linkedWorkspaceClosure(linkedSourceDirs(frontendDir)) };
}

/**
 * The webpack `snapshot.unmanagedPaths` for `next.config.js`: one RegExp matching any absolute path under
 * `node_modules/<name>/` of every workspace-linked package the frontend reaches (`linkedWorkspaceClosure`),
 * except the frontend itself. Next marks every `node_modules` path "managed" (cached by package.json
 * name+version only), so a linked package whose dist was rebuilt without a version bump was served stale
 * from the persistent cache. Unlike `linkedSourceAliases`, this applies ALWAYS (not only under BF_LINKED_SOURCE).
 * Either path separator matches, also between a scope and its name; `<name>-extra` does not match `<name>`.
 *
 * @param {string} frontendDir Absolute path of the frontend (the directory holding `package.json`).
 * @returns {RegExp[]} One RegExp, or `[]` when nothing is linked.
 */
function linkedPackageUnmanagedPaths(frontendDir) {
  const own = JSON.parse(fs.readFileSync(path.join(frontendDir, 'package.json'), 'utf8')).name;
  const names = linkedWorkspaceClosure([frontendDir]).filter((name) => name !== own);
  if (names.length === 0) return [];
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&');
  const alternatives = names.map((name) => name.split('/').map(escape).join('[\\\\/]'));
  return [new RegExp(`node_modules[\\\\/](?:${alternatives.join('|')})[\\\\/]`)];
}

module.exports = {
  LINKED_SOURCE_ENV, LINKED_SOURCE_PACKAGES, exportSpecifier, linkedPackageUnmanagedPaths, linkedSourceAliases, linkedSourceDirs,
  linkedWorkspaceClosure,
};
