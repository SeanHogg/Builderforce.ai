/**
 * telemetry/runTally — the per-RUN counters the §8.2 outcome row reads (PRD 35 WS6).
 *
 * The tally lives on `RunState.telemetry`, so it crosses a step boundary with the rest
 * of the state: a cloud run driven one tick at a time (`maxSteps: 1`) totals exactly
 * what the same run driven continuously totals, and the row — written once, when the
 * run ends — counts the whole run, not its last tick.
 *
 * Every counter is fed by the driver at the point the fact happens (a model turn, a
 * dispatched call, a verify verdict), from the SAME verdict the event trace records, so
 * the row and the trace never disagree. PURE: plain JSON in, plain JSON out.
 */

import { isNotARepo, resolveToolAlias } from "@builderforce/agent-tools";
import { parseShellFileRead } from "@builderforce/agent-tools/run-guards";
import type { ModelUsage } from "../contract.js";
import { isSpawnTool } from "../policy/subagents/delegationRequest.js";
import { foldTurnCost } from "./costTally.js";

/** What a run has spent and done so far — carried on `RunState.telemetry`. */
export interface RunTally {
  /** Terminal work score forwarded to durable landing sinks. */
  work?: import("../workPlan.js").RunWorkScorecard;
  /** Tool calls dispatched (covered-read stubs never ran, so they are not calls). */
  toolCalls: number;
  /** Dispatched calls that errored. */
  toolErrors: number;
  /** The model the last turn was served by. */
  model?: string;
  /** Input + output tokens across every turn. */
  tokens: number;
  /** Requests with both token counts, so partial provider usage cannot pass a budget. */
  usageReports?: number;
  /** Prompt-cache reads across every turn. */
  cacheReadTokens: number;
  /** The run's cost so far (see `costTally.ts`): the millicents billed while every turn was priced, `null` once a
   *  turn was not (unknown, never a partial sum), absent before any turn. Read it with `reportedRunCost`. */
  costMc?: number | null;
  /** Marks a tally written under the cost latch. A tally persisted WITHOUT it predates the rule: its `costMc` may be
   *  the sum of only the priced turns, so `resumeTally` resumes it cost-unknown. */
  costLatch: true;
  /** The step the first `spawn_agent(s)` call was dispatched on; absent ⇒ nothing spawned. */
  firstSpawnTurn?: number;
  /** `cat`/`sed`/`head`/`tail` prints of one workspace file through the shell. */
  shellFileReads: number;
  /** Workspace mutations the run dispatched (write/edit/delete tools, or a shell command the
   *  read classifier cannot clear): a shell result cache is valid only while the current
   *  count equals the count stored when the result was cached. */
  mutations: number;
  /** Calls that came back "not a git repository". */
  repoErrors: number;
  /** The run-end verify's verdict, when the declared verify ran. */
  verify?: "passed" | "failed";
  /** True when the tally does NOT cover the whole run (a legacy cursor resumed with a fresh tally): the counts are a floor, so a consumer records none. */
  partial?: boolean;
  /** Kernel turns ASKED (one per turn the kernel began: counted when its preparation - the tool selection - starts, so a turn
   *  contained before its request is still one; a retry or re-ask inside the turn is not a second turn). Absent on a tally written
   *  before the field existed: not measured, never 0. */
  turns?: number;
  /** Model requests a turn sent AGAIN inside itself (a cascade failover after a routable transport failure, or the coder re-ask):
   *  each is one more `kernel.model_request` of the same turn, an ordinary recovery, not a duplicate. Absent on a tally written
   *  before the field existed: not measured, never 0. */
  retriedRequests?: number;
  /** Calls whose dispatch STARTED: counted at the door, before governance, guards or the platform preflight, so a call held for a
   *  person, a covered read answered from its stub, a refused call and the in-flight call itself are each counted once. The `call`
   *  scope count of the trace. Absent on a tally written before the field existed: not measured, never 0. */
  callsDispatched?: number;
}

/** A fresh run's tally: nothing spent, nothing done. */
export function freshTally(): RunTally {
  return { toolCalls: 0, toolErrors: 0, tokens: 0, cacheReadTokens: 0, shellFileReads: 0, repoErrors: 0, mutations: 0, costLatch: true, turns: 0, retriedRequests: 0, callsDispatched: 0 };
}

/**
 * The tally a resumed state carries, with every counter present even if an older writer omitted one.
 *
 * A tally persisted before the cost latch existed (no `costLatch` marker) cannot say whether every turn was
 * priced — its `costMc` may be a partial sum — so a run that already took turns resumes with its cost UNKNOWN
 * (`null`) rather than a figure that may be missing turns. A legacy tally that took no turn has nothing to
 * distrust. "Took a turn" is read from any trace of one: a cost figure, tokens, a served model, or a dispatched call
 * (a turn that reported no usage still names its model and still runs its tools).
 */
export function resumeTally(saved: Partial<RunTally> | undefined): RunTally {
  const tally: RunTally = { ...freshTally(), ...(saved ?? {}) };
  const tookTurns = !!saved && (saved.costMc != null || (saved.tokens ?? 0) > 0 || saved.model !== undefined || (saved.toolCalls ?? 0) > 0);
  if (saved && saved.costLatch !== true && tookTurns) tally.costMc = null;
  // A tally saved before turns were counted cannot say how many it took: unmeasured, never a count restarting at 0.
  if (saved && saved.turns === undefined) delete tally.turns;
  if (saved && saved.retriedRequests === undefined) delete tally.retriedRequests;
  if (saved && saved.callsDispatched === undefined) delete tally.callsDispatched;
  return tally;
}

/** One model turn answered: who served it and what it cost. */
export function tallyTurn(tally: RunTally, model: string | undefined, usage: ModelUsage | undefined): void {
  if (model) tally.model = model;
  // A turn with no usage at all is an unpriced turn too: it latches the run's cost unknown.
  tally.costMc = foldTurnCost(tally.costMc, usage?.costMc);
  if (!usage) return;
  if (usage.inputTokens !== undefined && usage.outputTokens !== undefined) {
    tally.usageReports = (tally.usageReports ?? 0) + 1;
  }
  tally.tokens += (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
  tally.cacheReadTokens += usage.cacheReadTokens ?? 0;
}

/**
 * One kernel turn asked of the model. A fresh run counts from 0; a resumed tally that predates the field stays unmeasured (the
 * turns it already took were never counted, so a count from here would be a floor read as the whole).
 */
export function tallyTurnAsked(tally: RunTally): void {
  if (tally.turns !== undefined) tally.turns += 1;
}

/** One model request a turn sent again inside itself (cascade failover or coder re-ask): counted when the tally keeps the count. */
export function tallyRetriedRequest(tally: RunTally): void {
  if (tally.retriedRequests !== undefined) tally.retriedRequests += 1;
}

/**
 * The turn-scope count `kernel.model_request` is held to: every turn asked plus every request a turn sent again inside itself
 * (cascade failover, coder re-ask), so a recovery is not read as a duplicate request. Undefined when either count is unmeasured.
 */
export function turnScopeCount(tally: Pick<RunTally, "turns" | "retriedRequests">): number | undefined {
  return tally.turns !== undefined && tally.retriedRequests !== undefined ? tally.turns + tally.retriedRequests : undefined;
}

/** One call whose dispatch started (counted at the door, whatever happens to it next): a legacy tally's count stays absent. */
export function tallyDispatchStarted(tally: RunTally): void {
  if (tally.callsDispatched !== undefined) tally.callsDispatched += 1;
}

/** One dispatched call: counted, and read for the §8.2 efficiency facts it carries. */
export function tallyCall(tally: RunTally, step: number, name: string, args: Record<string, unknown>, data: unknown, ok: boolean): void {
  tally.toolCalls += 1;
  if (!ok) tally.toolErrors += 1;
  if (isSpawnTool(name) && tally.firstSpawnTurn === undefined) tally.firstSpawnTurn = step;
  if (resolveToolAlias(name) === "run_command" && typeof args.command === "string" && parseShellFileRead(args.command)) {
    tally.shellFileReads += 1;
  }
  if (!ok && isNotARepo(errorText(data))) tally.repoErrors += 1;
}

/** The run-end verify answered. */
export function tallyVerify(tally: RunTally, ok: boolean): void {
  tally.verify = ok ? "passed" : "failed";
}

/**
 * One workspace mutation dispatched: a write/edit/delete tool, or a `run_command` the shared
 * read classifier (`@builderforce/agent-tools/run-guards`) cannot clear. A shell result cache keys its
 * entries on this counter — a hit is valid only while the count is unchanged — so every
 * mutation moves the key and invalidates what ran before it.
 */
export function bumpMutations(tally: RunTally): void {
  tally.mutations += 1;
}

/** The text a failed result carries, in the shape `isNotARepo` reads. */
function errorText(data: unknown): { stdout?: string; error?: string } {
  if (typeof data === "string") return { error: data };
  if (!data || typeof data !== "object") return {};
  const d = data as { stdout?: unknown; stderr?: unknown; error?: unknown };
  const str = (v: unknown): string => (typeof v === "string" ? v : "");
  return { stdout: `${str(d.stdout)} ${str(d.stderr)}`, error: str(d.error) };
}
