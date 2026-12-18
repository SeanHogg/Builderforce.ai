/**
 * The editor's PreFetch REGISTRY and EXECUTORS (docs/done/2026-11.md, deterministic-first PreFetch archive) —
 * split from `vscodePrefetchPort.ts`, which only assembles the port:
 *
 *   - the shared context rows (`agent-tools/prefetch/contextRows.ts`, assembled by `rowsForSurface`),
 *     run by the shared `contextExecutors`, with the editor's memoized computations injected (`whereDefinedOnce`,
 *     `preSearchOnce` — the SAME computation the pack and the participant read, so it never runs twice);
 *     memory is not a gate row — it stays in `runMemory.lookupMemoryAnswer`;
 *   - `knowledge.ask` (`knowledgeAskRow.ts`): the workspace's knowledge index, answering
 *     or — below its learned threshold — riding into the turn as PREFETCH context;
 *   - the SHARED rows and executors (`@builderforce/agent-tools/prefetch` — lint, typecheck,
 *     the code pack's duplicates/cycles/dead code, boundaries, audit, secrets, related
 *     tests, scaffolds, codegen, codemods, formatting), run through the editor's ONE local
 *     capability provider (its shell and repo), exactly as on-prem runs them;
 *   - `diag.typecheck` asks the language servers first (`lspDiagnostics.ts`, injected) and
 *     falls back to the shared `tsc --noEmit` only when no diagnostics are available.
 *
 * No `vscode` import: the editor-only parts are handed in.
 */

import type { CapabilityProvider } from "@builderforce/agent-tools";
import {
  CONTEXT_PREFETCH_BUDGET_MS,
  DIAG_TYPECHECK,
  SHARED_PREFETCH_ROWS,
  seamExecutors,
  rowsForSurface,
  fenced,
  sharedPrefetchExecutors,
  type TotalContextCapabilities,
  type DetectedTools,
  type PrefetchExecHost,
  type ScaffoldTemplates,
} from "@builderforce/agent-tools/prefetch";
import { repoMapPort } from "@builderforce/code/graph";
import { defineRegistry, type PrefetchAction, type PrefetchExecutors } from "@builderforce/prefetch";
import { preSearchOnce, whereDefinedOnce } from "../contextPack/preSearchSource";
import { buildLocalCapabilityProvider } from "../tools/localCapabilities";
import type { Extracted, PartitionRegistry } from "@seanhogg/builderforce-memory/knowledge";
import { buildOffThread } from "../knowledge/graphWorker";
import { knowledgeRootId } from "../knowledge/knowledgeRoots";
import { sharedAnalysis } from "../knowledge/l3SharedAnalysis";
import { KNOWLEDGE_ASK_ROWS, knowledgeAskExecutors } from "./knowledgeAskRow";

/** The most diagnostic lines `diag.typecheck` carries into a turn. */
export const PREFETCH_LIST_CAP_LINES = 200;

/** What the language servers reported: `available` false ⇒ none has the focus files open. */
export type LspDiagnostics = (root: string) => Promise<{ available: boolean; lines: string[]; files?: number }>;

/** The editor's context capabilities: the context pack's own memoized computations, injected into the shared `contextExecutors`. */
function editorContextCapabilities(root: () => string, ownWords: string | undefined): TotalContextCapabilities {
  return {
    whereDefined: async (request) => (await whereDefinedOnce(root(), ownWords ?? request, CONTEXT_PREFETCH_BUDGET_MS)) || undefined,
    preSearch: async (request, signal) => (await preSearchOnce(root(), ownWords ?? request, CONTEXT_PREFETCH_BUDGET_MS, { signal })) || undefined,
  };
}

/** The editor's context executors — the ONE factory both the registry's ids and the port's runners come from. */
function editorContextExecutors(root: () => string, ownWords: string | undefined): PrefetchExecutors {
  return seamExecutors(editorContextCapabilities(root, ownWords));
}

/**
 * The context rows whose executors the editor supplies — DERIVED from the executors `editorPrefetchExecutors` builds
 * (the same factory, `editorContextExecutors`), so a registered row always has a runner.
 */
export const VSCODE_CONTEXT_EXECUTOR_IDS: readonly string[] = Object.keys(editorContextExecutors(() => "", undefined));

/** The shared context rows this surface is offered (`rowsForSurface`), `knowledge.ask`, then the shared ones — one registry, validated once. */
export const VSCODE_PREFETCH_REGISTRY: readonly PrefetchAction[] = defineRegistry([
  ...rowsForSurface("vscode", VSCODE_CONTEXT_EXECUTOR_IDS),
  ...KNOWLEDGE_ASK_ROWS,
  ...SHARED_PREFETCH_ROWS,
]);

/** The knowledge-graph root id of a workspace folder (`knowledge/knowledgeRoots.ts`) — what the Open-in-graph chip's refs name. */
export { knowledgeRootId };

export interface EditorExecutorOptions {
  /** The workspace root, read per call. */
  root: () => string;
  /** The person's own words when the user turn also inlines references. */
  ownWords?: string;
  /** Detected tools (memoised by `detectTools.ts`). */
  tools: () => DetectedTools | undefined;
  /** Root-relative files the person is working in. */
  focusFiles?: () => readonly string[];
  /** The language servers' diagnostics (`lspDiagnostics.ts`); absent ⇒ `tsc` only. */
  diagnostics?: LspDiagnostics;
  /** Starter scaffolds (`@builderforce/ide-templates`). */
  templates?: ScaffoldTemplates;
  /** The capability provider per root; default the editor's local one (`localCapabilities.ts`). */
  caps?: (root: string) => CapabilityProvider;
}

/** One local provider per root, kept for the port's life (it holds no run state). */
function capsCache(build: (root: string) => CapabilityProvider): (root: string) => CapabilityProvider {
  const byRoot = new Map<string, CapabilityProvider>();
  return (root) => {
    let caps = byRoot.get(root);
    if (!caps) byRoot.set(root, (caps = build(root)));
    return caps;
  };
}

/** The shared executors' view of this editor: read per call, so a changed folder is followed. */
function execHost(options: EditorExecutorOptions): PrefetchExecHost {
  const capsFor = capsCache(options.caps ?? ((root) => buildLocalCapabilityProvider(root)));
  return {
    get caps() {
      return capsFor(options.root());
    },
    tools: options.tools,
    repoGraph: repoMapPort,
    get rootId() {
      return knowledgeRootId(options.root());
    },
    // The code actions' analysis runs in the L3 worker, off the extension host's thread. An injected provider (a test's) is not
    // the worker's own local one, so it keeps the in-thread analysis.
    ...(options.caps ? {} : {
      // A worker that fails answers undefined, so the executors' in-thread analysis runs instead.
      analyse: ({ partitions, signal }: { partitions: PartitionRegistry; signal: AbortSignal }) =>
        sharedAnalysis({ folderPath: options.root(), rootId: knowledgeRootId(options.root()), partitions }, { signal }).catch(() => undefined),
      // The code pack's graph over that analysis is built in the graph worker too; a failed build answers nothing (never in this thread).
      codeGraph: ({ extracted, partitions, signal }: { extracted: Extracted[]; partitions: PartitionRegistry; signal: AbortSignal }) =>
        buildOffThread({ kind: "extracted", rootId: knowledgeRootId(options.root()), partitions, extracted }, signal),
    }),
    ...(options.focusFiles ? { focusFiles: options.focusFiles } : {}),
    ...(options.templates ? { templates: options.templates } : {}),
  };
}

export function editorPrefetchExecutors(options: EditorExecutorOptions): PrefetchExecutors {
  const { root, ownWords } = options;
  const shared = sharedPrefetchExecutors(execHost(options));
  const tsc = shared[DIAG_TYPECHECK]!;
  return {
    ...shared,
    ...knowledgeAskExecutors(root, ownWords),
    ...editorContextExecutors(root, ownWords),
    [DIAG_TYPECHECK]: {
      run: async (request, signal) => {
        const lsp = await options.diagnostics?.(root()).catch(() => undefined);
        if (!lsp?.available) return tsc.run(request, signal);
        const where = `${lsp.files ?? 0} open file(s)`;
        const text = lsp.lines.length === 0
          ? `Language servers: no errors or warnings in the ${where}.`
          : fenced(`Language servers: ${lsp.lines.length} problem(s) in the ${where}`, lsp.lines.join("\n"));
        return { actionId: DIAG_TYPECHECK, text, data: { source: "lsp", problems: lsp.lines.length } };
      },
    },
  };
}
