/**
 * The `spawn_agent` writer-claim wiring BOTH hosts bind (the web's `webSpawnAction`, the editor's `subagentTool`), so neither carries
 * its own copy: the four request hooks a tool declares (`ToolRequestHooks`) and the `take` its own run calls.
 *
 *  - `onRequested(args, id)` claims a writer for a clone-writer request (`claimsEarlyWriter`) and records the call's place among its
 *    batch's spawns (a reviewer's wait counts only the writers ordered before it);
 *  - `onDispatching(id)` names the call that runs next, so `take` finds ITS claim even when a gate rewrote its arguments;
 *  - `onAbandoned(args, id)` settles the claim of a declined call; `onSettled(ids)` settles every claim of a step's calls that no
 *    running call took (a refusal, a Stop, a terminal turn, a parked approval).
 */
import { claimsEarlyWriter, createWriterClaims, type ClaimKeyReport } from './writerClaims';
import type { ToolRequestHooks } from './toolRequestPorts';

export interface SpawnWriterClaims<H extends { done(): void }> extends Required<Pick<ToolRequestHooks, 'onRequested' | 'onAbandoned' | 'onDispatching' | 'onSettled'>> {
  /**
   * The running call takes its claim (`handle`, when it was requested ahead) and learns its place among the batch's spawns (`order`,
   * to hand to the flow state's `pickFor`). Consumes the dispatching call: take once per run.
   */
  take(args: unknown): { handle: H | undefined; order: number | undefined };
}

/**
 * @param begin starts a writer on the owner's flow state for a spawn requested at `order` (a keyless claim); undefined when this owner
 *   has no flow state to keep (a run that cannot spawn).
 * @param report where a call whose arguments cannot be keyed is reported (the host's report port).
 */
export function spawnWriterClaims<H extends { done(): void }>(begin: (order: number) => H | undefined, report?: ClaimKeyReport): SpawnWriterClaims<H> {
  const claims = createWriterClaims<H>(report);
  const orders = new Map<string, number>();
  let next = 0;
  let dispatching: string | undefined;
  return {
    onRequested(args, id) {
      const order = next++;
      if (id !== undefined) orders.set(id, order);
      if (!claimsEarlyWriter(args)) return;
      const handle = begin(order);
      if (handle) claims.request(args, handle, id);
    },
    onAbandoned(args, id) {
      claims.abandon(args, id);
      if (id !== undefined && dispatching === id) dispatching = undefined;
    },
    onDispatching(id) {
      dispatching = id;
    },
    onSettled(ids) {
      claims.settle(ids);
      // A call named as dispatching whose execute never ran (a Stop in between) must not leave its id for the NEXT run's take.
      if (dispatching !== undefined && ids.includes(dispatching)) dispatching = undefined;
      for (const id of ids) orders.delete(id);
    },
    take(args) {
      const id = dispatching;
      dispatching = undefined;
      return { handle: claims.take(args, id), order: id === undefined ? undefined : orders.get(id) };
    },
  };
}
