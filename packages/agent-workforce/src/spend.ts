/**
 * The workforce's spend: ONE ledger for every run (a day bucket and a month bucket, each reset at its UTC boundary), and the
 * per-run meters the kernel holds each run to.
 *
 * The ledger is the single authority. A turn is held against it BEFORE it is asked (`reserve`: what the turn is expected to
 * cost, checked and held in one synchronous step so two concurrent turns cannot both pass on the same remainder), then
 * settled to what it really cost when its usage arrives (`charge`, from `model.completed`), or released if it never does.
 * Every run's meter reads the ledger LIVE (`remainingMc`), never a snapshot taken when the run started. When a charge
 * reaches a cap (the day's or the month's, whichever first) the ledger suspends: nothing new starts, and what is running is
 * cancelled; a call already in flight still completes and is still charged, because that money was really spent.
 * A turn is priced ONCE (`priceTurn`, `pricing.ts`): the ledger and the run's meter read the same arithmetic.
 */
import type { SpendMeter, SpendReservation } from "@builderforce/agent-run";
import type { EventLog } from "./events.js";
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
  /** A cap was reached: cancel what is queued and running, saying why. */
  onSuspend(reason: string): void;
}

/** Which cap stopped the workforce. */
export type BudgetCap = "day" | "month";

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);
const monthOf = (at: number) => dayOf(at).slice(0, 7);

export const DAILY_BUDGET_REACHED = "The daily budget was reached.";
export const DAILY_BUDGET_REACHED_ESTIMATED = "The daily budget was reached (counted from an estimate: a model had no known price).";
export const MONTHLY_BUDGET_REACHED = "The monthly budget was reached.";
export const MONTHLY_BUDGET_REACHED_ESTIMATED = "The monthly budget was reached (counted from an estimate: a model had no known price).";

/** What `assign` says when work is refused because the named cap is spent. */
export function budgetSpentMessage(cap: BudgetCap): string {
  return cap === "month"
    ? "The monthly budget is spent; work resumes next month (UTC) or when the budget is raised."
    : "The daily budget is spent; work resumes tomorrow (UTC) or when the budget is raised.";
}

/**
 * The size a turn is EXPECTED to be when a turn is reserved: its input (the transcript so far) and its output. A reservation
 * is an estimate, deliberately a typical agent turn rather than the worst case; the settlement corrects it to the real cost.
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
  const capMc = mcOf(deps.usdPerDay);
  const monthCapMc = mcOf(deps.usdPerMonth);
  let day: Bucket = { key: dayOf(now()), spentMc: 0, estimated: false };
  let month: Bucket = { key: monthOf(now()), spentMc: 0, estimated: false };
  let suspended = false;
  /** What each live meter has reserved for its next turn, by meter key (a run id once the host names it). */
  const holds = new Map<string, number>();
  let anonymous = 0;
  /** What the last settled turns cost, newest last: the per-turn average a rate-less agent reserves. */
  const recent: number[] = [];

  /** The cap the buckets say is reached, the day's before the month's. */
  const reached = (): BudgetCap | undefined => {
    if (capMc !== undefined && day.spentMc >= capMc) return "day";
    if (monthCapMc !== undefined && month.spentMc >= monthCapMc) return "month";
    return undefined;
  };

  const rollDay = () => {
    const at = now();
    if (day.key !== dayOf(at)) day = { key: dayOf(at), spentMc: 0, estimated: false };
    if (month.key !== monthOf(at)) month = { key: monthOf(at), spentMc: 0, estimated: false };
    // A new day lifts a daily stop, but a month still at its cap keeps the workforce stopped.
    if (suspended && reached() === undefined) suspended = false;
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
   * What the agent's next turn is expected to cost. With a rate (the dearest priced model its role may use): the expected
   * input and output tokens at that rate. Without one: the average of the last {@link RECENT_TURNS} settled turns, else the
   * declared unknown-price rate over the same expected tokens. Never above the tighter cap (a fresh ledger must admit
   * one turn), never below one millicent.
   */
  function expectedTurnMc(agent: WorkforceAgent): number {
    const rate = ceilingRate(deps.allowedModels?.(agent), deps.priceBook);
    const average = recent.length > 0 ? recent.reduce((sum, mc) => sum + mc, 0) / recent.length : undefined;
    const guess = rate
      ? (EXPECTED_TURN_INPUT_TOKENS * rate.input + EXPECTED_TURN_OUTPUT_TOKENS * rate.output) * MC_PER_USD
      : average ?? unknownTurnMc({ inputTokens: EXPECTED_TURN_INPUT_TOKENS, outputTokens: EXPECTED_TURN_OUTPUT_TOKENS });
    const ceiling = Math.min(...[capMc, monthCapMc].filter((value): value is number => value !== undefined));
    return Math.max(1, Math.min(Math.ceil(guess), Number.isFinite(ceiling) ? ceiling : Number.POSITIVE_INFINITY));
  }

  function suspend(cap: BudgetCap): void {
    suspended = true;
    const bucket = cap === "month" ? month : day;
    log.emit({ type: "budget.threshold.reached", spentMc: bucket.spentMc, capMc: (cap === "month" ? monthCapMc : capMc)!, ...(cap === "month" ? { cap } : {}), ...(bucket.estimated ? { estimated: true as const } : {}) });
    const monthly = cap === "month";
    deps.onSuspend(bucket.estimated ? (monthly ? MONTHLY_BUDGET_REACHED_ESTIMATED : DAILY_BUDGET_REACHED_ESTIMATED) : (monthly ? MONTHLY_BUDGET_REACHED : DAILY_BUDGET_REACHED));
  }

  /**
   * Settle a turn: what it really cost goes on the ledger, and the hold its meter placed for it (`runId`) is dropped. A
   * charge is always recorded, even after a suspension: a call that was in flight when the cap was reached really spent it.
   */
  function charge(turn: TurnCharge, runId?: string): void {
    rollDay();
    if (runId !== undefined) holds.delete(runId);
    day.spentMc += turn.mc;
    month.spentMc += turn.mc;
    if (turn.estimated) {
      day.estimated = true;
      month.estimated = true;
    }
    recent.push(turn.mc);
    if (recent.length > RECENT_TURNS) recent.shift();
    log.emit({
      type: "budget.updated",
      spentMc: day.spentMc,
      ...(capMc !== undefined ? { capMc } : {}),
      ...(day.estimated ? { estimated: true as const } : {}),
      ...(monthCapMc !== undefined ? { monthSpentMc: month.spentMc, monthCapMc } : {}),
    });
    const cap = reached();
    if (cap && !suspended) suspend(cap);
  }

  /** Drop a hold no charge settled: the run ended, errored or was cancelled before its turn was charged. */
  const release = (key: string) => void holds.delete(key);

  /**
   * One run's meter. Its cap is LIVE: what the run has spent plus what the shared ledger has left now, so a run never sees
   * a remainder another run has since spent. Its `reserve` is the ledger's single admission check for the run's next turn.
   * An unpriced turn counts as `priceTurn` says, never as free.
   */
  function runMeter(agent: WorkforceAgent, runId?: string): SpendMeter {
    const key = runId ?? `meter-${++anonymous}`;
    let own = 0;
    let unpriced = 0;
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
      },
      // No await between the check and the hold: JS runs this to the end before any other run's turn is checked.
      reserve: (): SpendReservation => {
        const left = remainingMc(key);
        if (left === undefined) return { ok: true };
        const needed = expectedTurnMc(agent);
        if (suspended || left < needed) {
          holds.delete(key);
          return { ok: false, remainingMc: left, neededMc: needed };
        }
        holds.set(key, needed);
        return { ok: true };
      },
      release: () => release(key),
    };
  }

  return {
    capMc,
    monthCapMc,
    spentMc,
    priceTurn,
    charge,
    runMeter,
    remainingMc: () => remainingMc(),
    /** Drop a run's unsettled hold (its run ended before its turn was charged). */
    releaseRun: release,
    /** The cap that is reached now, if any: the day's or the month's. */
    reached: (): BudgetCap | undefined => (rollDay(), reached()),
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
    },
  };
}

export type Spend = ReturnType<typeof createSpend>;
