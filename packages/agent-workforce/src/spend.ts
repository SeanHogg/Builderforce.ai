/**
 * The workforce's spend: ONE ledger for every run, reset each UTC day, and the per-run meters the kernel holds each run to.
 *
 * The ledger is charged from each turn's usage (`model.completed`), the one record of what was spent. The kernel holds each
 * run to its own meter, capped at what is left of the day's budget when it starts; a run that overshoots while others spend
 * too is cancelled when the ledger reaches the cap (`suspend`). A turn is priced ONCE (`priceTurn`, `pricing.ts`): the
 * ledger and the run's meter read the same arithmetic, so they can never disagree about an unpriced turn.
 */
import type { SpendMeter } from "@builderforce/agent-run";
import type { EventLog } from "./events.js";
import type { WorkforceAgent } from "./org.js";
import { ceilingRate, MC_PER_USD, turnCharge, type PriceLookup, type TurnCharge, type TurnUsage } from "./pricing.js";

/** The day's spend. `estimated`: some charged turn had no known price. */
export interface SpendLedger {
  day: string;
  spentMc: number;
  estimated?: true;
}

export interface SpendDeps {
  log: EventLog;
  now(): number;
  /** The daily budget in USD; absent ⇒ no cap. */
  usdPerDay?: number | undefined;
  /** Prices for an unpriced turn's ceiling. Absent ⇒ the declared fallback rate. */
  priceBook?: PriceLookup | undefined;
  /** The models an agent's role or route may use (the manifest's `ai` allowlist); absent ⇒ no ceiling. */
  allowedModels?(agent: WorkforceAgent): readonly string[] | undefined;
  /** The cap was reached: cancel what is queued and running, saying why. */
  onSuspend(reason: string): void;
}

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

export const DAILY_BUDGET_REACHED = "The daily budget was reached.";
export const DAILY_BUDGET_REACHED_ESTIMATED = "The daily budget was reached (counted from an estimate: a model had no known price).";

export function createSpend(deps: SpendDeps) {
  const { log, now } = deps;
  const capMc = deps.usdPerDay !== undefined ? Math.round(deps.usdPerDay * MC_PER_USD) : undefined;
  let ledger: SpendLedger = { day: dayOf(now()), spentMc: 0 };
  let suspended = false;

  const rollDay = () => {
    const today = dayOf(now());
    if (ledger.day !== today) {
      ledger = { day: today, spentMc: 0 };
      suspended = false;
    }
  };
  const spentMc = () => (rollDay(), ledger.spentMc);

  /** What one turn of this agent counts for: the same answer for the ledger and for the run's meter. */
  const priceTurn = (agent: WorkforceAgent, usage: TurnUsage | undefined): TurnCharge => turnCharge(usage, ceilingRate(deps.allowedModels?.(agent), deps.priceBook));

  function suspend(): void {
    suspended = true;
    log.emit({ type: "budget.threshold.reached", spentMc: ledger.spentMc, capMc: capMc!, ...(ledger.estimated ? { estimated: true as const } : {}) });
    deps.onSuspend(ledger.estimated ? DAILY_BUDGET_REACHED_ESTIMATED : DAILY_BUDGET_REACHED);
  }

  function charge(turn: TurnCharge): void {
    rollDay();
    ledger.spentMc += turn.mc;
    if (turn.estimated) ledger.estimated = true;
    log.emit({ type: "budget.updated", spentMc: ledger.spentMc, ...(capMc !== undefined ? { capMc } : {}) });
    if (capMc !== undefined && ledger.spentMc >= capMc && !suspended) suspend();
  }

  /** One run's meter, capped at what is left of the day's budget now. An unpriced turn counts as `priceTurn` says, never as free. */
  function runMeter(agent: WorkforceAgent): SpendMeter {
    let own = 0;
    let unpriced = 0;
    const left = capMc !== undefined ? Math.max(0, capMc - spentMc()) : undefined;
    return {
      spentMc: () => own,
      unpricedCalls: () => unpriced,
      ...(left !== undefined ? { capMc: () => left } : {}),
      add: (pricedMc, usage) => {
        const turn = priceTurn(agent, { ...usage, ...(pricedMc !== undefined ? { pricedMc } : {}) });
        if (turn.estimated) unpriced += 1;
        own += turn.mc;
      },
    };
  }

  return {
    capMc,
    spentMc,
    priceTurn,
    charge,
    runMeter,
    overBudget: () => capMc !== undefined && spentMc() >= capMc,
    suspended: () => suspended,
    ledger: (): SpendLedger => ({ ...ledger }),
    restore(saved: SpendLedger): void {
      ledger = { ...saved };
    },
  };
}

export type Spend = ReturnType<typeof createSpend>;
