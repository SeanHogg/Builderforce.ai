/**
 * The usage-ledger meter of a tenant chat that answers OUTSIDE the gateway's own routes — the
 * workforce-agent chat (`/api/ide/agents/:id/chat`) and the in-IDE assistant (`/api/ai/chat`).
 *
 * It writes the SAME row through the SAME writer as an unpinned `/v1/chat/completions` turn
 * (`logUsage`), with the same credit route, so the caller's workspace is counted and charged
 * exactly as that door would: Auto (the free tiers) costs nothing, a paid model debits credits,
 * a connected account is `byo`. No new price, no new gate.
 *
 * A row is written only for a call that spent something: a failed answer, an undispatched one
 * and one that reported no usage write none. The write runs off the response path
 * (`waitUntil`) and a failed one is reported by `recordUsageRow`, never thrown.
 */
import type { Env } from '../../env';
import type { LlmUsage, ProxyResult } from './proxyTypes';
import { isUndispatchedOutcome } from './deterministic/deterministicCompletion';
import { logUsage } from './gatewayUsageLog';
import { byoProviderStamp } from './usageLedger';

export interface TenantChatCall {
  tenantId: number;
  /** The person the call acts for; null for a machine caller, as on a gateway row. */
  userId: string | null;
  /** The ledger's `use_case`, e.g. `workforce_agent_chat`. */
  useCase: string;
  traceId: string;
  streamed: boolean;
  result: Pick<ProxyResult, 'response' | 'resolvedModel' | 'resolvedVendor' | 'retries' | 'paidOverflow' | 'byoFunded' | 'outcome'>;
  /** The route the proxy was built with (`tenantProxyForPlan` `plan.autoOnly`): Auto is never charged. */
  autoOnly: boolean;
  /** The workforce agent that answered, when one did. */
  agentRef?: string | null;
  projectId?: number | null;
}

/** The meter for one answered call: hand it the call's usage once, when it is known. */
export function tenantChatMeter(env: Env, ctx: ExecutionContext, call: TenantChatCall): (usage: LlmUsage | undefined) => void {
  const { result } = call;
  const spent = result.response.ok && !isUndispatchedOutcome(result.outcome);
  return (usage) => {
    if (!spent || !usage) return;
    logUsage(env, ctx, {
      tenantId: call.tenantId,
      userId: call.userId,
      llmProduct: 'builderforceLLM',
      model: result.resolvedModel,
      retries: result.retries,
      streamed: call.streamed,
      usage,
      useCase: call.useCase,
      attribution: { cloudAgentRef: call.agentRef ?? null, projectId: call.projectId ?? null },
      traceId: call.traceId,
      paidOverflow: result.paidOverflow,
      byo: result.byoFunded ?? false,
      byoProvider: byoProviderStamp(result),
      // `unmetered: false` = nothing is claimed for this caller; the debit itself exempts an unmetered workspace.
      creditRoute: { freeRoute: call.autoOnly, unmetered: false },
    });
  };
}
