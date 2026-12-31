/**
 * Reading ONE project's entries out of the root `pnpm-lock.yaml` (lockfile v9), as text — its importer block, the
 * `snapshots:` entries its dependencies reach, and the top-level sections (`patchedDependencies`).
 *
 * The workspace has one lockfile; each project is an `importers` entry keyed by its repo-relative directory
 * (`frontend`, `clients/vscode`, `.` for the root). A question like "which wrangler did the frontend lock" is answered
 * from the frontend's importer block only: the first match anywhere in the file may belong to another project.
 *
 * Read as TEXT, no YAML dependency: these run in CI steps and guards before anything is installed, and the shape matched
 * (an importer key at two spaces, its dependencies at six, `specifier`/`version` at eight) is how pnpm writes v9.
 */
import { posix } from 'node:path';

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** Exact `x.y.z[-pre]`: a registry version, not a `link:` path or a range. THE one rule for "an exact version". */
export const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

let latest = { text: '', lines: [''] };

/** The lines of a lockfile. The latest one's are kept: a digest asks for some eighty importers of the same large text. */
function linesOf(lockText) {
  if (latest.text !== lockText) latest = { text: lockText, lines: lockText.replace(/\r\n/g, '\n').split('\n') };
  return latest.lines;
}

/**
 * The text of `importers.<importer>` (its lines, LF-normalised), or null when the lockfile has no such importer.
 *
 * @param {string} lockText
 * @param {string} [importer] Repo-relative project directory; `.` is the workspace root.
 */
export function importerBlock(lockText, importer = '.') {
  const lines = linesOf(lockText);
  const start = lines.indexOf('importers:');
  if (start === -1) return null;
  const header = new RegExp(`^ {2}(?:'${escape(importer)}'|"${escape(importer)}"|${escape(importer)}):$`);
  let from = -1;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    // The next importer, or the next top-level section, ends the block.
    const next = /^\S/.test(line) || /^ {2}\S/.test(line);
    if (from === -1) {
      if (/^\S/.test(line)) break;
      if (header.test(line)) from = i + 1;
    } else if (next) {
      end = i;
      break;
    }
  }
  return from === -1 ? null : lines.slice(from, end).join('\n').replace(/\n+$/, '');
}

/**
 * The exact version `importer` locked for its direct dependency `name` (any dependency field), peer suffix dropped, or
 * null when it does not depend on it or the entry is not a registry version.
 *
 * @param {string} lockText
 * @param {string} name
 * @param {string} [importer]
 */
export function lockedImporterVersion(lockText, name, importer = '.') {
  const block = importerBlock(lockText, importer);
  if (block === null) return null;
  const entry = new RegExp(`^ {6}'?${escape(name)}'?:\\n {8}specifier: [^\\n]*\\n {8}version: ([^\\s(]+)`, 'm').exec(block);
  const version = entry?.[1];
  return version && EXACT_VERSION.test(version) ? version : null;
}

/**
 * `[importer, block]` for each of `importers` (deduplicated, sorted; block null when the lockfile has no such
 * importer): the part of the ONE lockfile that resolves those projects' dependencies, so a digest over a package and
 * its linked packages changes when THEIR locked dependencies change, not when any other project's do.
 *
 * @param {string} lockText
 * @param {Iterable<string>} importers Repo-relative project directories.
 * @returns {Array<[string, string | null]>}
 */
export function importerBlocks(lockText, importers) {
  return [...new Set(importers)].sort().map((importer) => [importer, importerBlock(lockText, importer)]);
}

const unquote = (text) => {
  const value = text.trim();
  return value.length >= 2 && (value[0] === "'" || value[0] === '"') && value.at(-1) === value[0] ? value.slice(1, -1) : value;
};

/**
 * The text of the top-level section `name` (`patchedDependencies`, `snapshots`, …): its lines up to the next top-level
 * key, LF-normalised, trailing blank lines dropped. Null when the lockfile has no such section.
 *
 * @param {string} lockText
 * @param {string} name
 */
export function lockSection(lockText, name) {
  const lines = linesOf(lockText);
  const start = lines.indexOf(`${name}:`);
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^\S/.test(lines[i])) { end = i; break; }
  }
  return lines.slice(start + 1, end).join('\n').replace(/\n+$/, '');
}

/** `snapshots:` as key → entry text (the key's own `{}` included, so an empty entry still has text). */
function snapshotEntries(lockText) {
  const entries = new Map();
  const section = lockSection(lockText, 'snapshots');
  if (section === null) return entries;
  let key = null;
  let body = [];
  const flush = () => { if (key !== null) entries.set(key, body.join('\n').replace(/\n+$/, '')); };
  for (const line of section.split('\n')) {
    const header = /^ {2}(\S.*?):(?: (\{\}))?$/.exec(line);
    if (header) {
      flush();
      key = unquote(header[1]);
      body = header[2] ? [header[2]] : [];
    } else if (key !== null) {
      body.push(line);
    }
  }
  flush();
  return entries;
}

/**
 * The `snapshots:` key a dependency entry resolves to: `name@version` (peer and patch suffixes kept, as pnpm keys them),
 * or the version itself when it is an alias (`'@typescript/typescript6@6.0.2'`). Null for a workspace `link:`.
 */
function snapshotKey(name, version) {
  if (version.startsWith('link:')) return null;
  const base = version.split('(')[0];
  return /^(?:@[^/]+\/)?[^@]+@/.test(base) ? version : `${name}@${version}`;
}

/** The `snapshots:` keys an importer block's dependencies (every field) resolve to. */
function importerSnapshotKeys(block) {
  const keys = [];
  for (const [, name, version] of block.matchAll(/^ {6}(\S.*?):\n {8}specifier: [^\n]*\n {8}version: ([^\n]+)$/gm)) {
    const key = snapshotKey(unquote(name), unquote(version));
    if (key) keys.push(key);
  }
  return keys;
}

/** The `snapshots:` keys a snapshot entry depends on (`dependencies` and `optionalDependencies`). */
function snapshotDependencyKeys(entry) {
  const keys = [];
  let inDeps = false;
  for (const line of entry.split('\n')) {
    if (/^ {4}\S/.test(line)) inDeps = /^ {4}(?:dependencies|optionalDependencies):$/.test(line);
    else if (inDeps) {
      const dep = /^ {6}(\S.*?): (.+)$/.exec(line);
      const key = dep && snapshotKey(unquote(dep[1]), unquote(dep[2]));
      if (key) keys.push(key);
    }
  }
  return keys;
}

/**
 * Every `snapshots:` entry reachable from `importers`' dependencies, following each entry's dependencies transitively:
 * `[key, entry]` sorted by key (entry null for a key the lockfile does not hold). This is what those projects install,
 * so a transitive version bump changes it while another project's change does not.
 *
 * @param {string} lockText
 * @param {Iterable<string>} importers Repo-relative project directories.
 * @returns {Array<[string, string | null]>}
 */
export function reachableSnapshots(lockText, importers) {
  const roots = [...new Set(importers)].flatMap((importer) => importerSnapshotKeys(importerBlock(lockText, importer) ?? ''));
  return snapshotClosure(lockText, roots);
}

/**
 * {@link reachableSnapshots}, but only from `names`, dependencies of the one `importer`: what those libraries install.
 *
 * @param {string} lockText
 * @param {string} importer
 * @param {string[]} names  Throws for one the importer does not lock as a registry version.
 */
export function dependencySnapshots(lockText, importer, names) {
  const keys = importerSnapshotKeys(importerBlock(lockText, importer) ?? '');
  return snapshotClosure(lockText, names.map((name) => {
    const key = keys.find((candidate) => candidate.startsWith(`${name}@`));
    if (!key) throw new Error(`${importer} does not lock ${name}`);
    return key;
  }));
}

/** The part of an importer block under `fields` (`dependencies`, …), in the block's own indentation. */
function importerFields(block, fields) {
  let inField = false;
  return block.split('\n').filter((line) => {
    const header = /^ {4}(\S+):$/.exec(line);
    if (header) inField = fields.includes(header[1]);
    return inField;
  }).join('\n');
}

/**
 * What an install of the published `importer` brings: {@link reachableSnapshots} without `devDependencies`, and with the
 * production dependencies of the workspace packages it links to (a registry install resolves those to our own releases).
 *
 * @param {string} lockText
 * @param {string} importer Repo-relative project directory. Throws when the lockfile has no such importer.
 * @param {(key: string) => boolean} [follow] False for an entry whose own dependencies are left out (it is still listed).
 */
export function productionSnapshots(lockText, importer, follow) {
  const roots = [];
  const importers = new Set([importer]);
  // A Set iterates what is added to it on the way, so linked packages are followed transitively and each once.
  for (const current of importers) {
    const block = importerBlock(lockText, current);
    if (block === null) throw new Error(`pnpm-lock.yaml has no importer ${current}`);
    const production = importerFields(block, ['dependencies', 'optionalDependencies']);
    roots.push(...importerSnapshotKeys(production));
    for (const [, target] of production.matchAll(/^ {8}version: link:(\S+)$/gm)) importers.add(posix.join(current, target));
  }
  return snapshotClosure(lockText, roots, follow);
}

/** The entries `roots` reach through those `follow` allows, as `[key, entry]` sorted by key. */
function snapshotClosure(lockText, roots, follow = () => true) {
  const entries = snapshotEntries(lockText);
  const seen = new Set();
  const queue = [...roots];
  while (queue.length) {
    const key = queue.pop();
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = entries.get(key);
    if (entry !== undefined && follow(key)) queue.push(...snapshotDependencyKeys(entry));
  }
  return [...seen].sort().map((key) => [key, entries.get(key) ?? null]);
}
