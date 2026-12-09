/**
 * Whole-environment Start / Stop / Restart, planned from the view's dependency edges.
 *
 * The runtime stops one service together with everything that depends on it (`stopService`) and starts one after
 * what it depends on (`startService`). So the whole environment stops by stopping its roots (nothing they need),
 * and starts by starting its leaves (nothing needs them): each call takes its dependents or dependencies with it.
 */
import { isStoppedByUser } from '@seanhogg/builderforce-webcontainers/app';
import type { EnvironmentView } from '@seanhogg/builderforce-webcontainers-core/app/view';
import type { RunSession } from '@/lib/runTarget/runTarget';

/** Whole-environment commands, in addition to a service's own. */
export type EnvironmentCommand = 'startAll' | 'stopAll' | 'restartAll';

/** The busy key of a whole-environment command (a service's is its id). */
export const ENVIRONMENT_BUSY = '*';

/** Services that depend on nothing, in the view's order: stopping each stops the whole environment. */
export function stopRoots(view: Pick<EnvironmentView, 'services'>): string[] {
  return view.services.filter((service) => service.dependsOn.length === 0).map((service) => service.id);
}

/** Services nothing depends on, in the view's order: starting each starts the whole environment. */
export function startLeaves(view: Pick<EnvironmentView, 'services' | 'edges'>): string[] {
  const needed = new Set(view.edges.map((edge) => edge.from));
  return view.services.filter((service) => !needed.has(service.id)).map((service) => service.id);
}

/** The batch's failures, thrown as ONE `AggregateError` (nothing thrown when there are none). */
function settle(failures: readonly unknown[], message: string): void {
  if (failures.length === 0) return;
  throw new AggregateError(failures, message);
}

/** Stop every root even if one throws; the failures are collected and thrown once, at the end. */
async function stopAll(session: RunSession, view: EnvironmentView): Promise<void> {
  const failures: unknown[] = [];
  for (const id of stopRoots(view)) {
    try {
      await session.stopService?.(id);
    } catch (caught) {
      failures.push(caught);
    }
  }
  settle(failures, 'Some services could not be stopped');
}

/** Start every leaf together; a start the user's own Stop cut short is not a failure, any other is rethrown. */
async function startAll(session: RunSession, view: EnvironmentView): Promise<void> {
  const results = await Promise.allSettled(startLeaves(view).map((id) => session.startService?.(id)));
  const failures = results.flatMap((result) => (result.status === 'rejected' && !isStoppedByUser(result.reason) ? [result.reason] : []));
  settle(failures, 'Some services could not be started');
}

/** Run a whole-environment command over the session. Restart is stop then start; a failed stop does not start. */
export async function runEnvironmentCommand(session: RunSession, view: EnvironmentView, command: EnvironmentCommand): Promise<void> {
  if (command !== 'startAll') await stopAll(session, view);
  if (command !== 'stopAll') await startAll(session, view);
}

/** What to tell the person about a failure: an `AggregateError` is its members' messages, one after another. */
export function failureMessage(caught: unknown): string {
  if (caught instanceof AggregateError) return caught.errors.map(failureMessage).join('; ');
  return caught instanceof Error ? caught.message : String(caught);
}
