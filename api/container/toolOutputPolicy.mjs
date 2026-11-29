/**
 * GENERATED FILE — do not edit by hand.
 *
 * Compiled from `packages/tool-output-policy/src` (caps.ts, textCut.ts, shellSummary.ts, jsonProjection.ts, readFileWindow.ts, policy.ts, modelPolicy.ts) into one dependency-free ESM
 * module for the Cloudflare Container, which has no build step.
 *
 * Regenerate with `node scripts/gen-container-shared.mjs` (from `api/`).
 * `--check` fails the build when the source no longer matches the hash below.
 *
 * @source-sha256 88b93b3e1ceba695b686b57a3c360e8816544b9998dd959da3f5756380e99e8f
 */
// ── caps.ts ──
/**
 * The budgets, as DATA. Every surface used to carry its own numbers — the Brain's 6,000
 * generic / 16,000 `read_file`, agent-runtime's 30%-of-window with a 400K hard cap and a
 * 2K floor, the local shell's 200K capture / 30K pending buffer, the container's 60K
 * capture and 20K `run_command` reply. They live here once; a surface picks the row it
 * needs instead of restating it.
 */
import { CHARS_PER_TOKEN } from '@seanhogg/builderforce-memory/tokens';
/** Per-result cap (chars) for a tool with no row in {@link TOOL_OUTPUT_CAPS}. */
const DEFAULT_TOOL_OUTPUT_CHARS = 6_000;
/** Default wall-clock limit for a foreground shell command. */
const DEFAULT_COMMAND_TIMEOUT_MS = 10 * 60_000;
/** Number of jobs retained by a workspace shell. */
const MAX_BACKGROUND_JOBS = 32;
const BACKGROUND_JOB_LIMIT_ERROR = `too many running background jobs (${MAX_BACKGROUND_JOBS}); stop one with command_stop first`;
/** Bound a job poll and release its timer and cancellation subscription. */
async function waitForBackgroundJob(done, waitMs, onAbort) {
    let timer;
    const cleanup = {};
    try {
        const stop = new Promise((resolve) => {
            timer = setTimeout(resolve, waitMs);
            const release = onAbort?.(resolve);
            if (release)
                cleanup.onAbort = release;
        });
        await Promise.race([done, stop]);
    }
    finally {
        clearTimeout(timer);
        cleanup.onAbort?.();
    }
}
function backgroundWaitAbort(signal) {
    return (wake) => {
        if (!signal)
            return;
        if (signal.aborted)
            return wake();
        signal.addEventListener('abort', wake, { once: true });
        return () => signal.removeEventListener('abort', wake);
    };
}
/** Evict the oldest finished entries and reserve space for a new job. */
function makeRoomForBackgroundJob(jobs) {
    if (jobs.size < MAX_BACKGROUND_JOBS)
        return true;
    for (const [id, job] of jobs) {
        if (job.status === 'running')
            continue;
        jobs.delete(id);
        if (jobs.size < MAX_BACKGROUND_JOBS)
            return true;
    }
    return false;
}
/** Run-scoped job handles and a bounded registry shared by workspace shells. */
function createBackgroundJobRegistry(prefix = '') {
    const backgroundJobs = new Map();
    const nextByOwner = new Map();
    const keyOf = (id, owner) => JSON.stringify([owner, id]);
    return {
        reserve(owner) {
            if (!makeRoomForBackgroundJob(backgroundJobs))
                return undefined;
            const next = (nextByOwner.get(owner) ?? 0) + 1;
            nextByOwner.set(owner, next);
            return `${prefix}job-${next}`;
        },
        get: (id, owner) => backgroundJobs.get(keyOf(id, owner)),
        set: (id, job, owner) => backgroundJobs.set(keyOf(id, owner), job),
        delete: (id, owner) => backgroundJobs.delete(keyOf(id, owner)),
        clear: () => { backgroundJobs.clear(); nextByOwner.clear(); },
        values: () => backgroundJobs.values(),
    };
}
/** Host-specific limits for command and file-read protocols. */
const EDITOR_COMMAND_OUTPUT_CHARS = 60_000;
const EDITOR_COMMAND_BUFFER_CHARS = 4 * 1024 * 1024;
const BROWSER_COMMAND_OUTPUT_CHARS = 16_000;
const NATIVE_FILE_READ_MAX_LINES = 2_000;
const NATIVE_FILE_READ_MAX_BYTES = 50 * 1024;
/**
 * Per-tool caps (chars of the model-facing result). `read_file` is larger on purpose:
 * reading source is what a coding surface DOES, and it is paged by line with the offset
 * that continues it, so a big file costs several honest windows rather than one lossy
 * cut. Shell tools get room for a build/test summary plus the tail of the log.
 */
const TOOL_OUTPUT_CAPS = {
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
const INDEX_RESULT_CHARS = 24_000;
/** `tasks.list { fields: "index" }`'s column header — the api's producer imports it from here. */
const TASK_INDEX_FORMAT = 'id|status|type|parent|title';
/** Every index `format` header the policy recognises. */
const INDEX_FORMATS = new Set([TASK_INDEX_FORMAT]);
/** The tools allowed to return an index survey: the catalog id and its advertised name. */
const INDEX_RESULT_TOOLS = new Set(['tasks.list', 'builtin_tasks_list']);
/** Whether `tool`'s result is an index survey ({@link INDEX_RESULT_CHARS}): a known producer,
 *  a known `format` header, and the rows as one `lines` string. */
function isIndexResult(tool, out) {
    if (!INDEX_RESULT_TOOLS.has(tool))
        return false;
    if (!out || typeof out !== 'object' || Array.isArray(out))
        return false;
    const r = out;
    return typeof r.format === 'string' && INDEX_FORMATS.has(r.format) && typeof r.lines === 'string';
}
/**
 * The table cap for this RESULT: {@link INDEX_RESULT_CHARS} for an index survey (never
 * another tool's row), else the tool's own row. A tool's index mode is recognised from
 * what it returned, so no caller has to thread the call's arguments.
 */
function resultTableCap(tool, out, caps = TOOL_OUTPUT_CAPS) {
    return isIndexResult(tool, out) ? Math.max(DEFAULT_TOOL_OUTPUT_CHARS, INDEX_RESULT_CHARS) : toolOutputCap(tool, caps);
}
/** The tool whose results are paged by line rather than sliced by char. */
const READ_FILE_TOOL = 'read_file';
/**
 * Every tool whose result is a file read paged at a line boundary, with the tool that
 * finds a symbol in the same files without reading them: `read_file` (`search_code`) and the
 * Creation Canvas's `canvas_read_build_file` (`canvas_search_build_files`) — same
 * `{content, offset, totalLines, truncated}` shape, same `offset` continuation. A paged read
 * is never cut mid-line and always says where it stopped.
 */
const PAGED_READ_TOOLS = {
    // `read_file`'s `offset` applies to each path of a `paths[]` read (agent-tools core-tools).
    [READ_FILE_TOOL]: { search: 'search_code', perPathOffset: true },
    // The canvas's `offset` is honoured for a SINGLE path only.
    canvas_read_build_file: { search: 'canvas_search_build_files', perPathOffset: false },
};
/** Whether a tool's result is a line-paged file read. */
function isPagedReadTool(tool) {
    return Object.prototype.hasOwnProperty.call(PAGED_READ_TOOLS, tool);
}
/** The search tool a paged read's note points at when paging cannot reach what is wanted. */
function pagedReadSearchTool(tool) {
    return PAGED_READ_TOOLS[tool]?.search ?? 'search_code';
}
/** Whether a paged read's `offset` applies to each path of a multi-path read. */
function pagedReadOffsetsPerPath(tool) {
    return PAGED_READ_TOOLS[tool]?.perPathOffset ?? true;
}
/** Tool names whose result is a shell/build/test log. */
const SHELL_TOOLS = new Set(['run_command', 'exec', 'bash', 'shell', 'process']);
/** Even the largest window (~2M tokens) should not spend more than ~100K tokens on one result. */
const HARD_MAX_TOOL_RESULT_CHARS = 400_000;
/** Max share of the context window one tool result may occupy (window-relative cap). */
const TOOL_RESULT_WINDOW_SHARE = 0.3;
/**
 * Rough chars-per-token used to turn a window share into a char budget. Memory owns the ONE
 * chars-per-token constant (`@seanhogg/builderforce-memory/tokens`); this keeps the policy's name for it.
 */
const TOOL_RESULT_CHARS_PER_TOKEN = CHARS_PER_TOKEN;
/** A cut never keeps less than this — the model must still see what the content was. */
const MIN_KEEP_CHARS = 2_000;
/**
 * Capture buffers for a running process (how much of a live log is HELD, not what the
 * model is handed). The tail is kept: a build or test run prints its verdict last.
 */
const SHELL_CAPTURE_CHARS = {
    /** agent-runtime's aggregated exec buffer. */
    local: 200_000,
    /** agent-runtime's pending (not-yet-polled) buffer. */
    localPending: 30_000,
    /** The cloud container's per-command buffer. */
    container: 60_000,
};
/** The cap for one tool's result. `caps` overrides the table (tests, a surface's own row). */
function toolOutputCap(tool, caps = TOOL_OUTPUT_CAPS) {
    return caps[tool] ?? DEFAULT_TOOL_OUTPUT_CHARS;
}
/**
 * The window-relative cap: {@link TOOL_RESULT_WINDOW_SHARE} of the context window, in
 * chars, never above {@link HARD_MAX_TOOL_RESULT_CHARS}.
 */
function windowToolResultCap(contextWindowTokens) {
    const maxTokens = Math.floor(contextWindowTokens * TOOL_RESULT_WINDOW_SHARE);
    return Math.min(maxTokens * TOOL_RESULT_CHARS_PER_TOKEN, HARD_MAX_TOOL_RESULT_CHARS);
}
/** The most one `read_file` result may hold, however large the window (PRD 35 E4). */
const READ_FILE_MAX_CHARS = 64_000;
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
function windowedCap(tool, tableCap, contextWindowTokens) {
    if (typeof contextWindowTokens !== 'number' || !Number.isFinite(contextWindowTokens) || contextWindowTokens <= 0)
        return tableCap;
    const share = windowToolResultCap(contextWindowTokens);
    if (isPagedReadTool(tool))
        return Math.min(READ_FILE_MAX_CHARS, Math.max(tableCap, share));
    return Math.min(tableCap, share);
}
/**
 * The file-tool caps (counts and bytes, not model-facing chars): what one `list_files` walk
 * collects, what it returns, the most one `read_file` reads from disk, and the matches one
 * `search_code` returns. Every host that lists, reads or searches files takes them from here;
 * the container receives them through `gen-container-shared.mjs`.
 */
/** Files one `list_files` walk collects before it stops and says so. */
const LIST_MAX_FILES = 5_000;
/** Entries one `list_files` call returns to the model (the rest is `truncated`). */
const LIST_RETURN_MAX = 400;
/** Bytes one `read_file` reads from disk; a larger file is cut and marked truncated. */
const READ_MAX_BYTES = 2 * 1024 * 1024;
/** Matches one `search_code` call returns; past this the result says `truncated`. */
const SEARCH_MAX_MATCHES = 100;
/** Largest file a SNAPSHOT / sync / import / governance walk carries as source (512 KiB); a bigger one is an asset, not editable text, and is skipped. */
const SNAPSHOT_FILE_MAX_BYTES = 512 * 1024;
/** Largest shell output (512 KiB) a shell-bleed validation reads when checking a command's stdout for bled file content. */
const SHELL_BLEED_MAX_BYTES = 512 * 1024;
/** Files the IDE panel's project search (Worker) reads before it reports `truncated`. */
const PANEL_SEARCH_MAX_FILES = 400;
/** Files an UNSCOPED agent search over R2 reads: one page of keys (each read is a GET against the Worker's subrequest budget). */
const R2_AGENT_SEARCH_MAX_FILES = 1_000;
/** Whether a tool's output is a shell/build/test log. */
function isShellTool(tool) {
    return SHELL_TOOLS.has(tool);
}

// ── textCut.ts ──
/**
 * Plain-text cuts. Four shapes, each owned once:
 *
 *   • {@link keepTail}       — a capture BUFFER for a live process (the verdict prints last);
 *   • {@link cutHead}        — a result whose beginning is what matters, snapped to a line;
 *   • {@link cutHeadTail}    — a log: the command's start AND its end (where test/build
 *                              summaries live), with an explicit elision marker between;
 *   • {@link truncateMiddle} — a short free-text value (a label, a title, an error) cut at
 *                              its middle, never splitting a surrogate pair.
 */
/** Keep the last `max` chars — a rolling capture buffer. */
function keepTail(text, max) {
    if (text.length <= max)
        return text;
    return text.slice(text.length - max);
}
const DEFAULT_TRUNCATION_SUFFIX = "\n\n⚠️ [Content truncated — original was too large for the model's context window. " +
    'The content above is a partial view. If you need more, request specific sections or use ' +
    'offset/limit parameters to read smaller chunks.]';
/** Keep the head of `text` within `maxChars` (suffix included), cut at a line boundary when one is near. */
function cutHead(text, maxChars, opts = {}) {
    if (text.length <= maxChars)
        return text;
    const suffix = opts.suffix ?? DEFAULT_TRUNCATION_SUFFIX;
    const snap = opts.snap ?? 0.8;
    const keep = Math.max(opts.minKeep ?? 0, maxChars - suffix.length);
    if (keep <= 0)
        return opts.emptyNotice ?? suffix.trim();
    let cutPoint = keep;
    const lastNewline = text.lastIndexOf('\n', keep);
    if (lastNewline > keep * snap)
        cutPoint = lastNewline;
    return text.slice(0, cutPoint) + suffix;
}
/** Room reserved for the elision marker. */
const MARKER_RESERVE = 160;
function countLines(text) {
    let n = 0;
    for (let i = 0; i < text.length; i++)
        if (text.charCodeAt(i) === 10)
            n++;
    return n;
}
/**
 * Keep the head and the tail of `text` within `maxChars`, both snapped to line
 * boundaries, with a marker that says exactly how much was elided. The tail gets the
 * larger share by default: a build or test run prints its verdict at the end.
 */
function cutHeadTail(text, maxChars, opts = {}) {
    if (text.length <= maxChars)
        return text;
    const budget = maxChars - MARKER_RESERVE;
    if (budget <= 0)
        return keepTail(text, Math.max(0, maxChars));
    const headShare = Math.min(1, Math.max(0, opts.headShare ?? 0.25));
    const headBudget = Math.floor(budget * headShare);
    const tailBudget = budget - headBudget;
    let headEnd = headBudget;
    const nl = text.lastIndexOf('\n', headBudget);
    if (nl > headBudget * 0.8)
        headEnd = nl;
    let tailStart = text.length - tailBudget;
    const nextNl = text.indexOf('\n', tailStart);
    if (nextNl >= 0 && nextNl - tailStart < tailBudget * 0.2)
        tailStart = nextNl + 1;
    const head = text.slice(0, headEnd);
    const tail = text.slice(tailStart);
    const elided = text.slice(headEnd, tailStart);
    const marker = `\n…[${elided.length.toLocaleString('en-US')} chars (${countLines(elided).toLocaleString('en-US')} lines) elided — showing the first ${head.length.toLocaleString('en-US')} and the last ${tail.length.toLocaleString('en-US')} of ${text.length.toLocaleString('en-US')} chars]…\n`;
    return `${head}${marker}${tail}`;
}
const defaultMiddleMarker = (omitted) => `\n…(${omitted.toLocaleString('en-US')} chars omitted from the middle)…\n`;
const isHighSurrogate = (c) => c >= 0xd800 && c <= 0xdbff;
const isLowSurrogate = (c) => c >= 0xdc00 && c <= 0xdfff;
/** The first `n` chars of `s`, never ending on a lone high surrogate. */
function safePrefix(s, n) {
    let end = Math.max(0, Math.min(n, s.length));
    if (end > 0 && end < s.length && isHighSurrogate(s.charCodeAt(end - 1)))
        end -= 1;
    return s.slice(0, end);
}
/** The last `n` chars of `s`, never starting on a lone low surrogate. */
function safeSuffix(s, n) {
    if (n <= 0)
        return '';
    let start = Math.max(0, s.length - n);
    if (start > 0 && isLowSurrogate(s.charCodeAt(start)))
        start += 1;
    return s.slice(start);
}
/**
 * Bound `text` to `max` characters by cutting its MIDDLE: head and tail kept, one marker
 * between. Cuts never split a surrogate pair (so a cut may keep one char fewer). When the
 * budget cannot hold even the marker, the head alone is returned.
 */
function truncateMiddle(text, max, opts = {}) {
    if (text.length <= max)
        return text;
    const { marker = defaultMiddleMarker, symmetric = false } = opts;
    const markerFor = typeof marker === 'string' ? () => marker : marker;
    const room = Math.max(0, max - markerFor(text.length).length);
    if (room === 0)
        return safePrefix(text, max);
    const tailShare = Math.floor(room / 2);
    const head = safePrefix(text, symmetric ? tailShare : room - tailShare);
    const tail = safeSuffix(text, tailShare);
    return `${head}${markerFor(text.length - head.length - tail.length)}${tail}`;
}

// ── shellSummary.ts ──
/**
 * The shell/test/build output summarizer.
 *
 * A failing `pnpm test` prints thousands of lines of passing noise and buries the few
 * that matter — which test failed, the assertion diff, the compiler error — somewhere
 * in the middle. A head slice hands the model the noise and drops the verdict; a tail
 * slice keeps the verdict and drops the failure detail. This keeps what a developer
 * would read: the failing test names, every error line, the assertion diffs, and the
 * last {@link DEFAULT_TAIL_LINES} lines, and says how much passing output it dropped.
 *
 * Recognises vitest, jest, pytest, cargo, tsc and go test; anything else still gets the
 * generic error-line + tail treatment.
 */
const DEFAULT_TAIL_LINES = 40;
/** Assertion-diff lines kept after a diff header. */
const MAX_DIFF_LINES = 24;
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
function stripAnsi(text) {
    return text.replace(ANSI, '');
}
const RUNNER_SIGNATURES = [
    ['vitest', /\bvitest\b|^\s*(?:Test Files|Tests)\s+\d+\s+(?:failed|passed)|^\s*[❯›]\s+\S+\.(?:test|spec)\.[cm]?[jt]sx?/m],
    ['jest', /^\s*(?:PASS|FAIL)\s+\S+\.(?:test|spec)\.[cm]?[jt]sx?|^Test Suites:\s+\d+/m],
    ['pytest', /=+ test session starts =+|^(?:FAILED|ERROR) \S+::|=+ .*\b(?:passed|failed)\b.* in [\d.]+s =+/m],
    ['cargo', /^\s*(?:Compiling|Finished|Running) .*|^test result: (?:ok|FAILED)\.|^error(?:\[E\d+\])?: /m],
    ['tsc', /\berror TS\d+:/],
    ['go', /^(?:---|===) (?:FAIL|RUN|PASS):|^(?:ok|FAIL)\s+\S+\s+[\d.]+s/m],
];
/** Which test/build tool printed this output. */
function detectRunner(text) {
    for (const [runner, re] of RUNNER_SIGNATURES)
        if (re.test(text))
            return runner;
    return 'unknown';
}
/** Lines that are pure passing / progress noise. */
const NOISE = [
    /^\s*[✓√✔]\s/,
    /^\s*PASS\s/,
    /^\s*PASSED\b/,
    /\bPASSED\s*(?:\[\s*\d+%\])?$/,
    /^test .* \.\.\. ok$/,
    /^ok\s+\S+\s+[\d.]+s/,
    /^=== RUN\s/,
    /^--- PASS:/,
    /^\s*Compiling\s/,
    /^\s*Downloaded?\s/,
    /^\s*$/,
];
/** Lines that name a failure or an error. */
const ERROR_LINE = [
    /\berror\b|\bERROR\b|\bError\b/,
    /\bFAIL(?:ED|URE)?\b|\bfailed\b/,
    /^\s*[✗×✕❌]\s/,
    /\bpanic(?:ked)?\b|^Traceback \(most recent call last\)/,
    /\bAssertion(?:Error)?\b|\bassert(?:ion)?\b/,
    /^E\s{2,}/, // pytest assertion detail
    /^\s*●\s/, // jest failing test header
    /\berror TS\d+:/,
    /^\s*-->\s.+:\d+:\d+$/, // cargo error location
];
/** Lines that open an assertion diff — the following +/- lines are kept with them. */
const DIFF_HEADER = /^\s*(?:[-+]\s*Expected|[-+]\s*Received|Expected:|Received:|expected:|actual:|Difference:|- expected|\+ actual|assert .* ==)/;
const DIFF_BODY = /^\s*[-+](?!-)|^\s{2,}\S/;
/** Failing-test name extractors, per runner. Group 1 is the name. */
const FAILING_TEST = [
    /^\s*(?:FAIL|×|✕|✗)\s+(\S+\.(?:test|spec)\.[cm]?[jt]sx?(?:\s+>\s+.+?)?)(?:\s+\d+ms)?$/, // vitest/jest file (+ test path)
    /^\s*●\s+(.+?)\s*$/, // jest
    /^\s*[×✕✗]\s+(.+?)(?:\s+\d+ms)?$/, // vitest/jest test line
    /^FAILED\s+(\S+::\S+)/, // pytest
    /^test\s+(\S+)\s+\.\.\.\s+FAILED$/, // cargo
    /^---\s+FAIL:\s+(\S+)/, // go
];
function isNoise(line) {
    return NOISE.some((re) => re.test(line));
}
function isErrorLine(line) {
    return ERROR_LINE.some((re) => re.test(line));
}
function failingTestName(line) {
    for (const re of FAILING_TEST) {
        const m = re.exec(line);
        if (m && m[1])
            return m[1].trim();
    }
    return null;
}
/**
 * Summarize a shell/test/build log to fit `maxChars`. Output already within budget is
 * returned untouched (ANSI and all) — the summarizer only ever runs when something has
 * to be dropped.
 */
function summarizeShellOutput(raw, opts) {
    const tailLines = opts.tailLines ?? DEFAULT_TAIL_LINES;
    if (raw.length <= opts.maxChars) {
        return { text: raw, runner: detectRunner(raw), failingTests: [], droppedNoise: 0 };
    }
    const text = stripAnsi(raw).replace(/\r\n?/g, '\n');
    const runner = detectRunner(text);
    const lines = text.split('\n');
    const tailFrom = Math.max(0, lines.length - tailLines);
    const tail = lines.slice(tailFrom);
    const failing = [];
    const seenFailing = new Set();
    const kept = [];
    const seenKept = new Set();
    let droppedNoise = 0;
    let diffLeft = 0;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const name = failingTestName(line);
        if (name && !seenFailing.has(name)) {
            seenFailing.add(name);
            failing.push(name);
        }
        if (i >= tailFrom)
            continue; // the tail is shown verbatim below
        if (DIFF_HEADER.test(line)) {
            diffLeft = MAX_DIFF_LINES;
            kept.push(line);
            continue;
        }
        if (diffLeft > 0) {
            if (DIFF_BODY.test(line) && !isNoise(line)) {
                kept.push(line);
                diffLeft--;
                continue;
            }
            diffLeft = 0;
        }
        if (isNoise(line)) {
            droppedNoise++;
            continue;
        }
        if (isErrorLine(line)) {
            const key = line.trim();
            if (seenKept.has(key))
                continue;
            seenKept.add(key);
            kept.push(line);
        }
    }
    const header = `[output summarised${runner === 'unknown' ? '' : ` (${runner})`}: ${lines.length.toLocaleString('en-US')} lines / ${raw.length.toLocaleString('en-US')} chars → failing tests, error lines, assertion diffs and the last ${tail.length} lines; ${droppedNoise.toLocaleString('en-US')} passing/progress lines dropped. Re-run a narrower command (one test file, grep) for more.]`;
    const failingBlock = failing.length > 0 ? `Failing tests (${failing.length}):\n${failing.slice(0, 50).map((n) => `  - ${n}`).join('\n')}${failing.length > 50 ? `\n  … +${failing.length - 50} more` : ''}` : '';
    const tailBlock = `--- last ${tail.length} lines ---\n${tail.join('\n')}`;
    // The tail and header are fixed; the error section gets what is left.
    const fixed = [header, failingBlock, tailBlock].filter(Boolean).join('\n\n');
    const room = opts.maxChars - fixed.length - 40;
    let errorsBlock = '';
    if (kept.length > 0 && room > 200) {
        const body = `--- errors (${kept.length} lines) ---\n${kept.join('\n')}`;
        errorsBlock = body.length <= room ? body : cutHead(body, room, { suffix: '\n…[more error lines elided]' });
    }
    const assembled = [header, failingBlock, errorsBlock, tailBlock].filter(Boolean).join('\n\n');
    // Pathological tails (one 50K-char line) still have to fit.
    const fitted = assembled.length <= opts.maxChars ? assembled : cutHeadTail(assembled, opts.maxChars, { headShare: 0.5 });
    return { text: fitted, runner, failingTests: failing, droppedNoise };
}

// ── jsonProjection.ts ──
/**
 * Large-JSON projection. A head slice of a big JSON result hands the model the first
 * few rows and a broken bracket; it never learns what fields exist or how many rows it
 * missed. A projection keeps the SHAPE instead: every top-level key, nested values to a
 * bounded depth, arrays cut to their first items with an explicit count of the rest,
 * and long strings clipped with their length — so the model can re-call the tool with
 * the filter or limit it now knows it needs.
 */
/** Progressively tighter projections, tried in order until one fits. */
const STEPS = [
    { depth: 4, arrayItems: 10, stringChars: 400 },
    { depth: 3, arrayItems: 5, stringChars: 200 },
    { depth: 2, arrayItems: 3, stringChars: 120 },
    { depth: 2, arrayItems: 1, stringChars: 80 },
    { depth: 1, arrayItems: 1, stringChars: 60 },
];
function describe(value) {
    if (Array.isArray(value))
        return `[array: ${value.length} items]`;
    if (value && typeof value === 'object')
        return `{object: ${Object.keys(value).length} keys}`;
    return String(value);
}
function projectValue(value, step, depth) {
    if (typeof value === 'string') {
        return value.length > step.stringChars ? `${value.slice(0, step.stringChars)}…(+${value.length - step.stringChars} chars)` : value;
    }
    if (value === null || typeof value !== 'object')
        return value;
    if (depth >= step.depth)
        return describe(value);
    if (Array.isArray(value)) {
        const head = value.slice(0, step.arrayItems).map((v) => projectValue(v, step, depth + 1));
        if (value.length > step.arrayItems)
            head.push(`…(+${value.length - step.arrayItems} more of ${value.length} items)`);
        return head;
    }
    const out = {};
    for (const [k, v] of Object.entries(value))
        out[k] = projectValue(v, step, depth + 1);
    return out;
}
/**
 * Project `value` to fit `maxChars` of JSON. Top-level keys always survive (depth 0 is
 * never summarised away); arrays and strings shrink step by step until it fits.
 */
function projectJson(value, maxChars) {
    let last = { value: undefined, json: '', fits: false };
    for (const step of STEPS) {
        const projected = projectValue(value, step, 0);
        const json = JSON.stringify(projected);
        last = { value: projected, json, fits: json.length <= maxChars };
        if (last.fits)
            return last;
    }
    return last;
}

// ── readFileWindow.ts ──
/**
 * `read_file` paged at a LINE boundary — lifted from brain-embedded's `toolResultBudget.ts`,
 * which learned it the hard way:
 *
 *   `read_file` returns up to 2,000 lines, then `{content, truncated, totalLines,
 *   offset, note}` — the continuation fields AFTER the content. Slicing the JSON at a
 *   char cap cut mid-line and, because they sit at the end, deleted every one of those
 *   fields. The model was handed ~10% of a 54 KB service file with no line number for
 *   where it stopped, no total, and no `offset` to continue from. Measured on chat #99:
 *   one file read six times, 45% of all calls revisiting ground already covered, and the
 *   requested change never made.
 *
 * So a file read is trimmed the way the tool itself pages: at a line boundary, with the
 * structured fields rewritten to describe exactly what was returned and the precise
 * `offset` that continues it. A large file costs several honest windows instead of one
 * dishonest one — and the model can page forward instead of guessing.
 */
/** Per-result cap for `read_file` (chars of JSON). */
const READ_FILE_RESULT_CHARS = TOOL_OUTPUT_CAPS.read_file ?? 16_000;
function isReadFileResult(out) {
    return !!out && typeof out === 'object' && !Array.isArray(out)
        && out.ok !== false
        && typeof out.content === 'string';
}
/**
 * Cut a `read_file` result to the budget at a line boundary and rewrite its paging
 * fields so the model knows exactly which lines it has and which `offset` continues.
 */
function windowReadFile(out, opts = {}) {
    const maxChars = opts.maxChars ?? READ_FILE_RESULT_CHARS;
    const tool = opts.tool ?? 'read_file';
    const withNote = (result) => opts.advisory && opts.attachAdvisory ? opts.attachAdvisory(result, opts.advisory) : result;
    /** `served` is the window before the advisory — what read coverage records. */
    const done = (served, truncated) => ({ value: withNote(served), served, truncated });
    const lines = out.content.split('\n');
    const offset = typeof out.offset === 'number' && out.offset > 0 ? Math.floor(out.offset) : 1;
    const totalLines = typeof out.totalLines === 'number' && out.totalLines > 0 ? Math.floor(out.totalLines) : offset + lines.length - 1;
    const alreadyPartial = out.truncated === true;
    const served = (kept, note) => {
        const lastLine = offset + kept.length - 1;
        return { ...out, content: kept.join('\n'), offset, totalLines, truncated: lastLine < totalLines || alreadyPartial, note };
    };
    const build = (kept, note) => withNote(served(kept, note));
    const fits = (value) => JSON.stringify(value).length <= maxChars;
    // Whole result within budget: the tool's own fields stand; only the advisory is added.
    if (fits(withNote({ ...out })))
        return done({ ...out }, false);
    const how = (next) => opts.alone !== undefined
        ? `call ${tool} again with ONLY the path ${JSON.stringify(opts.alone)} (offset applies to a single file) and offset ${next}`
        : `call ${tool} again with offset ${next}`;
    const continuation = (lastLine) => `Showing lines ${offset}–${lastLine} of ${totalLines}. This surface returns at most ~${maxChars.toLocaleString('en-US')} chars per read, so a large file arrives in several windows — ${how(lastLine + 1)} to continue from exactly where this one stopped. Do not re-request lines you already have.`;
    // Largest whole-line prefix that fits. Monotonic in the line count, so a binary
    // search over 0..lines.length costs ~11 stringifies of a bounded string.
    let lo = 1;
    let hi = lines.length;
    let best = 0;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (fits(build(lines.slice(0, mid), continuation(offset + mid - 1)))) {
            best = mid;
            lo = mid + 1;
        }
        else {
            hi = mid - 1;
        }
    }
    if (best === 0) {
        // Even the first line alone overflows (a minified bundle, a one-line JSON blob).
        // Paging by line cannot help; hand over as much of it as fits and say so plainly.
        const first = lines[0] ?? '';
        // A share too small for the note and any of the line (a file among many) gives NO content —
        // and says so, with how to read it — rather than a few stray characters.
        const room = maxChars - 600;
        const head = room >= 200 ? first.slice(0, room) : '';
        const more = lines.length > 1 ? ` The lines AFTER it continue at offset ${offset + 1}: ${how(offset + 1)}.` : '';
        const note = head
            ? `Line ${offset} of ${totalLines} is longer than the ~${maxChars.toLocaleString('en-US')}-char read budget; the first ${head.length.toLocaleString('en-US')} of its ${first.length.toLocaleString('en-US')} chars are shown. Paging by offset cannot reach the rest of this line — use ${pagedReadSearchTool(tool)} for the specific symbol instead.${more}`
            : `Skipped: this file's share of the read budget (~${Math.max(0, maxChars).toLocaleString('en-US')} chars) is too small for even its first line (${first.length.toLocaleString('en-US')} chars). Read it ${opts.alone !== undefined ? 'on its own' : 'again with a larger budget'}: ${how(offset)}, or use ${pagedReadSearchTool(tool)} for the specific symbol.`;
        return done({ ...out, content: head, offset, totalLines, truncated: true, note }, true);
    }
    return done(served(lines.slice(0, best), continuation(offset + best - 1)), true);
}
function isReadFilesResult(out) {
    return !!out && typeof out === 'object' && !Array.isArray(out)
        && out.ok !== false
        && Array.isArray(out.files);
}
/**
 * Window a multi-file `read_file` result: the char budget is SPLIT across the files —
 * smallest first, so a short file is kept whole and what it did not use goes to the
 * larger ones — and each file is paged by line on its own ({@link windowReadFile}). A
 * failed entry (a missing path) passes through. The advisory rides on the whole result.
 */
function windowReadFiles(out, opts = {}) {
    const maxChars = opts.maxChars ?? READ_FILE_RESULT_CHARS;
    const files = out.files;
    // The wrapper, the commas between entries and the advisory are spent before any file.
    const overhead = JSON.stringify({ ...out, files: [] }).length + files.length + (opts.advisory ? opts.advisory.length + 16 : 0);
    const order = files.map((f, i) => ({ i, size: JSON.stringify(f ?? null).length })).sort((a, b) => a.size - b.size);
    const servedFiles = files.slice();
    let remaining = Math.max(0, maxChars - overhead);
    let truncated = false;
    order.forEach(({ i, size }, n) => {
        const file = files[i];
        // Only a tool whose `offset` is NOT per path sends the model back to read a file alone.
        const alone = !pagedReadOffsetsPerPath(opts.tool ?? 'read_file') && isReadFileResult(file) && typeof file.path === 'string' ? file.path : undefined;
        const share = Math.floor(remaining / (order.length - n));
        if (isReadFileResult(file) && size > share) {
            const windowed = windowReadFile(file, { ...(opts.tool ? { tool: opts.tool } : {}), ...(alone ? { alone } : {}), maxChars: share });
            servedFiles[i] = windowed.served;
            truncated = truncated || windowed.truncated;
        }
        remaining -= JSON.stringify(servedFiles[i] ?? null).length;
    });
    const served = { ...out, files: servedFiles };
    const value = opts.advisory && opts.attachAdvisory ? opts.attachAdvisory(served, opts.advisory) : served;
    return { value, served, truncated };
}
/**
 * The lines `start`–`end` of a `read_file` result that holds them — how a covered read
 * is REPLAYED: the requested window, not the covering read's from its first line. The
 * paging fields are rewritten to describe the slice.
 */
function sliceReadFile(out, start, end) {
    const lines = out.content.split('\n');
    const first = typeof out.offset === 'number' && out.offset > 0 ? Math.floor(out.offset) : 1;
    const from = Math.max(first, Math.floor(start));
    const kept = lines.slice(from - first, Math.max(from - first, Math.floor(end) - first + 1));
    const lastLine = from + kept.length - 1;
    const totalLines = typeof out.totalLines === 'number' && out.totalLines > 0 ? Math.floor(out.totalLines) : undefined;
    const truncated = totalLines !== undefined ? lastLine < totalLines : out.truncated === true;
    const { note: _coveringNote, ...rest } = out;
    return {
        ...rest,
        content: kept.join('\n'),
        offset: from,
        ...(totalLines !== undefined ? { totalLines } : {}),
        truncated,
        ...(truncated ? { note: `Showing lines ${from}–${lastLine}${totalLines !== undefined ? ` of ${totalLines}` : ''}. To continue, call read_file again with offset ${lastLine + 1}.` } : {}),
    };
}

// ── policy.ts ──
/**
 * THE tool-output policy: what a tool result costs the MODEL transcript, and how it is
 * cut down when it costs too much. The full result always survives in the surface's
 * own trace; only the copy the model re-reads every turn is bounded.
 *
 *   • `read_file` is paged by line with the continuation offset rewritten
 *     ({@link windowReadFile});
 *   • with the C7 lever on (`summarize: true`), a shell/test/build log is summarized
 *     ({@link summarizeShellOutput}) and any other large JSON is PROJECTED
 *     ({@link projectJson}) instead of head-sliced;
 *   • otherwise (and as the last resort) a head slice with an explicit marker, so the
 *     model knows data was elided and can re-call with a narrower filter.
 *
 * Pure: no I/O, no clock, no env. The lever decision arrives as a parameter.
 */
/** Field names that carry a command's log in a structured shell result. */
const LOG_FIELDS = ['output', 'stdout', 'stderr'];
/** Whether `text` reads as a shell/build/test log. */
function isLogLike(text, tool) {
    return (tool !== undefined && isShellTool(tool)) || detectRunner(text) !== 'unknown';
}
/**
 * Fit one text result to `maxChars`. With the lever on, a log is summarized (failing
 * tests, errors, diffs, tail); otherwise `fallback` — head+tail by default, so a
 * command's verdict at the end is never the part that is dropped.
 */
function fitToolText(text, maxChars, opts = {}) {
    if (text.length <= maxChars)
        return text;
    if (opts.summarize && isLogLike(text, opts.tool))
        return summarizeShellOutput(text, { maxChars }).text;
    return (opts.fallback ?? cutHeadTail)(text, maxChars);
}
function attach(value, opts) {
    return opts.advisory && opts.attachAdvisory ? opts.attachAdvisory(value, opts.advisory) : value;
}
/** The cap for a tool on this call. The per-tool rows beyond `read_file` are a C7
 *  behaviour, so with the lever off every other tool keeps the generic cap it always had —
 *  except an index survey ({@link isIndexResult}), which is compact by construction and
 *  gets its larger cap either way. */
function capFor(tool, out, opts) {
    if (opts.maxChars !== undefined)
        return opts.maxChars;
    const tableCap = isIndexResult(tool, out)
        ? resultTableCap(tool, out, opts.caps)
        : !opts.summarize && !isPagedReadTool(tool) ? DEFAULT_TOOL_OUTPUT_CHARS : toolOutputCap(tool, opts.caps);
    return windowedCap(tool, tableCap, opts.contextWindowTokens);
}
/**
 * The longest whole-line prefix of an index survey that `fits`, with `returned`,
 * `truncated` and `nextOffset` rewritten so the next page starts at the first line
 * dropped. Null when not even one line fits (the generic cut then applies).
 */
function pageIndexResult(out, fits) {
    const all = out.lines ? out.lines.split('\n') : [];
    const offset = typeof out.offset === 'number' ? out.offset : 0;
    const pageOf = (n) => {
        // Envelope first (paging fields re-set), `lines` last — the producer's key order.
        const envelope = { ...out };
        delete envelope.lines;
        delete envelope.nextOffset;
        return { ...envelope, returned: n, truncated: true, nextOffset: offset + n, lines: all.slice(0, n).join('\n') };
    };
    // Binary search the most lines that fit (the serialized size grows with n).
    let lo = 0;
    let hi = all.length - 1;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (fits(pageOf(mid)))
            lo = mid;
        else
            hi = mid - 1;
    }
    return lo > 0 && fits(pageOf(lo)) ? pageOf(lo) : null;
}
/** Shrink the log fields of a structured shell result so the whole result fits. */
function shrinkLogFields(tool, out, cap, overhead) {
    const fields = LOG_FIELDS.filter((f) => typeof out[f] === 'string' && out[f].length > 0);
    if (fields.length === 0)
        return null;
    const logChars = fields.reduce((n, f) => n + out[f].length, 0);
    const rest = JSON.stringify({ ...out, ...Object.fromEntries(fields.map((f) => [f, ''])) }).length;
    // JSON escaping inflates a log (newlines, quotes) — budget against the escaped size.
    const escapedLog = fields.reduce((n, f) => n + JSON.stringify(out[f]).length - 2, 0);
    const inflation = logChars > 0 ? escapedLog / logChars : 1;
    const budget = Math.floor((cap - rest - overhead) / inflation);
    if (budget < 500)
        return null;
    const shrunk = { ...out };
    for (const f of fields) {
        const text = out[f];
        const share = Math.max(200, Math.floor(budget * (text.length / logChars)));
        shrunk[f] = fitToolText(text, share, { tool, summarize: true });
    }
    return shrunk;
}
/**
 * The sentence that travels WITH a cut result so the model never takes it for the whole:
 * how long the result was (in chars — the unit the cap counts), the most this surface
 * returns, and what to do. Short enough to ride inside the cap it describes, and compact
 * when the cap is tiny. The ONE wording; every host that cuts a result says this.
 */
function truncatedResultNote(originalChars, maxChars) {
    if (maxChars < 600)
        return 'Truncated: NOT the whole result — do not treat it as complete.';
    return `Truncated: the full result was ${originalChars.toLocaleString('en-US')} chars and this surface returns at most ~${maxChars.toLocaleString('en-US')}. \`output\` is only a cut of it, NOT the whole — never treat it as complete or write it back as if it were. Re-call with a narrower query, id or filter to see the rest.`;
}
/**
 * Shape a tool result for the model transcript. `bytes` is always the ORIGINAL size.
 */
function shapeToolResult(tool, out, opts = {}) {
    const bytes = JSON.stringify(out ?? null).length;
    if (isPagedReadTool(tool) && (isReadFileResult(out) || isReadFilesResult(out))) {
        // The line window's own row (the `caps` override never applied to it), sized to the window.
        const maxChars = opts.maxChars ?? windowedCap(tool, toolOutputCap(tool), opts.contextWindowTokens);
        const windowOpts = { tool, maxChars, advisory: opts.advisory, attachAdvisory: opts.attachAdvisory };
        const windowed = isReadFileResult(out) ? windowReadFile(out, windowOpts) : windowReadFiles(out, windowOpts);
        return { content: JSON.stringify(windowed.value), bytes, truncated: windowed.truncated, served: windowed.served };
    }
    const cap = capFor(tool, out, opts);
    const full = JSON.stringify(attach(out ?? null, opts));
    if (full.length <= cap)
        return { content: full, bytes, truncated: false };
    const advisoryChars = opts.advisory ? opts.advisory.length + 16 : 0;
    // An index survey over its served cap (a small window, an explicit cap, an advisory) is
    // cut at a LINE, with its paging rewritten — never head/tail-cut mid-list.
    if (isIndexResult(tool, out)) {
        const paged = pageIndexResult(out, (shaped) => JSON.stringify(attach(shaped, opts)).length <= cap);
        if (paged)
            return { content: JSON.stringify(attach(paged, opts)), bytes, truncated: true };
    }
    if (opts.summarize) {
        // A log as a bare string, or in a structured shell result's log fields.
        if (typeof out === 'string') {
            // Budget against the ESCAPED size: JSON inflates a log's newlines and quotes.
            const inflation = out.length > 0 ? (bytes - 2) / out.length : 1;
            const shaped = fitToolText(out, Math.max(500, Math.floor((cap - advisoryChars - 32) / Math.max(1, inflation))), { tool, summarize: true });
            const content = JSON.stringify(attach(shaped, opts));
            if (content.length <= cap)
                return { content, bytes, truncated: true };
        }
        else if (out && typeof out === 'object' && !Array.isArray(out)) {
            const shrunk = shrinkLogFields(tool, out, cap, advisoryChars + 64);
            if (shrunk) {
                const content = JSON.stringify(attach(shrunk, opts));
                if (content.length <= cap)
                    return { content, bytes, truncated: true };
            }
        }
        // Any other large JSON: keep its shape, not its first rows.
        const marker = `\n[projected to fit the ~${cap.toLocaleString('en-US')}-char tool-result budget (original ${bytes.toLocaleString('en-US')} chars): every top-level key is kept; arrays show their first items with a count of the rest and long strings are clipped. Re-call with a narrower filter, limit or id to see specific items.]`;
        const projection = projectJson(out ?? null, cap - marker.length - advisoryChars);
        if (projection.fits) {
            return { content: `${projection.json}${marker}${opts.advisory ? `\n${opts.advisory}` : ''}`, bytes, truncated: true };
        }
    }
    // Legacy head slice. If the result is an array, tell the model how many items were
    // dropped — the signal it needs to add a `limit`/`status`/`projectId` filter.
    const itemNote = Array.isArray(out)
        ? ` The full result had ${out.length} items; re-call this tool with a narrower filter (e.g. status, projectId, or limit) to see specific ones.`
        : ' The full result was large; re-call with a narrower query if you need the elided fields.';
    const head = JSON.stringify(out ?? null).slice(0, cap);
    const marker = `…[truncated ${bytes - cap} of ${bytes} chars to protect the context window.${itemNote}]`;
    // The advisory rides after the marker: a trim must never be what silences the guard.
    const content = `${head}\n${marker}${opts.advisory ? `\n${opts.advisory}` : ''}`;
    return { content, bytes, truncated: true };
}

// ── modelPolicy.ts ──
/**
 * The codec seam. `@builderforce/agent-loop`'s `openAiChatCodec({ toolResultPolicy })`
 * takes a plain `(toolName, data) => string` so the kernel stays dependency-free; this
 * builds that function from the shared policy for a surface that has no advisory of its
 * own (the cloud durable loop, the container image loop).
 */
function modelToolResultPolicy(opts) {
    return (toolName, data) => shapeToolResult(toolName, data ?? null, { summarize: opts.summarize, caps: opts.caps }).content;
}

export { DEFAULT_COMMAND_TIMEOUT_MS, BACKGROUND_JOB_LIMIT_ERROR, createBackgroundJobRegistry, waitForBackgroundJob, SHELL_CAPTURE_CHARS, TOOL_OUTPUT_CAPS, toolOutputCap, keepTail, cutHead, cutHeadTail, summarizeShellOutput, detectRunner, projectJson, windowReadFile, fitToolText, shapeToolResult, modelToolResultPolicy, LIST_MAX_FILES, LIST_RETURN_MAX, READ_MAX_BYTES, SEARCH_MAX_MATCHES };
