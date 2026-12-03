/**
 * The knowledge view's FORWARDED load (AE-G077 Phase 4): what `load` does when the webview asks for its graph as parts
 * (`loadId`). The graph worker builds; the host answers with the worker's own bounded parts, handed to the webview as
 * `knowledge.graphPart` frames while they arrive, and with the head that completes them. The host never concatenates, assembles
 * or parses the payload (it used to build an 11 MB object on its heap on every open), and a reopen that already holds the
 * current version gets `unchanged` and nothing else.
 *
 * The head carries how many items of each array were sent (`parts`), counted here as the parts pass, so the webview that
 * assembles them fails loudly when one never arrived.
 *
 * The last-seen file is written by the worker in the same build (as a delta, `knowledgeLastSeen.ts`), AFTER the answer; this
 * module hands the worker's report of that write to `onLastSeen`. Never imports the bridge.
 */

import type * as vscode from "vscode";
import type { LoadTimer } from "./knowledgeLoadTrace";
import { boundsLine, boundsOf } from "./graphBudget";
import type { ViewBuildAnswer, ViewGraphSummary } from "./graphBuildProtocol";
import { lastSeenOffThread, viewGraphOffThread, type PartSink } from "./graphWorker";
import type { LastSeenWriteReport } from "./knowledgeLastSeen";
import {
  KNOWLEDGE_GRAPH_PART, type KnowledgeForwardedGraph, type KnowledgeForwardedLastSeen, type KnowledgeGraphPartFrame, type KnowledgeGraphUnchanged,
  type KnowledgePartCounts, type KnowledgeScopeRow,
} from "./knowledgeProtocol";
import { graphInputs, type GraphQuery } from "./knowledgeService";

export interface ForwardedLoadCall {
  rootId: string;
  query: GraphQuery;
  /** The webview's id for this load: its parts are collected under it. */
  loadId: string;
  /** The version the webview holds for this root and query. */
  knownVersion?: string;
  /** A FULL load (no focus) writes the last-seen file, in the worker: where, under which key, with which scopes. */
  lastSeen?: { storageDir: string; key: string; scopes: KnowledgeScopeRow[] };
  /** Told how the worker's last-seen write ended (after the load answered). */
  onLastSeen?: (report: LastSeenWriteReport) => void;
}

export interface ForwardedLoadHost {
  secrets: vscode.SecretStorage;
  /** Posts one frame; may return the post's promise (the webview taking it), which the load waits for. */
  post(frame: { type: typeof KNOWLEDGE_GRAPH_PART } & KnowledgeGraphPartFrame): void | PromiseLike<unknown>;
  onNearDuplicates?(pairs: number): void;
}

/** What a forwarded load answered, for the bridge: the reply the webview gets, and what the host notes of the graph. */
export type ForwardedLoad =
  | { kind: "none" }
  | { kind: "unchanged"; reply: KnowledgeGraphUnchanged }
  | { kind: "graph"; reply: KnowledgeForwardedGraph; summary: Extract<ViewBuildAnswer, { unchanged: false }>["summary"] };

/** What a forwarded last-seen read answered: nothing remembered (and why), or the reply the webview gets and the worker's summary. */
export type ForwardedLastSeenRead =
  | { kind: "miss"; reason: string }
  | { kind: "seen"; reply: KnowledgeForwardedLastSeen; summary: ViewGraphSummary };

/** A sink that posts each part as a frame under `loadId` and counts the items sent per array key. */
function countingSink(post: ForwardedLoadHost["post"], loadId: string): { sink: PartSink; counts: () => KnowledgePartCounts } {
  const counts: KnowledgePartCounts = {};
  return {
    sink: (part) => {
      counts[part.key] = (counts[part.key] ?? 0) + part.items.length;
      return post({ type: KNOWLEDGE_GRAPH_PART, loadId, part });
    },
    counts: () => ({ ...counts }),
  };
}

/**
 * The last-seen file's read, forwarded: the graph worker reads the file and its delta log, the remembered graph's parts go to the
 * webview as they arrive, and the host parses nothing. `loadId` names the parts.
 */
export async function readLastSeenForwarded(
  host: Pick<ForwardedLoadHost, "post">, target: { storageDir: string; key: string; loadId: string }, timer: LoadTimer, signal?: AbortSignal,
): Promise<ForwardedLastSeenRead> {
  const { sink, counts } = countingSink(host.post, target.loadId);
  const answer = await timer.phase("read", () => lastSeenOffThread(target, sink, signal, timer));
  if ("miss" in answer) return { kind: "miss", reason: answer.miss };
  const { head, summary } = answer;
  return {
    kind: "seen", summary,
    reply: { forwardedLastSeen: { loadId: target.loadId, scopes: summary.seen?.scopes ?? [], rootId: summary.seen?.rootId ?? head.scope.rootId, head, parts: counts() } },
  };
}

/** Loads one root's view graph by forwarding (see the header). `none`: this machine holds no review of the root. */
export async function loadForwarded(host: ForwardedLoadHost, call: ForwardedLoadCall, timer: LoadTimer, signal?: AbortSignal): Promise<ForwardedLoad> {
  const inputs = await graphInputs(host.secrets, call.rootId, call.query, timer, host.onNearDuplicates);
  if (!inputs) return { kind: "none" };
  const { sink, counts } = countingSink(host.post, call.loadId);
  const answer = await timer.phase("build", () => viewGraphOffThread(
    { ...inputs, ...(call.knownVersion ? { knownVersion: call.knownVersion } : {}), ...(call.lastSeen ? { lastSeen: call.lastSeen } : {}), ...(call.onLastSeen ? { onLastSeen: call.onLastSeen } : {}) },
    sink,
    signal,
    timer,
  ));
  if (!answer) return { kind: "none" };
  if (answer.unchanged) return { kind: "unchanged", reply: { unchanged: { version: answer.version } } };
  // What the bound cut (graphBudget.ts, applied IN the worker) goes in the load's trace entry, as for every other load.
  const bounds = boundsOf(answer.head);
  if (bounds) timer.note?.({ bounds: boundsLine(bounds), boundReasons: bounds.reasons });
  return { kind: "graph", reply: { forwardedGraph: { loadId: call.loadId, head: answer.head, version: answer.summary.version, parts: counts() } }, summary: answer.summary };
}
