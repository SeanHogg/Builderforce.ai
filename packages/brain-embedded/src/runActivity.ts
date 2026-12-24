/**
 * What the run is doing RIGHT NOW — the live activity value.
 *
 * The trace records steps once they have COMPLETED, which is exactly the wrong
 * moment for a progress indicator: a `search_code` that takes 67 seconds emits
 * nothing at all until it is over, so the user sits in front of a static
 * "Thinking…" line for a minute with no way to tell a working agent from a hung
 * one. This module is the other half — the in-flight phase, published as it is
 * entered and cleared when the run ends, so a surface can render the CURRENT
 * step (which tool, on what, for how long) instead of only the settled past.
 *
 * Pure data + pure derivation: no React, no DOM, no clock of its own (callers
 * pass `startedAt`), so the web app, the VS Code webview and any future surface
 * render the same activity from the same value.
 */

import { formatBytes } from '@builderforce/format-bytes';

/**
 * The phase a run is in. Ordered roughly as a turn moves through them, though a
 * run loops back to `thinking` for every iteration of the agent loop.
 *
 * - `starting`  — the run was accepted; the first completion hasn't opened yet.
 * - `thinking`  — a completion is open and no token has arrived (this is the
 *                 phase that used to look identical to a hang).
 * - `writing`   — tokens are streaming; the reply is visibly forming.
 * - `composing` — the model is emitting a TOOL CALL's arguments; `label` is the tool
 *                 name and `bytes` the argument bytes received so far. The run loop
 *                 only ever watched text deltas, so a turn that streamed a 21 KB
 *                 `write_file` call showed "streaming the reply" and then nothing at
 *                 all for three minutes (chat #113) — indistinguishable from a hang
 *                 while the model was in fact working the whole time.
 * - `tool`      — a tool call is executing. Carries which one and on what.
 * - `awaiting`  — paused on a human-in-the-loop confirm; the loop cannot advance
 *                 until the user answers, so this must NOT read as "busy".
 * - `finishing` — the answer is delivered and the run is doing its post-run work
 *                 (minting the ticket for a code change, advancing linked tickets).
 *                 Real calls that take real time, and previously showed nothing.
 */
export type BrainRunPhase = 'starting' | 'thinking' | 'writing' | 'composing' | 'tool' | 'awaiting' | 'finishing';

/** A live, in-flight step. `null` on the snapshot means the run is idle. */
export interface BrainRunActivity {
  phase: BrainRunPhase;
  /** The tool being executed or composed (`composing` / `tool` / `awaiting` phases). */
  label?: string;
  /**
   * Bytes of tool-call ARGUMENTS received so far (`composing` phase only). The one
   * number that separates "the model is writing a large file" from "the stream died":
   * it climbs, visibly, for every second the phase lasts.
   */
  bytes?: number;
  /**
   * The concrete THING being worked on, derived from the call's arguments — a
   * file path, a search query, a record id. "Reading LandingCanvasHero.module.css"
   * tells a user the agent is making progress; "Running a tool" does not.
   */
  detail?: string;
  /**
   * The board object the call is about — its `objectId` argument (`tool` phase), or that argument as soon as it has
   * streamed in (`composing` phase). A surface that stands the agent where it works (the Canvas World's app kiosks) needs
   * it while the call is still in flight: with several apps on a board, the tool name alone cannot say which one.
   */
  objectId?: string;
  /** Epoch ms when this phase began. The renderer ticks its own elapsed clock off it. */
  startedAt: number;
  /** 1-based agent-loop iteration, so a long run shows it is still advancing. */
  step: number;
}

/**
 * Argument keys that name the target of a call, in priority order. A tool's
 * arguments are free-form, so this is a heuristic — but a deliberately narrow
 * one: every key here is a *target* of the work, never an option or a flag, so
 * a wrong guess is impossible rather than merely unlikely.
 *
 * `command` is the subject of a SHELL call the way a path is the subject of a read:
 * without it, the only tool that runs the build and the tests was the one tool that
 * narrated itself as a bare "Running run_command" — live and in the settled step
 * header alike — while every read named its file.
 */
const TARGET_KEYS = ['path', 'file', 'filePath', 'command', 'cmd', 'glob', 'query', 'q', 'search', 'url', 'name', 'title', 'id'] as const;

/** Longest target we will show inline before eliding the middle. */
const MAX_DETAIL = 72;

/**
 * Shorten a target for a one-line indicator. A path elides from the LEFT (the
 * basename is what identifies it); anything else elides from the right.
 */
export function shortenTarget(value: string, max = MAX_DETAIL): string {
  const v = value.replace(/\s+/g, ' ').trim();
  if (v.length <= max) return v;
  if (v.includes('/') || v.includes('\\')) return `…${v.slice(v.length - (max - 1))}`;
  return `${v.slice(0, max - 1)}…`;
}

/**
 * Derive the human "on what" for a live tool step from its arguments. Returns
 * undefined when the call has no recognizable target — the indicator then names
 * the tool alone rather than inventing a subject for it.
 */
export function activityTarget(args: unknown): string | undefined {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return undefined;
  const record = args as Record<string, unknown>;
  for (const key of TARGET_KEYS) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return shortenTarget(value);
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  // `read_file` with `paths[]`: the files it reads, as one target.
  if (Array.isArray(record.paths)) {
    const names = record.paths.filter((p): p is string => typeof p === 'string' && p.trim() !== '');
    if (names.length) return shortenTarget(names.join(', '));
  }
  return undefined;
}

/** Argument keys that name the QUESTION a call asks of its scope — a search's query, a listing's glob. */
// `key` is `read_file`'s JSON dot path: two keys of one catalog are two questions, not
// one file circled twice.
const QUESTION_KEYS = ['query', 'q', 'search', 'pattern', 'glob', 'key'] as const;

/** Joins a scope to the question asked of it in a {@link visitTarget}. */
export const VISIT_QUESTION_SEPARATOR = ' ∋ ';

/**
 * What a call VISITED, for the loop guards' "have you been here before?" tally — the
 * target {@link activityTarget} names, plus the question asked of it when that target is
 * a scope. `search_code` for "RoomScene" and then for "scrollIntoView" under one directory
 * are two questions, not one directory visited twice. Keyed by the directory alone they
 * were one (chat #105: sixteen different searches under `frontend/src` counted as a single
 * target revisited ×16), so the circling advisory told a model that was EXPLORING to stop
 * re-reading, and the run report blamed a loop it had manufactured. A call whose only
 * target is its question is keyed by that once.
 */
export function visitTarget(args: unknown): string | undefined {
  const scope = activityTarget(args);
  if (!scope) return undefined;
  const record = args as Record<string, unknown>;
  for (const key of QUESTION_KEYS) {
    const value = record[key];
    if (typeof value !== 'string' || !value.trim()) continue;
    const question = shortenTarget(value);
    return question === scope ? scope : `${scope}${VISIT_QUESTION_SEPARATOR}${question}`;
  }
  return scope;
}

/** Build the live activity for a tool step about to execute. */
export function toolActivity(label: string, args: unknown, step: number, startedAt: number): BrainRunActivity {
  const detail = activityTarget(args);
  const objectId = activityObjectId(args);
  return { phase: 'tool', label, startedAt, step, ...(detail ? { detail } : {}), ...(objectId ? { objectId } : {}) };
}

/** The `objectId` a call's (parsed) arguments name, if any. */
export function activityObjectId(args: unknown): string | undefined {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return undefined;
  const value = (args as Record<string, unknown>).objectId;
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/**
 * A top-level-looking `"objectId": "…"` in a tool call's arguments as they stream in (a JSON prefix, so no parser can
 * read it yet). An escaped quote (`\"objectId\"`, inside a file's content) is not a match. The id is complete only once
 * its closing quote has arrived, so a half-streamed id is never returned.
 */
const STREAMED_OBJECT_ID = /(?<!\\)"objectId"\s*:\s*"([^"\\]+)"/;

/** The `objectId` in a streamed-so-far arguments text, once its value is complete. */
export function streamedObjectId(argsText: string): string | undefined {
  const id = STREAMED_OBJECT_ID.exec(argsText)?.[1]?.trim();
  return id || undefined;
}

/**
 * The label of the `thinking` phase a run is in BETWEEN a tool's result and the next model turn
 * (the guards' observation, the steering drain, the tool menu, the context fold). Without it the
 * finished tool stayed the live step until the next completion opened: chat #60338 showed
 * "running `remember_fact` (3m 53s so far, loop step 2)" for a call whose result came back in 1s.
 */
export const BETWEEN_TURNS_LABEL = 'between-turns';
/** The label of the `thinking` phase while the context fold's summary is asked of the model. */
export const CONTEXT_FOLD_LABEL = 'context-fold';

/** The live activity once a tool call has RETURNED: the tool is over, the next turn is being prepared. */
export function betweenTurnsActivity(step: number, startedAt: number): BrainRunActivity {
  return { phase: 'thinking', label: BETWEEN_TURNS_LABEL, startedAt, step };
}

/** The live activity while the context fold summarises the transcript's middle (a model call of its own). */
export function contextFoldActivity(step: number, startedAt: number): BrainRunActivity {
  return { phase: 'thinking', label: CONTEXT_FOLD_LABEL, startedAt, step };
}

/** Compact elapsed for a REPORT line (not the live UI, which has its own ticker). */
function elapsedText(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0s';
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

/**
 * One English clause describing an in-flight step, for a copied triage report —
 * "running `search_code` on frontend/src (67s so far, loop step 4)".
 *
 * Report prose, deliberately NOT localized: a triage capture is pasted into an issue
 * or handed to an engineer, and it is a single artifact in one language by design —
 * the same reason every other line in that report is English. The LIVE indicator, which
 * a user reads in their own editor, is fully localized; see `LiveActivity.tsx`.
 *
 * Shared by both copy surfaces (the web triage report and the VS Code transcript) so a
 * mid-run capture describes itself identically wherever it was taken.
 */
export function describeLiveStep(step: BrainRunActivity, capturedAtMs: number): string {
  const elapsed = elapsedText(Number.isFinite(capturedAtMs) ? capturedAtMs - step.startedAt : 0);
  const what =
    step.phase === 'tool' ? `running \`${step.label}\`${step.detail ? ` on ${step.detail}` : ''}`
      : step.phase === 'awaiting' ? `PAUSED waiting for the user to approve \`${step.label}\` — nothing advances until they answer`
        : step.phase === 'composing'
          ? `composing a \`${step.label || 'tool'}\` call${step.bytes != null ? ` — ${formatBytes(step.bytes)} of arguments so far` : ''}`
          : step.phase === 'thinking' && step.label === BETWEEN_TURNS_LABEL ? 'preparing the next model turn after the last tool returned (guards, steering, tool menu, context fold)'
            : step.phase === 'thinking' && step.label === CONTEXT_FOLD_LABEL ? 'waiting on the model for the context-fold summary'
          : step.phase === 'thinking' ? 'waiting on the model (no token received yet)'
            : step.phase === 'writing' ? 'streaming the reply'
              : step.phase === 'finishing' ? 'doing post-run work (ticket capture / status reconciliation)'
                : 'starting up';
  return `${what} (${elapsed} so far${step.step > 0 ? `, loop step ${step.step}` : ''})`;
}

/**
 * The mid-run banner both copy surfaces emit. One sentence, one place: the fact that a
 * report was taken mid-flight has to be stated identically everywhere, or a reader who
 * learns to look for it on one surface will not find it on the other.
 */
export function midRunNotice(activity: BrainRunActivity | null | undefined, capturedAtMs: number): string {
  const doing = activity
    ? ` At capture it was ${describeLiveStep(activity, capturedAtMs)}.`
    : ' No in-flight step was recorded at capture.';
  return `⚠ CAPTURED MID-RUN — the agent was STILL EXECUTING when this report was taken.${doing} Anything below that reads as "it never did X" may simply be work it had not reached yet; re-copy once the run settles to get a verdict on a finished run.`;
}
