/**
 * The kernel's USD budget hooks: what the run's cap and the shared spend ledger decide BEFORE a turn (contain, wait for room, warn,
 * hold the turn at its real size) and what a turn's usage does AFTER it. Split out of `kernelHooks.ts`, which only orders the hooks.
 */
import type { StopDecision } from "@builderforce/agent-loop";
import { RUN_CANCELLED_REASON, type EventSink, type ModelCompletion, type ModelUsage, type RunMessage, type TurnSize } from "./contract.js";
import type { KernelRun } from "./kernelHooks.js";
import { volatileTail } from "./policy/compaction/pack.js";
import type { BudgetVerdict, UsdBudget } from "./policy/budget/usd.js";
import { turnHoldSize } from "./firstTurnSize.js";
import { askedModelOf, replyTokensFor } from "./replySize.js";
import { appendRows, emit } from "./runContext.js";
import { clampReply } from "./turnModel.js";
import { tallyTurn } from "./telemetry/runTally.js";
import type { PolicyContext } from "./policy/hooks.js";

interface TurnPosition {
  step: number;
  stepInCall: number;
}

/**
 * How big the turn about to be asked is, measured once the step's tool selection, compaction, tail and model decision are made (so it
 * is called AFTER them): the transcript, the advertised tools and the volatile tail (context pack, memory brief, work and validation
 * sections) as the request will carry them, and the reply it may run to (`replyTokensFor`: the step's ONE model decision's own cap,
 * else the serving model's known output ceiling, else the surface's declared default, else the reply reserve). Nothing but the
 * policy's own cap is ever sent.
 */
export function budgetTurnSize(run: KernelRun): TurnSize {
  const { input, transcript, offered, pack } = run;
  const tools = run.selection?.tools ?? offered;
  const extras = run.selection?.extras;
  const decision = run.selection?.decision?.value;
  return turnHoldSize({
    transcript,
    tools,
    tail: extras ? { pack, extras } : undefined,
    maxOutputTokens: replyTokensFor(decision, input.ports.model, input.policy.budgets, input.policy.pinnedModel),
    model: askedModelOf(decision, input.policy.pinnedModel),
  });
}

/**
 * Hold a turn of `size` against the run's cap and the shared ledger, WAITING (holding nothing) while only other runs' in-flight
 * holds are in the way, and asking again on each wake: room, a cap change, a stop (which then refuses for good). `"cancelled"`
 * when the run's signal aborted during the wait: no hold was placed, so none is left. The ONE wait, for the loop's turns and the
 * closing turn alike.
 */
export async function holdTurn(budget: UsdBudget, size: TurnSize, signal: AbortSignal | undefined, warn = true): Promise<BudgetVerdict | undefined | "cancelled"> {
  let verdict = budget.beforeTurn(size, warn);
  while (verdict?.kind === "contain" && verdict.waitable) {
    await budget.waitForRoom(signal);
    if (signal?.aborted) return "cancelled";
    verdict = budget.beforeTurn(size, warn);
  }
  return verdict;
}

/** The reply a hold was granted when it is SHORTER than the turn asked (`clamp`, or a `warn` that carries it); undefined when the turn was held as sized. */
export const grantedReply = (verdict: BudgetVerdict | undefined): number | undefined =>
  verdict && verdict.kind !== "contain" ? verdict.maxOutputTokens : undefined;

/** A contained run answers in the budget's own words, before the turn is announced. */
async function containRun(run: KernelRun, at: TurnPosition, verdict: Extract<BudgetVerdict, { kind: "contain" }>): Promise<StopDecision> {
  appendRows(run.input, run.transcript, { role: "assistant", content: verdict.text });
  await emit(run.input.ports.events, { kind: "budget.contained", step: at.step, spentMc: verdict.spentMc, capMc: verdict.capMc, unpricedCalls: verdict.unpricedCalls, text: verdict.text, blocker: verdict.blocker });
  return { action: "stop", ok: true, finished: true, output: verdict.text };
}

/**
 * The cheap check, BEFORE any work for the turn (tool selection, compaction - which can call the summarizer - the memory brief): a run
 * whose own cap is reached, or whose shared ledger is stopped, is contained without paying for any of it.
 */
export async function budgetPrecheck(run: KernelRun, at: TurnPosition): Promise<StopDecision | undefined> {
  const verdict = run.budget?.precheck();
  return verdict ? containRun(run, at, verdict) : undefined;
}

/**
 * The run's USD cap is held first: at the cap (or when the shared ledger cannot hold the turn) the run stops with a contained
 * answer before any other work of the step; at 80% the model is told once to converge, in the volatile tail's own tagged row.
 * A turn refused ONLY because other runs' in-flight holds take what is left WAITS for room (holding nothing) and asks again: it
 * stops only when what is SETTLED cannot pay it, when the ledger is stopped, or when the run is cancelled (clean: no hold left).
 */
export async function budgetBeforeTurn(run: KernelRun, at: TurnPosition): Promise<StopDecision | undefined> {
  if (!run.budget) return undefined;
  const { input } = run;
  const verdict = await holdTurn(run.budget, budgetTurnSize(run), input.signal);
  if (verdict === "cancelled") return { action: "stop", ok: false, output: RUN_CANCELLED_REASON, finished: true };
  if (verdict?.kind === "contain") return containRun(run, at, verdict);
  // The ledger held a shorter reply than the decision allows: the step's ONE decision is clamped, so the request sends what was priced.
  const granted = grantedReply(verdict);
  if (granted !== undefined && run.selection?.decision) run.selection.decision = clampReply(run.selection.decision, granted);
  if (verdict?.kind === "warn") {
    const tail = volatileTail([verdict.text]);
    if (tail) appendRows(input, run.transcript, { role: tail.role as RunMessage["role"], content: String(tail.content) });
    await emit(input.ports.events, { kind: "budget.warning", step: at.step, spentMc: verdict.spentMc, capMc: verdict.capMc, unpricedCalls: verdict.unpricedCalls, text: verdict.text });
  }
  return undefined;
}

/**
 * A turn answered: its price accrues to the run's meter, and a turn with no known price is said. The ONE place the unpriced event
 * is emitted, for the loop's turns (`budgetAfterTurn`) and the closing synthesis turn alike.
 */
export async function settleBudgetTurn(budget: UsdBudget | undefined, events: EventSink, step: number, usage: ModelUsage | undefined, model: string | undefined): Promise<void> {
  if (budget?.afterTurn(usage)) await emit(events, { kind: "budget.unpriced", step, ...(model ? { model } : {}) });
}

/**
 * Pays for a model call a policy makes on the run's behalf (the compaction summary), the way a turn is paid: held at its size first
 * through the SAME wait (`holdTurn`; a hold refused for good, or a cancel, makes NO call and answers `null`), sent with the reply
 * the hold was priced for, then charged from its usage and announced as `model.completed` so the ledger settles the hold. A call
 * that throws returns its hold (or, when an abort cut the request off, charges it as an estimate).
 */
export function paidCall(run: KernelRun, step: number): NonNullable<PolicyContext["paid"]> {
  return async <T extends ModelCompletion>(size: TurnSize, call: (maxOutputTokens: number | undefined) => Promise<T>): Promise<T | null> => {
    const { budget, input } = run;
    let granted: number | undefined;
    if (budget) {
      const verdict = await holdTurn(budget, size, input.signal, false);
      if (verdict === "cancelled" || verdict?.kind === "contain") return null;
      granted = grantedReply(verdict);
    }
    const cap = granted !== undefined ? Math.min(granted, size.maxOutputTokens ?? granted) : size.maxOutputTokens;
    let completion: T;
    try {
      completion = await call(cap);
    } catch (error) {
      if (input.signal?.aborted) budget?.forfeit();
      else budget?.release();
      throw error;
    }
    tallyTurn(run.tally, completion.model, completion.usage);
    await settleBudgetTurn(budget, input.ports.events, step, completion.usage, completion.model);
    await emit(input.ports.events, { kind: "model.completed", step, ...(completion.model ? { model: completion.model } : {}), ...(completion.usage ? { usage: completion.usage } : {}) });
    return completion;
  };
}

export const budgetAfterTurn =(run: KernelRun, step: number, usage: ModelUsage | undefined, model: string | undefined): Promise<void> =>
  settleBudgetTurn(run.budget, run.input.ports.events, step, usage, model);
