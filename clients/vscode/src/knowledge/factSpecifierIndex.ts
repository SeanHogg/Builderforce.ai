/**
 * The fact index's resolution reverse-lookup (AE-G077 Phase 4): which files a LISTING change can re-resolve.
 *
 * Resolution is a function of (importing directory, specifier, listing, aliases) (agent-tools `importResolver`). A listing
 * change therefore moves only:
 *   - importers of a removed or added path's MODULE (a resolved import whose target shares the changed path's {@link stemOf}:
 *     a removal, or an added file that shadows the target by extension or `index` order);
 *   - importers of an UNRESOLVED specifier that the new listing now resolves (checked once per (directory, kind, specifier)
 *     group with the resolver itself, so aliases, extensions, `index` files and Python packages all answer as they do in a full
 *     resolve, never by a second matching rule).
 *
 * Pure: it holds only paths and specifier groups, never facts. Fed from the RESOLVED facts of a file (`add` / `remove`), so a
 * restored store and a fresh extract index the same way.
 */

import type { ImportResolver } from "@builderforce/agent-tools/knowledge";
import type { FileFacts } from "@seanhogg/builderforce-memory/knowledge";

const SEP = "\u0000";
const EXT = /\.[^./]+$/;
const PACKAGE_INDEX = /\/(index|__init__)$/;

/** A module's identity across its spellings: `a/b.ts`, `a/b.tsx`, `a/b/index.ts` and `a/b/__init__.py` are all `a/b`. */
export function stemOf(path: string): string {
  return path.replace(EXT, "").replace(PACKAGE_INDEX, "");
}

/** The resolver's own memo key (one answer per importing directory, language family and specifier). */
export function specifierGroupKey(importer: string, specifier: string): string {
  return `${importer.slice(0, importer.lastIndexOf("/") + 1)}${SEP}${importer.endsWith(".py") ? "py" : "js"}${SEP}${specifier}`;
}

const specifierOfGroup = (key: string): string => key.slice(key.indexOf(SEP, key.indexOf(SEP) + 1) + 1);

const lastSegment = (s: string): string => s.slice(s.lastIndexOf("/") + 1);

/** The names an added path answers to: its file name, and its module's last segment (`a/b/index.ts` is also `b`). */
function addedNamesOf(added: readonly string[]): Set<string> {
  const names = new Set<string>();
  for (const p of added) { names.add(lastSegment(p).replace(EXT, "")); names.add(lastSegment(stemOf(p))); }
  return names;
}

/** Whether `specifier` could resolve to one of the added paths: its last segment (a dotted Python name's last part too) is one of their names. */
function couldMatch(specifier: string, addedNames: ReadonlySet<string>): boolean {
  const segment = lastSegment(specifier);
  // `.`, `..`, `./`: a directory (its `index` / package) — any added path might be it.
  if (segment === "" || segment === "." || segment === "..") return true;
  return addedNames.has(segment) || addedNames.has(segment.replace(EXT, "")) || addedNames.has(segment.slice(segment.lastIndexOf(".") + 1));
}

function addTo(map: Map<string, Set<string>>, key: string, path: string): void {
  let set = map.get(key);
  if (!set) map.set(key, (set = new Set()));
  set.add(path);
}

function deleteFrom(map: Map<string, Set<string>>, key: string, path: string): void {
  const set = map.get(key);
  if (!set) return;
  set.delete(path);
  if (set.size === 0) map.delete(key);
}

export class SpecifierIndex {
  /** Unresolved import groups → their importers. */
  private readonly unresolved = new Map<string, Set<string>>();
  /** Stem of a resolved import's target → its importers. */
  private readonly byTargetStem = new Map<string, Set<string>>();

  /** Indexes the imports of `path`'s RESOLVED facts. */
  add(path: string, facts: FileFacts): void {
    this.eachImport(path, facts, addTo);
  }

  /** Drops what {@link add} indexed for these same RESOLVED facts. */
  remove(path: string, facts: FileFacts): void {
    this.eachImport(path, facts, deleteFrom);
  }

  /** Where each import of `path` is indexed: an unresolved one by its specifier group, a resolved one by its target's stem. */
  private eachImport(path: string, facts: FileFacts, change: typeof addTo): void {
    for (const i of facts.imports) {
      if (i.resolved === undefined) change(this.unresolved, specifierGroupKey(path, i.specifier), path);
      else change(this.byTargetStem, stemOf(i.resolved), path);
    }
  }

  /**
   * The importers a listing change can re-resolve. `resolve` is the resolver of the NEW listing. A file in the result is only
   * a candidate: the index re-applies it only when its resolution actually moved.
   */
  affected(added: readonly string[], removed: readonly string[], resolve: ImportResolver): Set<string> {
    const out = new Set<string>();
    for (const p of [...removed, ...added]) for (const importer of this.byTargetStem.get(stemOf(p)) ?? []) out.add(importer);
    if (added.length > 0) {
      const addedNames = addedNamesOf(added);
      for (const [key, importers] of this.unresolved) {
        const specifier = specifierOfGroup(key);
        // A group can only become resolvable through an added path that bears its last name (a bare package no alias maps to an
        // added file, such as `react`, is skipped here instead of asking the resolver once per group on every listing change).
        if (!couldMatch(specifier, addedNames)) continue;
        const sample = importers.values().next().value as string | undefined;
        if (sample !== undefined && resolve(sample, specifier) !== undefined) for (const importer of importers) out.add(importer);
      }
    }
    return out;
  }

  /** Distinct unresolved groups and resolved target stems held (diagnostics, tests). */
  get sizes(): { unresolved: number; stems: number } {
    return { unresolved: this.unresolved.size, stems: this.byTargetStem.size };
  }
}
