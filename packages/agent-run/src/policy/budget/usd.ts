/**
 * policy/budget/usd - the run's USD cap (`RunPolicy.budgets.usd`).
 *
 * Ports `packages/brain-embedded/src/runStore/runSpendBudget.ts`: two moments over ONE running total. After each turn the turn's
 * price accrues; before the next the run is held to the cap with the SAME rule the cloud cost loop uses
 * (`@builderforce/spend-contract` `runBudget.ts`): at 80% the model is told once to converge, and at the cap the run
 * stops with a contained answer - a reply that says what it spent and why it stopped, never an error.
 *
 * The total is the meter's. A surface that shares one meter across a run tree (a sub-agent accrues into its owner's) holds the
 * whole tree to one cap; a run on its own keeps a meter of its own. What a turn is worth is the TRANSPORT's to say
 * (`ModelUsage.pricedMc`, from the surface's own price book): a turn with no price is counted as unpriced AND charged at an
 * estimate (`unknownTurnEstimateMc`), never as free, so the total includes estimates and every sentence about it says so.
 *
 * No cap (absent, 0, or not a positive number) means no budget at all, so an uncapped run is exactly the run it was.
 * Never branches on `RunPolicy.entryPoint`. No `node:*` imports, no DOM.
 */

import { millicentsToUsdString, runBudgetWarnDue, unknownTurnEstimateMc, usdToMillicents, type RunBudgetCaps } from "@builderforce/spend-contract";
import { evaluateRunBudget, runBudgetBlocker, type RunBlocker } from "@builderforce/agent-tools/run-guards";
import type { ModelUsage, RunState, SpendMeter, SpendReservation, TurnSize } from "../../contract.js";

const usd = (millicents: number): string => `$${millicentsToUsdString(millicents)}`;

/** The cap in millicents, or null when the run is uncapped. */
export function runBudgetCapMillicents(maxRunBudgetUsd: number | undefined): number | null {
  return typeof maxRunBudgetUsd === "number" && Number.isFinite(maxRunBudgetUsd) && maxRunBudgetUsd > 0
    ? usdToMillicents(maxRunBudgetUsd)
    : null;
}

/** What a tree with unpriced calls adds to every spend sentence - null when every call was priced. */
function noPriceNote(unpricedCalls: number): string | null {
  return unpricedCalls > 0 ? `${unpricedCalls} ${unpricedCalls === 1 ? "call" : "calls"} had no known price and ${unpricedCalls === 1 ? "was" : "were"} charged at an estimate` : null;
}

/** What the model reads once the run has used 80% of its budget. */
export function budgetWarning(spentMc: number, capMc: number, unpricedCalls = 0): string {
  const note = noPriceNote(unpricedCalls);
  const spent = note ? `at least ${usd(spentMc)} (${note})` : usd(spentMc);
  return `[Run budget] This run has spent ${spent} of its ${usd(capMc)} budget — over 80%. Stop exploring and converge: `
    + "finish the essential change now, then answer with what you did and exactly what is left.";
}

/** The reply a run stopped at its cap settles with. */
export function budgetContainedReply(spentMc: number, capMc: number, unpricedCalls = 0): string {
  return stoppedReply(
    `it reached its ${usd(capMc)} spend budget`,
    spentMc,
    unpricedCalls,
    'Ask to continue to resume from here, or raise the "builderforce.maxRunBudgetUsd" setting (0 turns the cap off).',
  );
}

/** The ONE sentence a stopped run settles with: why it stopped, what it spent (with the no-price note), that nothing was rolled back, and what to do next. */
function stoppedReply(why: string, spentMc: number, unpricedCalls: number, next: string): string {
  const note = noPriceNote(unpricedCalls);
  const spent = note ? `at least ${usd(spentMc)} spent — ${note}` : `${usd(spentMc)} spent`;
  return `Run stopped: ${why} (${spent}). Nothing was rolled back — the changes made so far are in place. ${next}`;
}

/** A meter of one run's own: the default when a surface shares none. */
export function localSpendMeter(): SpendMeter {
  let spent = 0;
  let unpriced = 0;
  return {
    spentMc: () => spent,
    unpricedCalls: () => unpriced,
    add: (pricedMc, usage) => {
      if (pricedMc !== undefined) {
        spent += pricedMc;
        return;
      }
      // An unpriced turn is never free: it is charged at the shared estimate (`unknownTurnEstimateMc`) and still counted as unpriced.
      unpriced += 1;
      spent += unknownTurnEstimateMc((usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0));
    },
  };
}

/** What the budget decides before a turn. A contained run carries the typed `budget_exhausted` blocker (AE-11). */
export type BudgetVerdict =
  | { kind: "contain"; text: string; spentMc: number; capMc: number; unpricedCalls: number; blocker: RunBlocker; /** Only other runs' in-flight holds are in the way: the run may wait for room (`waitForRoom`) and ask again instead of stopping. */ waitable?: true }
  | { kind: "warn"; text: string; spentMc: number; capMc: number; unpricedCalls: number; maxOutputTokens?: number }
  /** The turn is held, but only for a SHORTER reply than it asked: the request must carry exactly this `max_tokens` (`SpendReservation.maxOutputTokens`). */
  | { kind: "clamp"; maxOutputTokens: number };

/** The reply a run settles with when the ledger it shares cannot cover its next turn: other runs (or the period) spent what was left. */
export function sharedBudgetContainedReply(spentMc: number, remainingMc: number, neededMc: number, unpricedCalls = 0): string {
  return stoppedReply(
    `the shared spend budget has ${usd(remainingMc)} left, less than the ${usd(neededMc)} the next turn is expected to cost`,
    spentMc,
    unpricedCalls,
    "Ask to continue once the budget has room again.",
  );
}

/** One run's hold on its cap. */
export interface UsdBudget {
  /** Judge the run before a turn: contained at the cap (its own, or what a shared ledger has left), warned once at 80%, otherwise nothing. A passing turn is RESERVED on the shared ledger. */
  beforeTurn(turn?: TurnSize, warn?: boolean): BudgetVerdict | undefined;
  /**
   * The cheap check, made BEFORE any work for a turn (tool selection, compaction, the memory brief): contained when the run's own
   * cap is already reached or the shared ledger is stopped. Places no hold and never warns; the sized hold follows in `beforeTurn`.
   */
  precheck(): Extract<BudgetVerdict, { kind: "contain" }> | undefined;
  /** Wait for room on the shared ledger after a `waitable` refusal (resolves on room, a cap change, a stop, or `signal` aborting). */
  waitForRoom(signal?: AbortSignal): Promise<void>;
  /** One turn answered: accrue its price. Returns true the first time a turn had none (said once per run). */
  afterTurn(usage: ModelUsage | undefined): boolean;
  /** The run ended (or failed, or was cancelled) with no request in flight: drop a reservation no charge settled. */
  release(): void;
  /** The run was aborted while its request was out: the provider may still bill it, so the hold is charged as an estimate, not returned. */
  forfeit(): void;
}

/**
 * The budget for a run, or undefined when it has no cap. A child is held to the tighter of its own cap and its owner's.
 * The tighter cap is read from the meter before EVERY turn (a live view of a shared ledger), never once at start.
 *
 * `notices` is the budget's OWN record of what it has said. `persist`, when given, is handed a fresh copy each time that
 * record changes, so a caller keeping it on the run's state REPLACES `state.budgetNotices` instead of sharing an object with
 * another holder (a saved checkpoint takes its own copy, `checkpointSnapshot`).
 */
export function usdBudget(
  usdCap: number | undefined,
  meter: SpendMeter,
  notices: NonNullable<RunState["budgetNotices"]> = {},
  persist?: (notices: NonNullable<RunState["budgetNotices"]>) => void,
): UsdBudget | undefined {
  const own = runBudgetCapMillicents(usdCap);
  if (own == null) return undefined;
  // Each run of the tree is told once - each is a model that must converge.
  /** What the run has spent against the tighter of its own cap and the ledger's, read live. */
  const position = () => {
    const inherited = meter.capMc?.();
    const capMc = inherited !== undefined ? Math.min(own, inherited) : own;
    const caps: RunBudgetCaps = { maxSpendMillicents: capMc };
    // A meter that RESERVES is a shared ledger: what it has left is judged by its own `reserve` (in its own words, with the refusal on
    // its record), so the run's own cap is what is judged here. A meter that only reports a cap (a run tree's owner) is judged by it.
    const ownCaps: RunBudgetCaps = { maxSpendMillicents: meter.reserve ? own : capMc };
    const spentMc = meter.spentMc();
    return { capMc, caps, ownCaps, spentMc, unpricedCalls: meter.unpricedCalls(), usage: { spendMillicents: spentMc } };
  };
  /** The cap is judged by the ONE run budget verdict the cloud cost loop holds a run to (`@builderforce/agent-tools/run-guards`). */
  const atCap = (at: ReturnType<typeof position>): Extract<BudgetVerdict, { kind: "contain" }> | undefined => {
    const budget = evaluateRunBudget(at.usage, at.ownCaps);
    const judgedMc = at.ownCaps.maxSpendMillicents!;
    return budget.ok ? undefined : { kind: "contain", text: budgetContainedReply(at.spentMc, judgedMc, at.unpricedCalls), spentMc: at.spentMc, capMc: judgedMc, unpricedCalls: at.unpricedCalls, blocker: budget.blocker };
  };
  const refusedBy = (at: ReturnType<typeof position>, held: Extract<SpendReservation, { ok: false }>): Extract<BudgetVerdict, { kind: "contain" }> => ({
    kind: "contain",
    text: sharedBudgetContainedReply(at.spentMc, held.remainingMc, held.neededMc, at.unpricedCalls),
    spentMc: at.spentMc,
    capMc: at.capMc,
    unpricedCalls: at.unpricedCalls,
    blocker: runBudgetBlocker("spend", at.spentMc + held.neededMc, at.capMc),
    // A refusal is only a wait when the meter can say when room is made: with no `waitForRoom` there is nothing to wake the run, so
    // the refusal is final (never a loop that asks again at once).
    ...(held.waitable && meter.waitForRoom ? { waitable: true as const } : {}),
  });
  return {
    precheck() {
      const at = position();
      const capped = atCap(at);
      if (capped) return capped;
      // A stopped ledger refuses any hold for good: asking it (no size, nothing is placed) puts the run's refusal on record.
      if (!meter.halted?.()) return undefined;
      const held = meter.reserve?.();
      return held && !held.ok ? refusedBy(at, held) : undefined;
    },
    waitForRoom: (signal) => meter.waitForRoom?.(signal) ?? Promise.resolve(),
    beforeTurn(turn, warn = true) {
      const at = position();
      const { capMc, spentMc, unpricedCalls, usage, caps } = at;
      const capped = atCap(at);
      if (capped) return capped;
      // The shared ledger is the authority: hold the turn's expected cost on it, or stop when it cannot cover it.
      const held = meter.reserve?.(turn);
      if (held && !held.ok) return refusedBy(at, held);
      // The ledger held a SHORTER reply than the turn asked: the request carries exactly that `max_tokens`.
      const granted = held?.maxOutputTokens;
      // `warn: false` is a call that is not a turn (the compaction summary): the one warning is left for the turn that can act on it.
      if (warn && !notices.warned && runBudgetWarnDue(caps, usage)) {
        notices.warned = true;
        persist?.({ ...notices });
        return { kind: "warn", text: budgetWarning(spentMc, capMc, unpricedCalls), spentMc, capMc, unpricedCalls, ...(granted !== undefined ? { maxOutputTokens: granted } : {}) };
      }
      return granted !== undefined ? { kind: "clamp", maxOutputTokens: granted } : undefined;
    },
    afterTurn(usage) {
      const priced = usage?.pricedMc;
      meter.add(priced, usage);
      if (priced !== undefined || notices.unpricedSaid) return false;
      notices.unpricedSaid = true;
      persist?.({ ...notices });
      return true;
    },
    release() {
      meter.release?.();
    },
    forfeit() {
      // A meter with no way to charge the hold at least returns it.
      if (meter.forfeit) meter.forfeit();
      else meter.release?.();
    },
  };
}
