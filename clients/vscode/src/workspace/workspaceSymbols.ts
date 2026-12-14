/**
 * The editor's definition index — the VS Code configuration of the ONE shared
 * `WorkspaceSymbolIndex` (`@builderforce/agent-tools/node-symbols`, also behind the
 * on-prem runtime), backing `find_symbol` / `file_outline` for the open folder.
 *
 * What the editor adds over the defaults: the snapshot lives in the workspace's own
 * `.builderforce/index/` (the shared local index layout, named by the knowledge root id), the walk skips what `search_code` skips, and
 * the full stat walk is rare because the extension's file watcher reports every change
 * as it happens (`markSymbolFileChanged`) — the walk is only the backstop for changes a
 * watcher cannot see.
 *
 * Pure Node (no `vscode` import), so the capability provider and its tests can use it.
 */

import { symbolSnapshotLocation } from "@builderforce/agent-tools/node-index-layout";
import { sharedSymbolIndex, type SymbolExtractor, type WorkspaceSymbolIndex } from "@builderforce/agent-tools/node-symbols";
import { treeSitterSymbolExtractor } from "@builderforce/code/parse/node";
import { knowledgeRootId } from "../knowledge/knowledgeRoots";
import { EDITOR_WORKSPACE_SKIP_DIRS } from "./hostSkipDirs";

/** Watcher-backed, so the full re-walk is a 10-minute backstop rather than per query. */
const FULL_REFRESH_MS = 10 * 60_000;

/**
 * Sibling checkouts and vendored trees that sit beside this product when the open
 * folder is the parent workspace. They are not this repo. The map scan skips them
 * (`codebaseScan`); the symbol index must too, or grounding re-emits them as a
 * wall of unrelated definitions. Vendored `_*_src` trees (e.g. `_cubecl_src`) are
 * already covered by the shared policy's name rule; only this host-specific
 * checkout name needs naming here.
 */

const skipDirs = EDITOR_WORKSPACE_SKIP_DIRS;

/** Where the bundle ships the tree-sitter wasm (`out/tree-sitter`), set at activation.
 *  Unset (tests, the harness) ⇒ the grammars resolve from the installed packages. */
let grammarDir: string | undefined;
let extractor: SymbolExtractor | undefined;

/** Called once at activation, before the first index is built. */
export function setSymbolGrammarDir(dir: string): void {
  grammarDir = dir;
  extractor = undefined;
}

/** Where the tree-sitter wasm loads from: the bundle's `out/tree-sitter`, else the installed packages. */
export function symbolGrammarOptions(): { wasmDir?: string } {
  return grammarDir ? { wasmDir: grammarDir } : {};
}

/** Tree-sitter where a grammar loads, the line-regex extractor everywhere else. */
function editorExtractor(): SymbolExtractor {
  if (!extractor) {
    const { wasmDir } = symbolGrammarOptions();
    const { id } = treeSitterSymbolExtractor({ wasmDir });
    extractor = { id, extract: async (path, text) => (await import("../knowledge/review/extractPoolHost")).extractWorkspaceSymbols(path, text, wasmDir) };
  }
  return extractor;
}

/** Where each folder's snapshot lives; the knowledge root id reads the folder's git config, so it is computed once. */
const snapshotLocations = new Map<string, ReturnType<typeof symbolSnapshotLocation>>();

function snapshotLocation(root: string): ReturnType<typeof symbolSnapshotLocation> {
  let location = snapshotLocations.get(root);
  if (!location) {
    location = symbolSnapshotLocation(root, knowledgeRootId(root));
    snapshotLocations.set(root, location);
  }
  return location;
}

/** The process-wide definition index for the workspace folder at `root`. */
export function workspaceSymbolIndex(root: string): WorkspaceSymbolIndex;
export function workspaceSymbolIndex(root: string, access: "snapshot"): Pick<WorkspaceSymbolIndex, "find" | "filesUnder">;
export function workspaceSymbolIndex(root: string, access?: "snapshot"): Pick<WorkspaceSymbolIndex, "find" | "filesUnder"> {
  const index = sharedSymbolIndex(root, {
    skipDirs,
    ...snapshotLocation(root),
    fullRefreshMs: FULL_REFRESH_MS,
    extractor: editorExtractor(),
  });
  return access === "snapshot" ? {
    find: (name, opts) => index.find(name, { ...opts, snapshotOnly: true }),
    filesUnder: scope => index.indexedFilesUnder(scope),
  } : index;
}

/** How many files the grounding section will name before it stops listing. */
const GROUNDING_FILE_CAP = 60;
/** How many symbols one file contributes to that line. */
const GROUNDING_SYMBOLS_PER_FILE = 6;
/** Hard cap on the section, so a large index cannot crowd the rest of the prompt out. */
const GROUNDING_CHARS = 3_500;

/**
 * A bounded view of the fresh definition index, for the run's grounding.
 *
 * `find_symbol` already reads the snapshot under `.builderforce/index/`, but only once the model
 * asks. Loading it here means the turn starts with the index warm and a sample of
 * what it holds, instead of discovering the index exists by guessing a tool call.
 * The full index is not injected — a workspace snapshot is megabytes, and the
 * sample plus `find_symbol` is how a turn should navigate it.
 *
 * Best-effort: a walk that fails degrades to no section, never a failed turn.
 */
export async function symbolIndexGrounding(root: string): Promise<string> {
  if (!root) return "";
  try {
    // The snapshot only: opening the Brain or starting a run must never walk and parse the workspace (a scan is the person's action).
    const files = await workspaceSymbolIndex(root).indexedFilesUnder();
    if (files.length === 0) return "";
    const ordered = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    let symbolCount = 0;
    const lines: string[] = [];
    for (const file of ordered) {
      symbolCount += file.symbols.length;
      if (lines.length >= GROUNDING_FILE_CAP || file.symbols.length === 0) continue;
      const preferred = file.symbols.filter((s) => s.exported);
      const shown = (preferred.length > 0 ? preferred : file.symbols).slice(0, GROUNDING_SYMBOLS_PER_FILE);
      lines.push(`- ${file.path}: ${shown.map((s) => `${s.kind} ${s.name}`).join(", ")}`);
    }
    const more = ordered.length - lines.length;
    const body = [
      "## Symbol index",
      `Fresh definition index (\`.builderforce/index/\`): ${ordered.length} files, ${symbolCount} symbols. Loaded before this run — call \`find_symbol\` for a name not listed below.`,
      ...lines,
      more > 0 ? `- … (${more} more files in the index)` : "",
    ]
      .filter(Boolean)
      .join("\n");
    return body.length > GROUNDING_CHARS ? `${body.slice(0, GROUNDING_CHARS)}\n- …` : body;
  } catch {
    return "";
  }
}
