/**
 * Which libraries `a2ui.bundle.js` contains, so its notice is not held to a hand-written list. rolldown leaves no module
 * names in the bundle and writes no metafile, so the list comes from what decides its contents: the renderer's declared
 * dependencies, what bootstrap.js imports, and the lockfile that resolves both. The bundle is not tree-shaken.
 */
import { noticedVersions } from './bundledPackages.mjs';
import { dependencySnapshots } from './pnpmLockfile.mjs';

/** Installed with those libraries, but not bundled → why, and a word the bundle would contain if that changed. */
export const NOT_BUNDLED = {
  'argparse': { reason: "only markdown-it's command line uses it", marker: 'ArgumentParser' },
  '@lit-labs/ssr-dom-shim': { reason: "only Lit's builds for Node import it", marker: 'ElementShim' },
  '@types/trusted-types': { reason: 'types only', marker: null },
};

/** The packages a module imports by name: `lit/directives/repeat.js` → `lit`. */
function importedPackages(source) {
  const specifiers = [...source.matchAll(/^import\s(?:[^'"]*\sfrom\s+)?['"]([^'"]+)['"]/gm)].map(([, specifier]) => specifier);
  return specifiers.filter((specifier) => !/^[./]/.test(specifier)).map((specifier) => /^(?:@[^/]+\/)?[^/]+/.exec(specifier)[0]);
}

/**
 * @param {object} options
 * @param {string} options.lockText
 * @param {{ name: string, version: string, dependencies: Record<string, string> }} options.renderer  Its package.json.
 * @param {string} options.bootstrap  The text of the bundle's entry.
 * @returns {Map<string, string[]>} name → the versions installed, the renderer itself included.
 */
export function a2uiLibraries({ lockText, renderer, bootstrap }) {
  // `@builderforce/…` is an alias of a file in the renderer.
  const imported = importedPackages(bootstrap).filter((name) => name !== renderer.name && !name.startsWith('@builderforce/'));
  const roots = [...new Set([...Object.keys(renderer.dependencies), ...imported])];
  const libraries = new Map([[renderer.name, [renderer.version]]]);
  for (const [key] of dependencySnapshots(lockText, 'agent-runtime', roots)) {
    const [, name, version] = /^((?:@[^/]+\/)?[^@]+)@([^(]+)/.exec(key);
    libraries.set(name, [...(libraries.get(name) ?? []), version]);
  }
  return libraries;
}

/**
 * What the notices lack, or name in a version the lockfile no longer has.
 *
 * @param {Map<string, string[]>} libraries
 * @param {string} notices
 * @param {string} bundle
 */
export function a2uiNoticeProblems(libraries, notices, bundle) {
  const noticed = noticedVersions(notices);
  const problems = [];
  for (const [name, versions] of libraries) {
    const absent = Object.hasOwn(NOT_BUNDLED, name) ? NOT_BUNDLED[name] : null;
    if (absent) {
      if (absent.marker && bundle.includes(absent.marker)) problems.push(`${name} is in the bundle now (${absent.marker})`);
    } else if (!noticed.has(name)) {
      problems.push(`${name} ${versions.join(', ')} has no notice`);
    } else if (!versions.includes(noticed.get(name))) {
      problems.push(`${name} is ${versions.join(', ')}, the notice says ${noticed.get(name)}`);
    }
  }
  return problems;
}
