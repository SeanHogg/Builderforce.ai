import { type CanvasTurnScope, newCanvasTurnScope } from '@/lib/canvasTurnScope';

/** The two per-turn refs a turn publishes (see `useCanvasTurnRefs`). */
export interface CanvasTurnLifecycleRefs {
  inFlightRequestRef: { current: string };
  turnScopeRef: { current: CanvasTurnScope | null };
}

/**
 * A turn starts: publish its request text and a FRESH tool scope. Returns the scope, which
 * is the turn's identity for {@link endCanvasTurn}.
 */
export function beginCanvasTurn(refs: CanvasTurnLifecycleRefs, requestText: string): CanvasTurnScope {
  const scope = newCanvasTurnScope();
  refs.turnScopeRef.current = scope;
  refs.inFlightRequestRef.current = requestText;
  return scope;
}

/**
 * A turn ends, however it ended (the caller's `finally`): clear the request and drop the scope.
 * A turn that is no longer the current one (a queued turn already began) changes nothing, so a
 * late `finally` can never erase the NEXT turn's text.
 */
export function endCanvasTurn(refs: CanvasTurnLifecycleRefs, scope: CanvasTurnScope): void {
  if (refs.turnScopeRef.current !== scope) return;
  refs.turnScopeRef.current = null;
  refs.inFlightRequestRef.current = '';
}
