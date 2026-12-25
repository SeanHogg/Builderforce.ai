/**
 * What one source file's TEXT says — its `../` specifiers, whether it contains a given substring, what the parser sees
 * it import — read at most once per question. Which files to ask about, and what the answers mean, is
 * `moduleImports.mjs`'s; keeping them for the next run is `importFactsCache.mjs`'s, which counts this module's source as
 * part of what wrote a record: a change here empties every cache.
 */
import { readFile } from 'node:fs/promises';
import { moduleReaches } from './oxcParse.mjs';

/** A quick, over-inclusive read of the `../` specifiers in a file — confirmed by the parser before use. */
const PARENT_SPECIFIER = /['"`](\.\.\/[^'"`\n]+)['"`]/g;

/**
 * A copy that shares nothing with `text`. V8 makes a regex match a view into the string it was found in, so one kept
 * specifier keeps its file's whole text in memory: over a cold run that was half of the peak (569 MB against 305 MB).
 */
const detached = (text) => Buffer.from(text, 'utf8').toString('utf8');

const parentsIn = (text) => (text.includes('../') ? [...text.matchAll(PARENT_SPECIFIER)].map((match) => detached(match[1])) : []);

/**
 * What each file's text says, asked for once per run however many projects compile the file.
 *
 * Parsing is the main cost of the guard and reading the next (~28,000 source files, where a synchronous pass takes
 * three times as long as a concurrent one on Windows). So a file is parsed only when its text contains one of the
 * `needles` asked for, or none were given, and never twice. A file the filter turned away is READ again if a later
 * question needs it parsed (which files does it reach?): keeping the texts until then saved few reads and cost 200 MB.
 *
 * @param {{
 *   ts: (file: string, text: string) => import('./oxcParse.mjs').ParsedModule,
 *   cache?: ReturnType<typeof import('./importFactsCache.mjs').openImportFactsCache>,
 * }} options `cache`: facts kept from the previous run, for files that have not changed.
 * @returns {(file: string, needles?: string[]) => Promise<import('./importFactsCache.mjs').FileFacts | null>} `reaches`
 *   is set on the answer whenever the filter accepted the file. Null when the file was deleted after it was listed: it
 *   is no longer in the tree, so it says nothing, and a warning names it. A file that is there and cannot be read throws.
 */
export function createSourceFacts({ ts, cache }) {
  /** @typedef {{ stamp?: import('./importFactsCache.mjs').FileStamp, facts: import('./importFactsCache.mjs').FileFacts | null, queue: Promise<void> }} Entry */
  /** @type {Map<string, Entry>} */
  const known = new Map();
  const answered = (facts, key) => (key === null ? facts.reaches : facts.contains[key] === false || (facts.contains[key] && facts.reaches));

  /** Returns only when the file is gone. */
  const requireGone = (file, error) => {
    if (error.code !== 'ENOENT') throw Object.assign(new Error(`could not read ${file}: ${error.message}`, { cause: error }), { code: error.code });
    console.warn(`skipped ${file}: it was deleted while the scan was running`);
  };

  /** @returns {Entry} */
  const open = (file) => {
    const queue = Promise.resolve();
    try {
      // Stamped BEFORE it is read, so an edit in between leaves a stamp that no longer matches.
      const stamp = cache?.stamp(file);
      return { stamp, facts: cache?.get(file, stamp) ?? { contains: {} }, queue };
    } catch (error) {
      requireGone(file, error);
      return { facts: null, queue };
    }
  };

  const read = async (file, entry, needles, key) => {
    const { stamp, facts } = entry;
    if (!facts || answered(facts, key)) return; // the question queued before this one settled it
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch (error) {
      requireGone(file, error);
      entry.facts = null;
      return;
    }
    facts.parents ??= parentsIn(text);
    if (key !== null) facts.contains[key] = needles.some((needle) => text.includes(needle));
    if (!facts.reaches && (key === null || facts.contains[key])) {
      const parsed = ts(file, text);
      facts.reaches = moduleReaches(parsed).map(({ specifier, offset }) => [specifier, parsed.lineOf(offset)]);
    }
    cache?.set(file, stamp, facts);
  };

  return async (file, needles) => {
    const key = needles ? needles.join(',') : null;
    let entry = known.get(file);
    if (!entry) {
      entry = open(file);
      known.set(file, entry);
    }
    if (entry.facts && !answered(entry.facts, key)) {
      const asked = entry;
      asked.queue = asked.queue.then(() => read(file, asked, needles, key));
      await asked.queue;
    }
    return entry.facts;
  };
}
