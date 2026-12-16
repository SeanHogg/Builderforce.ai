/**
 * The steer that INTERRUPTS the step in flight (PRD 35 E10, §6.3).
 *
 * Ported from `packages/brain-embedded/src/runStore/steerInterrupt.ts` (WS2c, PRD 35 §4 row 2c)
 * with the source's signatures: {@link runToolInterruptibly} and {@link skipOnSteer} are
 * keyed by run over the run-keyed queue (`runSteering.ts`). The agent's own dispatch
 * watches its `SteeringSource` port instead, through the SAME rule
 * ({@link runToolWithWatch} / {@link steerSkip} over an {@link InterruptWatch}) — one
 * implementation, two sources of "an interrupting message arrived".
 *
 * A message typed mid-run used to wait for the running step to end — and a 5–10 minute
 * `run_command` kept "write the update now" away from the model that long. Now:
 *   1. a foreground shell command — and a WAIT on one (`run_command` `yieldMs`,
 *      `command_status` `waitMs`) — runs under a STEP signal derived from the run's:
 *      the run's Stop aborts it, and so does an interrupting steer; its result tells
 *      the model it was interrupted. An interrupted wait leaves the background job
 *      running; only the wait ends. A call that would START after the message arrived
 *      is not started at all;
 *   2. the turn's remaining calls are skipped (`skipOnSteer`), as on-prem does;
 *   3. the message is drained in front of the next model call and recorded as one
 *      `steer.applied` step.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser
 * and Node.
 */

import type { AfterDispatchDecision, LoopHooks } from "@builderforce/agent-loop";
import type { RunMessage } from "../../contract.js";
import { hasRunInterrupt, onRunInterrupt } from "./runSteering.js";

/** One steered message: the text the user typed, plus the attachments it carried. */
export interface SteerMessage {
  text: string;
  attachments?: unknown;
  /** True when the message means "interrupt the step in flight" — the person's
   *  message, not a child report queued for the run. */
  interrupt?: boolean;
}

/** Where "an interrupting message arrived" is watched: the run-keyed queue, or a port. */
export interface InterruptWatch {
  /** True when an interrupting steer is waiting for this run. */
  hasInterrupt(): boolean;
  /** Watch for an interrupting steer; returns the unsubscribe. */
  onInterrupt(listener: () => void): () => void;
}

/** The run-keyed queue's watch (`runSteering.ts`). */
export function runInterruptWatch(runKey: number | string): InterruptWatch {
  return { hasInterrupt: () => hasRunInterrupt(runKey), onInterrupt: (listener) => onRunInterrupt(runKey, listener) };
}

type RunTool = (name: string, args: unknown, signal?: AbortSignal) => Promise<unknown>;

/** What the model reads on a command a steer interrupted: one stopped mid-run, or one that never started because the message was already waiting. */
export const INTERRUPTED_BY_STEER =
  "Interrupted by the user's new message: the command did not run to completion (it was stopped, or it had not started when the message arrived). Read the message that follows and do what it asks; re-run the command only if it still applies.";

/** What the model reads on a command the person's Stop killed: the run is over, nothing follows. */
export const STOPPED_BY_USER = "Stopped by the user: the command was killed before it finished.";

/** What the model reads on a wait a steer cut short — the job itself runs on. */
export const WAIT_INTERRUPTED_BY_STEER =
  "Wait interrupted by the user's new message: the background job is STILL RUNNING. Read the message that follows and do what it asks; check the job later with command_status, or stop it with command_stop.";

/** What the model reads on a call the steer skipped. */
export const SKIPPED_BY_STEER =
  "Not run: the user sent a new message while this turn was running. Read it and decide what to do next.";

function argsOf(args: unknown): Record<string, unknown> {
  return args && typeof args === "object" && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
}

/** A call that WAITS on a background job: a `yieldMs` foreground window, or a `command_status` wait. */
function isWaitCall(name: string, a: Record<string, unknown>): boolean {
  if (name === "run_command") return a.background !== true && a.yieldMs != null;
  return name === "command_status" && typeof a.waitMs === "number" && a.waitMs > 0;
}

/**
 * The calls a steer may abort: a FOREGROUND shell command, and a wait on a background
 * job (the wait is the step; the job is not). Starting a job with `background:true`
 * returns at once, so there is nothing to interrupt.
 */
export function isInterruptibleCall(name: string, args: unknown): boolean {
  const a = argsOf(args);
  if (isWaitCall(name, a)) return true;
  return name === "run_command" && a.background !== true;
}

/** What a command a steer stopped answers with: what it returned so far, marked aborted and interrupted, in the steering policy's words. */
export function interruptedResult(out: unknown): Record<string, unknown> {
  return abortedResult(out, "interrupted", INTERRUPTED_BY_STEER);
}

/**
 * The ONE shape of an aborted command's answer: what it returned so far (an object as-is, anything else under `output`,
 * nothing when it returned nothing), marked failed and aborted, with WHY it was aborted (`interrupted` / `stopped`) and its words.
 */
function abortedResult(out: unknown, why: "interrupted" | "stopped", error: string): Record<string, unknown> {
  const base = out && typeof out === "object" && !Array.isArray(out) ? (out as Record<string, unknown>) : out === undefined ? {} : { output: out };
  return { ...base, ok: false, aborted: true, [why]: true, error };
}

/**
 * What a command answers with when the person's message was already waiting, so it never started: the interrupted wording, and `skipped`,
 * the mark of a call that did not run, so its row fails (it did not do its work) without counting as a failed dispatch.
 */
export function notStartedResult(): Record<string, unknown> {
  return { ...interruptedResult(undefined), skipped: true };
}

/** What a command a Stop killed answers with: what it returned so far, marked aborted and stopped (not interrupted by a message). */
export function stoppedResult(out: unknown): Record<string, unknown> {
  return abortedResult(out, "stopped", STOPPED_BY_USER);
}

/** A wait the steer cut short: its status so far, said to be a wait that ended — not the job. */
function waitInterruptedResult(out: unknown): Record<string, unknown> {
  const base = out && typeof out === "object" && !Array.isArray(out) ? (out as Record<string, unknown>) : { output: out };
  return { ...base, interrupted: true, note: WAIT_INTERRUPTED_BY_STEER };
}

/** Did the call come back STOPPED (the step signal reached it), not merely finished? */
function cameBackAborted(out: unknown): boolean {
  return !!out && typeof out === "object" && (out as Record<string, unknown>).aborted === true;
}

/**
 * Run one call; a foreground command gets a step signal that the run's Stop and an
 * interrupting steer both abort. Any other call is made exactly as before.
 */
export async function runToolWithWatch(
  runTool: RunTool,
  watch: InterruptWatch,
  runSignal: AbortSignal | undefined,
  name: string,
  args: unknown,
  /** The surface's own foreground commands (`PlatformTools.interruptible`), beside the shared registry's. */
  surfaceInterruptible?: (name: string, args: Record<string, unknown>) => boolean,
): Promise<unknown> {
  if (!isInterruptibleCall(name, args) && !surfaceInterruptible?.(name, argsOf(args))) return runTool(name, args);
  // The person's message is already waiting: the command it would interrupt never starts.
  if (watch.hasInterrupt()) return notStartedResult();
  const wait = isWaitCall(name, argsOf(args));
  const step = new AbortController();
  let interrupted = false;
  const onStop = (): void => step.abort();
  if (runSignal?.aborted) step.abort();
  runSignal?.addEventListener("abort", onStop, { once: true });
  const off = watch.onInterrupt(() => {
    interrupted = true;
    step.abort();
  });
  try {
    const out = await runTool(name, args, step.signal);
    if (!interrupted) return out;
    // A wait ends with the job still running: the status so far, marked as interrupted.
    const restated = (): Record<string, unknown> => ((out as Record<string, unknown>).stopped === true ? (out as Record<string, unknown>) : interruptedResult(out));
    if (wait) return cameBackAborted(out) ? restated() : waitInterruptedResult(out);
    // Interrupted only if the command really was stopped; one that finished first stands. A Stop that beat the steer keeps its own words.
    return cameBackAborted(out) ? restated() : out;
  } finally {
    off();
    runSignal?.removeEventListener("abort", onStop);
  }
}

/** {@link runToolWithWatch} over the run-keyed queue — the source's signature. */
export function runToolInterruptibly(runTool: RunTool, runKey: number | string, runSignal: AbortSignal | undefined, name: string, args: unknown): Promise<unknown> {
  return runToolWithWatch(runTool, runInterruptWatch(runKey), runSignal, name, args);
}

/** The skip a waiting interrupt puts on the turn's remaining calls, or nothing. */
export function steerSkip(watch: InterruptWatch): AfterDispatchDecision | undefined {
  if (!watch.hasInterrupt()) return undefined;
  return { skipRemaining: { data: { ok: false, skipped: true, error: SKIPPED_BY_STEER }, isError: false } };
}

type AfterDispatch<M> = NonNullable<LoopHooks<M>["afterDispatch"]>;

/** Wrap `afterDispatch`: once an interrupting message is waiting, the turn's remaining
 *  calls are not run (each gets a "skipped" row) and the next model call hears it. */
export function skipOnSteer<M = RunMessage>(runKey: number | string, inner: AfterDispatch<M>): AfterDispatch<M> {
  return async (call, result, row, ctx) => {
    const post = (await inner(call, result, row, ctx)) as AfterDispatchDecision | undefined;
    if (post?.skipRemaining) return post;
    const skip = steerSkip(runInterruptWatch(runKey));
    return skip ? { ...(post ?? {}), ...skip } : post;
  };
}
