/**
 * The HOST side of the Visualization panel's Knowledge view: answers each `knowledge.call`
 * (`knowledgeProtocol.ts`) from the editor's knowledge host (`knowledgeService.ts`), and
 * posts review progress and live graphs back as `knowledge.event`s.
 *
 * Also holds the focus `builderforce.openKnowledgeGraph` asked for, until the view takes it.
 */

import * as vscode from "vscode";
import { factKeyOf, type Finding, type KnowledgeGraph, type NodeRef } from "@seanhogg/builderforce-memory/knowledge";
import { factRightsCache, humanFactBatch, proposeDomainLayout, readSystems, type FactRightsCache } from "@builderforce/agent-tools/knowledge";
import { openWorkspace } from "../workspace/openWorkspace";
import { SELECTED_TENANT_KEY } from "../project/projectState";
import { getHostKnowledgeIndex } from "./index/hostKnowledgeIndex";
import {
  KNOWLEDGE_EVENT, KNOWLEDGE_SOURCES, type KnowledgeCall, type KnowledgeEvent, type KnowledgeFixResult, type KnowledgeFocusFrame, type KnowledgeScopeRow,
} from "./knowledgeProtocol";
import { KnowledgeViewLoads } from "./knowledgeViewLoads";
import { KnowledgeFixSession } from "./knowledgeFixSession";
import { createLoadTrace, type TracedCall, type TraceFields } from "./knowledgeLoadTrace";
import { workspaceKey } from "./knowledgeLastSeen";
import { KnowledgeLastSeenHost } from "./knowledgeLastSeenHost";
import { vscodeFixPorts } from "./knowledgeFixesHost";
import { rootHistory } from "./knowledgeHistory";
import { pinpointRoot } from "./knowledgePinpointHost";
import { retryRootSync, rootRunTraces, rootSyncStatus } from "./knowledgeSync";
import { KnowledgeSourceWatcher } from "./knowledgeSourceWatcher";
import { BridgeTraces } from "./knowledgeBridgeTraces";
import { rootSymbols, SymbolsGate } from "./knowledgeSymbols";
import { openSource, readSource, readSourceAt } from "./sourcePort";
import { knowledgeDossierOp } from "./dossier/dossierHost";
import { tryRequestOf } from "./knowledgeTryRequestHost";
import { rootById, type KnowledgeRoot } from "./knowledgeRoots";
import { baselineOf, isGraph, scopeRows, targetRows, workspaceRoots } from "./knowledgeScopeRows";
import { KnowledgeReviewSessions } from "./knowledgeReviewSessions";
import { excludeFromReview } from "./knowledgeExclude";
import { rootIgnoreFile } from "./knowledgeFs";
import { duringReview, isRootReviewing } from "./knowledgeReplica";
import { nodeDomainPorts, organizeDomains, planDomainMoves, rootDomainInput, rootDomainLayout } from "./knowledgeDomains";
import { fixText } from "./knowledgeFixText";
import { subscribeLiveGraph } from "./knowledgeLive";
import { LastBuiltCounts } from "./lastBuiltCounts";
import { visualizerSessions } from "./visualizerSession";
import { onIndexLevel, preemptBackground, requestL3, withdrawL3Request } from "./indexLevels";
import { vacuumSettled } from "./vacuumRunning";
import { notReviewedHere } from "./knowledgeNotHere";
import { assertWritable, packRootGraph, readOnlyPack } from "./packs/packRoots";
import { linkedKnowledgeClient, linkedProject, loadGraph, log, openRoot, rootKnowledgeFiles, workspaceFolders, type GraphQuery } from "./knowledgeService";
import { getRun, listRuns } from "./review/reviewRuns";
import { DEFAULT_KEEP, isKeep } from "./review/reviewSchedule";
import { notRunningStatus } from "./review/reviewScheduleStatus";
import { onUnattendedRun } from "./review/reviewRunBroadcast";
import { activeReviewSchedule, scheduleDiagnosticsOf } from "./review/reviewScheduleHost";
import { journalTail } from "./knowledgeJournal";
import { hostHeapLine } from "../diagnostics/hostHeapLine";
import { assertHostMemoryResampled } from "./hostMemoryLow";
import { createAgentRuns, type AgentRuns } from "./agentRuns";
import { beginRootLoad } from "./rootLoads";
import { localBrainApplication } from "../localFirst/localFirstStore";

/** Search hits the view shows at most. */
const SEARCH_HITS = 20;

/** A graph's counts for the trace: what was read, never the graph itself. */
const graphFields = (g: KnowledgeGraph): TraceFields => ({
  nodes: g.nodes.length, edges: g.edges.length, sources: g.stats.sources, ...(g.stats.truncated ? { truncated: true } : {}),
});

let pendingFocus: KnowledgeFocusFrame | null = null;

/** `builderforce.openKnowledgeGraph` → the view, whenever it next mounts or listens. */
export function setPendingKnowledgeFocus(frame: KnowledgeFocusFrame): void {
  pendingFocus = frame;
}

export interface KnowledgeBridgeHost {
  ctx: vscode.ExtensionContext;
  post(msg: unknown): void;
  /** Posts and resolves when the webview took the message (the parts' backpressure); `post` is used when absent. */
  postAwaited?(msg: unknown): PromiseLike<boolean>;
}

export class KnowledgeBridge implements vscode.Disposable {
  private readonly reviews: KnowledgeReviewSessions;
  /** Stops listening for the run records of reviews the schedule runs. */
  private readonly stopUnattended: () => void;
  private readonly live = new Map<string, () => void>();
  /** Watches the data-source files of every root whose sync status the view read; posts a `knowledge.sources` frame on a change. */
  private readonly sources = new KnowledgeSourceWatcher((rootId) => this.host.post({ type: KNOWLEDGE_SOURCES, rootId }));
  /** The Traces row's Turn on / Stop: the extension's one trace recording, listened to (never owned) by this panel. */
  private readonly traces = new BridgeTraces((rootId) => this.host.post({ type: KNOWLEDGE_SOURCES, rootId }));
  /** One symbols read per root at a time; an identical request shares the answer on its way. */
  private readonly symbolsGate = new SymbolsGate();
  /** The root the view last loaded — whose facts a fact action is about. */
  private lastRoot: string | undefined;
  /** The scopes the view last listed: written beside the graph the next open paints first. */
  private lastScopes: KnowledgeScopeRow[] | undefined;
  /** The timings of the calls the view's first paint waits on (the Diagnostics' First load section, `loadTrace`). */
  private readonly trace = createLoadTrace({ log: (line) => this.seen.note("timing", line) });
  /** The last-seen file and the persisted rolling log (global storage): its tail rides `loadTrace` into Copy diagnostics. */
  private readonly seen: KnowledgeLastSeenHost;
  /** The forwarded graph load and last-seen read (parts to the webview) with the host's notes around them. */
  private readonly viewLoads: KnowledgeViewLoads;
  /** How the view last loaded each root; Live's refresh repeats it. */
  private readonly loadedBy = new Map<string, GraphQuery>();
  /** The counts of the last graph built per root: the sync status reads them instead of building one. */
  private readonly built = new LastBuiltCounts();
  /** Delete rights per root, read once per graph version (the facts endpoint's viewer + authors). */
  private readonly rights: FactRightsCache = factRightsCache(async (rootId) => (await linkedKnowledgeClient(this.secrets)?.facts(rootId)) ?? null);
  /** The recent local agent runs and their findings (PRD 46), memoised per chat; the linked project's chats only. */
  private agentRunsMemo: AgentRuns | undefined;
  private get agentRuns(): AgentRuns {
    return (this.agentRunsMemo ??= createAgentRuns(localBrainApplication(this.host.ctx).persistence, () => linkedProject()?.id));
  }

  /** Apply, undo and check of a fix: the trust gate, the once-per-root confirmation, the per-root lock. */
  private readonly fixes = new KnowledgeFixSession({
    trusted: () => vscode.workspace.isTrusted,
    untrustedError: () => new Error(vscode.l10n.t("Trust this workspace before applying or checking a fix.")),
    confirmScripts: async (rootId) => (await vscode.window.showWarningMessage(
      vscode.l10n.t("Run this project's scripts (the fix tool, type check, tests, knip re-scan) in {0}? They run with your environment, including your credentials.", this.rootOf(rootId).rootPath),
      { modal: true },
      vscode.l10n.t("Run scripts"),
    )) !== undefined,
    declinedError: () => new Error(vscode.l10n.t("The scripts were not run.")),
    fixPorts: vscodeFixPorts,
  });

  constructor(private readonly host: KnowledgeBridgeHost) {
    this.seen = new KnowledgeLastSeenHost(host.ctx.globalStorageUri.fsPath, () => this.lastSeenKey());
    this.viewLoads = new KnowledgeViewLoads({
      secrets: host.ctx.secrets, post: (frame) => (host.postAwaited ?? host.post).call(host, frame), seen: this.seen, built: this.built, rights: this.rights,
      scopes: async () => this.lastScopes ?? scopeRows(host.ctx.workspaceState, host.ctx.secrets),
    });
    this.reviews = new KnowledgeReviewSessions(host.ctx.secrets, (e) => this.event(e), `BuilderForce for VS Code ${host.ctx.extension.packageJSON.version as string}`);
    // A review the schedule runs has no webview of its own: its run records reach this panel here, so its Reviews tab and chip follow it.
    this.stopUnattended = onUnattendedRun((run) => this.event({ stream: "unattended", type: "run", run }));
  }

  private event(event: KnowledgeEvent): void {
    // Wrapped, never spread: the event's own `type` must not re-address the frame.
    this.host.post({ type: KNOWLEDGE_EVENT, event });
  }

  private get secrets(): vscode.SecretStorage {
    return this.host.ctx.secrets;
  }

  /** One call's answer (the caller responds with it, or with the error). */
  async handle(call: KnowledgeCall): Promise<unknown> {
    assertWritable(call, this.lastRoot);
    switch (call.op) {
      case "scopes": return this.trace.run("scopes", undefined, async () => (this.lastScopes = await scopeRows(this.host.ctx.workspaceState, this.secrets)), (rows) => ({ count: rows.length }));
      // Asked as parts: the graph worker reads the file and the host parses nothing (`knowledgeViewLoad.ts`).
      case "lastSeen": {
        const { loadId } = call;
        if (!loadId) throw new Error("knowledge lastSeen needs a loadId");
        return this.trace.run("lastSeen", undefined, (traced) => this.viewLoads.lastSeen(loadId, traced), () => ({}));
      }
      case "load": return this.trace.run("load", call.rootId, (traced) => this.load(call, traced), (answer) => (isGraph(answer) ? graphFields(answer) : {}));
      case "loadTrace": return {
        ...this.trace.snapshot(), log: await this.seen.logTail(), journal: journalTail(80), schedule: scheduleDiagnosticsOf(this.lastRoot),
        heap: await hostHeapLine(this.host.ctx.globalStorageUri.fsPath),
      };
      case "targets": return targetRows();
      case "plan": this.reviews.planOver(call.req, call.stream); return null;
      case "run": return { started: this.reviews.start(call.reviewId) };
      case "stop": this.reviews.stop(call.reviewId); return null;
      case "discard": this.reviews.discard(call.reviewId); return null;
      case "search": {
        const index = await getHostKnowledgeIndex(call.rootId);
        return (await index.search(call.q, SEARCH_HITS)).map((h) => ({ ref: h.id, score: h.score, tier: h.tier }));
      }
      case "live": {
        // The view's Run on a root: from here the root RUNS (its session starts the background indexer and the save re-seed)
        // and the view hears deltas only. Only a root an open workspace folder holds runs; a stale id starts nothing.
        this.live.get(call.stream)?.();
        const { rootId, stream } = call;
        this.seen.note("run", `live start root=${rootId} stream=${stream}`);
        if (!rootById(rootId, workspaceFolders())) return null;
        visualizerSessions.start(rootId);
        const stopGraph = subscribeLiveGraph(this.secrets, rootId, {
          onPatch: (patch) => this.event({ stream, type: "patch", patch }),
          // The refresh is built in the worker and forwarded part by part: this host never holds the graph.
          forwarded: this.viewLoads.liveForwarded(rootId, stream, (e) => this.event(e)),
        }, (id) => this.loadedBy.get(id));
        // The indexer's level rides the same stream (PRD 41 B6); running the view is THE on-demand ask for L3, withdrawn on unlive.
        const stopLevel = onIndexLevel(rootId, (status) => this.event({ stream, type: "level", status }));
        void requestL3(rootId).catch((error: unknown) => log("L3 request", error));
        this.live.set(stream, () => { stopGraph(); stopLevel(); withdrawL3Request(rootId); visualizerSessions.stop(rootId); });
        return null;
      }
      case "unlive": this.live.get(call.stream)?.(); this.live.delete(call.stream); return null;
      case "remember": return this.remember(call.rootId, call.ref, call.content);
      case "factActions": return { canDelete: await this.canDelete(call.ref) };
      case "deleteFact": return this.deleteFact(call.ref);
      case "baseline": return this.trace.run("baseline", call.rootId, () => baselineOf(this.secrets, call.rootId), (b) => graphFields(b.graph as KnowledgeGraph));
      case "compose": await openWorkspace(this.host.ctx, { kind: "seed", text: call.text, ...(call.send ? { send: true } : {}) }); return null;
      case "takeFocus": { const focus = pendingFocus; pendingFocus = null; return focus; }
      case "pinpoint": return pinpointRoot(this.secrets, this.rootOf(call.rootId), call.image);
      case "history": return rootHistory(this.rootOf(call.rootId).rootPath, call.rootId, { onWarn: (m) => log("history", m) });
      case "syncStatus": return this.trace.run("syncStatus", call.rootId, async () => {
        const root = this.rootOf(call.rootId);
        // The first status read of a root starts watching its sources (idempotent); a root that does not resolve threw above and watches nothing.
        this.sources.attach(call.rootId, root.rootPath);
        return this.traces.withState(call.rootId, await rootSyncStatus(this.secrets, root, { lastBuilt: () => this.built.get(call.rootId) }));
      });
      case "runTraces": return this.trace.run("runTraces", call.rootId, async () => rootRunTraces(this.rootOf(call.rootId)));
      case "recordTraces": return this.trace.run("recordTraces", call.rootId, async () => this.traces.record(call.rootId, this.rootOf(call.rootId).rootPath));
      case "stopRecording": this.rootOf(call.rootId); this.traces.stop(call.rootId); return null;
      case "retrySync": await retryRootSync(this.secrets, this.rootOf(call.rootId)); return null;
      case "applyFix": return this.applyFix(call.rootId, call.finding);
      case "runFixCheck": return this.fixes.check(call.rootId, this.rootOf(call.rootId).rootPath, call.check, call.finding, call.partnerTests);
      case "previewFix": return this.fixes.preview(call.rootId, this.rootOf(call.rootId).rootPath, call.finding);
      case "undoFix": return this.fixes.undo(call.rootId, this.rootOf(call.rootId).rootPath, call.fixId);
      case "cancelFixCheck": this.fixes.cancel(call.rootId); return null;
      case "tryRequest": return tryRequestOf(call.req);
      case "runs": return listRuns(rootKnowledgeFiles(this.rootOf(call.rootId)), call.rootId);
      case "agentRuns": return this.agentRuns.list();
      case "agentRunReport": {
        // The graph root's folder, so the view places an absolute path only under it; a server-only root has none.
        const report = await this.agentRuns.report(call.id);
        const root = call.rootId ? rootById(call.rootId, workspaceFolders())?.rootPath : undefined;
        return report && root ? { ...report, root } : report;
      }
      case "runRecord": return getRun(workspaceRoots().map(rootKnowledgeFiles), call.runId);
      case "stopRun": this.reviews.stopRun(call.runId); return null;
      case "getSchedule": return this.trace.run("getSchedule", call.rootId, async () => activeReviewSchedule()?.status(call.rootId) ?? notRunningStatus(DEFAULT_KEEP));
      case "setSchedule": return this.trace.run("setSchedule", call.rootId, async () => {
        const schedule = activeReviewSchedule();
        if (!schedule) throw new Error(vscode.l10n.t("Scheduled reviews are not running in this window."));
        this.rootOf(call.rootId);
        if (!isKeep(call.keep)) throw new Error(vscode.l10n.t("Unknown review schedule."));
        // The fresh status, the same shape `getSchedule` answers: a choice that cannot run says why on the save itself.
        return schedule.set(call.rootId, call.keep);
      });
      case "excludeFromReview": {
        const root = this.rootOf(call.rootId);
        const open = openRoot(this.secrets, root);
        // A background indexer pass is not "a review running": it stops first, and is held off until this write ends.
        await vacuumSettled(root.folderPath);
        const release = await preemptBackground(call.rootId);
        try {
          await excludeFromReview({
            rootId: call.rootId, path: call.path, file: rootIgnoreFile(root.rootPath), isReviewing: isRootReviewing,
            copies: async () => (await readSystems(open.manifest, call.rootId)).flatMap((s) => (s.copyOf !== undefined ? [s.path] : [])),
            hold: (run) => duringReview(call.rootId, open.files, undefined, run),
          });
        } finally {
          release();
        }
        return null;
      }
      case "domains": {
        const root = this.rootOf(call.rootId);
        return rootDomainLayout(await this.wholeGraph(call.rootId), call.rootId, call.folder, root.rootPath);
      }
      case "organizeDomains": return this.organizeDomains(call.rootId, call.folder, call.accept);
      case "symbols": {
        const rootPath = this.rootOf(call.rootId).rootPath;
        // Traced, so the alias load (`aliases`) is a named phase of the call.
        return this.trace.run("symbols", call.rootId, (traced) =>
          this.symbolsGate.run(call.rootId, call.fileRefs, (refs) => rootSymbols(rootPath, call.rootId, refs, undefined, undefined, traced.timer)),
          (records) => ({ count: records.length }));
      }
      // The code band: the root must be open here (`rootOf` throws); the path and lines are checked in `sourcePort.ts`.
      case "readSource": return readSource(this.rootOf(call.rootId), call.path, call.startLine, call.endLine);
      case "readSourceAt": return readSourceAt(this.rootOf(call.rootId), call.path, call.rev, call.startLine, call.endLine);
      case "dossier": case "takeView": return knowledgeDossierOp(call);
      case "openSource": return openSource(this.rootOf(call.rootId), call.path, call.startLine, call.endLine);
    }
  }

  /** The root the view last loaded, when an open workspace folder holds it (the editor feed's root). */
  loadedRoot(): KnowledgeRoot | undefined {
    return this.lastRoot ? rootById(this.lastRoot, workspaceFolders()) : undefined;
  }

  /** One root's graph: a pack's, this machine's, the server's (a root no folder here holds), or "not reviewed here"; each branch a timed phase. */
  private async load(call: Extract<KnowledgeCall, { op: "load" }>, traced: TracedCall): Promise<unknown> {
    this.lastRoot = call.rootId;
    const query: GraphQuery = { ...(call.focus ? { focus: call.focus } : {}), ...(call.maxNodes ? { maxNodes: call.maxNodes } : {}) };
    traced.set({ focus: !!call.focus, ...(call.maxNodes ? { maxNodes: call.maxNodes } : {}) });
    this.loadedBy.set(call.rootId, query);
    const pack = readOnlyPack(call.rootId);
    traced.set({ via: pack ? "pack" : "local" });
    // A newer load of the same root stops the one running (`rootLoads.ts`), so loads never queue up in the graph worker.
    const build = beginRootLoad(call.rootId);
    try {
      if (pack) {
        // The ONE load the HOST builds (a pack's graph is read here, not in the worker), so it is the one the heap gate guards
        // (`hostHeapBudget.ts`): a host past its budget does not build it, and says why. The ordinary view load builds in the
        // graph worker and forwards parts, so it is never gated (a gate there would make the view unopenable on an idle host).
        await assertHostMemoryResampled("pack.load");
        const graph = await traced.timer.phase("pack", () => packRootGraph(pack, query));
        traced.timer.phase("hostState", () => {
          this.rights.loaded(call.rootId, graph?.scope.digest);
          if (graph && !call.focus) this.built.note(call.rootId, graph);
        });
        return graph;
      }
      // The view asked for the graph as parts: the worker's parts go straight to the webview (`knowledgeViewLoads.ts`), so this
      // host never assembles the payload; a reopen on the current version is answered `unchanged`.
      if (!call.loadId) throw new Error("knowledge load needs a loadId");
      const forwarded = await this.viewLoads.load(
        { rootId: call.rootId, query, focus: !!call.focus, loadId: call.loadId, ...(call.knownVersion ? { knownVersion: call.knownVersion } : {}) },
        traced, build.signal,
      );
      if (forwarded) return forwarded;
    } finally {
      build.end();
    }
    // A root listed from the project that no folder here holds (a teammate's, an uploaded pack): no local tree to
    // draw from, so the server's graph is shown read-only (PRD 41 A7 rule 3). Never for a folder open here.
    const server = rootById(call.rootId, workspaceFolders()) ? undefined : linkedKnowledgeClient(this.secrets);
    if (server) {
      traced.set({ via: "server" });
      return traced.timer.phase("server", () => server.graph(call.rootId, query).catch(() => null));
    }
    traced.set({ via: "not-here" });
    return traced.timer.phase("notHere", () => notReviewedHere(this.secrets, call.rootId));
  }

  /** The last-seen file's key: this workspace's folders under the acting tenant + linked project ("local" when unlinked). */
  private lastSeenKey(): string {
    const project = linkedProject();
    const tenant = this.host.ctx.globalState.get<number>(SELECTED_TENANT_KEY);
    return workspaceKey(workspaceFolders(), project ? `${tenant ?? "none"}:${project.id}` : "local");
  }

  private rootOf(rootId: string): KnowledgeRoot {
    const root = rootById(rootId, workspaceFolders());
    if (!root) throw new Error(vscode.l10n.t("This folder is not open in the workspace."));
    return root;
  }

  /** The root's whole stored graph (no node cap: a truncated graph would propose a partial layout). */
  private async wholeGraph(rootId: string): Promise<KnowledgeGraph> {
    const graph = await loadGraph(this.secrets, rootId);
    if (!graph) throw new Error(fixText.domainsNoGraph());
    return graph;
  }

  /** Applies the accepted domains of the host's own recomputed proposal; undone by `undoFix`. */
  private async organizeDomains(rootId: string, folder: string, accept: string[]): Promise<KnowledgeFixResult> {
    const root = this.rootOf(rootId);
    if (isRootReviewing(rootId)) throw new Error(vscode.l10n.t("A review of this folder is already running."));
    const input = await rootDomainInput(await this.wholeGraph(rootId), rootId, folder, root.rootPath);
    const plan = planDomainMoves(input, proposeDomainLayout(input), accept);
    const files = new Set(input.files);
    return this.fixes.applyMoves(rootId, root.rootPath, input.folder, plan.wanted, async (ports) => {
      const move = ports.move;
      if (!move) throw new Error(fixText.gitFailed("mv", ""));
      await organizeDomains(nodeDomainPorts(root.rootPath, move), plan, files);
    });
  }

  private applyFix(rootId: string, finding: Finding): Promise<KnowledgeFixResult> {
    return this.fixes.apply(rootId, this.rootOf(rootId).rootPath, finding);
  }

  private async remember(rootId: string, ref: string, content: string): Promise<null> {
    const root = rootById(rootId, workspaceFolders());
    // Local first: the fact lands in the local store and, when linked, is queued for the project.
    const store = root ? openRoot(this.secrets, root).store : undefined;
    if (!store) throw new Error(vscode.l10n.t("This folder is not open in the workspace."));
    const scope = (await store.scopes()).find((s) => s.rootId === rootId) ?? { rootId, title: root?.title ?? rootId, packs: [] };
    await store.write(humanFactBatch({ scope, ref, content }));
    this.rights.invalidate(rootId);
    return null;
  }

  /**
   * The server's rule (PRD 38 §8.3, agent-tools `factRights`): admin, author, or an
   * authorless fact — only on the platform, where Delete exists. One facts read per graph
   * version, never one per click.
   */
  private async canDelete(ref: string): Promise<boolean> {
    const key = factKeyOf(ref as NodeRef);
    if (!key || !this.lastRoot || !linkedKnowledgeClient(this.secrets)) return false;
    return this.rights.canDelete(this.lastRoot, key);
  }

  private async deleteFact(ref: string): Promise<null> {
    const key = factKeyOf(ref as NodeRef);
    const client = linkedKnowledgeClient(this.secrets);
    if (!key || !client) throw new Error(vscode.l10n.t("Only a fact on the linked project can be deleted."));
    await client.deleteFact(key);
    if (this.lastRoot) this.rights.invalidate(this.lastRoot);
    return null;
  }

  dispose(): void {
    this.stopUnattended();
    for (const stop of this.live.values()) stop();
    this.live.clear();
    this.sources.dispose();
    this.traces.dispose();
    this.reviews.dispose();
    this.fixes.dispose();
  }
}
