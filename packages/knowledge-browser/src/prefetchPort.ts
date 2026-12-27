/**
 * THE browser `PrefetchPort` (docs/done/2026-11.md, deterministic-first PreFetch archive; PRD 38 §3.1 "from any
 * host") — what the web chat and Rovr hand a Brain run as `BrainRunRequest.prefetch`, so
 * `/review <dir>`, `/graph` and knowledge questions settle in brain-embedded's gate
 * (`prefetchGate.ts`) the way they do in the editor. ONE port for both browser hosts; each
 * supplies only its knowledge client (over its own authenticated fetch) and where the
 * gate's calibration is kept.
 *
 * The rows are the shared ones (`@builderforce/agent-tools`), offered on the `web`
 * surface; the executors are the shared ones over this host:
 *
 *   - `knowledge.graph` (read)      → an **Open in graph** chip on the project's newest
 *                                     reviewed root, focused on the paths the request names;
 *   - `knowledge.review-dir` (write) → a **Choose a folder to review** chip: a folder
 *                                     picker needs the person's gesture, so the review is
 *                                     started — and its plan confirmed — in the view;
 *   - `knowledge.ask` (read)         → the ONE `knowledgeAskExecutor` over the platform's
 *                                     search plus one graph hop (`searchRecall`), so the
 *                                     answer, its confidence and its PREFETCH fallback read
 *                                     exactly as the editor's.
 *
 * Chips are routed by the host (`knowledgeChipIntent`): the web opens the canvas's
 * `knowledge` surface, Rovr switches to its Knowledge tab.
 */

import {
  defineRegistry, deserializeCalibration, serializeCalibration, updateHead,
  type CalibrationState, type PrefetchPort,
} from '@builderforce/prefetch';
import {
  SCAN_ROW, KNOWLEDGE_PREFETCH_ROWS, KNOWLEDGE_REVIEW_DIR, knowledgePrefetchExecutors, openInGraphChip,
  reviewInViewExecutor, type KnowledgeRowsHost,
} from '@builderforce/agent-tools/prefetch';
import {
  KNOWLEDGE_ASK, KNOWLEDGE_ASK_ROW, knowledgeAskExecutor, searchRecall, withPacks, type RecallingIndex,
} from '@builderforce/agent-tools/knowledge-index';
import type { KnowledgeClient, KnowledgeScopeRecord } from '@builderforce/knowledge-client';
import { browserPackRegistry, browserPackRetrieval, selectedPackRegistry } from './browserPacks';

export { knowledgeChipIntent, type KnowledgeChipIntent } from '@builderforce/agent-tools/prefetch';

/** Where the gate's calibration is kept (a serialized string), per host. */
export interface CalibrationStore {
  read(): string | undefined;
  write(serialized: string): void;
}

/** The browser's calibration store: `localStorage` under `key`; a blocked store learns nothing. */
export function localStorageCalibration(key: string): CalibrationStore {
  return {
    read() {
      try {
        return globalThis.localStorage?.getItem(key) ?? undefined;
      } catch {
        return undefined;
      }
    },
    write(serialized) {
      try {
        globalThis.localStorage?.setItem(key, serialized);
      } catch {
        // Private mode / blocked storage: the gate runs cold next time, never wrong.
      }
    },
  };
}

/** The ONE key both browser hosts keep the knowledge gate's calibration under. */
export const BROWSER_PREFETCH_CALIBRATION_KEY = 'builderforce.prefetch.calibration';

export interface BrowserKnowledgePrefetchOptions {
  /** The project's knowledge client (the host's authenticated fetch). */
  scan?: import("@builderforce/agent-tools/prefetch").PrefetchRunner;
  client: KnowledgeClient;
  calibration?: CalibrationStore;
  /** The Evermind pack selection `knowledge.ask` answers from (the same one the run's recall uses); empty/absent ⇒ every pack. */
  packIds?: readonly string[];
  /** Told when a selection names no pack of the project any more (every pack is searched instead); absent ⇒ logged. */
  report?: (error: unknown) => void;
}

/** The root a browser question is about: the project's most recently reviewed one (an uploaded pack is not a reviewed folder). */
export function newestReviewedRoot(scopes: readonly KnowledgeScopeRecord[]): KnowledgeScopeRecord | undefined {
  return scopes.filter((s) => s.kind !== 'pack').sort((a, b) => (b.lastReviewedAt ?? '').localeCompare(a.lastReviewedAt ?? ''))[0];
}

/**
 * THE root a browser question or `/graph` is about: the newest reviewed root, else — a project
 * that only has uploaded packs — the newest pack. One rule for `/graph` and `knowledge.ask`'s
 * primary, so they cannot drift apart.
 */
export function focusRoot(scopes: readonly KnowledgeScopeRecord[]): KnowledgeScopeRecord | undefined {
  return newestReviewedRoot(scopes)
    ?? [...scopes].filter((s) => s.kind === 'pack').sort((a, b) => (b.lastReviewedAt ?? '').localeCompare(a.lastReviewedAt ?? ''))[0];
}

/** Where a stale selection is told when the host passes no `report`: a log line, never silence. */
export function reportStaleKnowledgeSelection(error: unknown): void {
  console.warn('[knowledge] stale pack selection', error);
}

/** The stale selections each report sink has already heard about: an index is built per ask, a selection is reported once. */
const reportedStaleSelections = new WeakMap<(error: unknown) => void, Set<string>>();

/** Report a selection whose packs are all gone — once per (sink, selection), not on every index build. */
function reportStaleSelectionOnce(report: (error: unknown) => void, selection: readonly string[]): void {
  const key = [...selection].sort().join('\u0000');
  const heard = reportedStaleSelections.get(report) ?? new Set<string>();
  if (heard.has(key)) return;
  heard.add(key);
  reportedStaleSelections.set(report, heard);
  report(new Error(`None of the selected knowledge packs (${selection.join(', ')}) exists any more; recalling every pack of the project.`));
}

/**
 * THE browser's knowledge index for a project: the focus root's platform search plus one graph hop
 * (`searchRecall`), with the project's uploaded packs merged beside it (alone when there is no
 * reviewed root). Undefined when the project has neither. What `knowledge.ask` answers from, and
 * what a run's context pack recalls from (`agent-run` `indexRecallSource`, OWN-G010) — one index,
 * so the answer and the recall cannot disagree.
 *
 * `packIds` is the Evermind pack picker's selection (`data.knowledgePacks`): non-empty ⇒ only those packs
 * answer beside the reviewed root (an unselected pack is never the primary either); empty or absent ⇒ every
 * pack of the project. A selection whose packs are ALL gone (none of its ids is a pack of the project any more)
 * falls back to every pack and is REPORTED through `report`, never silently.
 */
export async function browserKnowledgeIndex(
  client: KnowledgeClient,
  opts: { packIds?: readonly string[] | undefined; report?: ((error: unknown) => void) | undefined } = {},
): Promise<RecallingIndex | undefined> {
  // ONE scopes read serves both the newest reviewed root and the pack registry.
  const scopes = await client.scopes();
  const all = browserPackRegistry({ scopes: async () => scopes });
  const selection = opts.packIds ?? [];
  const known = new Set((await all.list()).map((e) => e.rootId));
  const narrowed = selection.some((id) => known.has(id));
  if (selection.length > 0 && !narrowed) reportStaleSelectionOnce(opts.report ?? reportStaleKnowledgeSelection, selection);
  // A selection narrows the packs, so the primary is the reviewed root only - never a pack standing in for it.
  const root = narrowed ? newestReviewedRoot(scopes) : focusRoot(scopes);
  const packs = narrowed ? selectedPackRegistry(all, selection) : all;
  // The root already answered as the primary is not asked a second time as a pack.
  const registry = { list: async () => (await packs.list()).filter((e) => e.rootId !== root?.rootId) };
  if (!root && (await registry.list()).length === 0) return undefined;
  const primary = root
    ? searchRecall({
      search: (q, k) => client.search(root.rootId, q, k),
      graph: (focus) => client.graph(root.rootId, { focus }),
    })
    : undefined;
  // The project's uploaded packs answer beside the reviewed root (alone when there is none).
  return withPacks(primary, registry, browserPackRetrieval(client));
}

/**
 * The rows a browser host runs: the shared knowledge rows and `knowledge.ask`. The web has no workspace definition
 * index or tree search, so it runs none of the shared context rows (`symbols.where-defined`, `context.pre-search`).
 */
export const BROWSER_KNOWLEDGE_REGISTRY = defineRegistry([
  ...KNOWLEDGE_PREFETCH_ROWS,
  KNOWLEDGE_ASK_ROW,
]);

const withScan = defineRegistry([...KNOWLEDGE_PREFETCH_ROWS, KNOWLEDGE_ASK_ROW, SCAN_ROW]);

export function createBrowserKnowledgePrefetchPort(opts: BrowserKnowledgePrefetchOptions): PrefetchPort {
  const { client } = opts;
  const read = (): CalibrationState => deserializeCalibration(opts.calibration?.read());
  const newest = async () => focusRoot(await client.scopes());

  // `/graph`: the shared executor over a host that shows a graph with a chip. A browser
  // host never opens a folder here (`/review` is the in-view executor below).
  const host: KnowledgeRowsHost = {
    openReview: async () => null,
    rootId: async () => (await newest())?.rootId ?? '',
    async showGraph(rootId, focus) {
      // No reviewed root: the chip opens the view (on its review launcher's empty state).
      const title = rootId ? (await newest())?.title ?? rootId : undefined;
      const text = !rootId
        ? 'No folder of this project has been reviewed yet. Open the knowledge graph to review one.'
        : focus.length > 0
          ? `The knowledge graph of **${title}**, focused on ${focus.length} file(s).`
          : `The knowledge graph of **${title}**.`;
      return { text, chip: openInGraphChip(rootId ? { rootId, focus } : { focus: [] }) };
    },
  };

  const ask = knowledgeAskExecutor({ index: () => browserKnowledgeIndex(client, { packIds: opts.packIds, report: opts.report }) });

  return {
    registry: opts.scan ? withScan : BROWSER_KNOWLEDGE_REGISTRY,
    executors: {
      ...(opts.scan ? { scan: opts.scan } : {}),
      ...knowledgePrefetchExecutors(host),
      [KNOWLEDGE_REVIEW_DIR]: reviewInViewExecutor(),
      [KNOWLEDGE_ASK]: ask,
    },
    ports: {
      surface: 'web',
      get calibration() {
        return read();
      },
    },
    // `/review` here writes nothing — it answers with the view's launcher, whose plan chip
    // is the review's confirm — so it is not asked twice. Every other row is a read.
    confirm: async (action) => action.id === KNOWLEDGE_REVIEW_DIR,
    record: (outcome) => {
      if (!opts.calibration) return;
      opts.calibration.write(serializeCalibration(updateHead(read(), outcome)));
    },
  };
}
