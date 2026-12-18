/**
 * THE ON-PREM KNOWLEDGE HOST (PRD 38 §4.7, on-prem / container row) — ports only, the same
 * review composition the editor runs (`@builderforce/agent-tools/knowledge` `reviewRunner`):
 *
 *   source     — the container fs (`containerKnowledgeFs.ts`), the ONE walker;
 *   store      — the workspace folder's LOCAL store (`onPremReplica.ts`), replicated to the
 *                project the host is linked to as one pack (`@builderforce/knowledge-client`
 *                with this agent's key, through the agent-host door) — on-prem
 *                has no local-only mode: unlinked, it offers no review;
 *   review     — the agent runtime: the on-prem symbol index, the code pack's analyzers
 *                through this runtime's shell (the snapshot uploaded, `PUT …/code-analysis`),
 *                the platform's routed judgement, the knowledge index's `similar`;
 *   graph      — the web canvas's `knowledge` surface, linked from the answer.
 *
 * The rows themselves (`/review`, `/graph`) are the shared ones; this file supplies the
 * host half and merges them into the on-prem PreFetch port.
 */

import path from "node:path";
import { basename, resolve } from "node:path";
import { realpath, stat } from "node:fs/promises";
import type { CapabilityProvider } from "@builderforce/agent-tools";
import { gitHistoryPort } from "@builderforce/agent-tools/node-git-history.js";
import { gitBlobId, walkGitIndexHints } from "@builderforce/agent-tools/node-knowledge-store.js";
import {
  claimSimilarity, indexedSymbolSource, planKnowledgeReviewDetail,
  reviewIndexPort, reviewPacks, rootModuleResolution, runKnowledgeReview, watchFileEdits, workspaceCodeAnalyzers, createFsDirectorySource,
  type KnowledgeReviewPorts, type PumpSource,
} from "@builderforce/agent-tools/knowledge/index.js";
import { withFsDocumentText } from "@builderforce/agent-tools/documents.js";
import {
  graphShown, knowledgeSurfaceQuery, readPartitions, withKnowledgeRows, type KnowledgeRowsHost,
} from "@builderforce/agent-tools/prefetch/index.js";
import { createKnowledgeClient, type AnalysisSnapshotPayload, type KnowledgeClient } from "@builderforce/knowledge-client";
import { defineRegistry, type PrefetchPort } from "@builderforce/prefetch";
import { repoMapPort } from "@builderforce/code/graph";
import { readSharedEnvVar } from "../../infra/env-file.js";
import { logDebug } from "../../logger.js";
import { getKnowledgeLoopService } from "../../infra/knowledge-loop.js";
import { authHeaders, type ProjectEvermindSyncConfig } from "../../infra/project-evermind-sync.js";
import { normalizeBaseUrl } from "../../utils/normalize-base-url.js";
import { onPremSymbolIndex } from "../on-prem-symbol-index.js";
import { containerKnowledgeFs } from "./containerKnowledgeFs.js";
import { loggedFallback } from "./loggedFallback.js";
import {
  closeOnPremManifests, drainAfterReview, onPremPumpSource, onPremReplicaHost, onPremRootPorts, resumeQueuedReplicas,
} from "./onPremReplica.js";
import { getHostKnowledgeIndex } from "./index/onPremKnowledgeIndex.js";
import { onPremLegacyRootId, onPremRootId } from "./index/onPremRootId.js";

const DEFAULT_WEB_URL = "https://builderforce.ai";
/** The agent-host key door the knowledge routes are mounted under (the API's `agentHostDoor`). */
const AGENT_DOOR_BASE_PATH = "/api/agent/projects";

/** The project link `onPremKnowledgeClient` needs — the knowledge loop's config. */
export type OnPremKnowledgeLink = Pick<ProjectEvermindSyncConfig, "gatewayUrl" | "apiKey" | "agentHostId" | "projectId">;

/**
 * The platform client for this host's project, with the agent's key; undefined when unlinked.
 * It speaks through the agent-host door (`/api/agent/projects`, `Bearer` + `X-AgentHost-Id`)
 * — the tenant door under `/api/projects` takes a person's JWT only. The link is the SAME
 * one the facts and Evermind syncs use (`KnowledgeLoopService.projectEvermindConfig`), with
 * the same headers (`authHeaders`), never a second read of the environment.
 */
export function onPremKnowledgeClient(
  link: OnPremKnowledgeLink | null = getKnowledgeLoopService()?.projectEvermindConfig() ?? null,
): { client: KnowledgeClient; projectId: number } | undefined {
  if (!link) return undefined;
  const origin = normalizeBaseUrl(link.gatewayUrl);
  const client = createKnowledgeClient({
    projectId: link.projectId,
    basePath: AGENT_DOOR_BASE_PATH,
    fetch: (path, init) => fetch(`${origin}${path}`, {
      ...init,
      headers: { ...(init?.headers as Record<string, string> | undefined), ...authHeaders(link) },
    }),
  });
  return { client, projectId: link.projectId };
}

/** Where the web app is — the graph is drawn there for an on-prem run. */
function webBaseUrl(): string {
  return (process.env.BUILDERFORCE_WEB_URL?.trim() || readSharedEnvVar("BUILDERFORCE_WEB_URL")?.trim() || DEFAULT_WEB_URL).replace(/\/+$/, "");
}

/** The web canvas's `knowledge` surface for the project (the project route opens its board there), focused on `focus` as the surface reads it. */
export function knowledgeSurfaceUrl(projectId: number, focus: readonly string[] = []): string {
  return `${webBaseUrl()}/projects/${projectId}?${knowledgeSurfaceQuery(focus)}`;
}

/** The workspace-relative form of `target`, or undefined when it lies outside the workspace (another drive included). */
export function insideWorkspace(root: string, target: string, p: Pick<typeof path, "relative" | "isAbsolute" | "sep"> = path): string | undefined {
  const rel = p.relative(root, target);
  if (p.isAbsolute(rel) || rel === ".." || rel.startsWith(`..${p.sep}`)) return undefined;
  return rel.split(p.sep).join("/");
}

/** `target`'s real path when it is inside the workspace once symlinks are resolved on both; undefined otherwise (a missing target included). */
export async function realPathWithin(root: string, target: string): Promise<string | undefined> {
  try {
    const [realRoot, realTarget] = await Promise.all([realpath(root), realpath(target)]);
    return insideWorkspace(realRoot, realTarget) !== undefined ? realTarget : undefined;
  } catch {
    return undefined;
  }
}

async function isFolder(path: string): Promise<boolean> {
  return stat(path).then((s) => s.isDirectory(), () => false);
}

/** The real path of `target` when it is a folder inside the workspace once symlinks are resolved on both; undefined otherwise (outside it, missing, or no longer a folder). */
async function reviewableFolder(root: string, target: string): Promise<string | undefined> {
  const real = await realPathWithin(root, target);
  return real !== undefined && (await isFolder(real)) ? real : undefined;
}

/** Reviewed roots whose files are watched, so an edit marks what was judged from it stale (§5.2). */
const watchedRoots = new Map<string, () => void>();
let stopAtExit = false;

/** Stops every folder watch (shutdown; tests). */
export function stopKnowledgeWatchers(): void {
  for (const stop of watchedRoots.values()) stop();
  watchedRoots.clear();
}

/**
 * After a review: watch the root, applying the shared stale-marking to every file the
 * watcher reports. A root reviewed again gets a fresh watch (the old one is stopped), and
 * all of them stop when the process does.
 */
function keepFresh(rootId: string, rootPath: string, ports: KnowledgeReviewPorts): void {
  watchedRoots.get(rootId)?.();
  watchedRoots.delete(rootId);
  const stop = watchFileEdits({
    rootId,
    rootPath,
    fs: containerKnowledgeFs,
    source: ports.source,
    store: ports.store,
    manifest: ports.manifest,
    // No symbol index: an edited file is read from its NEW content, not from definitions known before the edit.
    packs: reviewPacks({ ...(ports.partitions ? { partitions: ports.partitions } : {}), ...(ports.modules ? { modules: ports.modules } : {}) }),
    onError: loggedFallback("stale marking", undefined),
  });
  if (!stop) return;
  watchedRoots.set(rootId, stop);
  if (!stopAtExit) {
    stopAtExit = true;
    process.once("exit", stopKnowledgeWatchers);
  }
}

export interface OnPremKnowledgeDeps {
  workspaceRoot: string;
  caps: CapabilityProvider;
  linked: { client: KnowledgeClient; projectId: number };
}

export { closeOnPremManifests };

/**
 * The review ports for one folder of the workspace, walked from `rootPath` (its absolute path), and the pump source that
 * sends the root's LOCAL store to the project. The review writes the local store; the replica host uploads it as one pack.
 */
async function reviewPorts(
  deps: OnPremKnowledgeDeps, rel: string, rootId: string, title: string, rootPath: string,
): Promise<{ ports: KnowledgeReviewPorts; pump: PumpSource }> {
  const { workspaceRoot, caps, linked } = deps;
  const partitions = await readPartitions({ caps });
  const symbols = await onPremSymbolIndex(workspaceRoot).filesUnder(rel || undefined).catch(loggedFallback("symbol index", []));
  const index = await getHostKnowledgeIndex(rootId).catch(loggedFallback("knowledge index", undefined));
  const history = await gitHistoryPort(rootPath, { onWarn: (message) => logDebug(`[knowledge] history: ${message}`) });
  // The root's ONE local store and manifest (the review and the folder watch share them); the store
  // replicates to the linked project through the shared host. A root reviewed under its old,
  // name-based id keeps its manifest: migrated on first read.
  const root = onPremRootPorts(workspaceRoot, rootId, onPremLegacyRootId(workspaceRoot, rel));
  await root.migrated; // the legacy import runs before the review reads the local store
  const pump = onPremPumpSource(rootId, root, linked);
  const shared = { store: onPremReplicaHost().replicatedStoreOf(rootId, root.files, root.local, pump, true), manifest: root.manifest };
  const ports: KnowledgeReviewPorts = {
    // pdf/office files are read as the text of their content (the listing hash stays over the bytes).
    source: withFsDocumentText(createFsDirectorySource({
      fs: containerKnowledgeFs, rootPath, rootId, title,
      // The stat manifest and git's clean blob ids: a re-plan re-reads only what changed (PRD 41 B2).
      hashCache: root.hashCache,
      gitHints: (path) => walkGitIndexHints(path),
      gitBlobId,
      // This host hashes with the default digest, so it takes the default rule (`DEFAULT_HASH_RULE`): no `hash`, no `hashRule`.
      onHashCacheError: loggedFallback("stat manifest", undefined),
    }), containerKnowledgeFs, rootPath),
    store: shared.store,
    manifest: shared.manifest,
    partitions,
    symbolsOf: indexedSymbolSource(symbols, rel),
    analyzers: workspaceCodeAnalyzers({
      caps,
      partitions,
      repoGraph: repoMapPort,
      ...(rel ? { path: rel } : {}),
      upload: (sha, snapshot) => linked.client.putAnalysis(sha, snapshot as unknown as AnalysisSnapshotPayload),
      onUploadError: loggedFallback("analysis upload", undefined),
      onWarn: (message) => logDebug(`[knowledge] analysis: ${message}`),
    }),
    judgement: linked.client.judgement,
    ...(history ? { history } : {}),
    rootFiles: { fs: containerKnowledgeFs, rootPath },
    // After the review the root's graph feeds the knowledge index (the shared runner does it).
    index: reviewIndexPort(() => getHostKnowledgeIndex(rootId)),
    // No platformGraph: the server's graph is stale until the drain, so the index is built from the local store.
    onIndexError: loggedFallback("knowledge index update", undefined),
    ...(index ? { similar: claimSimilarity(index, shared.store, rootId) } : {}),
  };
  return { ports, pump };
}

export function onPremKnowledgeRowsHost(deps: OnPremKnowledgeDeps): KnowledgeRowsHost {
  const root = resolve(deps.workspaceRoot);
  const base = onPremRootId(root);
  // Every root whose queue is already bound to this project resumes its pending upload; an unbound root is untouched (no pump before its first local review).
  const replicaHost = onPremReplicaHost();
  void resumeQueuedReplicas(root, base, onPremLegacyRootId(root, ""), deps.linked).catch(loggedFallback("replica resume", undefined));
  return {
    async openReview(dir) {
      const target = resolve(root, dir || ".");
      const rel = insideWorkspace(root, target);
      if (rel === undefined || (await reviewableFolder(root, target)) === undefined) return null;
      const rootId = onPremRootId(root, rel);
      const title = rel ? rel.slice(rel.lastIndexOf("/") + 1) : basename(root) || "workspace";
      // The person confirms after the preview, so both steps check again and walk the resolved folder, not the path a link may have been swapped under.
      const resolveRoot = async (): Promise<string> => {
        const real = await reviewableFolder(root, target);
        if (real === undefined) throw new Error(`There is no folder \`${rel || "."}\` in this workspace to review.`);
        return real;
      };
      return {
        rootId,
        title,
        plan: async (_signal, opts) => planKnowledgeReviewDetail(
          (await reviewPorts(deps, rel, rootId, title, await resolveRoot())).ports,
          opts?.force ? { force: true } : {},
        ),
        async review(plan, signal, opts) {
          const real = await resolveRoot();
          const reviewed = await reviewPorts(deps, rel, rootId, title, real);
          const pump = reviewed.pump;
          // The root's path aliases, read once: the review's extracts and the stale-marking watcher's resolve alike.
          const ports: KnowledgeReviewPorts = { ...reviewed.ports, modules: await rootModuleResolution(reviewed.ports.source, plan) };
          const force = opts?.force === true;
          // The host raises the root's bulk-upload window around the run; the pack goes up once, after it.
          const report = await replicaHost.duringReview(
            rootId, pump.files, pump, () => runKnowledgeReview(ports, { signal, plan, ...(force ? { force: true } : {}) }),
          );
          keepFresh(rootId, real, ports);
          await drainAfterReview(rootId);
          return report;
        },
      };
    },
    // Unlinked hosts offer no review, so the platform's routed judgement is always the call being priced.
    callPrice: () => deps.linked.client.judgeEstimate(),
    rootId: () => base,
    async showGraph(rootId, focus) {
      const url = knowledgeSurfaceUrl(deps.linked.projectId, focus);
      const named = focus.length > 0 ? ` It opens on the project's board, focused on the ${focus.length} file(s) named here.` : "";
      return graphShown(`The knowledge graph of **${rootId}** is on the project's canvas: [Open the knowledge graph](${url}).${named}`, rootId, focus);
    },
  };
}

/** The on-prem port with the knowledge rows merged in, when the host is linked to a project. */
export function withOnPremKnowledgeRows(port: PrefetchPort, deps: Omit<OnPremKnowledgeDeps, "linked">): PrefetchPort {
  const linked = onPremKnowledgeClient();
  if (!linked) return port;
  return withKnowledgeRows(port, onPremKnowledgeRowsHost({ ...deps, linked }), defineRegistry);
}
