/**
 * The repo map kept across reads (MEM-10): `readRepoGraph` reads the tree through the host's own file
 * access (the editor's disk, the browser canvas's in-memory files) and feeds one PASS here instead of a
 * fresh `RepoGraphBuilder`. Everything that decides the graph stays shared — path keys (`toRepoKey`),
 * symbol selection (`extractFileFacts`), the canonical build (`RepoGraphBuilder`) — and a file whose
 * stamp did not change since the last pass is not extracted again.
 *
 * Held per file (the ONE per-file holder, `HeldFiles`): its stamp (memory's content hash, which folds
 * line endings, TOGETHER with the text length, which does not — so a line-ending-only change is a new
 * stamp), its symbols, its imports and its identifiers as ids into one intern table per scope (compacted
 * once most of it is no longer referenced). What a workspace holds is bounded twice: at most
 * {@link MAX_HELD_SCOPES} scopes, and at most {@link MAX_HELD_SOURCE_BYTES} of held source across them,
 * least recently read scope evicted first. An evicted scope's next read is a full, correct build.
 *
 * Scopes are NOT de-duplicated (a folder held beside the whole tree holds its files twice): each scope
 * has its own intern table and every pass must still read and stamp each file, so sharing entries would
 * need one workspace-wide table with shared ownership across evictions. The byte budget bounds it instead.
 */

import { contentHash } from '@seanhogg/builderforce-memory/knowledge';
import { Lru } from '../cache/lru.js';
import { HeldFiles } from '../parse/heldFiles.js';
import { toRepoKey } from '../walk/glob.js';
import { extractFileFacts, isMapSource, type FileFacts, type SymbolRow } from './extract.js';
import { RepoGraphBuilder, type SerializedRepoGraph } from './repoGraph.js';

/** Scopes (reviewed folders) one workspace keeps an index for. */
export const MAX_HELD_SCOPES = 4;
/** Source text (in UTF-16 code units, as `RepoGraphStats.bytes` counts) one workspace's indexes hold at most. */
export const MAX_HELD_SOURCE_BYTES = 32 * 1024 * 1024;

export interface RepoMapIndexOptions {
  maxScopes?: number;
  maxHeldBytes?: number;
  /** How a file's facts are read (default `extractFileFacts`); a test counts extractions through it. */
  extract?: (path: string, content: string) => FileFacts | null;
}

/** One full pass over a scope's index: the `RepoGraphBuilder` surface, incremental. */
export interface RepoMapPass {
  /** Same contract as `RepoGraphBuilder.addFile`: false when the map does not read the file's language. */
  addFile(path: string, content: string): boolean;
  /** Drops every file this pass did not add, then builds — identical to a clean build of the same files. */
  build(): SerializedRepoGraph;
  /** Close this pass without building (stopped). Idempotent; never closes another pass. */
  end(): void;
}

interface Stamp {
  revision: string;
  bytes: number;
}

interface HeldFile extends Stamp {
  symbols: readonly SymbolRow[];
  /** Identifier ids into the scope's intern table, in the order the file's facts gave them. */
  idents: Uint32Array;
  imports: readonly string[];
}

const utf8 = new TextEncoder();

/** One scope's held map. */
class RepoMapIndex {
  private readonly files = new HeldFiles<HeldFile, Stamp>((held, s) => held.revision === s.revision && held.bytes === s.bytes);
  private identIds = new Map<string, number>();
  private identNames: string[] = [];
  private openPass: object | null = null;
  /** Source held after the last build. */
  heldBytes = 0;

  constructor(private readonly extract: NonNullable<RepoMapIndexOptions['extract']>) {}

  get identifiers(): number {
    return this.identNames.length;
  }

  pass(): RepoMapPass | null {
    if (this.openPass) return null;
    const token = {};
    this.openPass = token;
    const seen = new Set<string>();
    const end = (): void => {
      if (this.openPass === token) this.openPass = null;
    };
    return {
      addFile: (path, content) => {
        const key = toRepoKey(path);
        // A language the map does not read is decided by its path alone: never hashed, extracted or held, so it costs nothing on any pass.
        if (!isMapSource(key)) {
          this.files.delete(key);
          return false;
        }
        const stamp: Stamp = { revision: contentHash(utf8.encode(content)), bytes: content.length };
        if (!this.files.isCurrent(key, stamp)) {
          const facts = this.extract(key, content);
          if (!facts) {
            this.files.delete(key);
            return false;
          }
          const idents = Uint32Array.from(facts.identifiers, (ident) => this.intern(ident));
          this.files.set(key, { ...stamp, symbols: facts.symbols, idents, imports: [...facts.imports] });
        }
        seen.add(key);
        return true;
      },
      build: () => {
        this.files.retainOnly(seen);
        end();
        this.compact();
        return this.build();
      },
      end,
    };
  }

  private build(): SerializedRepoGraph {
    const builder = new RepoGraphBuilder();
    const names = this.identNames;
    let held = 0;
    for (const [path, file] of this.files) {
      held += file.bytes;
      builder.addFacts(path, { symbols: file.symbols, identifiers: Array.from(file.idents, (id) => names[id]!), imports: file.imports }, file.bytes);
    }
    this.heldBytes = held;
    return builder.build();
  }

  /** Re-intern into a fresh table once more than half of it is no longer referenced (names and their order per file are kept). */
  private compact(): void {
    const used = new Set<number>();
    for (const [, file] of this.files) for (const id of file.idents) used.add(id);
    if (this.identNames.length <= 2 * used.size) return;
    const names = this.identNames;
    this.identNames = [];
    this.identIds = new Map();
    for (const [path, file] of this.files) this.files.set(path, { ...file, idents: file.idents.map((id) => this.intern(names[id]!)) });
  }

  private intern(ident: string): number {
    const id = this.identIds.get(ident);
    if (id !== undefined) return id;
    this.identNames.push(ident);
    this.identIds.set(ident, this.identNames.length - 1);
    return this.identNames.length - 1;
  }
}

/** One workspace's held maps, one per scope folder, bounded by scope count and by held source. */
export class RepoMapIndexes {
  private readonly scopes: Lru<RepoMapIndex>;
  private readonly maxHeldBytes: number;
  private readonly extract: NonNullable<RepoMapIndexOptions['extract']>;

  constructor(options: RepoMapIndexOptions = {}) {
    this.scopes = new Lru(options.maxScopes ?? MAX_HELD_SCOPES);
    this.maxHeldBytes = options.maxHeldBytes ?? MAX_HELD_SOURCE_BYTES;
    this.extract = options.extract ?? extractFileFacts;
  }

  /** A pass over `scope`'s index (a fresh index when it was never read or was evicted); null while one is open. */
  pass(scope: string): RepoMapPass | null {
    const pass = (this.scopes.get(scope) ?? this.scopes.set(scope, new RepoMapIndex(this.extract))).pass();
    if (!pass) return null;
    return {
      addFile: pass.addFile,
      end: pass.end,
      build: () => {
        const graph = pass.build();
        this.enforceBudget();
        return graph;
      },
    };
  }

  /**
   * TEST-FACING: what is held (scopes, source bytes, interned identifiers), so the budget and the identifier compaction can be
   * asserted. No host reads it: `RepoMapIndexes` is off every barrel and `repoMapPort.createIndex` hands out only `pass`.
   */
  statsForTest(): { scopes: number; heldBytes: number; identifiers: number } {
    const held = this.scopes.oldestFirst();
    return {
      scopes: held.length,
      heldBytes: held.reduce((sum, [, index]) => sum + index.heldBytes, 0),
      identifiers: held.reduce((sum, [, index]) => sum + index.identifiers, 0),
    };
  }

  /** Evict least recently read scopes until the held source fits the budget (the scope just read last, even itself if it alone is over). */
  private enforceBudget(): void {
    const held = this.scopes.oldestFirst();
    let total = held.reduce((sum, [, index]) => sum + index.heldBytes, 0);
    for (const [scope, index] of held) {
      if (total <= this.maxHeldBytes) return;
      this.scopes.delete(scope);
      total -= index.heldBytes;
    }
  }
}
