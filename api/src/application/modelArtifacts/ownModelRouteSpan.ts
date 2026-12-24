/**
 * The `own_model.route` span (docs/specs/own-model.md §4a): where a run's model decision had a
 * tenant model among its candidates, record the role, the ranked candidates, the choice, why,
 * and how long the decision took — on the tenant model's artifact trace, so the route joins
 * that model's dataset, train, eval, register and serve spans.
 *
 * `beginOwnModelRoute` starts the timer before the decision; its finisher builds the span from
 * the decision (`PickCloudModelResult.tenantRoute`) and writes it in the background through the
 * span sink (`deferPastResponse` keeps it alive past the response; it never blocks the run).
 */
import { startStage, type OwnModelSpan } from '@builderforce/model-artifact';
import type { TenantRouteDecision } from './tenantRouteDecision';
import { emitOwnModelSpan, newOwnModelTraceId, wallClock, type OwnModelSpanSink } from './ownModelSpanSink';

/** The candidate list attribute, capped so a long pool never bloats a span row. */
const MAX_CANDIDATES_ATTRIBUTE = 12;

export interface OwnModelRouteDeps {
  sink: OwnModelSpanSink;
  tenantId: number;
  defer?: (task: Promise<unknown>) => boolean;
  clock?: () => number;
}

/** The span for one decision. Pure over the timer. */
export function ownModelRouteSpan(timer: ReturnType<typeof startStage>, decision: TenantRouteDecision): OwnModelSpan {
  const metrics = {
    role: decision.role,
    candidates: decision.candidates.slice(0, MAX_CANDIDATES_ATTRIBUTE).join(','),
    chosen: decision.chosen,
    reason: decision.reason,
    decisionMs: 0,
  };
  const span = timer.finish(metrics, undefined, { model: decision.row.model });
  return {
    ...span,
    traceId: decision.row.traceId || newOwnModelTraceId(),
    attributes: { ...span.attributes, decisionMs: span.durationMs },
  };
}

/** Start timing a decision; call the result with its `tenantRoute` (undefined ⇒ no tenant candidate, no span). */
export function beginOwnModelRoute(deps: OwnModelRouteDeps): (decision: TenantRouteDecision | undefined) => void {
  const timer = startStage('route', '', deps.clock ?? wallClock);
  return (decision) => {
    if (!decision) return;
    const write = emitOwnModelSpan(deps.sink, deps.tenantId, ownModelRouteSpan(timer, decision));
    deps.defer?.(write);
  };
}
