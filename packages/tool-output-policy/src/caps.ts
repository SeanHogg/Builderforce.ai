/**
 * The budgets, as DATA. Every surface used to carry its own numbers — the Brain's 6,000
 * generic / 16,000 `read_file`, agent-runtime's 30%-of-window with a 400K hard cap and a
 * 2K floor, the local shell's 200K capture / 30K pending buffer, the container's 60K
 * capture and 20K `run_command` reply. They live here once; a surface picks the row it
 * needs instead of restating it.
 */

import { CHARS_PER_TOKEN } from '@seanhogg/builderforce-memory/tokens';

/** Per-result cap (chars) for a tool with no row in {@link TOOL_OUTPUT_CAPS}. */
export const DEFAULT_TOOL_OUTPUT_CHARS = 6_000;

/** Default wall-clock limit for a foreground shell command. */
export const DEFAULT_COMMAND_TIMEOUT_MS = 10 * 60_000;
/** Number of jobs retained by a workspace shell. */
export const MAX_BACKGROUND_JOBS = 32;
export const BACKGROUND_JOB_LIMIT_ERROR = `too many running background jobs (${MAX_BACKGROUND_JOBS}); stop one with command_stop first`;

/** Bound a job poll and release its timer and cancellation subscription. */
export async function waitForBackgroundJob(
  done: Promise<unknown>,
  waitMs: number,
  onAbort?: (wake: () => void) => void | (() => void),
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cleanup: { onAbort?: () => void } = {};
  try {
    const stop = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, waitMs);
      const release = onAbort?.(resolve);
      if (release) cleanup.onAbort = release;
    });
    await Promise.race([done, stop]);
  } finally {
    clearTimeout(timer);
    cleanup.onAbort?.();
  }
}

export function backgroundWaitAbort(signal: AbortSignal | undefined): (wake: () => void) => void | (() => void) {
  return (wake) => {
    if (!signal) return;
    if (signal.aborted) return wake();
    signal.addEventListener('abort', wake, { once: true });
    return () => signal.removeEventListener('abort', wake);
  };
}

/** Evict the oldest finished entries and reserve space for a new job. */
function makeRoomForBackgroundJob<K>(jobs: Map<K, { status: string }>): boolean {
  if (jobs.size < MAX_BACKGROUND_JOBS) return true;
  for (const [id, job] of jobs) {
    if (job.status === 'running') continue;
    jobs.delete(id);
    if (jobs.size < MAX_BACKGROUND_JOBS) return true;
  }
  return false;
}

/** Run-scoped job handles and a bounded registry shared by workspace shells. */
export function createBackgroundJobRegistry<Job extends { status: string }, Owner extends string | number = never>(
  prefix = '',
) {
  const backgroundJobs = new Map<string, Job>();
  const nextByOwner = new Map<Owner | undefined, number>();
  const keyOf = (id: string, owner: Owner | undefined): string => JSON.stringify([owner, id]);
  return {
    reserve(owner?: Owner): string | undefined {
      if (!makeRoomForBackgroundJob(backgroundJobs)) return undefined;
      const next = (nextByOwner.get(owner) ?? 0) + 1;
      nextByOwner.set(owner, next);
      return `${prefix}job-${next}`;
    },
    get: (id: string, owner?: Owner) => backgroundJobs.get(keyOf(id, owner)),
    set: (id: string, job: Job, owner?: Owner) => backgroundJobs.set(keyOf(id, owner), job),
    delete: (id: string, owner?: Owner) => backgroundJobs.delete(keyOf(id, owner)),
    clear: () => { backgroundJobs.clear(); nextByOwner.clear(); },
    values: () => backgroundJobs.values(),
  };
}

/** Host-specific limits for command and file-read protocols. */
export const EDITOR_COMMAND_OUTPUT_CHARS = 60_000;
export const EDITOR_COMMAND_BUFFER_CHARS = 4 * 1024 * 1024;
export const BROWSER_COMMAND_OUTPUT_CHARS = 16_000;
export const NATIVE_FILE_READ_MAX_LINES = 2_000;
export const NATIVE_FILE_READ_MAX_BYTES = 50 * 1024;

/**
 * Per-tool caps (chars of the model-facing result). `read_file` is larger on purpose:
 * reading source is what a coding surface DOES, and it is paged by line with the offset
 * that continues it, so a big file costs several honest windows rather than one lossy
 * cut. Shell tools get room for a build/test summary plus the tail of the log.
 */
export const TOOL_OUTPUT_CAPS: Readonly<Record<string, number>> = {
  read_file: 16_000,
  run_command: 20_000,
  exec: 20_000,
  bash: 20_000,
  git_status: 20_000,
  git_diff: 20_000,
  git_history: 20_000,
  git_sync_latest: 20_000,
  git_undo: 20_000,
  git_redo: 20_000,
  // Up to four children's reports in one result, each capped by agent-tools'
  // `SUBAGENT_REPORT_CHARS`. A research child's report IS its deliverable: under the 6K
  // default a wait on four left the owner ~1.5K of each, and it re-spawned researchers
  // to recover what was cut (VS Code chat #6). Four full reports plus each one's header
  // and cut marker; `subagentReportBudget.test.ts` (brain-embedded) holds the two together.
  wait_agents: 34_000,
  // The Creation Canvas's reads. A board snapshot is the whole board as JSON and a real
  // board runs to tens of KB; under the 6K default the model was handed a sliver of it and
  // asked the user to re-select objects that were already there. A build file is paged
  // like `read_file` (see {@link PAGED_READ_TOOLS}).
  canvas_read_snapshot: 64_000,
  canvas_read_object: 32_000,
  canvas_read_build_file: 16_000,
};

/**
 * The cap for an INDEX result — a survey that answers "what is there?" in one short,
 * pipe-delimited line per record (`{ format: 'id|status|…', lines: '…', … }`, e.g.
 * `tasks.list { fields: "index" }`). Sized so ~300 lines fit: under the 6K default a
 * 1,253-ticket board took ~18 calls to survey (VS Code chat #273).
 *
 * Granted only to a KNOWN producer ({@link INDEX_RESULT_TOOLS}) returning a KNOWN format
 * ({@link INDEX_FORMATS}): the same tool's compact/slim rows are JSON objects several times
 * larger per record, and any other tool (an MCP relay, a web fetch) could return the same
 * shape — neither may claim 24K by looking like an index.
 */
export const INDEX_RESULT_CHARS = 24_000;

/** `tasks.list { fields: "index" }`'s column header — the api's producer imports it from here. */
export const TASK_INDEX_FORMAT = 'id|status|type|parent|title';

/** Every index `format` header the policy recognises. */
export const INDEX_FORMATS: ReadonlySet<string> = new Set([TASK_INDEX_FORMAT]);

/** The tools allowed to return an index survey: the catalog id and its advertised name. */
export const INDEX_RESULT_TOOLS: ReadonlySet<string> = new Set(['tasks.list', 'builtin_tasks_list']);

/** Whether `tool`'s result is an index survey ({@link INDEX_RESULT_CHARS}): a known producer,
 *  a known `format` header, and the rows as one `lines` string. */
export function isIndexResult(tool: string, out: unknown): boolean {
  if (!INDEX_RESULT_TOOLS.has(tool)) return false;
  if (!out || typeof out !== 'object' || Array.isArray(out)) return false;
  const r = out as Record<string, unknown>;
  return typeof r.format === 'string' && INDEX_FORMATS.has(r.format) && typeof r.lines === 'string';
}

/**
 * The table cap for this RESULT: {@link INDEX_RESULT_CHARS} for an index survey (never
 * another tool's row), else the tool's own row. A tool's index mode is recognised from
 * what it returned, so no caller has to thread the call's arguments.
 */
export function resultTableCap(tool: string, out: unknown, caps: Readonly<Record<string, number>> = TOOL_OUTPUT_CAPS): number {
  return isIndexResult(tool, out) ? Math.max(DEFAULT_TOOL_OUTPUT_CHARS, INDEX_RESULT_CHARS) : toolOutputCap(tool, caps);
}

/** The tool whose results are paged by line rather than sliced by char. */
export const READ_FILE_TOOL = 'read_file';

/**
 * Every tool whose result is a file read paged at a line boundary, with the tool that
 * finds a symbol in the same files without reading them: `read_file` (`search_code`) and the
 * Creation Canvas's `canvas_read_build_file` (`canvas_search_build_files`) — same
 * `{content, offset, totalLines, truncated}` shape, same `offset` continuation. A paged read
 * is never cut mid-line and always says where it stopped.
 */
export const PAGED_READ_TOOLS: Readonly<Record<string, PagedReadTool>> = {
  // `read_file`'s `offset` applies to each path of a `paths[]` read (agent-tools core-tools).
  [READ_FILE_TOOL]: { search: 'search_code', perPathOffset: true },
  // The canvas's `offset` is honoured for a SINGLE path only.
  canvas_read_build_file: { search: 'canvas_search_build_files', perPathOffset: false },
};

/** What a paged read tool tells the model about continuing and searching. */
export interface PagedReadTool {
  /** The tool that finds a symbol without reading the file. */
  search: string;
  /** Whether `offset` applies to each path of a multi-path read (else: one path at a time). */
  perPathOffset: boolean;
}

/** Whether a tool's result is a line-paged file read. */
export function isPagedReadTool(tool: string): boolean {
  return Object.prototype.hasOwnProperty.call(PAGED_READ_TOOLS, tool);
}

/** The search tool a paged read's note points at when paging cannot reach what is wanted. */
export function pagedReadSearchTool(tool: string): string {
  return PAGED_READ_TOOLS[tool]?.search ?? 'search_code';
}

/** Whether a paged read's `offset` applies to each path of a multi-path read. */
export function pagedReadOffsetsPerPath(tool: string): boolean {
  return PAGED_READ_TOOLS[tool]?.perPathOffset ?? true;
}

/** Tool names whose result is a shell/build/test log. */
export const SHELL_TOOLS: ReadonlySet<string> = new Set(['run_command', 'exec', 'bash', 'shell', 'process']);

/** Even the largest window (~2M tokens) should not spend more than ~100K tokens on one result. */
export const HARD_MAX_TOOL_RESULT_CHARS = 400_000;

/** Max share of the context window one tool result may occupy (window-relative cap). */
export const TOOL_RESULT_WINDOW_SHARE = 0.3;

/**
 * Rough chars-per-token used to turn a window share into a char budget. Memory owns the ONE
 * chars-per-token constant (`@seanhogg/builderforce-memory/tokens`); this keeps the policy's name for it.
 */
export const TOOL_RESULT_CHARS_PER_TOKEN: number = CHARS_PER_TOKEN;

/** A cut never keeps less than this — the model must still see what the content was. */
export const MIN_KEEP_CHARS = 2_000;

/**
 * Capture buffers for a running process (how much of a live log is HELD, not what the
 * model is handed). The tail is kept: a build or test run prints its verdict last.
 */
export const SHELL_CAPTURE_CHARS = {
  /** agent-runtime's aggregated exec buffer. */
  local: 200_000,
  /** agent-runtime's pending (not-yet-polled) buffer. */
  localPending: 30_000,
  /** The cloud container's per-command buffer. */
  container: 60_000,
} as const;

/** The cap for one tool's result. `caps` overrides the table (tests, a surface's own row). */
export function toolOutputCap(tool: string, caps: Readonly<Record<string, number>> = TOOL_OUTPUT_CAPS): number {
  return caps[tool] ?? DEFAULT_TOOL_OUTPUT_CHARS;
}

/**
 * The window-relative cap: {@link TOOL_RESULT_WINDOW_SHARE} of the context window, in
 * chars, never above {@link HARD_MAX_TOOL_RESULT_CHARS}.
 */
export function windowToolResultCap(contextWindowTokens: number): number {
  const maxTokens = Math.floor(contextWindowTokens * TOOL_RESULT_WINDOW_SHARE);
  return Math.min(maxTokens * TOOL_RESULT_CHARS_PER_TOKEN, HARD_MAX_TOOL_RESULT_CHARS);
}

/** The most one `read_file` result may hold, however large the window (PRD 35 E4). */
export const READ_FILE_MAX_CHARS = 64_000;

/**
 * THE window-sized cap for one tool result (PRD 35 §6.10), from the table row and the
 * serving model's context window:
 *
 *   • `read_file` with a known window → the window share, clamped to
 *     [table row (16K), {@link READ_FILE_MAX_CHARS}] — a big window reads a big file in
 *     fewer windows, a tiny one still gets a whole-line page;
 *   • every other tool with a known window → the smaller of its row and the window share;
 *   • unknown window → the table row (today's behaviour).
 */
export function windowedCap(tool: string, tableCap: number, contextWindowTokens?: number): number {
  if (typeof contextWindowTokens !== 'number' || !Number.isFinite(contextWindowTokens) || contextWindowTokens <= 0) return tableCap;
  const share = windowToolResultCap(contextWindowTokens);
  if (isPagedReadTool(tool)) return Math.min(READ_FILE_MAX_CHARS, Math.max(tableCap, share));
  return Math.min(tableCap, share);
}

/**
 * The file-tool caps (counts and bytes, not model-facing chars): what one `list_files` walk
 * collects, what it returns, the most one `read_file` reads from disk, and the matches one
 * `search_code` returns. Every host that lists, reads or searches files takes them from here;
 * the container receives them through `gen-container-shared.mjs`.
 */
/** Files one `list_files` walk collects before it stops and says so. */
export const LIST_MAX_FILES = 5_000;
/** Entries one `list_files` call returns to the model (the rest is `truncated`). */
export const LIST_RETURN_MAX = 400;
/** Bytes one `read_file` reads from disk; a larger file is cut and marked truncated. */
export const READ_MAX_BYTES = 2 * 1024 * 1024;
/** Matches one `search_code` call returns; past this the result says `truncated`. */
export const SEARCH_MAX_MATCHES = 100;
/** Largest file a SNAPSHOT / sync / import / governance walk carries as source (512 KiB); a bigger one is an asset, not editable text, and is skipped. */
export const SNAPSHOT_FILE_MAX_BYTES = 512 * 1024;
/** Largest shell output (512 KiB) a shell-bleed validation reads when checking a command's stdout for bled file content. */
export const SHELL_BLEED_MAX_BYTES = 512 * 1024;
/** Files the IDE panel's project search (Worker) reads before it reports `truncated`. */
export const PANEL_SEARCH_MAX_FILES = 400;
/** Files an UNSCOPED agent search over R2 reads: one page of keys (each read is a GET against the Worker's subrequest budget). */
export const R2_AGENT_SEARCH_MAX_FILES = 1_000;

/** Whether a tool's output is a shell/build/test log. */
export function isShellTool(tool: string): boolean {
  return SHELL_TOOLS.has(tool);
}
