/**
 * The workforce's spend: ONE ledger for every run (a day bucket and a month bucket, each reset at its UTC boundary), and the
 * per-run meters the kernel holds each run to.
 *
 * The ledger is the single authority. A turn is held against it BEFORE it is asked (`reserve`: what the turn is expected to
 * cost, sized to the turn's own input and reply, checked and held in one synchronous step so two concurrent turns cannot both
 * pass on the same remainder), then settled to what it really cost when its usage arrives (`charge`, from `model.completed`),
 * or released if it never does (`release`), or charged as an estimate when the request was sent and then abandoned (`forfeit`).
 * Every run's meter reads the ledger LIVE (`remainingMc`), never a snapshot taken when the run started. When a charge reaches a
 * cap (the day's or the month's, whichever first) the ledger suspends: nothing new starts, and a running run stops at its NEXT
 * turn (its reservation is refused). A call already in flight is never aborted by a suspension: it completes and is charged,
 * because that money is really spent. A turn is priced ONCE (`priceTurn`, `pricing.ts`): the ledger and the run's meter read
 * the same arithmetic. Caps are live (`setCaps`): raising one lifts a stop it caused. What the ledger remembers beside its
 * buckets (holds, refusals, the recent average, what is unsaved) is `spendHolds.ts`.
 */
import type { SpendMeter, SpendReservation, TurnSize } from "@builderforce/agent-run";
import type { EventLog } from "./events.js";
import { reachedMessage, type BudgetCap } from "./budgetMessages.js";
import type { WorkforceAgent, WorkforceDepartment } from "./org.js";
import { ceilingRate, MC_PER_USD, turnCharge, unknownTurnMc, type PriceLookup, type TurnCharge, type TurnUsage } from "./pricing.js";
import { dayOf, monthOf } from "./spendClock.js";
import { createSpendLimits, type LimitRefusal, type LimitsSnapshot } from "./spendLimits.js";
import { createHoldBook, EXPECTED_TURN_INPUT_TOKENS, EXPECTED_TURN_OUTPUT_TOKENS, TYPICAL_TURN_TOKENS, type HoldBookDeps } from "./spendHolds.js";

export { EXPECTED_TURN_INPUT_TOKENS, EXPECTED_TURN_OUTPUT_TOKENS, RECENT_TURNS } from "./spendHolds.js";

/** The spend. `estimated`: some charged turn had no known price. The month fields are absent in a checkpoint saved before the monthly cap existed. */
export interface SpendLedger extends LimitsSnapshot {
  day: string;
  spentMc: number;
  estimated?: true;
  month?: string;
  monthSpentMc?: number;
  monthEstimated?: true;
  /** What running turns held for their next turn when this was saved, by run id. A recovered run is gone, so each is counted as an estimated charge: its call may have been billed. */
  holds?: Record<string, number>;
}

export interface SpendDeps extends HoldBookDeps {
  log: EventLog;
  now(): number;
  /** The daily budget in USD; absent ⇒ no daily cap. */
  usdPerDay?: number | undefined;
  /** The monthly budget in USD (UTC calendar month); absent ⇒ no monthly cap. */
  usdPerMonth?: number | undefined;
  /** Prices for an unpriced turn's ceiling. Absent ⇒ the declared fallback rate. */
  priceBook?: PriceLookup | undefined;
  /** The models an agent's role or route may use (the manifest's `ai` allowlist); absent ⇒ no ceiling. */
  allowedModels?(agent: WorkforceAgent): readonly string[] | undefined;
  /** A cap was reached: nothing new starts (what is queued is cancelled), saying why. A running run stops at its next turn; its call in flight is never aborted. */
  onSuspend(reason: string): void;
  /** A suspension was lifted by a cap raised in `setCaps`: queued work may start. */
  onResume?(): void;
}

export * from "./budgetMessages.js";

/** The caps in millicents; absent ⇒ no such cap. */
export interface SpendCaps {
  dayMc: number | undefined;
  monthMc: number | undefined;
}

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);
const monthOf = (at: number) => dayOf(at).slice(0, 7);

interface Bucket {
  key: string;
  spentMc: number;
  estimated: boolean;
}

export function createSpend(deps: SpendDeps) {
  const { log, now } = deps;
  const mcOf = (usd: number | undefined) => (usd !== undefined ? Math.round(usd * MC_PER_USD) : undefined);
  let capMc = mcOf(deps.usdPerDay);
  let monthCapMc = mcOf(deps.usdPerMonth);
  let day: Bucket = { key: dayOf(now()), spentMc: 0, estimated: false };
  let month: Bucket = { key: monthOf(now()), spentMc: 0, estimated: false };
  let suspended = false;
  const book = createHoldBook(deps);
  let anonymous = 0;

  /** Which cap stopped the workforce (set when it suspends; the month's wins when one charge reached both). */
  let stopCap: BudgetCap | undefined;

  /** The cap the buckets say is reached; the MONTH's before the day's, because a new day lifts the day's stop but never the month's. */
  const reached = (): BudgetCap | undefined => {
    if (monthCapMc !== undefined && month.spentMc >= monthCapMc) return "month";
    if (capMc !== undefined && day.spentMc >= capMc) return "day";
    return undefined;
  };

  const announce = (cap: BudgetCap) => {
    const bucket = cap === "month" ? month : day;
    log.emit({ type: "budget.threshold.reached", spentMc: bucket.spentMc, capMc: (cap === "month" ? monthCapMc : capMc)!, ...(cap === "month" ? { cap } : {}), ...(bucket.estimated ? { estimated: true as const } : {}) });
  };

  /** The running totals, as the header reads them. A settlement landing after the stop is marked, so it never reads as the budget having room again. */
  const emitUpdated = () =>
    log.emit({
      type: "budget.updated",
      spentMc: day.spentMc,
      ...(capMc !== undefined ? { capMc } : {}),
      ...(day.estimated ? { estimated: true as const } : {}),
      ...(monthCapMc !== undefined ? { monthSpentMc: month.spentMc, monthCapMc } : {}),
      ...(suspended ? { stopped: true as const } : {}),
    });

  const rollDay = () => {
    const at = now();
    const dayRolled = day.key !== dayOf(at);
    const monthRolled = month.key !== monthOf(at);
    if (dayRolled) day = { key: dayOf(at), spentMc: 0, estimated: false };
    if (monthRolled) month = { key: monthOf(at), spentMc: 0, estimated: false };
    if (!suspended || (!dayRolled && !monthRolled)) return;
    const hit = reached();
    // A new day lifts a daily stop; a month still at its cap (or stopped and not yet rolled) keeps the workforce stopped.
    if (hit === undefined && !(stopCap === "month" && !monthRolled)) {
      suspended = false;
      stopCap = undefined;
    } else if (hit === "month" && stopCap !== "month") {
      // The day's stop is over but the month is spent: say so, so the banner stops claiming "today".
      stopCap = "month";
      announce("month");
    }
  };
  const spentMc = () => (rollDay(), day.spentMc);

  /** What the tighter cap has left of SETTLED spend, holds ignored; absent ⇒ no cap at all. */
  function settledLeftMc(): number | undefined {
    rollDay();
    const left = [capMc !== undefined ? capMc - day.spentMc : undefined, monthCapMc !== undefined ? monthCapMc - month.spentMc : undefined].filter((value): value is number => value !== undefined);
    return left.length === 0 ? undefined : Math.max(0, Math.min(...left));
  }

  /** The millicents a new turn may still be admitted against: what is settled-left, minus what every OTHER meter holds for its next turn. */
  function remainingMc(except?: string): number | undefined {
    const left = settledLeftMc();
    return left === undefined ? undefined : Math.max(0, left - book.heldExcept(except));
  }

  /** What one turn of this agent counts for: the same answer for the ledger and for the run's meter. */
  const priceTurn = (agent: WorkforceAgent, usage: TurnUsage | undefined): TurnCharge => turnCharge(usage, ceilingRate(deps.allowedModels?.(agent), deps.priceBook));

  /**
   * What the agent's next turn is expected to cost: the ONE estimate behind both a reservation and an admission. With a rate (the
   * dearest priced model its role may use): the turn's input and its reply's most tokens at that rate, so a 120k-token transcript
   * holds what it will cost, not what a typical turn does. Without one: the per-token average of the last {@link RECENT_TURNS}
   * settled turns over the turn's tokens (never below the typical turn's), else the declared unknown-price rate. No `size` ⇒ the
   * typical turn. Never above the tighter cap (a fresh ledger must admit one turn), never below one millicent.
   */
  function expectedTurnMc(agent: WorkforceAgent, size?: TurnSize): number {
    const rate = ceilingRate(deps.allowedModels?.(agent), deps.priceBook);
    const inputTokens = size?.inputTokens ?? EXPECTED_TURN_INPUT_TOKENS;
    const outputTokens = size?.maxOutputTokens ?? EXPECTED_TURN_OUTPUT_TOKENS;
    const average = book.averageMc();
    // The average already holds a typical reply, so only a transcript bigger than the typical one scales it (a reply CEILING is not an expected reply).
    const averaged = average !== undefined ? (average / TYPICAL_TURN_TOKENS) * Math.max(TYPICAL_TURN_TOKENS, inputTokens + Math.min(outputTokens, EXPECTED_TURN_OUTPUT_TOKENS)) : undefined;
    return holdFor(rate ? (inputTokens * rate.input + outputTokens * rate.output) * MC_PER_USD : averaged ?? unknownTurnMc({ inputTokens, outputTokens }));
  }

  /** A hold, clamped: never above the tighter cap (a fresh ledger must admit one turn), never below one millicent. */
  function holdFor(mc: number): number {
    const ceiling = Math.min(...[capMc, monthCapMc].filter((value): value is number => value !== undefined));
    return Math.max(1, Math.min(Math.ceil(mc), Number.isFinite(ceiling) ? ceiling : Number.POSITIVE_INFINITY));
  }

  /** The cap with the least left of settled spend: the one an exhausted ledger is stopped on. */
  const leastLeftCap = (): BudgetCap => (monthCapMc !== undefined && (capMc === undefined || monthCapMc - month.spentMc <= capMc - day.spentMc) ? "month" : "day");

  function suspend(cap: BudgetCap): void {
    suspended = true;
    stopCap = cap;
    announce(cap);
    deps.onSuspend(reachedMessage(cap, (cap === "month" ? month : day).estimated));
    // A run waiting for room asks again now: the ledger is stopped, so its next ask is refused for good (it is contained).
    book.wake();
  }

  /** Put a turn on the ledger and drop the hold its meter placed. `average`: the turn counts toward the per-turn average a hold is sized by. */
  function settle(turn: TurnCharge, runId: string | undefined, average: boolean): void {
    rollDay();
    if (runId !== undefined) book.drop(runId);
    day.spentMc += turn.mc;
    month.spentMc += turn.mc;
    if (turn.estimated) {
      day.estimated = true;
      month.estimated = true;
    }
    if (average) book.record(turn.mc);
    book.markDirty();
    emitUpdated();
    const cap = reached();
    if (cap && !suspended) suspend(cap);
    book.room();
  }

  /**
   * Settle a turn: what it really cost goes on the ledger, and the hold its meter placed for it (`runId`) is dropped. A
   * charge is always recorded, even after a suspension: a call that was in flight when the cap was reached really spent it.
   */
  const charge = (turn: TurnCharge, runId?: string): void => settle(turn, runId, true);

  /** Drop a hold no charge settled (nothing was spent). Only the hold: the run's refusal stays until `forgetRun`. */
  function release(key: string): void {
    if (book.amount(key) === undefined) return;
    book.release(key);
    book.markDirty(true);
  }

  /**
   * The request a hold was placed for was sent and then abandoned (a cancel aborted it), so the provider may still bill it and no
   * usage will ever settle it: the hold is charged as an ESTIMATE (the ledger never undercounts what may have been spent). A
   * meter with no hold (the turn settled, or none was placed) forfeits nothing.
   */
  function forfeit(key: string): void {
    const hold = book.amount(key);
    if (hold === undefined) return;
    settle({ mc: hold, estimated: true }, key, false);
  }

  /**
   * One run's meter. Its cap is LIVE: what the run has spent plus what the shared ledger has left now, so a run never sees
   * a remainder another run has since spent. Its `reserve` is the ledger's single admission check for the run's next turn.
   * An unpriced turn counts as `priceTurn` says, never as free.
   */
  function runMeter(agent: WorkforceAgent, runId?: string): SpendMeter {
    const key = runId ?? `meter-${++anonymous}`;
    let own = 0;
    let unpriced = 0;
    /** What this run's last turn really cost: a turn grows with its transcript, so the next hold is never below it. */
    let lastOwnMc = 0;
    return {
      spentMc: () => own,
      unpricedCalls: () => unpriced,
      // Settled spend only: another run's hold is not spent money, and is judged by `reserve`, with its own words.
      capMc: () => {
        const left = settledLeftMc();
        return left !== undefined ? own + left : undefined;
      },
      add: (pricedMc, usage) => {
        const turn = priceTurn(agent, { ...usage, ...(pricedMc !== undefined ? { pricedMc } : {}) });
        if (turn.estimated) unpriced += 1;
        own += turn.mc;
        lastOwnMc = turn.mc;
      },
      // No await between the check and the hold: JS runs this to the end before any other run's turn is checked.
      reserve: (size?: TurnSize): SpendReservation => {
        book.flush();
        const left = remainingMc(key);
        if (left === undefined) return { ok: true };
        const needed = holdFor(Math.max(expectedTurnMc(agent, size), lastOwnMc));
        // The ONE classification admission uses (`classify`): a stop is surfaced as one; only others' holds in the way may wait; a turn
        // bigger than all that is left (a typical one would fit) contains THIS run alone.
        const verdict = suspended ? "stopped" : classify(agent, left, needed);
        if (verdict !== "admit") {
          // Held: the run may wait, holding nothing, and ask again when room is made. Anything else is final: the run is contained.
          const waitable = verdict === "held";
          const dropped = waitable ? book.stand(key) : book.refuse(key);
          if (dropped) book.markDirty(true);
          return { ok: false, remainingMc: left, neededMc: needed, ...(waitable ? { waitable: true as const } : {}) };
        }
        book.place(key, needed);
        // The hold is part of the saved ledger (a reload mid-turn counts it, as an estimate, on restore), saved by the debounce alone.
        book.markDirty(true);
        return { ok: true };
      },
      halted: () => (rollDay(), suspended),
      waitForRoom: book.waitForRoom,
      release: () => release(key),
      forfeit: () => forfeit(key),
    };
  }

  /**
   * Whether a new run may start for this agent, and if not, why: `stopped` (suspended, a cap reached, or what is left cannot pay even a
   * typical turn: the stop is raised), `held` (settled spend would pay it; only other runs' holds are in the way: it may start
   * later), or `oversized` (this assignment's own first turn is bigger than all that is left, though a typical turn would fit: it
   * can never start, but the workforce is NOT stopped by it). Judged NET of other runs' holds unless `netOfHolds` is false.
   */
  function admission(agent: WorkforceAgent, options: { netOfHolds?: boolean; size?: TurnSize } = {}): "admit" | "held" | "oversized" | "stopped" {
    book.flush();
    rollDay();
    if (suspended || reached() !== undefined) return "stopped";
    const left = options.netOfHolds === false ? settledLeftMc() : remainingMc();
    if (left === undefined) return "admit";
    return classify(agent, left, expectedTurnMc(agent, options.size));
  }

  /**
   * THE rule for a turn of `needed` against `left` (what may be held now): `admit` it; `held` (settled spend would pay it, only other
   * runs' holds are in the way: it may start, or go on, later); `stopped` (settled spend cannot pay even a TYPICAL turn: the ledger is
   * suspended); or `oversized` (settled spend cannot pay THIS turn but could pay a typical one: it can never fit, so it alone is
   * refused and the workforce goes on). Admission and every run's reservation both ask here.
   */
  function classify(agent: WorkforceAgent, left: number, needed: number): "admit" | "held" | "oversized" | "stopped" {
    if (left >= needed) return "admit";
    const settled = settledLeftMc()!;
    if (settled >= needed) return "held";
    if (settled < expectedTurnMc(agent)) {
      suspend(leastLeftCap());
      return "stopped";
    }
    return "oversized";
  }

  return {
    /** The daily cap in millicents (live: `setCaps` changes it). */
    get capMc() {
      return capMc;
    },
    get monthCapMc() {
      return monthCapMc;
    },
    spentMc,
    priceTurn,
    charge,
    runMeter,
    remainingMc: () => remainingMc(),
    /** Drop a run's unsettled hold (its run ended before it asked its model). */
    releaseRun: release,
    /** The run is over and its refusal was read (`wasRefused`): forget it. */
    forgetRun: book.forget,
    /** Was this run's last reservation refused by the ledger (it was contained for the shared budget, not for its own cap)? */
    wasRefused: book.wasRefused,
    /** The cap that is reached now, if any (the month's before the day's). */
    reached: (): BudgetCap | undefined => (rollDay(), reached()),
    /** The cap the workforce is stopped on (what stopped it, even before its bucket reads as full), else the one reached. */
    stoppedBy: (): BudgetCap | undefined => (rollDay(), suspended ? stopCap ?? reached() : reached()),
    /**
     * May a new run start for this agent? No when suspended, or when what is left cannot pay its first turn's hold: NET of other
     * runs' holds by default (`netOfHolds: false` judges settled spend only, to QUEUE work). `size` is that first turn's size (its
     * prompt and declared reply, `turnSizeOf`), so the answer is the one the run's own first reservation will give: an admitted run
     * is not refused at turn 1 for want of what admission never counted. Settled spend that cannot pay a turn stops the ledger;
     * only others' holds in the way just refuses for now.
     */
    admit(agent: WorkforceAgent, options: { netOfHolds?: boolean; size?: TurnSize } = {}): boolean {
      return admission(agent, options) === "admit";
    },
    admission,
    /** The cap with the least left of settled spend (the one an oversized refusal names). */
    tightestCap: leastLeftCap,
    /** The caps changed while running: a raised cap lifts a stop it caused (`onResume` starts queued work); one lowered under what is spent stops the workforce at once. Either way waiting work may try again. */
    setCaps(caps: SpendCaps): void {
      if (caps.dayMc === capMc && caps.monthMc === monthCapMc) return;
      // The stop is lifted only by a change to the cap that caused it: the other cap moving leaves the suspension alone.
      const causeChanged = stopCap === "month" ? caps.monthMc !== monthCapMc : caps.dayMc !== capMc;
      capMc = caps.dayMc;
      monthCapMc = caps.monthMc;
      rollDay();
      const hit = reached();
      let lifted = false;
      if (suspended && hit === undefined && causeChanged) {
        suspended = false;
        stopCap = undefined;
        lifted = true;
      }
      book.markDirty();
      emitUpdated();
      if (hit !== undefined && !suspended) suspend(hit);
      else if (hit !== undefined && hit !== stopCap) {
        stopCap = hit;
        announce(hit);
      }
      if (lifted) deps.onResume?.();
      // A cap raised makes room for work that waited on held budget, whether or not a stop was lifted.
      book.room();
    },
    overBudget: () => (rollDay(), reached() !== undefined),
    suspended: () => (rollDay(), suspended),
    ledger: (): SpendLedger => {
      const holds = book.snapshot();
      return {
        day: day.key,
        spentMc: day.spentMc,
        ...(day.estimated ? { estimated: true as const } : {}),
        month: month.key,
        monthSpentMc: month.spentMc,
        ...(month.estimated ? { monthEstimated: true as const } : {}),
        ...(holds ? { holds } : {}),
      };
    },
    restore(saved: SpendLedger): void {
      day = { key: saved.day, spentMc: saved.spentMc, estimated: saved.estimated === true };
      // A checkpoint from before the monthly cap knows only the day: that day's spend is the month's floor.
      month = saved.month !== undefined
        ? { key: saved.month, spentMc: saved.monthSpentMc ?? 0, estimated: saved.monthEstimated === true }
        : { key: saved.day.slice(0, 7), spentMc: saved.spentMc, estimated: saved.estimated === true };
      // A turn that was held when this was saved belonged to a run that did not survive: its call may have been billed, so the hold is spent (estimated).
      for (const mc of Object.values(saved.holds ?? {})) {
        day.spentMc += mc;
        month.spentMc += mc;
        day.estimated = true;
        month.estimated = true;
      }
      book.reset();
    },
  };
}

export type Spend = ReturnType<typeof createSpend>;
