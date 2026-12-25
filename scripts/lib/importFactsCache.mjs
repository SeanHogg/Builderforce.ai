/**
 * The on-disk half of the import scanner (`moduleImports.mjs`): what each source file was last seen to import, so a run
 * parses only the files that changed since the previous one.
 *
 * It holds FACTS about a file's text, never a finding, so a guard decides every rule afresh on every run. A record is
 * used only while the file is the one it was read from (see `stamp`), and the whole cache only while the scanner's own
 * source and the parser version are the ones that wrote it.
 *
 * Several runs share it at once: a save writes a temporary file and renames it over the old one, so a reader sees one
 * whole cache or the other, and the last writer wins. The first line carries the SHA-256 of the rest. A cache that is
 * missing, damaged or from another scanner is EMPTY, and `notes` says so: every file is then read, as with no cache.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Every note starts with this, so a reader (or a comparison of two runs) can tell it from a finding. */
export const NOTE_PREFIX = 'import cache:';

/**
 * A file that changed this close to its stamp could change again without its times moving on a coarse clock, so what was
 * read then is not recorded. The coarsest clock in use is FAT's, whose modification times move in steps of two seconds.
 */
const SETTLED_MS = 3000;

/** A temporary file this old was left by a run that was killed; a younger one may belong to a run that is saving now. */
const ABANDONED_MS = 60 * 60 * 1000;

/** The modules that decide what a record says. */
const SCANNER_SOURCES = ['importFactsCache.mjs', 'sourceFacts.mjs', 'oxcParse.mjs'];

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

const reasonOf = (error) => (error instanceof Error ? error.message : String(error));

/** Where a repo's cache lives: in its git-ignored `node_modules`. */
export function importCacheFile(repoRoot) {
  return join(repoRoot, 'node_modules', '.cache', 'import-facts', 'imports.json');
}

/** The version of the `oxc-parser` this process loaded (`loadParser` picks the host), or null when it cannot be told. */
function loadedParserVersion() {
  const marker = `${sep}node_modules${sep}oxc-parser${sep}`;
  const loaded = Object.keys(createRequire(import.meta.url).cache).find((file) => file.includes(marker));
  if (!loaded) return null;
  const manifest = join(loaded.slice(0, loaded.lastIndexOf(marker) + marker.length), 'package.json');
  return existsSync(manifest) ? (JSON.parse(readFileSync(manifest, 'utf8')).version ?? null) : null;
}

/** What wrote a cache: a hash of the scanner's own source, and the parser's version. */
function scannerIdentity(parserVersion) {
  const here = dirname(fileURLToPath(import.meta.url));
  return sha256([parserVersion, ...SCANNER_SOURCES.map((name) => readFileSync(join(here, name), 'utf8'))].join('\0'));
}

/**
 * @typedef {object} FileFacts What one file's text says. A field is absent until something asked for it.
 * @property {string[]} [parents] The `../` specifiers a quick, over-inclusive read finds.
 * @property {[specifier: string, line: number][]} [reaches] Every module specifier the PARSER sees, in source order.
 * @property {Record<string, boolean>} contains Needle list (comma-joined) → does the text contain one of them.
 */

/**
 * @typedef {object} FileStamp Which text a file held at one moment.
 * @property {string} id       Size, modification time, change time and file number. The last two catch a replacement that
 *   keeps the first two (`cp -p`, `rsync -a`, an extracted archive): neither can be set by the program that wrote it.
 * @property {boolean} settled Had both times been still for `SETTLED_MS` when the stamp was taken?
 */

/**
 * Open a repo's cache. Load the parser first: its version is part of what identifies the cache, and without it there is
 * no telling whose records these are, so nothing is read or written.
 *
 * @param {string} repoRoot Absolute.
 * @param {{ now?: () => number, parserVersion?: string | null }} [options] Injectable for tests.
 * @returns {{
 *   notes: string[],
 *   stamp: (file: string) => FileStamp,
 *   get: (file: string, stamp: FileStamp) => FileFacts | undefined,
 *   set: (file: string, stamp: FileStamp, facts: FileFacts) => void,
 *   save: () => void,
 * }} Take the `stamp` BEFORE reading the text it is for. `get` counts as use: `save` keeps the records this run used or
 *   set, and writes only when one was set.
 */
export function openImportFactsCache(repoRoot, { now = Date.now, parserVersion = loadedParserVersion() } = {}) {
  const cacheFile = importCacheFile(repoRoot);
  const usable = parserVersion !== null;
  const identity = usable ? scannerIdentity(parserVersion) : null;
  /** @type {string[]} */
  const notes = [];
  const note = (text) => notes.push(`${NOTE_PREFIX} ${text}`);

  /** @returns {Record<string, { id: string, facts: FileFacts }>} */
  const readRecords = () => {
    if (!usable) {
      note('not used, because the version of the parser could not be found; every file was read.');
      return {};
    }
    if (!existsSync(cacheFile)) {
      note(`none at ${cacheFile}, so every file was read.`);
      return {};
    }
    try {
      const text = readFileSync(cacheFile, 'utf8');
      const split = text.indexOf('\n');
      const header = JSON.parse(text.slice(0, split));
      if (header.identity !== identity) {
        note('written by another version of the scanner, so it was ignored and every file was read.');
        return {};
      }
      const body = text.slice(split + 1);
      if (header.sha256 !== sha256(body)) throw new Error('its contents do not match its checksum');
      return JSON.parse(body);
    } catch (error) {
      note(`unreadable, so it was ignored and every file was read (${reasonOf(error)}).`);
      return {};
    }
  };

  const previous = new Map(Object.entries(readRecords()));
  /** @type {Map<string, { id: string, facts: FileFacts }>} */
  const current = new Map();
  let changed = false;
  const keyOf = (file) => (file.startsWith(repoRoot + sep) ? file.slice(repoRoot.length + 1) : file);

  /** Tidying never decides the check: what cannot be removed is reported and left. */
  const remove = (file) => {
    try {
      rmSync(file, { force: true });
    } catch (error) {
      note(`could not remove ${file} (${reasonOf(error)}).`);
    }
  };
  const removeAbandoned = () => {
    const dir = dirname(cacheFile);
    const abandonedBefore = now() - ABANDONED_MS;
    for (const name of readdirSync(dir)) {
      if (!name.startsWith(`${basename(cacheFile)}.`) || !name.endsWith('.tmp')) continue;
      const found = statSync(join(dir, name), { throwIfNoEntry: false }); // another run may have just renamed it
      if (found && found.mtimeMs < abandonedBefore) remove(join(dir, name));
    }
  };

  return {
    notes,
    stamp(file) {
      const stampedAt = now();
      // Nanoseconds, because a number of milliseconds rounds them.
      const { size, mtimeNs, ctimeNs, ino } = statSync(file, { bigint: true });
      const settledBefore = BigInt(stampedAt - SETTLED_MS) * 1_000_000n;
      return { id: `${size}:${mtimeNs}:${ctimeNs}:${ino}`, settled: mtimeNs < settledBefore && ctimeNs < settledBefore };
    },
    get(file, { id }) {
      const key = keyOf(file);
      const record = previous.get(key);
      if (record?.id !== id) return undefined;
      current.set(key, record);
      return record.facts;
    },
    set(file, { id, settled }, facts) {
      if (!settled) return;
      current.set(keyOf(file), { id, facts });
      changed = true;
    },
    save() {
      if (!usable || !changed) return;
      if (!existsSync(join(repoRoot, 'node_modules'))) {
        // Creating one to hold the cache would look like an install.
        note(`not saved, because ${repoRoot} has no node_modules to keep it in; the next run will read every file again.`);
        return;
      }
      const body = JSON.stringify(Object.fromEntries(current));
      const temporary = `${cacheFile}.${process.pid}.${randomUUID()}.tmp`;
      try {
        mkdirSync(dirname(cacheFile), { recursive: true });
        writeFileSync(temporary, `${JSON.stringify({ identity, sha256: sha256(body) })}\n${body}`);
        renameSync(temporary, cacheFile);
        removeAbandoned();
      } catch (error) {
        note(`not saved or not tidied, so the next run may read the changed files again (${reasonOf(error)}).`);
        remove(temporary);
      }
    },
  };
}
