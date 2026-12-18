/**
 * The repo graph: every read file's definitions plus the {@link FileGraph} over them.
 *
 * {@link RepoGraphBuilder} takes files one at a time (a tarball streams them) and keeps
 * only their FACTS, never their text, with identifiers interned to numbers — a 6,000-
 * file repo's mentions stay a few MB. `build()` joins mentions to definers exactly as
 * bf-index's `repo_graph` SQL does (one row per definer of a name, same-file rows kept)
 * and hands them to the graph. The result serializes to JSON for the R2 cache and
 * hydrates back without re-reading the repo.
 */

import { comparePaths, toRepoKey } from '../walk/glob.js';
import { extractFileFacts, type SymbolRow } from './extract.js';
import { FileGraph, type ImportRow, type SerializedFileGraph } from './graph.js';

export const REPO_GRAPH_VERSION = 1;

/** `[file index, name, line, signature, nested ? 1 : 0]`. */
export type SerializedSymbol = [number, string, number, string, 0 | 1];

export interface RepoGraphStats {
  files: number;
  bytes: number;
  /** True when a cap stopped the read before the whole repo was seen. */
  truncated: boolean;
}

export interface SerializedRepoGraph {
  version: typeof REPO_GRAPH_VERSION;
  graph: SerializedFileGraph;
  symbols: SerializedSymbol[];
  stats: RepoGraphStats;
}

/** One definition, hydrated. */
export interface MapSymbol extends SymbolRow {
  path: string;
}

/** A hydrated graph — what the renderer and the search read. */
export class RepoGraph {
  constructor(
    readonly graph: FileGraph,
    readonly symbols: readonly MapSymbol[],
    readonly stats: RepoGraphStats,
  ) {}

  static fromJSON(s: SerializedRepoGraph): RepoGraph {
    if (s.version !== REPO_GRAPH_VERSION) throw new Error(`repo graph version ${String(s.version)} is not ${REPO_GRAPH_VERSION}`);
    const graph = FileGraph.fromJSON(s.graph);
    const paths = graph.paths();
    const symbols = s.symbols.map(([file, name, line, signature, nested]) => ({
      path: paths[file] ?? '', name, line, signature, nested: nested === 1,
    }));
    return new RepoGraph(graph, symbols, s.stats);
  }
}

export class RepoGraphBuilder {
  private readonly paths: string[] = [];
  private readonly symbols: MapSymbol[] = [];
  private readonly identIds = new Map<string, number>();
  private readonly identNames: string[] = [];
  private readonly mentions: Uint32Array[] = [];
  private readonly imports: ImportRow[] = [];
  private bytes = 0;
  private truncated = false;

  /**
   * Read one file. Returns false when the map does not read its language. The path is keyed by the
   * ONE repo-path rule (`toRepoKey`: `/` separators, no leading `./`), so a Windows listing and a
   * browser one name the same file the same way.
   */
  addFile(path: string, content: string): boolean {
    const key = toRepoKey(path);
    const facts = extractFileFacts(key, content);
    return facts ? this.addFacts(key, facts, content.length) : false;
  }

  /**
   * One file's already-extracted facts (the incremental `RepoMapIndex` holds them compactly per file);
   * `bytes` is its text length. Identifiers are taken in the order given, as `FileFacts` iterates them.
   */
  addFacts(path: string, facts: { symbols: readonly SymbolRow[]; identifiers: Iterable<string>; imports: Iterable<string> }, bytes: number): true {
    this.paths.push(path);
    this.bytes += bytes;
    for (const s of facts.symbols) this.symbols.push({ ...s, path });
    this.mentions.push(Uint32Array.from(facts.identifiers, (ident) => this.intern(ident)));
    for (const term of facts.imports) this.imports.push([path, term]);
    return true;
  }

  /** Record that a cap stopped the read early. */
  markTruncated(): void {
    this.truncated = true;
  }

  get fileCount(): number {
    return this.paths.length;
  }

  private intern(ident: string): number {
    const id = this.identIds.get(ident);
    if (id !== undefined) return id;
    const next = this.identNames.length;
    this.identNames.push(ident);
    this.identIds.set(ident, next);
    return next;
  }

  /**
   * The `file_idents ⋈ symbols` join (one row per distinct definer of a mentioned name,
   * same-file rows kept), one using file at a time — never materialized as a whole.
   */
  private *refGroups(fileOrder: readonly number[]): Generator<readonly [string, ReadonlyMap<string, readonly string[]>]> {
    // Each name's distinct definers in first-seen order (a Set keeps insertion order), as the arrays the join hands on.
    const seen = new Map<string, Set<string>>();
    for (const s of this.symbols) {
      const paths = seen.get(s.name);
      if (!paths) seen.set(s.name, new Set([s.path]));
      else paths.add(s.path);
    }
    const definers = new Map<string, string[]>([...seen].map(([name, paths]) => [name, [...paths]]));
    for (const f of fileOrder) {
      const byIdent = new Map<string, readonly string[]>();
      for (const id of this.mentions[f]!) {
        const ident = this.identNames[id]!;
        const defs = definers.get(ident);
        if (defs) byIdent.set(ident, defs);
      }
      if (byIdent.size > 0) yield [this.paths[f]!, byIdent];
    }
  }

  build(): SerializedRepoGraph {
    // Canonical path order keeps snapshots and rankings stable across host directory listings and archives.
    const fileOrder = this.paths.map((_, i) => i).sort((a, b) => comparePaths(this.paths[a]!, this.paths[b]!));
    const graph = FileGraph.buildGrouped(fileOrder.map((i) => this.paths[i]!), this.refGroups(fileOrder), this.imports);
    const index = new Map(graph.paths().map((p, i) => [p, i] as const));
    const symbols: SerializedSymbol[] = this.symbols.map((s) => [index.get(s.path) ?? 0, s.name, s.line, s.signature, s.nested ? 1 : 0]);
    symbols.sort((a, b) => a[0] - b[0]);
    return {
      version: REPO_GRAPH_VERSION,
      graph: graph.toJSON(),
      symbols,
      stats: { files: this.paths.length, bytes: this.bytes, truncated: this.truncated },
    };
  }
}
