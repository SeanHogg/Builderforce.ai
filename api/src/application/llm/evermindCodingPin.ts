/**
 * evermindCodingPin — THE decision whether a run's `evermind/<ref>` model hard-pins a coding run (pipeline-bench D4). One
 * function, read by the cloud run (`cloudRunHost`) and by the on-prem dispatch's strict-pin decision (`dispatchStrictPin`), so
 * a project Evermind head is strict on both surfaces or soft on both.
 *
 * A concrete `evermind/<ref>` run model is a direct vendor route that must clear the coding-quality gate
 * (`resolveEvermindCodingRoute`) and tool-calling before it may hard-pin; otherwise the normal coding selection runs. The gate's
 * answer (`evermindCoding`) is also what `decideStrictPin` reads for an Evermind pick.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { isEvermindModelId } from './evermindCodingGate';
import { resolveEvermindCodingRoute } from './evermindCodingEvalStore';
import { modelSupportsTools } from './vendors';

/** The coding gate's answer for one Evermind model. */
export type EvermindCodingAnswer = NonNullable<Awaited<ReturnType<typeof resolveEvermindCodingRoute>>>;

export interface EvermindCodingPin {
  /** The coding gate's answer for the run's Evermind model; absent when the model is not an Evermind route. */
  evermindCoding?: EvermindCodingAnswer;
  /** The Evermind model the run hard-pins: it cleared the coding gate and can call tools. */
  pinned?: string;
}

/**
 * The pin for `model` given the coding gate's answer, already in hand: pinned when the gate qualified it AND it can call tools.
 * The caller that already holds the gate's answer (`startDispatchedExecution`, which resolved the project head through the same
 * gate) reads this rather than asking the gate again.
 */
export function evermindCodingPinOf(model: string, evermindCoding: EvermindCodingAnswer | undefined): EvermindCodingPin {
  const pinned = evermindCoding?.qualified && modelSupportsTools(model) ? model : undefined;
  if (!pinned) {
    console.warn(
      evermindCoding?.qualified
        ? `[evermind] refusing to pin ${model} for a tool-driven agent run (no tool-calling); selecting from the coding pool instead`
        : `[evermind] not pinning ${model} for a coding run — coding-eval gate closed `
          + `(${evermindCoding?.gate?.reason ?? 'not a project head'}); selecting from the coding pool instead`,
    );
  }
  return { ...(evermindCoding ? { evermindCoding } : {}), ...(pinned ? { pinned } : {}) };
}

/** The Evermind coding pin for `model` (a no-op, with no lookup, for a model that is not an `evermind/` route). */
export async function resolveEvermindCodingPin(env: Env, db: Db, tenantId: number, model: string | null | undefined): Promise<EvermindCodingPin> {
  if (!isEvermindModelId(model)) return {};
  return evermindCodingPinOf(model, await resolveEvermindCodingRoute(env, db, tenantId, model));
}
