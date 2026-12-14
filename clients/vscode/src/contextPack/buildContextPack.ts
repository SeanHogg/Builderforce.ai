/**
 * The VS Code `ContextSource` (PRD 35 §3.2, §6.10, E2): the task context pack, built
 * ONCE before turn 1 in one parallel fan-out with no model call.
 *
 *   focus files ─┐
 *   chat state ──┤ each part optional, all under ONE deadline (~1.5 s): a slow or failed
 *   git state ───┤ part is left out, never waited on, never a run failure
 *   codemap facts┤ (after focus: the areas come from the focus files)
 *   workspace map┘ (package folders + lockfile roots, cached per session: `workspaceMapScan.ts`)
 *
 * Skipped entirely when the run has no project, names no file and has no open folder. Rendered by the pure
 * `renderContextPack`; the host hands the block to the volatile turn-context seam and
 * the recall hint to Evermind (`BrainRunRequest.recallHint`).
 */

import * as fs from "node:fs/promises";
import type * as vscode from "vscode";
import type { ServedRead } from "@seanhogg/builderforce-brain-embedded";
import { type RepoSymbolsCapability } from "@builderforce/agent-tools";
import { extractSymbols } from "@builderforce/code/parse";
import { recallProjectFacts } from "../bfApi";
import { readChatState } from "./chatStateReads";
import { readCheckoutState } from "./checkoutState";
import { workspaceSymbolIndex } from "../workspace/workspaceSymbols";
import { codemapFactsForRequest, markStaleRemembered, type MarkedRequestFacts } from "./requestAreas";
import { staleNote, staleReferences } from "../memory/memoryStaleness";
import { withinMs } from "./withinMs";
import { workspaceMapFor } from "./workspaceMapScan";
import { extractFocusPaths, isRelativePath, resolveUnderRoot, workspaceRelative } from "./focusPaths";
import {
  FOCUS_INLINE_CHARS,
  contextPackRecallHint,
  renderContextPack,
  type ContextPackChat,
  type ContextPackFocus,
  type ContextPackParts,
  type ContextPackRepo,
} from "./renderContextPack";

/** The whole fan-out's budget. A pack that is late is a pack without that part. */
import { CONTEXT_PACK_DEADLINE_MS } from "./deadline";
export { CONTEXT_PACK_DEADLINE_MS };
/** A file larger than this is not read at all — its outline would not be worth the read. */
const MAX_FOCUS_BYTES = 2_000_000;
/** Code paths the focus files name, at most, in the recall hint — a query, not a listing. */
const MAX_HINT_NAMED_PATHS = 12;

export interface ContextPackInput {
  root: string;
  /** The user's request for this run. */
  request: string;
  projectId?: number;
  /** The run's SERVER chat — null for an unbound chat (no chat state to read). */
  serverChatId: number | null;
  /** The chat's Memory switch: off ⇒ no project facts are read into the pack. */
  memory: boolean;
  /** The run's shared symbol look-up (`requestSymbolLookup`) — the pre-search reads the
   *  same answers; absent ⇒ the workspace index at `root`. */
  symbols?: Pick<RepoSymbolsCapability, "find">;
  /**
   * Repo-relative paths this chat's EARLIER runs changed (the local change-set records —
   * `readLocalChatChangedFiles`). A dirty file in the set is the chat's own work, so the git
   * state does not call it pre-existing. Absent ⇒ every dirty file is listed as pre-existing.
   */
  chatTouchedPaths?: readonly string[];
}

export interface ContextPackResult {
  /** The rendered pack, '' when nothing was gathered. */
  block: string;
  /** Focus paths + top headings, for the Evermind recall query. */
  recallHint: string;
  dropped: string[];
  /** The focus files the block carries whole — recorded as the run's reads (E2 ↔ E1). */
  servedReads: ServedRead[];
}

/** One named file: whole when small, otherwise its outline. undefined = not a readable file. */
export async function loadFocusFile(root: string, candidate: string): Promise<{ focus: ContextPackFocus; text: string } | undefined> {
  const abs = resolveUnderRoot(root, candidate);
  if (!abs) return undefined;
  try {
    const stat = await fs.stat(abs);
    if (!stat.isFile() || stat.size > MAX_FOCUS_BYTES) return undefined;
    const buf = await fs.readFile(abs);
    if (buf.includes(0)) return undefined;
    const text = buf.toString("utf8");
    const rel = workspaceRelative(root, abs);
    const outline = extractSymbols(rel, text).map((s) => ({ heading: s.kind === "heading" ? s.name : `${s.kind} ${s.name}`, line: s.line }));
    return {
      focus: {
        path: rel,
        totalLines: text.split(/\r?\n/).length,
        ...(text.length <= FOCUS_INLINE_CHARS ? { content: text } : {}),
        outline,
      },
      text,
    };
  } catch {
    return undefined;
  }
}

/** Build the pack. undefined when there is nothing to build it from (no project, no file). */
export async function buildContextPack(
  secrets: vscode.SecretStorage,
  input: ContextPackInput,
  deadlineMs: number = CONTEXT_PACK_DEADLINE_MS,
): Promise<ContextPackResult | undefined> {
  const candidates = input.root ? extractFocusPaths(input.request) : [];
  // An open folder alone is enough: its workspace map answers "where do I run this?".
  if (input.projectId == null && candidates.length === 0 && !input.root) return undefined;
  const focusLoad = Promise.all(candidates.map((c) => loadFocusFile(input.root, c))).then((all) => all.filter((f): f is NonNullable<typeof f> => !!f));
  const projectId = input.projectId;
  const startedAt = Date.now();
  const noFacts: MarkedRequestFacts = { codemap: [], remembered: [] };
  const facts: Promise<MarkedRequestFacts> = projectId == null || !input.memory
    ? Promise.resolve(noFacts)
    : focusLoad
        .then((loaded) =>
          // Areas from the focus paths, the request's identifiers and its words (requestAreas.ts).
          codemapFactsForRequest(
            { request: input.request, focusPaths: loaded.map((f) => f.focus.path), focusContents: loaded.map((f) => f.text) },
            {
              recall: (query, limit) => recallProjectFacts(secrets, projectId, query, limit),
              ...(input.symbols ? { symbols: input.symbols } : input.root ? { symbols: workspaceSymbolIndex(input.root, "snapshot") } : {}),
            },
          ))
        // The ONE staleness check `recall_facts` uses, inside the SAME deadline as the recall:
        // a remembered fact naming gone code is marked, not obeyed.
        // Guarded on its own, bounded by what is left of the deadline: it can cost the marks, never the codemap.
        .then((found): Promise<MarkedRequestFacts> =>
          markStaleRemembered(
            found,
            async (texts) => (await staleReferences(input.root || undefined, texts)).map((m) => (m.length ? staleNote(m) : undefined)),
            deadlineMs - (Date.now() - startedAt) - 50,
          ));
  const [loaded, chat, repos, requestFacts, workspaceMap] = await Promise.all([
    withinMs(focusLoad, deadlineMs, []),
    input.serverChatId != null ? withinMs<ContextPackChat | undefined>(readChatState(secrets, input.serverChatId), deadlineMs, undefined) : Promise.resolve(undefined),
    withinMs<ContextPackRepo[]>(readCheckoutState(input.chatTouchedPaths),deadlineMs, []),
    withinMs<MarkedRequestFacts>(facts, deadlineMs, noFacts),
    withinMs(workspaceMapFor(input.root, "last-scan"), deadlineMs, ""),
  ]);
  const remembered = requestFacts.remembered;
  const parts: ContextPackParts = {
    focus: loaded.map((f) => f.focus),
    ...(chat ? { chat } : {}),
    ...(repos.length ? { repos } : {}),
    ...(workspaceMap ? { workspaceMap } : {}),
    facts: requestFacts.codemap.map((f) => ({ key: f.key, content: f.content })),
    ...(remembered.length ? { remembered } : {}),
  };
  const rendered = renderContextPack(parts);
  const servedReads = parts.focus.flatMap((f) =>
    f.content !== undefined && rendered.inlined.includes(f.path) ? [{ path: f.path, content: f.content, totalLines: f.totalLines }] : []);
  // The relative code paths the focus files name (§6.10 recall query).
  const named = loaded.flatMap((f) => extractFocusPaths(f.text, MAX_HINT_NAMED_PATHS)).filter(isRelativePath).slice(0, MAX_HINT_NAMED_PATHS);
  return { block: rendered.block, recallHint: contextPackRecallHint(parts, undefined, named), dropped: rendered.dropped, servedReads };
}
