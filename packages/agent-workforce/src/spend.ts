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
 * the same arithmetic. Caps are live (`setCaps`): raising one lifts a stop it caused.
 */
import type { SpendMeter, SpendReservation, TurnSize } from "@builderforce/agent-run";
import type { EventLog } from "./events.js";
import { reachedMessage, type BudgetCap } from "./budgetMessages.js";
import type { WorkforceAgent } from "./org.js";
import { ceilingRate, MC_PER_USD, turnCharge, unknownTurnMc, type PriceLookup, type TurnCharge, type TurnUsage } from "./pricing.js";

/** The spend. `estimated`: some charged turn had no known price. The month fields are absent in a checkpoint saved before the monthly cap existed. */
export interface SpendLedger {
  day: string;
  spentMc: number;
  estimated?: true;
  month?: string;
  monthSpentMc?: number;
  monthEstimated?: true;
}

export interface SpendDeps {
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
  /** The ledger changed (a charge or a cap): save it soon. */
  persistSoon?(): void;
  /** Save the ledger now (called before an admission decision reads it, when it changed since the last save). */
  persistNow?(): void;
}

export * from "./budgetMessages.js";

/** The caps in millicents; absent ⇒ no such cap. */
export interface SpendCaps {
  dayMc: number | undefined;
  monthMc: number | undefined;
}

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);
const monthOf = (at: number) => dayOf(at).slice(0, 7);

/**
 * The size a turn is EXPECTED to be when no size is given (an admission check, or a surface that cannot say): its input (the
 * transcript so far) and its output. A reservation is an estimate; the settlement corrects it to the real cost.
 */
export const EXPECTED_TURN_INPUT_TOKENS = 4_000;
export const EXPECTED_TURN_OUTPUT_TOKENS = 1_000;

/** How many settled turns the per-turn average is taken over (a model-less agent reserves what recent turns really cost). */
export const RECENT_TURNS = 8;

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
  /** What each live meter has reserved for its next turn, by meter key (a run id once the host names it). */
  const holds = new Map<string, number>();
  /** The meters whose last reservation was refused: their run was contained by the ledger, not by its own cap. */
  const refused = new Set<string>();
  let anonymous = 0;
  /** What the last settled turns cost, newest last: the per-turn average a rate-less agent reserves. */
  const recent: number[] = [];
  /** The ledger changed since it was last handed to `persistNow`. */
  let dirty = false;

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

  /** The ledger changed: save it soon. */
  const markDirty = () => {
    dirty = true;
    deps.persistSoon?.();
  };

  /** Before a decision that reads the ledger: save what changed since the last save, now (a reload cannot lose a charge). */
  const flush = () => {
    if (!dirty) return;
    dirty = false;
    deps.persistNow?.();
  };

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
    if (left === undefined) return undefined;
    let held = 0;
    for (const [key, mc] of holds) if (key !== except) held += mc;
    return Math.max(0, left - held);
  }

  /** What one turn of this agent counts for: the same answer for the ledger and for the run's meter. */
  const priceTurn = (agent: WorkforceAgent, usage: TurnUsage | undefined): TurnCharge => turnCharge(usage, ceilingRate(deps.allowedModels?.(agent), deps.priceBook));

  /**
   * What the agent's next turn is expected to cost. With a rate (the dearest priced model its role may use): the turn's input
   * tokens (its transcript) and its reply's most tokens at that rate, so a 120k-token transcript holds what it will cost, not
   * what a typical turn does. Without one: the average of the last {@link RECENT_TURNS} settled turns, else the declared
   * unknown-price rate over the turn's tokens. With no `size` the typical turn ({@link EXPECTED_TURN_INPUT_TOKENS}). Never
   * above the tighter cap (a fresh ledger must admit one turn), never below one millicent.
   */
  function expectedTurnMc(agent: WorkforceAgent, size?: TurnSize): number {
    const rate = ceilingRate(deps.allowedModels?.(agent), deps.priceBook);
    const inputTokens = size?.inputTokens ?? EXPECTED_TURN_INPUT_TOKENS;
    const outputTokens = size?.maxOutputTokens ?? EXPECTED_TURN_OUTPUT_TOKENS;
    const average = recent.length > 0 ? recent.reduce((sum, mc) => sum + mc, 0) / recent.length : undefined;
    const guess = rate ? (inputTokens * rate.input + outputTokens * rate.output) * MC_PER_USD : average ?? unknownTurnMc({ inputTokens, outputTokens });
    return holdFor(guess);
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
  }

  /** Put a turn on the ledger and drop the hold its meter placed. `average`: the turn counts toward the per-turn average a hold is sized by. */
  function book(turn: TurnCharge, runId: string | undefined, average: boolean): void {
    rollDay();
    if (runId !== undefined) holds.delete(runId);
    day.spentMc += turn.mc;
    month.spentMc += turn.mc;
    if (turn.estimated) {
      day.estimated = true;
      month.estimated = true;
    }
    if (average) {
      recent.push(turn.mc);
      if (recent.length > RECENT_TURNS) recent.shift();
    }
    markDirty();
    emitUpdated();
    const cap = reached();
    if (cap && !suspended) suspend(cap);
  }

  /**
   * Settle a turn: what it really cost goes on the ledger, and the hold its meter placed for it (`runId`) is dropped. A
   * charge is always recorded, even after a suspension: a call that was in flight when the cap was reached really spent it.
   */
  const charge = (turn: TurnCharge, runId?: string): void => book(turn, runId, true);

  /** The run is over: drop a hold no charge settled (it ended or errored before it asked its model, so nothing was spent) and forget its refusal. */
  const release = (key: string) => {
    holds.delete(key);
    refused.delete(key);
  };

  /**
   * The request a hold was placed for was sent and then abandoned (a cancel aborted it), so the provider may still bill it and no
   * usage will ever settle it: the hold is charged as an ESTIMATE (the ledger never undercounts what may have been spent). A
   * meter with no hold (the turn settled, or none was placed) forfeits nothing.
   */
  function forfeit(key: string): void {
    const hold = holds.get(key);
    if (hold === undefined) return;
    book({ mc: hold, estimated: true }, key, false);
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
        flush();
        const left = remainingMc(key);
        if (left === undefined) return { ok: true };
        const needed = holdFor(Math.max(expectedTurnMc(agent, size), lastOwnMc));
        // What is left of SETTLED spend cannot pay one more turn: that is the stop, surfaced as one (not just this run contained).
        const settled = settledLeftMc()!;
        if (!suspended && settled < needed) suspend(leastLeftCap());
        if (suspended || left < needed) {
          holds.delete(key);
          refused.add(key);
          return { ok: false, remainingMc: left, neededMc: needed };
        }
        refused.delete(key);
        holds.set(key, needed);
        return { ok: true };
      },
      // The kernel returns an unsettled hold when its loop ends, BEFORE the workforce reads how the run ended: the refusal is kept
      // (`wasRefused`) until the run itself is released (`releaseRun`), so a run the ledger contained is never reported as finished.
      release: () => void holds.delete(key),
      forfeit: () => forfeit(key),
    };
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
    /** Charge a run's unsettled hold as an estimate (its request was aborted in flight). */
    forfeitRun: forfeit,
    /** Was this run's last reservation refused by the ledger (it was contained for the shared budget, not for its own cap)? */
    wasRefused: (runId: string): boolean => refused.has(runId),
    /** The cap that is reached now, if any (the month's before the day's). */
    reached: (): BudgetCap | undefined => (rollDay(), reached()),
    /** The cap the workforce is stopped on (what stopped it, even before its bucket reads as full), else the one reached. */
    stoppedBy: (): BudgetCap | undefined => (rollDay(), suspended ? stopCap ?? reached() : reached()),
    /**
     * May a new run start for this agent? No when suspended, and no when what is left cannot pay one turn's hold. By default
     * what is left is NET of the holds other runs have placed (`netOfHolds: false` judges settled spend only, for a decision to
     * QUEUE work). When SETTLED spend cannot pay one turn the ledger is stopped on the cap with the least left (a threshold
     * event, a suspension); when only other runs' holds are in the way nothing stops, and the work is simply refused for now.
     */
    admit(agent: WorkforceAgent, options: { netOfHolds?: boolean } = {}): boolean {
      flush();
      rollDay();
      if (suspended || reached() !== undefined) return false;
      const left = options.netOfHolds === false ? settledLeftMc() : remainingMc();
      if (left === undefined) return true;
      const needed = expectedTurnMc(agent);
      if (left >= needed) return true;
      if (settledLeftMc()! < needed) suspend(leastLeftCap());
      return false;
    },
    /**
     * The caps changed (the manifest or the budget was edited while running). A raised cap lifts a stop it caused (the header
     * stops claiming the budget is spent, and `onResume` lets queued work start); a cap lowered under what is already spent
     * stops the workforce at once. `budget.updated` carries the new caps either way.
     */
    setCaps(caps: SpendCaps): void {
      if (caps.dayMc === capMc && caps.monthMc === monthCapMc) return;
      capMc = caps.dayMc;
      monthCapMc = caps.monthMc;
      rollDay();
      const hit = reached();
      let lifted = false;
      if (suspended && hit === undefined) {
        suspended = false;
        stopCap = undefined;
        lifted = true;
      }
      markDirty();
      emitUpdated();
      if (hit !== undefined && !suspended) suspend(hit);
      else if (hit !== undefined && hit !== stopCap) {
        stopCap = hit;
        announce(hit);
      }
      if (lifted) deps.onResume?.();
    },
    overBudget: () => (rollDay(), reached() !== undefined),
    suspended: () => (rollDay(), suspended),
    ledger: (): SpendLedger => ({
      day: day.key,
      spentMc: day.spentMc,
      ...(day.estimated ? { estimated: true as const } : {}),
      month: month.key,
      monthSpentMc: month.spentMc,
      ...(month.estimated ? { monthEstimated: true as const } : {}),
    }),
    restore(saved: SpendLedger): void {
      day = { key: saved.day, spentMc: saved.spentMc, estimated: saved.estimated === true };
      // A checkpoint from before the monthly cap knows only the day: that day's spend is the month's floor.
      month = saved.month !== undefined
        ? { key: saved.month, spentMc: saved.monthSpentMc ?? 0, estimated: saved.monthEstimated === true }
        : { key: saved.day.slice(0, 7), spentMc: saved.spentMc, estimated: saved.estimated === true };
      dirty = false;
    },
  };
}

export type Spend = ReturnType<typeof createSpend>;
