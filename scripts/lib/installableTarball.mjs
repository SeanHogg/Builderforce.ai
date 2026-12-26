/**
 * The rules behind `check-installable-tarball.mjs`: can a user install the packed tarball from the registry, and is nothing
 * undeclared imported by what it holds? Pure: the registry is asked through `lookup`.
 */
import { isNotAPackage, packageNameOf } from './distImports.mjs';

/** The fields a user's install resolves. `devDependencies` never leave the repository. */
const INSTALLED = ['dependencies', 'optionalDependencies', 'peerDependencies'];

/** Imports nothing declares, on purpose: `name` → why the published CLI does without it. */
export const UNINSTALLED_IMPORTS = {
  'react-devtools-core': "ink's own debugger, imported only when DEV=true is set, and ink reports that it is not installed",
  tsx: 'running TypeScript snippets asks the user to install it when it is absent',
};

/**
 * Every dependency a user's install resolves. `query`: what to ask the registry, or null when the specifier names no
 * registry package (`workspace:*`, `file:…`, a git URL).
 *
 * @param {Record<string, unknown>} manifest
 * @returns {Array<{ field: string, name: string, specifier: string, query: string | null }>}
 */
export function installedDependencies(manifest) {
  return INSTALLED.flatMap((field) => Object.entries(manifest[field] ?? {}).map(([name, value]) => {
    const specifier = String(value);
    if (specifier.startsWith('npm:')) return { field, name, specifier, query: specifier.slice('npm:'.length) };
    return { field, name, specifier, query: /[:/]/.test(specifier) ? null : `${name}@${specifier}` };
  }));
}

/**
 * What `npm view <query> version --json` said: whether a version satisfies the query, or `null` when the registry gave no
 * answer (a network failure is no proof that a package is missing).
 *
 * @param {{ status: number | null, stdout: string }} result
 * @returns {boolean | null}
 */
export function resolvedByRegistry({ status, stdout }) {
  const text = stdout.trim();
  if (status === 0) return text !== '' && text !== '[]';
  let code;
  try {
    code = JSON.parse(text).error?.code;
  } catch {
    return null; // No JSON: npm died before it had an answer. The caller asks again, then reports it.
  }
  return code === 'E404' || code === 'ETARGET' ? false : null;
}

/**
 * The dependencies a user's install would fail on, one line each.
 *
 * @param {Record<string, unknown>} manifest
 * @param {(query: string) => Promise<boolean | null>} lookup
 * @returns {Promise<string[]>}
 */
export async function unresolvedDependencies(manifest, lookup) {
  const checked = await Promise.all(installedDependencies(manifest).map(async ({ field, name, specifier, query }) => {
    const label = `${field}["${name}"] = "${specifier}"`;
    if (query === null) return `${label} is not a registry version. Bundle the package and move it to devDependencies.`;
    const found = await lookup(query);
    if (found === null) return `${label} could not be checked: the registry did not answer.`;
    return found ? null : `${label}: npm has no such version. Publish it first, or bundle the package and move it to devDependencies.`;
  }));
  return checked.filter((line) => line !== null);
}

/** What a manifest declares: `always` there after an install, or `optional`, which npm may leave out and still succeed. */
function declaredPackages({ dependencies = {}, optionalDependencies = {}, peerDependencies = {}, peerDependenciesMeta = {} }) {
  const optional = new Set([...Object.keys(optionalDependencies), ...Object.keys(peerDependencies).filter((name) => peerDependenciesMeta[name]?.optional)]);
  // npm takes a name listed in both as optional.
  return { optional, always: new Set([...Object.keys(dependencies), ...Object.keys(peerDependencies)].filter((name) => !optional.has(name))) };
}

/**
 * The packages the packed files import and nothing declares: one that was moved to devDependencies but not bundled. And
 * those declared only as optional but imported statically: without them the file does not load. `import(variable)` and
 * `require(variable)` can't be checked.
 *
 * An extension may import what its own manifest declares, and this package itself. Its dependencies come with an install
 * of the extension, not of this package.
 *
 * @param {Record<string, unknown>} manifest
 * @param {Iterable<{ file: string, imports: Array<{ specifier: string, dynamic: boolean }>, extension?: object | null }>} built
 *   From `builtImports.mjs`.
 * @returns {string[]}  One line for each package and problem, with the first file that has it.
 */
export function uninstalledImports(manifest, built) {
  const own = declaredPackages(manifest);
  const extensions = new Map([[null, { always: new Set(), optional: new Set() }]]);
  const found = new Map();
  for (const { file, imports, extension = null } of built) {
    if (!extensions.has(extension)) extensions.set(extension, declaredPackages(extension));
    const { always, optional } = extensions.get(extension);
    for (const { specifier, dynamic } of imports) {
      const name = packageNameOf(specifier);
      if (isNotAPackage(specifier) || name === manifest.name || Object.hasOwn(UNINSTALLED_IMPORTS, name) || own.always.has(name) || always.has(name)) continue;
      const declared = own.optional.has(name) || optional.has(name);
      if (declared && dynamic) continue;
      const problem = declared ? `${name} statically, which is optional: import it with import() and handle its absence` : `${name}, which is neither bundled nor a dependency`;
      if (!found.has(problem)) found.set(problem, file);
    }
  }
  return [...found].sort().map(([problem, file]) => `${file} imports ${problem}`);
}
