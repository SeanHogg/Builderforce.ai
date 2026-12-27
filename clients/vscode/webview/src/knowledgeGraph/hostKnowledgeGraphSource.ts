/**
 * The editor's `KnowledgeGraphSource` (PRD 38 §4.6–4.7, VS Code row): the view's ONE port,
 * answered by the extension host — the review runs and the graph is built THERE
 * (`src/knowledge/knowledgeBridge.ts`); this side only messages it
 * (`src/knowledge/knowledgeProtocol.ts`).
 *
 * The review confirm handshake (`@builderforce/knowledge-graph-view` `types.ts`):
 *   1. `plan` — the host picks the folder (a known root, a workspace folder, or its folder
 *      picker) and plans it; nothing is written. No folder ⇒ `cancelled`. The call answers at
 *      once and the plan arrives as a `planned` event on a stream this side opened first
 *      (a big folder, or a picker left open, outlives any request timeout). Stop while
 *      planning ends the wait and discards the session when the plan lands.
 *   2. yield the plan; await `ctl.confirm`. Cancel / *Re-review all* ⇒ `discard`, `cancelled`.
 *   3. `run` — the host starts the review on that plan; its progress and its report arrive as
 *      `knowledge.event`s on the review's stream (a review outlives any request timeout).
 *   4. `ctl.signal` (Stop) ⇒ `stop`: the review aborts between files; what was written stays.
 *
 * Pure over {@link KnowledgeTransport} (the bridge's is `knowledgeTransport.ts`), so the
 * handshake is tested without a webview.
 */

import type { Finding, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { blobDataUrl, checkPinpointImage, rootIdOfSourceRef } from '@builderforce/agent-tools/knowledge';
import { ABORT_GRACE_MS, FixStepError, HOST_CHECK_IDS, ReviewFailure } from '@builderforce/knowledge-graph-view';
import type { FixCheckResult } from '@builderforce/knowledge-graph-view';
import type {
  KnowledgeBaseline, KnowledgeGraphSource, KnowledgeReviewEvent, KnowledgeScopeSummary, KnowledgeSearchHit, PinpointResult,
  ComposeFn, LastRecording, ReviewControl, ReviewRequest, RecordTracesResult, ReviewTarget, RunTraces, SourceRange, SourceText, SymbolRecord, SyncStatus, TryRequest, TryResponse,
} from '@builderforce/knowledge-graph-view';
import type {
  KnowledgeCall, KnowledgeCheckReply, KnowledgeEvent, KnowledgeDomainLayout, KnowledgeFixPreview, KnowledgeFixResult, KnowledgeHistoryResult, KnowledgeLoadTrace, KnowledgePlanReply, KnowledgeSyncStatus, KnowledgeTargetRow, KnowledgeLastRecording as HostLastRecording, RecordTracesResult as HostRecordTracesResult, RunTraces as HostRunTraces,
} from '../../../src/knowledge/knowledgeProtocol';
import { graphLoader, lastSeenLoader, liveGraphParts } from './hostGraphLoad';
import type { KnowledgeGraphPartFrame } from '../../../src/knowledge/knowledgeProtocol';
import { hostReviewRuns } from './hostReviewRuns';
import { hostAgentRuns } from './hostAgentRuns';

export interface KnowledgeTransport {
  call<T>(call: KnowledgeCall): Promise<T>;
  /** Every `knowledge.event`; returns the unsubscribe. */
  onEvent(cb: (event: KnowledgeEvent) => void): () => void;
  /** Every `knowledge.sources` frame (a root's data-source files changed), with the root's id; returns the unsubscribe. Absent ⇒ none arrive. */
  onSources?(cb: (rootId: string) => void): () => void;
  /** Every `knowledge.graphPart` frame (a bounded part of a `load`'s graph), with its load id; returns the unsubscribe. */
  onGraphPart(cb: (frame: KnowledgeGraphPartFrame) => void): () => void;
}

// The view restates the host's RunTraces shape; this fails to compile when either side drifts from the other.
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const runTracesParity: Equal<RunTraces, HostRunTraces> = true;
void runTracesParity;
const recordTracesParity: Equal<RecordTracesResult, HostRecordTracesResult> = true;
void recordTracesParity;
const lastRecordingParity: Equal<LastRecording, HostLastRecording> = true;
void lastRecordingParity;
const sourcesParity: Equal<SyncStatus['sources'], KnowledgeSyncStatus['sources']> = true;
void sourcesParity;

export interface HostKnowledgeSourceOptions {
  /** Marks the files changed since the graph was built (the shared Live overlay). */
  overlay?(graph: KnowledgeGraph, changed: readonly string[]): KnowledgeGraph;
  /** True when a review starts, false when it ends however it ends (planning, confirm and run included). Reviews may overlap: count them with {@link reviewCount}. */
  onReviewActive?(active: boolean): void;
  /** The view loads `rootId` (the root an "Open at line" opens a file of). */
  onLoad?(rootId: string): void;
}


/** How long, after Stop, the review waits for the host's terminal event; one module with the panel's Force stop delay (`reviewTimings.ts` in the view package). */
export { ABORT_GRACE_MS };

/** The live-review count after one review starts (`active`) or ends: overlapping reviews hold the flag until the LAST ends. */
export const reviewCount = (count: number, active: boolean): number => Math.max(0, count + (active ? 1 : -1));

/** The root a finding belongs to (the first of its nodes that names a source). Throws when it names none. */
function rootOfFinding(finding: Finding): string {
  const source = finding.nodes.find((ref) => rootIdOfSourceRef(ref) !== undefined);
  const rootId = source ? rootIdOfSourceRef(source) : undefined;
  if (!rootId) throw new FixStepError('noRoot');
  return rootId;
}

let streams = 0;
const nextStream = (prefix: string): string => `${prefix}-${++streams}`;

/** Events on one stream, in order, until the consumer stops. */
function streamOf(t: KnowledgeTransport, stream: string) {
  const queue: KnowledgeEvent[] = [];
  let wake: (() => void) | null = null;
  const off = t.onEvent((e) => {
    if (e.stream !== stream) return;
    queue.push(e);
    wake?.();
  });
  return {
    async next(): Promise<KnowledgeEvent> {
      while (queue.length === 0) await new Promise<void>((resolve) => { wake = resolve; });
      wake = null;
      return queue.shift()!;
    },
    close: off,
  };
}

type FailedEvent = Extract<KnowledgeEvent, { type: 'failed' }>;

const failureOf = (e: FailedEvent): ReviewFailure => new ReviewFailure(e.error, {
  ...(e.detail ? { detail: e.detail } : {}), ...(e.host ? { host: e.host } : {}), ...(e.rootPath ? { rootPath: e.rootPath } : {}),
});

/**
 * Asks the host to plan and waits for the `planned` event. The stream is subscribed BEFORE the
 * call so the answer cannot be missed. Resolves `'aborted'` when `signal` fires first; the
 * host's session is then discarded as soon as its plan lands.
 */
async function* planOverStream(t: KnowledgeTransport, req: ReviewRequest, signal: AbortSignal): AsyncGenerator<KnowledgeReviewEvent, KnowledgePlanReply | 'aborted'> {
  const stream = nextStream('review');
  const events = streamOf(t, stream);
  let abandoned = false;
  try {
    await t.call({ op: 'plan', req, stream });
    let onAbort = (): void => undefined;
    const aborted = new Promise<'aborted'>((resolve) => {
      onAbort = () => resolve('aborted');
      if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true });
    });
    let landed = events.next();
    let first = await Promise.race([landed, aborted]);
    try {
      while (first !== 'aborted' && first.type === 'progress') {
        if (!signal.aborted && first.progress.phase === 'plan') yield { type: 'progress', progress: first.progress };
        landed = events.next();
        first = await Promise.race([landed, aborted]);
      }
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
    const discardWhenLanded = (e: KnowledgeEvent): void => {
      if (e.type === 'planned' && 'reviewId' in e.reply) void t.call({ op: 'discard', reviewId: e.reply.reviewId }).catch(() => undefined);
    };
    if (first === 'aborted') {
      abandoned = true;
      void landed.then(async e => {
        while (e.type === 'progress') e = await events.next();
        discardWhenLanded(e);
      }).finally(events.close);
      return 'aborted';
    }
    if (first.type === 'failed') throw failureOf(first);
    if (first.type !== 'planned') throw new Error('knowledge: the plan answered with an unexpected event');
    if (signal.aborted) { discardWhenLanded(first); return 'aborted'; }
    return first.reply;
  } finally {
    if (!abandoned) events.close();
  }
}

/** The Agent runs drawer's Fix action: a composed prompt seeds the host's ONE composer (a fresh chat). */
export function composeThrough(t: KnowledgeTransport): ComposeFn {
  // `send` rides along only when asked for: every other caller keeps the pre-fill call shape.
  return (text, opts) => { void t.call({ op: 'compose', text, ...(opts?.send ? { send: true } : {}) }).catch(() => undefined); };
}

export function createHostKnowledgeGraphSource(t: KnowledgeTransport, opts: HostKnowledgeSourceOptions = {}): KnowledgeGraphSource {
  const loadGraph = graphLoader(t);
  const readLastSeen = lastSeenLoader(t);
  async function* review(req: ReviewRequest, ctl: ReviewControl): AsyncGenerator<KnowledgeReviewEvent> {
    opts.onReviewActive?.(true);
    try {
      yield* reviewFlow(req, ctl);
    } finally {
      opts.onReviewActive?.(false);
    }
  }

  async function* reviewFlow(req: ReviewRequest, ctl: ReviewControl): AsyncGenerator<KnowledgeReviewEvent> {
    const reply = yield* planOverStream(t, req, ctl.signal);
    // Stop while planning: the consumer already marked the run aborted, so end quietly.
    if (reply === 'aborted') return;
    if ('cancelled' in reply) { yield { type: 'cancelled' }; return; }
    const { reviewId, plan } = reply;
    yield { type: 'plan', plan };
    if (!(await ctl.confirm(plan))) {
      void t.call({ op: 'discard', reviewId }).catch(() => undefined);
      yield { type: 'cancelled' };
      return;
    }
    // Subscribed BEFORE the run starts: its first progress can beat the call's answer.
    const events = streamOf(t, reviewId);
    // After Stop the host still owes a terminal event (its `done` carries what was written), but a
    // host that never sends one must not hold the panel: the wait is bounded by the grace period.
    let graceTimer: ReturnType<typeof setTimeout> | undefined;
    let expire = (): void => undefined;
    const expired = new Promise<'expired'>((resolve) => { expire = () => resolve('expired'); });
    const stop = (): void => {
      void t.call({ op: 'stop', reviewId }).catch(() => undefined);
      graceTimer ??= setTimeout(expire, ABORT_GRACE_MS);
    };
    ctl.signal.addEventListener('abort', stop, { once: true });
    try {
      const started = await t.call<{ started: boolean }>({ op: 'run', reviewId });
      if (!started.started) throw new Error('knowledge: the review could not start');
      if (ctl.signal.aborted && graceTimer === undefined) stop();
      for (;;) {
        const e = await Promise.race([events.next(), expired]);
        if (e === 'expired') return;
        if (e.type === 'progress') yield { type: 'progress', progress: e.progress };
        else if (e.type === 'done') { yield { type: 'done', rootId: e.rootId, report: e.report, ...(e.skipped ? { skipped: e.skipped } : {}) }; return; }
        else if (e.type === 'failed') throw failureOf(e);
      }
    } finally {
      events.close();
      clearTimeout(graceTimer);
      ctl.signal.removeEventListener('abort', stop);
    }
  }

  return {
    scopes: () => t.call<KnowledgeScopeSummary[]>({ op: 'scopes' }),
    // A root with no review on this machine answers `{ notReviewedHere }` (PRD 41 A7), which the view says plainly.
    // The graph comes as the worker's parts, assembled here, and a reopen on the current version is answered `unchanged` (`hostGraphLoad.ts`).
    load: (rootId, q) => {
      opts.onLoad?.(rootId);
      return loadGraph(rootId, q);
    },
    // The extension keeps the last full load on disk and answers null for "nothing remembered" (saying why in its trace). The host's
    // graph worker reads the file and forwards its parts (assembled here, `hostGraphLoad.ts`). A failed call or a failed assembly
    // is REPORTED, then read as nothing remembered: the view paints without a last graph and loads the stored review instead.
    lastSeen: () => readLastSeen().catch((error: unknown) => { console.error('[builderforce] last-seen read failed', error); return null; }) as Promise<{ scopes: KnowledgeScopeSummary[]; rootId: string; graph: KnowledgeGraph } | null>,
    async targets(): Promise<ReviewTarget[]> {
      const rows = await t.call<KnowledgeTargetRow[]>({ op: 'targets' });
      return rows.map((r) => ({ id: r.id, kind: r.kind, ...(r.title ? { title: r.title } : {}) }));
    },
    review: (req, ctl) => review(req, ctl),
    runs: hostReviewRuns(t),
    agentRuns: hostAgentRuns(t),
    search: (rootId, q) => t.call<KnowledgeSearchHit[]>({ op: 'search', rootId, q }),
    // The extension builds nothing until the view's Run: then one load, and `live` starts the root's session (deltas only).
    runGated: true,
    scanOnRun: true,
    subscribeLive(rootId, cb, onPatch) {
      const stream = nextStream('live');
      const forwarded = liveGraphParts(t, stream);
      const off = t.onEvent((e) => {
        if (e.stream !== stream) return;
        // The refresh the host forwarded part by part: assembled here, never on the host. One whose parts did not all arrive is
        // reported and dropped (the graph on screen stays; the next refresh replaces it), never shown as a smaller graph.
        if (e.type === 'graphForwarded') {
          let graph: KnowledgeGraph;
          try {
            graph = forwarded.assemble(e.loadId, e.head, e.parts);
          } catch (error) {
            console.error('[builderforce] live graph refresh dropped', error);
            return;
          }
          cb(opts.overlay ? opts.overlay(graph, e.changed) : graph);
        }
        // A change batch: the view applies it to the graph on screen, then this host's overlay marks what changed.
        else if (e.type === 'patch' && onPatch) {
          const { changed } = e.patch;
          onPatch(e.patch, opts.overlay ? (g) => opts.overlay!(g, changed) : undefined);
        }
      });
      void t.call({ op: 'live', rootId, stream }).catch(() => undefined);
      return () => {
        off();
        forwarded.close();
        void t.call({ op: 'unlive', stream }).catch(() => undefined);
      };
    },
    async rememberFact({ content, ref, rootId }) {
      await t.call({ op: 'remember', rootId, ref, content });
    },
    async factActions(ref) {
      const { canDelete } = await t.call<{ canDelete: boolean }>({ op: 'factActions', ref });
      return canDelete ? { delete: async () => { await t.call({ op: 'deleteFact', ref }); } } : undefined;
    },
    baseline: (rootId) => t.call<KnowledgeBaseline | null>({ op: 'baseline', rootId }),
    // First-load triage: the extension's timings of the calls above and the phase a running load is in.
    loadTrace: () => t.call<KnowledgeLoadTrace>({ op: 'loadTrace' }),
    async pinpoint(image: Blob, rootId: string): Promise<PinpointResult> {
      checkPinpointImage(image);
      return t.call<PinpointResult>({ op: 'pinpoint', rootId, image: await blobDataUrl(image) });
    },
    // The wire type is the extension's; the view's `Commit` is mapped from it HERE, once.
    history: async (rootId: string) => {
        const out = await t.call<KnowledgeHistoryResult>({ op: 'history', rootId });
        return { commits: out.commits.map((c) => ({ sha: c.sha, ...(c.parent ? { parent: c.parent } : {}), title: c.title, at: c.at, refs: c.refs, ...(c.author ? { author: c.author } : {}) })) };
    },
    syncStatus: (rootId: string) => t.call<SyncStatus>({ op: 'syncStatus', rootId }),
    // Recorded runs (`.builderforce/traces/*.jsonl`): the view derives the transitions and the recorded values from them.
    runTraces: (rootId: string) => t.call<RunTraces>({ op: 'runTraces', rootId }),
    recordTraces: (rootId: string) => t.call<RecordTracesResult>({ op: 'recordTraces', rootId }),
    stopRecording: async (rootId: string) => { await t.call<null>({ op: 'stopRecording', rootId }); },
    // A data source's files of the root changed (any root the view has read the sync status of, Running or not): `knowledge.sources` frames.
    onSourcesChanged: (rootId, cb) => t.onSources?.((changed) => { if (changed === rootId) cb(); }) ?? (() => undefined),
    // Retry upload: the extension clears the root's recorded failures and drains its replica queue now.
    retrySync: async (rootId: string) => { await t.call({ op: 'retrySync', rootId }); },
    // Exclude from review (PRD 41 A9): the host appends the folder to the root's `.builderforce/ignore`; the view then runs its normal Re-review.
    folders: { exclude: async (rootId: string, path: string) => { await t.call({ op: 'excludeFromReview', rootId, path }); } },
    // The extension builds every graph from the local store, linked or not (PRD 41 A7).
    mapSource: 'local',
    applyFix(finding: Finding): Promise<KnowledgeFixResult> {
      try { return t.call<KnowledgeFixResult>({ op: 'applyFix', rootId: rootOfFinding(finding), finding }); } catch (error) { return Promise.reject(error); }
    },
    // Organize by domain: the host recomputes the layout from its stored graph; the view names a folder and domain ids, never paths.
    domains: (rootId: string, folder: string) => t.call<KnowledgeDomainLayout>({ op: 'domains', rootId, folder }),
    organizeDomains: (rootId: string, folder: string, accept: string[]) => t.call<KnowledgeFixResult>({ op: 'organizeDomains', rootId, folder, accept }),
    undoOrganize: async (rootId: string, fixId: string) => { await t.call({ op: 'undoFix', rootId, fixId }); },
    // The kinds the extension's knip codemod fixes.
    applyFixKinds: ['unused-export', 'unused-file'],
    // The staged fix flow. Each check runs in the extension (the project's own script, or knip's re-scan) and reports as it
    // starts and as it settles; aborting the request cancels the running one (its whole process tree).
    async runFixChecks(req, onUpdate) {
      const rootId = rootOfFinding(req.finding);
      const results: FixCheckResult[] = [];
      const cancel = (): void => { void t.call({ op: 'cancelFixCheck', rootId }).catch(() => undefined); };
      req.signal?.addEventListener('abort', cancel, { once: true });
      try {
        for (const id of HOST_CHECK_IDS) {
          if (req.signal?.aborted) throw new Error('cancelled');
          onUpdate({ id, status: 'running' });
          try {
            const reply = await t.call<KnowledgeCheckReply>({
              op: 'runFixCheck', rootId, check: id, finding: req.finding,
              ...(id === 'tests' && req.partnerTests?.length ? { partnerTests: req.partnerTests } : {}),
            });
            const result: FixCheckResult = { id, status: reply.status, ...(reply.detail ? { detail: reply.detail } : {}) };
            results.push(result);
            onUpdate(result);
          } catch (error) {
            // This check could not run at all: say so on it, keep the ones already received, and stop.
            onUpdate({ id, status: 'error', detail: error instanceof Error ? error.message : String(error) });
            throw error;
          }
        }
        return results;
      } finally {
        req.signal?.removeEventListener('abort', cancel);
      }
    },
    previewFix: (finding: Finding) => t.call<KnowledgeFixPreview | null>({ op: 'previewFix', rootId: rootOfFinding(finding), finding }),
    // Recorded as a fact on the finding's first file, through the same write path as Add fact.
    async markResolved(finding: Finding) {
      await t.call({ op: 'remember', rootId: rootOfFinding(finding), ref: finding.nodes[0]!, content: `Resolved: ${finding.kind} (${finding.id})` });
    },
    async undoFix(req) {
      // Only the id the host handed out; the host knows what the fix wrote.
      if (!req.applied.fixId) throw new FixStepError('noRecord');
      await t.call({ op: 'undoFix', rootId: rootOfFinding(req.finding), fixId: req.applied.fixId });
    },
    // The extension performs the request (no webview CORS) and refuses anything but localhost / dev origins.
    tryRequest: (req: TryRequest) => t.call<TryResponse>({ op: 'tryRequest', req }),
    // The extension reads the files (capped, path-safe) and extracts their definitions; the graph itself never holds them.
    symbolsOf: (rootId: string, fileRefs: string[]) => t.call<SymbolRecord[]>({ op: 'symbols', rootId, fileRefs }),
    // The code band's text: the extension keeps the path inside the root, caps the file size and clamps the lines; null when it refuses.
    readSource: (rootId: string, path: string, range: SourceRange) =>
      t.call<SourceText | null>({ op: 'readSource', rootId, path, startLine: range.startLine, endLine: range.endLine }),
    // The same file at a commit (PRD 43 C8): the extension validates `rev` as a hex sha and reads it with git; null when it refuses or the file did not exist then.
    readSourceAt: (rootId: string, path: string, rev: string, range: SourceRange) =>
      t.call<SourceText | null>({ op: 'readSourceAt', rootId, path, rev, startLine: range.startLine, endLine: range.endLine }),
  };
}
