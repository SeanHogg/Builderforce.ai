/**
 * The core agent toolset, defined ONCE here so EVERY engine — cloud Worker, cloud
 * Container, on-prem Node — runs the exact same definitions. Each tool reaches the
 * runtime only through the injected {@link ToolContext}/{@link CapabilityProvider},
 * and declares the {@link Capability} it needs; a surface offers a tool iff it backs
 * that capability. No definition is cloud- or node-specific.
 *
 * Surface-flavoured wording is safe here: `run_checks` ("no shell") is gated to
 * `static-check`-only surfaces, so a shell-capable on-prem agent never sees it; the
 * "ticket branch / pull request" framing of write/delete/finish applies on every
 * surface (cloud and on-prem both work a ticket branch and open a PR).
 */

import type {
  LeaseClaimResult,
  LeaseListResult,
  LeaseMode,
  LeaseReleaseResult,
  MemoryForgetResult,
  MemoryRecallResult,
  MemoryRememberResult,
  MemoryScopeKind,
  PrdUpdateResult,
  WorkspaceNoteResult,
  WorkspaceReadResult,
  RepoDeleteResult,
  RepoEditResult,
  RepoListResult,
  RepoSearchResult,
  RepoWriteResult,
  StaticCheckResult,
  WebFetchResult,
  WebSearchResult,
} from "./capabilities.js";
import { ToolRegistry } from "./registry.js";
import { defineTool, type ToolDefinition, type ToolResult } from "./tool.js";
import { workspaceMemoryReadTool, workspaceMemorySearchTool } from "./workspace-memory-tools.js";
// `read_file`'s per-file body (window, JSON `key`, large-Markdown outline) and `paths[]`.
import { READ_FILE_MAX_PATHS, readManyFiles, readOneFile } from "./fileRead.js";
export { MARKDOWN_OUTLINE_MIN_CHARS, READ_FILE_MAX_PATHS } from "./fileRead.js";
import { compressWebFetchResult } from "./compress.js";
// `run_command`'s body (cwd / default repo, Stop, background jobs) and the job tools.
import { runShellCommand, SHELL_JOB_TOOLS } from "./shell-tools.js";
// The line window is its own dependency-free module so the build-less Container image can
// run a compiled copy of it (see `fileWindow.ts`); re-exported for existing importers.
import { READ_DEFAULT_LINE_LIMIT } from "./fileWindow.js";
export { READ_DEFAULT_LINE_LIMIT, fileWindowNote, windowFileContent, type FileWindow } from "./fileWindow.js";
// The git/version-control subsystem lives in its own module (see `git-tools.ts`); it is
// spliced into `CORE_TOOLS` here so the advertised catalog — name, order and all — is
// exactly what it was before the split.
import { GIT_TOOLS } from "./git-tools.js";
// Code navigation (`find_symbol` / `file_outline`) likewise lives in its own module and
// is gated on `repo.symbols`, so only a surface with a definition index advertises it.
import { SYMBOL_TOOLS } from "./symbol-tools.js";
import { SEMANTIC_TOOLS } from "./semantic-tools.js";
import { localResearchTool } from "./local-research-tool.js";
import { DOSSIER_TOOLS } from "./knowledge/dossier/tools.js";
import { portableTools } from "./portable-tools.js";
import { scanTool } from "./scan/tool.js";
import { analyzeCpuProfileTool } from './scan/cpuProfileTool.js';
import { analyzeRunDeltaTool } from "./analyzeRunDeltaTool.js";
import { analyzeCodebaseTool } from './codeAnalysisTool.js';
import { evaluateImprovementTool } from "./evaluateImprovementTool.js";
import { measureCodeSizeTool } from './measureCodeSizeTool.js';
import { probeFromRepoRead, refuseWriteOverwrite } from "./writeOverwriteGuard.js";
import { writeAllowed } from "./writeScope.js";
import type { ToolContext } from "./tool.js";
import { emptyGlobListingNote } from "@builderforce/code/walk";
// The ONE memory tool contract (MEM-G117): schema, renamed-parameter rejection and failure text.
import {
  MEMORY_SCOPES,
  MEMORY_TTL_MS_PER_DAY,
  memoryArgsError,
  memoryFailureText,
  memoryJsonSchema,
  type MemoryToolName,
} from "@seanhogg/builderforce-memory/tool-contract";

/**
 * A memory tool's failure, in the MCP error shape every memory implementation shares: `isError: true`
 * with one text block `<tool> failed: <message>`. `data` keeps `{ ok: false, error }` (plus whatever the
 * capability returned) so callers that read the structured result keep working; `isError` is the flag
 * to check.
 */
function memoryFailure(tool: MemoryToolName, message: string, extra?: object): ToolResult {
  return {
    data: { ...(extra as Record<string, unknown> | undefined), ok: false, error: message },
    isError: true,
    content: [{ type: "text", text: memoryFailureText(tool, message) }],
  };
}

/** Absent writeScope allows the write. A refusal is returned before the file is touched. */
function refuseWriteScope(path: string, ctx: ToolContext): string | null {
  const gate = ctx.writeScope;
  if (!gate) return null;
  const decision = writeAllowed(gate.scope, gate.paths, path, gate.roleName);
  return decision.allowed ? null : (decision.reason ?? "write refused");
}
// The B3 batch-edit helpers (PRD 45 §4.7): one `edit_file` call carrying several edits,
// applied atomically through the same `applyStringEdit` a lone call uses.
import { applyBatchEdits, planBatchEdits } from "@builderforce/code/edit";

// Zero-match wording lives in `emptyGlobListingNote` (glob.ts) so the container
// and GitHub Actions runner — which cannot import this package — can mirror the
// same sentences. A truncated empty result is never "no such file".

export const listFilesTool: ToolDefinition = defineTool({
  name: "list_files",
  workspace: { batch: 'auto' },
  description:
    'Discover unknown repo paths recursively. For a supplied path, read_file directly or pass it to the assigned child. Use discovery if that fails. Optionally pass `path` to scope to a subdirectory. To FIND A FILE BY NAME, pass `glob` — e.g. `ROADMAP.md` (matches that filename at any depth, case-insensitive) or `src/**/*.test.ts`. Use `glob` instead of concluding a file is missing: a large repo\'s unfiltered listing is summarized to directories, but a `glob` always returns the matching files in full.',
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Optional repo-relative subdirectory to scope to, e.g. "src/components".' },
      glob: { type: "string", description: 'Optional filename/glob filter, e.g. "ROADMAP.md", "*.md", or "src/**/*.ts". Case-insensitive; a name with no "/" matches the basename at any depth.' },
    },
  },
  requires: ["repo.read"],
  async execute(args, ctx): Promise<ToolResult> {
    const sub = typeof args.path === "string" ? args.path : undefined;
    const glob = typeof args.glob === "string" && args.glob.trim() ? args.glob.trim() : undefined;
    const r = (await ctx.caps.repoRead!.listFiles(sub, glob)) as RepoListResult;
    if (glob && r.ok && (r.paths?.length ?? 0) === 0) {
      return {
        data: {
          ...r,
          note: emptyGlobListingNote(glob, sub, r.truncated === true),
        } as unknown as Record<string, unknown>,
      };
    }
    return { data: r as unknown as Record<string, unknown> };
  },
});

export const searchCodeTool: ToolDefinition = defineTool({
  name: "search_code",
  workspace: { name: 'search', batch: 'input' },
  description:
    'Find references by string or symbol. For a plan, batch independent searches for existing behavior and entry points in the first turn. A proposed name alone may have no matches. Returns matching file paths with line fragments. Pass `query` as an EXACT substring/regex (a symbol, import path, or config key), NOT a natural-language phrase — a multi-word phrase rarely appears verbatim on one line and will match nothing. On a large monorepo, scope the search with `path` (a subdirectory) to search just that subtree. 0 results with `truncated:false` means the term does not appear (so "remove all references to X" then means there is nothing to remove — say so, do not invent a change); 0 results with `truncated:true` means the search was cut short before scanning everything — narrow it with `path` or a more specific `query` and try again, do NOT conclude the term is absent. Then read_file the matches you intend to edit.',
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "Exact text or symbol to find, e.g. a model id, function name, import path, or config key. NOT a natural-language phrase." },
      path: { type: "string", description: 'Optional repo-relative subdirectory to restrict the search to, e.g. "packages/brain-ui". Use this to avoid truncation on a big repo.' },
    },
    required: ["query"],
  },
  requires: ["repo.search"],
  async execute(args, ctx): Promise<ToolResult> {
    const query = typeof args.query === "string" ? args.query : "";
    if (!query.trim()) return { data: { ok: false, error: "query is required" } };
    const scope = typeof args.path === "string" && args.path.trim() ? args.path.trim() : undefined;
    const r = (await ctx.caps.repoRead!.searchCode(query, scope)) as RepoSearchResult;
    if (r.ok && r.total === 0) {
      // A truncated 0-result is NOT a "not found" — the search hit its scan budget
      // before covering the whole tree. Saying "the term is not referenced" here is
      // the false negative that sent the agent reading files blind; be honest instead.
      const note = r.truncated
        ? `Search was truncated before scanning the whole${scope ? " subtree" : " repo"} — this is NOT proof the term is absent. Re-run scoped to a subdirectory via \`path\`${scope ? " (a narrower one)" : ""}, or use a more specific \`query\`.`
        : `No matches${scope ? ` under "${scope}"` : ""} — the term is not referenced${scope ? " there (try without `path` to search the whole repo)" : ""}. If the task was to remove/replace it, there is nothing to change. For a plan to add it, state assumptions about unverified details.`;
      return { data: { ...r, note } };
    }
    return { data: r as unknown as Record<string, unknown> };
  },
});

export const readFileTool: ToolDefinition = defineTool({
  name: "read_file",
  workspace: { batch: 'input' },
  description:
    "Read known repo paths directly, without listing first. Batch independent reads with paths. Returns up to " +
    READ_DEFAULT_LINE_LIMIT +
    " lines at a time: a large file comes back as a paginated line window (never a hard failure), and the result's `truncated`/`totalLines` tell you when more remains — read the next chunk by calling again with `offset`. To read several files at once pass `paths` (up to " +
    READ_FILE_MAX_PATHS +
    ") instead of `path`: you get `files`, one result per path. A first read of a large Markdown document also returns its `outline` (headings with line numbers) — page by heading line with `offset`. For a large JSON file (an i18n catalog, a config) pass `key` with a dot path such as \"admin.visitorFlow\" to get just that subtree instead of paging line windows. Always read a file before editing it so you preserve existing code and only change what is needed.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Repo-relative path, e.g. "src/feature.ts".' },
      paths: {
        type: "array",
        items: { type: "string" },
        maxItems: READ_FILE_MAX_PATHS,
        description: `Instead of \`path\`: up to ${READ_FILE_MAX_PATHS} repo-relative paths read in one call. offset/limit/key apply to each.`,
      },
      offset: { type: "number", description: "1-based line to start reading from (for paging through a large file). Default 1." },
      limit: { type: "number", description: `Max lines to return. Default ${READ_DEFAULT_LINE_LIMIT}. Read the next window with offset = previous offset + returned lines.` },
      key: { type: "string", description: 'JSON files only: a dot path (e.g. "admin.visitorFlow") — returns that subtree, or its child keys when it is too large. Ignores offset/limit.' },
    },
  },
  requires: ["repo.read"],
  async execute(args, ctx): Promise<ToolResult> {
    const path = typeof args.path === "string" ? args.path : "";
    const paths = !path && Array.isArray(args.paths)
      ? args.paths.filter((p): p is string => typeof p === "string" && p.trim() !== "")
      : [];
    if (!path && paths.length === 0) return { data: { ok: false, error: "path is required (or paths: a list of up to " + READ_FILE_MAX_PATHS + ")" } };
    if (paths.length > READ_FILE_MAX_PATHS) return { data: { ok: false, error: `paths takes at most ${READ_FILE_MAX_PATHS} files per call — split the rest into another read_file` } };
    const opts = {
      offset: typeof args.offset === "number" && args.offset > 0 ? Math.floor(args.offset) : undefined,
      limit: typeof args.limit === "number" && args.limit > 0 ? Math.floor(args.limit) : undefined,
      key: typeof args.key === "string" ? args.key.trim() : "",
    };
    if (!path) return { data: { ok: true, files: await readManyFiles(paths, opts, ctx.caps, ctx.outlineFirstReads) } };
    return { data: await readOneFile(path, opts, ctx.caps, ctx.outlineFirstReads) };
  },
});

export const writeFileTool: ToolDefinition = defineTool({
  name: "write_file",
  description:
    "Create a new file, or replace a whole file you have already read, with its complete contents. Prefer edit_file for surgical changes to an existing file — write_file refuses to replace a large existing file with a much smaller body, and a failed or empty read of a path you are about to overwrite is a hard stop (not an empty file). New-file create (read 404 / not found) is still allowed. How the write lands depends on the surface: in an editor/on-prem workspace it edits the file in place; in a cloud/review run it is staged on the ticket branch as a reviewable pending change. Do NOT narrate a specific mechanism (e.g. \"opened a PR\") — just state what the file now contains. Use once per deliverable file. Provide the FULL file content.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Repo-relative path, e.g. "src/feature.ts".' },
      content: { type: "string", description: "Complete file content (no placeholders)." },
      summary: { type: "string", description: "One-line description of the change." },
    },
    required: ["path", "content"],
  },
  requires: ["repo.write"],
  async execute(args, ctx): Promise<ToolResult> {
    const path = typeof args.path === "string" ? args.path : "";
    const content = typeof args.content === "string" ? args.content : "";
    const summary = typeof args.summary === "string" ? args.summary : undefined;
    if (!path || !content) return { data: { ok: false, error: "path and content are both required" } };
    const scopeRefusal = refuseWriteScope(path, ctx);
    if (scopeRefusal) return { data: { ok: false, error: scopeRefusal } };
    if (ctx.caps.repoRead) {
      let existing;
      try {
        existing = await ctx.caps.repoRead.readFile(path);
      } catch (err) {
        const reason = err instanceof Error ? err.message : "read failed";
        return {
          data: {
            ok: false,
            error: `cannot overwrite: ${reason}. A failed or empty read is not an empty file — use edit_file after a successful read, or create a new path.`,
          },
        };
      }
      const refusal = refuseWriteOverwrite(probeFromRepoRead(existing), content);
      if (refusal) return { data: { ok: false, error: refusal } };
    }
    const r = (await ctx.caps.repoWrite!.writeFile(path, content, summary)) as RepoWriteResult;
    return { data: r.ok ? { ok: true, branch: r.branch, commitUrl: r.commitUrl } : { ok: false, error: r.error } };
  },
});

export const deleteFileTool: ToolDefinition = defineTool({
  name: "delete_file",
  description:
    'Remove a file from the ticket branch so it does NOT ship in the pull request. Use this to clean up dead code: a stub/placeholder, an unreferenced file, or a file a PRIOR pass on this branch created that should not be part of the final change. The "Files already on this branch" list in your context shows what a prior pass left — reconcile against it. Verify the file is genuinely unused (search_code for its exports) before deleting. Deleting a file not on the branch is a no-op (reported back), not an error.',
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Repo-relative path to remove, e.g. "src/utils/email.ts".' },
      reason: { type: "string", description: 'One-line why this file should not ship (e.g. "stub superseded by existing email infra").' },
    },
    required: ["path"],
  },
  requires: ["repo.delete"],
  async execute(args, ctx): Promise<ToolResult> {
    const path = typeof args.path === "string" ? args.path : "";
    if (!path) return { data: { ok: false, error: "path is required" } };
    const scopeRefusal = refuseWriteScope(path, ctx);
    if (scopeRefusal) return { data: { ok: false, error: scopeRefusal } };
    const reason = typeof args.reason === "string" ? args.reason : undefined;
    const r = (await ctx.caps.repoWrite!.deleteFile(path, reason)) as RepoDeleteResult;
    if (r.ok && r.deleted === false) return { data: { ok: true, deleted: false, note: r.note } };
    // `deleted: true` is stated EXPLICITLY, not implied by the absence of the key. The
    // no-op branch above reports `deleted: false`, so a success that omitted the field
    // left the model distinguishing "removed it" from "there was nothing to remove" by
    // noticing a MISSING key — which it reliably does not do.
    return { data: r.ok ? { ok: true, deleted: true, branch: r.branch, commitUrl: r.commitUrl } : { ok: false, error: r.error } };
  },
});

export const editFileTool: ToolDefinition = defineTool({
  name: "edit_file",
  description:
    "Make a surgical in-place edit to an existing file on the ticket branch: replace an exact snippet with new text, without rewriting the whole file. Read the file first so `old_string` matches EXACTLY (including indentation). `old_string` must be unique in the file unless you set `replace_all`. Prefer this over write_file for small changes to large files. A success returns `excerpt` — the edited lines with line numbers and a little context — so do NOT re-read the file to check the edit. For one short single-line replacement, show the returned snippetDiff directly when asked for the change. A miss returns `nearest` — the closest matching line and its neighbours — copy `old_string` from there. To change SEVERAL files (or several spots) in one call, pass `edits`: an array of {path, old_string, new_string, replace_all?} (up to 20). A batch is ATOMIC — all edits apply or none, and on failure the result names the FIRST edit that did not match — so a multi-file refactor is one call, not a chain that can half-apply.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: 'Repo-relative path, e.g. "src/feature.ts".' },
      old_string: { type: "string", description: "The exact text to replace (must match the file byte-for-byte)." },
      new_string: { type: "string", description: "The replacement text." },
      replace_all: { type: "boolean", description: "Replace every occurrence instead of requiring a unique match. Default false." },
      edits: {
        type: "array",
        maxItems: 20,
        description: "BATCH (instead of path/old_string/new_string): up to 20 {path, old_string, new_string, replace_all?} edits applied atomically in one call. All apply or none; a failure names the first edit that did not match.",
        items: {
          type: "object",
          properties: {
            path: { type: "string", description: 'Repo-relative path, e.g. "src/feature.ts".' },
            old_string: { type: "string", description: "The exact text to replace (must match the file byte-for-byte)." },
            new_string: { type: "string", description: "The replacement text." },
            replace_all: { type: "boolean", description: "Replace every occurrence. Default false." },
          },
          required: ["path", "old_string", "new_string"],
        },
      },
    },
    required: [],
  },
  requires: ["repo.edit"],
  async execute(args, ctx): Promise<ToolResult> {
    // B3: the batch form rides alongside the single form; both go through the provider.
    if (Array.isArray(args.edits)) {
      for (const edit of args.edits) {
        if (edit && typeof edit === "object" && typeof (edit as { path?: unknown }).path === "string") {
          const refusal = refuseWriteScope((edit as { path: string }).path, ctx);
          if (refusal) return { data: { ok: false, error: refusal } };
        }
      }
      const plan = planBatchEdits(args.edits);
      if (plan.error) return { data: { ok: false, error: plan.error } };
      const read = async (p: string) => {
        const r = await ctx.caps.repoRead?.readFile(p);
        return r && r.ok && typeof r.content === "string" ? r.content : null;
      };
      const batch = await applyBatchEdits(plan, {
        read,
        write: async (p, content) => {
          await ctx.caps.repoWrite!.writeFile(p, content, "edit_file batch");
        },
      });
      if (!batch.ok) {
        const failed = batch.files[batch.files.length - 1]!;
        return { data: { ok: false, error: failed.error ?? "batch failed", files: batch.files.map(({ content: _c, ...rest }) => rest) } };
      }
      // Each file's excerpt rides on its entry — the model sees what the file now says,
      // so it does not re-read to check.
      return {
        data: {
          ok: true,
          batched: true,
          count: batch.files.length,
          files: batch.files.map(({ content: _c, ok, path, error, nearest, ...facts }) => ({
            path,
            ok,
            ...(Object.keys(facts).length ? facts : {}),
            ...(error ? { error } : {}),
            ...(nearest ? { nearest } : {}),
          })),
        },
      };
    }
    const path = typeof args.path === "string" ? args.path : "";
    const oldString = typeof args.old_string === "string" ? args.old_string : "";
    const newString = typeof args.new_string === "string" ? args.new_string : "";
    const replaceAll = args.replace_all === true;
    if (!path || !oldString) return { data: { ok: false, error: "path and old_string are required" } };
    const scopeRefusal = refuseWriteScope(path, ctx);
    if (scopeRefusal) return { data: { ok: false, error: scopeRefusal } };
    const r = (await ctx.caps.repoWrite!.editFile(path, oldString, newString, replaceAll)) as RepoEditResult;
    // The provider computes WHERE the edit landed (and, on a miss, where the text most
    // likely is); forwarding only `replaced` / `error` left the model to re-read the
    // file to find out either.
    return {
      data: r.ok
        ? {
            ok: true,
            ...(r.branch ? { branch: r.branch } : {}),
            ...(r.commitUrl ? { commitUrl: r.commitUrl } : {}),
            replaced: r.replaced,
            // A bounded snippet diff works even in workspaces without a Git checkout.
            ...(r.replaced === 1 && oldString.length + newString.length <= 512 &&
              !/[\r\n]/.test(oldString) && !/[\r\n]/.test(newString) && oldString !== newString
              ? { snippetDiff: "-" + oldString + (newString ? "\n+" + newString : "") }
              : {}),
            ...(r.region ? { region: r.region } : {}),
            ...(r.excerpt ? { excerpt: r.excerpt } : {}),
          }
        : { ok: false, error: r.error, ...(r.nearest ? { nearest: r.nearest } : {}) },
    };
  },
});

export const memoryRecallTool: ToolDefinition = defineTool({
  name: "memory_recall",
  description:
    "Recall durable facts from cross-run memory that are relevant to a query — decisions, fixes, project conventions, user preferences you (or another run) stored earlier. Call this FIRST when a task touches an area you may have worked before, instead of re-reading large files or history. Returns the most relevant stored entries (key + content); 0 results means nothing relevant is stored yet. In a project, entries can also include hits from the project's knowledge index: those carry kind: 'knowledge', source (the file or node they come from), revision (the commit they reflect) and stale: true when that code has moved on since it was reviewed (treat a stale entry as a lead, not a fact). The result's knowledge.state says how the index answered: ok, empty, stale (a returned entry is stale) or unavailable (facts only).",
  // The ONE memory tool contract (MEM-G117): the schema is built from the shared table, never written here.
  parameters: memoryJsonSchema("memory_recall", { notes: { limit: "Default 5." } }),
  requires: ["memory"],
  async execute(args, ctx): Promise<ToolResult> {
    const rejected = memoryArgsError("memory_recall", args);
    if (rejected) return memoryFailure("memory_recall", rejected);
    const query = typeof args.query === "string" ? args.query : "";
    if (!query.trim()) return memoryFailure("memory_recall", "query is required");
    const limit = typeof args.limit === "number" && Number.isFinite(args.limit) ? args.limit : undefined;
    const r = (await ctx.caps.memory!.recall(query, limit)) as MemoryRecallResult;
    return r.ok ? { data: r as unknown as Record<string, unknown> } : memoryFailure("memory_recall", r.error ?? "recall failed", r);
  },
});

export const memoryRememberTool: ToolDefinition = defineTool({
  name: "memory_remember",
  description:
    "Store ONE durable fact in cross-run memory so a future run can recall it instead of re-deriving it — a decision, a non-obvious fix, a project constraint, or a user preference. Keep content to one tight line. Use a stable, descriptive key (e.g. 'release-checklist', 'auth-flow'); reusing a key overwrites it. Do NOT store things the repo/git already records or facts that only matter to the current turn.",
  // This registry can honour every canonical parameter, `scope` included (the surface resolves the owner).
  parameters: memoryJsonSchema("memory_remember", {
    notes: {
      key: "Reusing a key overwrites it, e.g. 'deploy-command'.",
      ttlMs: "Use it for anything time-bound (a release date, a temporary workaround, an in-flight migration).",
    },
  }),
  requires: ["memory"],
  async execute(args, ctx): Promise<ToolResult> {
    const rejected = memoryArgsError("memory_remember", args);
    if (rejected) return memoryFailure("memory_remember", rejected);
    const key = typeof args.key === "string" ? args.key : "";
    const content = typeof args.content === "string" ? args.content : "";
    if (!key.trim() || !content.trim()) return memoryFailure("memory_remember", "key and content are required");
    const tags = Array.isArray(args.tags) ? args.tags.filter((t): t is string => typeof t === "string") : undefined;
    const importance =
      typeof args.importance === "number" && Number.isFinite(args.importance) ? args.importance : undefined;
    // The model may only NARROW or name a scope — the surface resolves which concrete
    // project/ticket that means from the run, so a scope string can never aim a write
    // at another project.
    const scope = MEMORY_SCOPES.includes(args.scope as MemoryScopeKind) ? (args.scope as MemoryScopeKind) : undefined;
    // The tool speaks milliseconds (the contract's `ttlMs`); the capability keeps its day count.
    const ttlDays =
      typeof args.ttlMs === "number" && Number.isFinite(args.ttlMs) && args.ttlMs > 0 ? args.ttlMs / MEMORY_TTL_MS_PER_DAY : undefined;
    const r = (await ctx.caps.memory!.remember(key, content, { tags, importance, scope, ttlDays })) as MemoryRememberResult;
    return r.ok ? { data: r as unknown as Record<string, unknown> } : memoryFailure("memory_remember", r.error ?? "remember failed", r);
  },
});

export const memoryForgetTool: ToolDefinition = defineTool({
  name: "memory_forget",
  description:
    "Delete one stored fact from cross-run memory by its key. Use when a fact you (or an earlier run) stored has become WRONG — a decision was reversed, a workaround was removed, a convention changed. Correcting a fact is memory_remember with the same key; this is for facts that should no longer exist at all.",
  parameters: memoryJsonSchema("memory_forget", { notes: { key: "The key of the fact to delete." } }),
  requires: ["memory", "memory.forget"],
  async execute(args, ctx): Promise<ToolResult> {
    const rejected = memoryArgsError("memory_forget", args);
    if (rejected) return memoryFailure("memory_forget", rejected);
    const key = typeof args.key === "string" ? args.key : "";
    if (!key.trim()) return memoryFailure("memory_forget", "key is required");
    const r = (await ctx.caps.memory!.forget!(key)) as MemoryForgetResult;
    return r.ok ? { data: r as unknown as Record<string, unknown> } : memoryFailure("memory_forget", r.error ?? "forget failed", r);
  },
});

// ── Multi-agent coordination ─────────────────────────────────────────────────────
// These four exist because a ticket stage can dispatch SEVERAL agents at once. The
// surface enforces write leases implicitly, so these tools are not load-bearing for
// safety — they let an agent reserve work BEFORE doing it and see what its peers are
// doing, which is what turns a refused write into a plan instead of a retry loop.

export const claimResourceTool: ToolDefinition = defineTool({
  name: "claim_resource",
  description:
    "Reserve a shared resource before you work on it, so a peer agent working the same ticket does not change it underneath you. Pass a file path ('src/app.ts'), a directory ('src/api/'), or 'repo' for the whole tree. Returns granted:false with the current holder when someone else has it — then work on something else, or leave a workspace_note explaining what you need. Writes to a path held by another agent are refused whether or not you claim first.",
  parameters: {
    type: "object",
    properties: {
      resource: { type: "string", description: "What to reserve: a repo-relative file path, a directory, or 'repo'." },
      mode: {
        type: "string",
        enum: ["exclusive", "shared"],
        description: "'exclusive' (default) to write it; 'shared' to signal you are reading it and block others' exclusive claims.",
      },
      reason: { type: "string", description: "One line on why you need it — shown to the peer agent that gets refused." },
    },
    required: ["resource"],
  },
  requires: ["coordinate"],
  async execute(args, ctx): Promise<ToolResult> {
    const resource = typeof args.resource === "string" ? args.resource : "";
    if (!resource.trim()) return { data: { ok: false, error: "resource is required" } };
    const mode: LeaseMode | undefined = args.mode === "shared" || args.mode === "exclusive" ? args.mode : undefined;
    const reason = typeof args.reason === "string" ? args.reason : undefined;
    const r = (await ctx.caps.coordination!.claim(resource, { mode, reason })) as LeaseClaimResult;
    return { data: r as unknown as Record<string, unknown> };
  },
});

export const releaseResourceTool: ToolDefinition = defineTool({
  name: "release_resource",
  description:
    "Release a resource you claimed, so a peer agent can take it. Do this as soon as you are finished with it rather than holding it to the end of the run. Every lease this run holds is released automatically when the run ends, so this is an optimisation, not a requirement.",
  parameters: {
    type: "object",
    properties: { resource: { type: "string", description: "The resource string you claimed." } },
    required: ["resource"],
  },
  requires: ["coordinate"],
  async execute(args, ctx): Promise<ToolResult> {
    const resource = typeof args.resource === "string" ? args.resource : "";
    if (!resource.trim()) return { data: { ok: false, error: "resource is required" } };
    const r = (await ctx.caps.coordination!.release(resource)) as LeaseReleaseResult;
    return { data: r as unknown as Record<string, unknown> };
  },
});

export const workspaceNoteTool: ToolDefinition = defineTool({
  name: "workspace_note",
  description:
    "Publish a short note on the shared workspace for this ticket, readable by every agent working it (now or later in the ticket's lifecycle). Use it to declare intent ('I own the DB migration'), hand off a finding, or record a decision a peer must not contradict. Reusing a key overwrites that note. This is WORKING state for the current ticket — durable cross-ticket knowledge belongs in memory_remember.",
  parameters: {
    type: "object",
    properties: {
      key: { type: "string", description: "Short stable identifier, e.g. 'owns-migration' or 'api-contract'." },
      content: { type: "string", description: "The note, in one or two lines." },
    },
    required: ["key", "content"],
  },
  requires: ["coordinate"],
  async execute(args, ctx): Promise<ToolResult> {
    const key = typeof args.key === "string" ? args.key : "";
    const content = typeof args.content === "string" ? args.content : "";
    if (!key.trim() || !content.trim()) return { data: { ok: false, error: "key and content are required" } };
    const r = (await ctx.caps.coordination!.postNote(key, content)) as WorkspaceNoteResult;
    return { data: r as unknown as Record<string, unknown> };
  },
});

export const workspaceReadTool: ToolDefinition = defineTool({
  name: "workspace_read",
  description:
    "Read the shared workspace for this ticket — notes posted by peer agents plus the resources they currently hold. Call this EARLY when a ticket may be staffed by more than one agent, so you plan around what others already own instead of colliding with them.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "Optional filter; omit to read everything." },
      limit: { type: "number", description: "Max notes to return (default 20)." },
    },
  },
  requires: ["coordinate"],
  async execute(args, ctx): Promise<ToolResult> {
    const query = typeof args.query === "string" && args.query.trim() ? args.query : undefined;
    const limit = typeof args.limit === "number" && Number.isFinite(args.limit) ? args.limit : undefined;
    const [notes, leases] = await Promise.all([
      ctx.caps.coordination!.readNotes(query, limit) as Promise<WorkspaceReadResult>,
      ctx.caps.coordination!.listClaims() as Promise<LeaseListResult>,
    ]);
    if (!notes.ok) return { data: notes as unknown as Record<string, unknown> };
    return { data: { ok: true, notes: notes.notes ?? [], heldResources: leases.ok ? (leases.leases ?? []) : [] } };
  },
});

export const webFetchTool: ToolDefinition = defineTool({
  name: "web_fetch",
  description:
    "Fetch a single URL and return its readable text content (HTML is reduced to text/markdown). Use to read documentation, an API spec, an issue, or any page you have an exact URL for. Returns the status and the (possibly truncated) content.",
  parameters: {
    type: "object",
    properties: {
      url: { type: "string", description: "The absolute http(s) URL to fetch." },
    },
    required: ["url"],
  },
  requires: ["web"],
  async execute(args, ctx): Promise<ToolResult> {
    const url = typeof args.url === "string" ? args.url : "";
    if (!url.trim()) return { data: { ok: false, error: "url is required" } };
    const r = await compressWebFetchResult((await ctx.caps.web!.fetch(url)) as WebFetchResult, ctx);
    return { data: r as unknown as Record<string, unknown> };
  },
});

export const webSearchTool: ToolDefinition = defineTool({
  name: "web_search",
  description:
    "Search the public web for a query and return ranked results (title, url, snippet) plus `coverage` and `attribution`. Use to discover sources/docs when you don't have an exact URL; then web_fetch the most relevant result. `coverage: \"owned_index\"` means this workspace's own previously-crawled corpus answered directly; `\"web\"` or `\"encyclopedic\"` means a vendor answered and the found pages are being indexed for next time. When `coverage` is \"encyclopedic\" the index behind this workspace is narrower than a general web engine — report what you actually found and say what you could not find, rather than filling the gap from memory.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "The search query." },
    },
    required: ["query"],
  },
  requires: ["web.search"],
  async execute(args, ctx): Promise<ToolResult> {
    const query = typeof args.query === "string" ? args.query : "";
    if (!query.trim()) return { data: { ok: false, error: "query is required" } };
    // `web.search` is in the surface's capability set, so the registry only reaches
    // here when a search backing is wired (see WebCapability — `search` is optional
    // precisely so a fetch-only surface can omit `web.search`).
    if (!ctx.caps.web?.search) return { data: { ok: false, error: "web search is not available on this surface" } };
    const r = (await ctx.caps.web.search(query)) as WebSearchResult;
    return { data: r as unknown as Record<string, unknown> };
  },
});

const runChecksTool: ToolDefinition = defineTool({
  name: "run_checks",
  description:
    "Statically validate the files you have written: it parses committed JSON/YAML and runs the platform's shell-free changed-source quality policies, returning structured path/line/rule diagnostics to fix BEFORE finishing. On the cloud Worker it ALSO polls CI (build/type-check/test) for this branch's HEAD and reports success/pending/failure — that is this executor's in-run substitute for a local shell. The same static validation runs automatically at finish, so it cannot be skipped. Never claim a build/test passed unless this tool (or run_command on a Container) reported success.",
  parameters: { type: "object", properties: {} },
  requires: ["static-check"],
  async execute(_args, ctx): Promise<ToolResult> {
    const r = (await ctx.caps.staticCheck!.verify()) as StaticCheckResult;
    return { data: r as unknown as Record<string, unknown> };
  },
});

export const runCommandTool: ToolDefinition = defineTool({
  name: "run_command",
  description:
    'Run a shell command in the checked-out repository (real shell). Use it to install dependencies and run the build, type-check, lint, and tests. Returns combined stdout/stderr and the exit code. Verify your changes this way BEFORE calling finish. Do not re-run a command to grep/head/tail its output: when the result has an outputId and the output_filter tool is available, use output_filter on it. It refuses a branch switch (git checkout / git switch) while the working tree has uncommitted changes — use a git worktree, or git_commit with `branch`, instead.',
  parameters: {
    type: "object",
    properties: {
      command: { type: "string", description: 'The shell command to run, e.g. "npm install" or "npm test".' },
      cwd: { type: "string", description: 'Optional directory to run in, relative to the workspace root (e.g. "my-project"). Defaults to the run\'s repository; "." is the workspace root. Use this instead of a `cd X &&` prefix.' },
      background: { type: "boolean", description: "Run a long command (a dev server, a full test suite, a build) in the background: returns a job id at once; check it with command_status, stop it with command_stop." },
      yieldMs: { type: "number", description: "Optional: run in the foreground up to this many milliseconds, then hand back a background job id if it is still running." },
      fresh: { type: "boolean", description: "Optional: run it even if an identical read-only command (type-check, test, lint, git status…) already ran with no file changed since — by default that earlier result comes back marked cached." },
    },
    required: ["command"],
  },
  requires: ["shell"],
  // Where it runs, Stop, and the background modes live in `shell-tools.ts`.
  execute: (args, ctx): Promise<ToolResult> => runShellCommand(args, ctx),
});

export const askHumanTool: ToolDefinition = defineTool({
  name: "ask_human",
  description:
    'Pause and ask a human for input when you are genuinely BLOCKED — a requirement is ambiguous, you cannot find an expected file/system after searching, a decision needs product/business judgement, or you would otherwise have to guess. The run pauses (no further token spend) and the question goes to the team\'s human-requests queue with a notification; when someone answers, you resume automatically with their answer and continue. Prefer this over guessing or finishing with a "could not proceed" summary — a blocked task that asks gets unblocked; one that gives up silently does not. Do NOT use it for things you can determine yourself with list_files/search_code/read_file.',
  parameters: {
    type: "object",
    properties: {
      question: { type: "string", description: "The specific question for the human. Be concrete and self-contained — they may not have the full task context." },
      context: { type: "string", description: "Optional: what you have tried / why you are blocked, so the human can answer well." },
    },
    required: ["question"],
  },
  requires: ["human"],
  async execute(args, ctx): Promise<ToolResult> {
    const question = typeof args.question === "string" ? args.question.trim() : "";
    const context = typeof args.context === "string" ? args.context : undefined;
    if (!question) return { data: { ok: false, error: "question is required to ask a human" } };
    const r = await ctx.caps.human!.ask(question, context);
    if (r.paused) {
      return {
        control: { kind: "ask_human", approvalId: r.approvalId, question },
        data: { ok: true, paused: true, note: r.note ?? "Question sent to a human. The run is paused until it is answered; you will resume with the answer." },
      };
    }
    return { data: { ok: true, paused: false, answer: r.answer ?? null, note: r.note } };
  },
});


// ── The ticket's PRD ─────────────────────────────────────────────────────────────
// Every run is handed its ticket's PRD as context and, until now, could only READ it:
// a decision made mid-run went nowhere, and a requirement the agent discovered was
// wrong stayed wrong for every later run on the ticket.
//
// ONE tool with a `mode`, not two tools, deliberately. The two writes are the same act
// on the same document — record what this run learned about the spec — differing only
// in WHERE the text lands, and that is a parameter, not an identity. Concretely: one
// name is one thing for the model to discover among ~25 advertised tools (`update_prd`
// is findable from the word "PRD"; `append_prd_note` vs `edit_prd_section` makes the
// model pick before it knows the document), one `requires` gate, and one op to
// implement on every surface — the container image and the Actions runner each dispatch
// by tool name, so a second name is a second handler that can be forgotten in one of
// them. The modes stay separate CAPABILITY verbs (append / editSection) because their
// risk differs; only the model-facing surface is unified.
export const updatePrdTool: ToolDefinition = defineTool({
  name: "update_prd",
  description:
    'Record a change on THIS TICKET\'S PRD — the shared spec you were given in your context and that every other agent on this ticket reads. Use mode "append" (the default, and the safe one) to add a dated, signed note: a decision you made, a constraint you discovered, an assumption you had to take, or work you deliberately left out of scope. Use mode "section" ONLY to correct a section that is actually WRONG — it replaces that section\'s whole body, so pass the full replacement text, not a fragment; name the section by its exact heading (e.g. "Acceptance criteria", "Implementation Notes"). If the heading does not exist the call fails and returns the headings that do — retry with one of those, or append instead. This is not a substitute for doing the work: keep it to what a later run genuinely needs to know.',
  parameters: {
    type: "object",
    properties: {
      mode: {
        type: "string",
        enum: ["append", "section"],
        description:
          '"append" adds a dated, attributed note at the end (nothing already written is lost). "section" REPLACES the named section\'s body — only for correcting something wrong.',
      },
      section: {
        type: "string",
        description:
          'Required when mode is "section": the exact heading to replace, without the leading "##" (e.g. "Acceptance criteria").',
      },
      content: {
        type: "string",
        description:
          'The markdown to record. For mode "append", the note. For mode "section", the section\'s COMPLETE new body.',
      },
    },
    required: ["mode", "content"],
  },
  requires: ["prd.write"],
  async execute(args, ctx): Promise<ToolResult> {
    const mode = args.mode === "section" ? "section" : "append";
    const content = typeof args.content === "string" ? args.content.trim() : "";
    if (!content) return { data: { ok: false, error: "content is required" } };
    if (mode === "section") {
      const heading = typeof args.section === "string" ? args.section.trim() : "";
      if (!heading) {
        return {
          data: {
            ok: false,
            error:
              'section is required when mode is "section" — pass the exact heading to replace, or use mode "append" to add a note instead.',
          },
        };
      }
      const edited = (await ctx.caps.prd!.editSection(heading, content)) as PrdUpdateResult;
      return { data: edited as unknown as Record<string, unknown> };
    }
    const appended = (await ctx.caps.prd!.append(content)) as PrdUpdateResult;
    return { data: appended as unknown as Record<string, unknown> };
  },
});

export const finishTool: ToolDefinition = defineTool({
  name: "finish",
  description:
    'Call ONLY when the task is fully complete — every deliverable file written with real, working content (no stubs/placeholders) and every task/PRD requirement implemented. Your changes open a pull request for human review, so a partial scaffold is not "done". Provide a concise summary of what was delivered. Do NOT assert that a build/type-check/lint/test passed — you cannot run those here (CI on the PR verifies). If you are blocked rather than done, call ask_human instead of finishing with a "could not proceed" summary.',
  parameters: {
    type: "object",
    properties: { summary: { type: "string", description: "What was delivered." } },
    required: ["summary"],
  },
  // No capability: every surface can finish. The engine applies the honesty +
  // anti-stub finish gates around this control signal (loop policy, not a tool).
  async execute(args): Promise<ToolResult> {
    const summary = typeof args.summary === "string" ? args.summary.trim() : "";
    return { control: { kind: "finish", summary }, data: { ok: true } };
  },
});

/** All core tools, in canonical order. */
export const CORE_TOOLS: readonly ToolDefinition[] = [
  listFilesTool,
  searchCodeTool,
  readFileTool,
  ...SYMBOL_TOOLS,
  ...SEMANTIC_TOOLS,
  localResearchTool,
  ...DOSSIER_TOOLS,
  writeFileTool,
  editFileTool,
  deleteFileTool,
  runChecksTool,
  runCommandTool,
  ...SHELL_JOB_TOOLS,
  analyzeCodebaseTool,
  analyzeRunDeltaTool,
  scanTool,
  analyzeCpuProfileTool,
  measureCodeSizeTool,
  evaluateImprovementTool,
  ...portableTools,
  defineTool({
    name: "run_diagnostic",
    description: "List diagnostics and audits with no arguments. Supply id for the input definition, then id and input to score supplied evidence locally. No account or network access.",
    parameters: { type: "object", properties: {
      id: { type: "string" }, input: { type: "object" },
      locale: { type: "string" }, framework: { type: "string" },
    } },
    workspace: { batch: "input" },
    async execute(args) {
      const { runDiagnostic } = await import("./diagnostics/dispatch.js");
      return { data: runDiagnostic(args) };
    },
  }),
  ...GIT_TOOLS,
  webFetchTool,
  webSearchTool,
  memoryRecallTool,
  memoryRememberTool,
  memoryForgetTool,
  workspaceMemorySearchTool,
  workspaceMemoryReadTool,
  claimResourceTool,
  releaseResourceTool,
  workspaceNoteTool,
  workspaceReadTool,
  askHumanTool,
  updatePrdTool,
  finishTool,
];

/** A fresh registry seeded with the core tools — both engines build from this. */
export function buildCoreToolRegistry(): ToolRegistry {
  return new ToolRegistry(CORE_TOOLS);
}
