/**
 * contractSpend - the spend contract a surface's ledger answers: the meter a run reads and feeds, the size a turn is held at, and the
 * reservation a hold gets. Split out of `contract.ts` (re-exported from it, so every consumer still imports `contract.js`).
 */
import type { ModelUsage } from "./contractModel.js";

/** The run's spend, as the USD cap reads and feeds it (`RunPolicy.budgets.usd`). */
export interface SpendMeter {
  /** Millicents spent so far, across every run that shares the meter. */
  spentMc(): number;
  /** Calls that had no known price, so the spend is a floor. */
  unpricedCalls(): number;
  /** The tightest cap this run may be held to right now, when one is tighter than its own. Read before EVERY turn: a live view of a shared ledger, never a snapshot taken when the run started. */
  capMc?(): number | undefined;
  /** One turn answered: its price, or undefined when it has none. */
  add(pricedMc: number | undefined, usage?: ModelUsage): void;
  /**
   * Hold what the NEXT turn is expected to cost against a ledger shared with other runs. Synchronous on purpose: the check
   * and the hold are one step, so two concurrent turns can never both pass on the same remainder. The hold is settled by
   * the ledger when the turn is charged, and dropped by `release`. Absent ⇒ no ledger is shared; only the run's own cap applies.
   */
  reserve?(turn?: TurnSize): SpendReservation;
  /** The shared ledger is stopped (a cap was reached): no turn will be held until it is lifted. Read before the run does any work for a turn. */
  halted?(): boolean;
  /**
   * Resolves when a refused (`waitable`) reservation may be worth asking again: another run's hold was released or settled, a cap
   * changed, or the ledger stopped (the next ask is then refused for good). Also resolves when `signal` aborts. The waiting run
   * holds nothing meanwhile.
   */
  waitForRoom?(signal?: AbortSignal): Promise<void>;
  /** Drop a hold that was never settled (the turn errored, or the run ended or was cancelled before it was charged). */
  release?(): void;
  /**
   * Charge a hold as spent, estimated: the request it was held for was sent and then abandoned (aborted, or its reply lost), so the
   * provider may still bill it and nothing settled it. Equivalent to charging the hold as an estimate; a hold nobody placed forfeits nothing.
   */
  forfeit?(): void;
}

/** How big the turn about to be asked is: what a reservation is sized to. */
export interface TurnSize {
  /** The estimated tokens of the request's input (the transcript), by the compaction's own estimate (a hold's is padded: `HOLD_INPUT_SAFETY`). */
  inputTokens: number;
  /** The most tokens the reply may run to; absent ⇒ the ledger's expected reply size. */
  maxOutputTokens?: number;
  /** The model the turn is asked of, when one is named: a ledger with no price of its own for the agent prices the hold at the model's catalog price. */
  model?: string;
}

/**
 * What a shared ledger answers a reservation with: held, or refused with what is left and what the turn was expected to need.
 * `ok` with `maxOutputTokens`: the turn's full reply did not fit what is left but a shorter one does, so the hold was placed for THAT
 * reply and the request must be sent with exactly that `max_tokens` (the hold is its worst case). Absent: the turn was held as sized.
 * `waitable`: what is SETTLED would pay the turn and only other runs' in-flight holds are in the way, so the refusal is not
 * final - the run may wait for room (`SpendMeter.waitForRoom`) and ask again. Absent: settled spend (or a stop) cannot pay it.
 */
export type SpendReservation = { ok: true; maxOutputTokens?: number } | { ok: false; remainingMc: number; neededMc: number; waitable?: true };
