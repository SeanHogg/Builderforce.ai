/**
 * Reading ONE project's entries out of the root `pnpm-lock.yaml` (lockfile v9), as text.
 *
 * The workspace has one lockfile; each project is an `importers` entry keyed by its repo-relative directory
 * (`frontend`, `clients/vscode`, `.` for the root). A question like "which wrangler did the frontend lock" is answered
 * from the frontend's importer block only: the first match anywhere in the file may belong to another project.
 *
 * Read as TEXT, no YAML dependency: these run in CI steps and guards before anything is installed, and the shape matched
 * (an importer key at two spaces, its dependencies at six, `specifier`/`version` at eight) is how pnpm writes v9.
 */

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** Exact `x.y.z[-pre]`: a registry version, not a `link:` path or a range. */
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/**
 * The text of `importers.<importer>` (its lines, LF-normalised), or null when the lockfile has no such importer.
 *
 * @param {string} lockText
 * @param {string} [importer] Repo-relative project directory; `.` is the workspace root.
 */
export function importerBlock(lockText, importer = '.') {
  const lines = lockText.replace(/\r\n/g, '\n').split('\n');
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
