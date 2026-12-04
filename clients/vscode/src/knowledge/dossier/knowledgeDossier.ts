/**
 * The VS Code host's code dossier (docs/specs/code-dossier.md §6, VS Code row): the shared `buildDossier` fed THIS host's
 * ports, and nothing else. No algorithm lives here.
 *
 *   - the graph: the knowledge service's current view graph of the root (built in the graph worker, `loadGraph` with `view`;
 *     it is transient here, never held: only the finished dossier is);
 *   - the history: the review's own read (`gitHistoryPort`, 365 days, the co-change cap), held per (root, head sha) in a small
 *     bounded cache, so every scope asked at one commit shares ONE `git log`;
 *   - the text: files from disk, contained in the root (`resolveInsideRoot`).
 *
 * A dossier is derived data: cached per (graph version, head sha, scope, facets), never stored. Pure over {@link DossierPorts}
 * (the vscode-bound ports are `dossierHost.ts`), so it is tested without the editor.
 */

import type { KnowledgeGraph } from "@seanhogg/builderforce-memory/knowledge";
import {
  buildDossier, DOSSIER_EXTRACTORS, HISTORY_DAYS, HISTORY_MAX_COMMITS, resolveDossierScope,
  type CodeDossier, type DossierFacet, type HistoryCommit,
} from "@builderforce/agent-tools/knowledge";
import { BoundedCache } from "./boundedCache";

/** Finished dossiers kept (small: a handful of answers each). */
export const DOSSIER_CACHE_KEPT = 64;
/** Histories kept: one per (root, head sha); a 365-day read is the heavy value here, so only a few. */
export const HISTORY_CACHE_KEPT = 3;

export interface DossierPorts {
  /** The root's current graph and its version token (`graphVersionOf`); null when this machine holds no review of the root. */
  graphOf(rootId: string): Promise<{ graph: KnowledgeGraph; version: string } | null>;
  /** The root's folder on disk, or undefined when no open workspace folder holds it. */
  rootPath(rootId: string): string | undefined;
  /** The checked-out commit of the folder; undefined when it is not a git work tree. */
  headOf(rootPath: string): Promise<string | undefined>;
  /** The review's history read (`sinceDays`, newest `maxCommits`); undefined when the folder is not a git work tree. */
  historyOf(rootPath: string, sinceDays: number, maxCommits: number): Promise<readonly HistoryCommit[] | undefined>;
  /** One file's text under the root; undefined when absent, refused or too large. */
  readText(rootId: string, path: string): Promise<string | undefined>;
  /** Where a failure goes (the output channel): an extractor that throws is a gap, and is reported here. */
  onError(what: string, error: unknown): void;
}

export interface DossierArgs {
  rootId: string;
  /** A NodeRef, path or symbol (`resolveDossierScope`); absent ⇒ the root's system node. */
  scope?: string;
  facets?: readonly DossierFacet[];
}

/** The key a dossier is cached under: everything that shapes it. Facet order does not matter. */
export function dossierKey(version: string, head: string | undefined, scope: string, facets: readonly DossierFacet[] | undefined): string {
  return JSON.stringify([version, head ?? null, scope, facets ? [...new Set(facets)].sort() : null]);
}

/** The key a history is held under. */
export const historyKey = (rootId: string, head: string): string => `${rootId}|${head}`;

/** The ref of the root's system node (the default scope); the root id itself when the graph names none. */
function defaultScope(graph: KnowledgeGraph, rootId: string): string {
  const nodes = graph.nodes as ReadonlyArray<{ id: string; kind?: string }>;
  return nodes.find((n) => n.kind === "system")?.id ?? rootId;
}

export class KnowledgeDossier {
  private readonly dossiers = new BoundedCache<CodeDossier>(DOSSIER_CACHE_KEPT);
  private readonly histories = new BoundedCache<readonly HistoryCommit[]>(HISTORY_CACHE_KEPT);

  constructor(private readonly ports: DossierPorts) {}

  async dossier(args: DossierArgs): Promise<CodeDossier> {
    const { rootId, facets } = args;
    const built = await this.ports.graphOf(rootId);
    if (!built) throw new Error(`No knowledge graph for ${rootId}: review the folder first.`);
    const scope = resolveDossierScope(built.graph, args.scope?.trim() || defaultScope(built.graph, rootId));
    if (!scope) throw new Error(`Nothing in the knowledge graph matches "${args.scope ?? ""}".`);
    const rootPath = this.ports.rootPath(rootId);
    const head = rootPath ? await this.ports.headOf(rootPath) : undefined;
    const key = dossierKey(built.version, head, scope.ref, facets);
    const cached = this.dossiers.get(key);
    if (cached) return cached;
    const history = rootPath && head ? await this.historyAt(rootId, rootPath, head) : undefined;
    const dossier = await buildDossier(scope, {
      graph: built.graph,
      ...(history ? { history } : {}),
      readText: (path) => this.ports.readText(rootId, path),
    }, {
      ...(facets ? { facets: [...facets] } : {}),
      extractors: DOSSIER_EXTRACTORS,
      onError: (error: unknown) => this.ports.onError("dossier extractor", error),
    });
    this.dossiers.set(key, dossier);
    return dossier;
  }

  /** The root's history at `head`: read once, then shared by every scope asked at that commit. */
  private async historyAt(rootId: string, rootPath: string, head: string): Promise<readonly HistoryCommit[] | undefined> {
    const key = historyKey(rootId, head);
    const held = this.histories.get(key);
    if (held) return held;
    const read = await this.ports.historyOf(rootPath, HISTORY_DAYS, HISTORY_MAX_COMMITS);
    if (read) this.histories.set(key, read);
    return read;
  }
}
