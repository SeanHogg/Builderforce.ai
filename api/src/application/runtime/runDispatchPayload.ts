/**
 * runDispatchPayload — the launch-time choices a run's payload carries: which agent, chat, repo,
 * model, routing nudge, arc stage and governance gates it was dispatched with.
 */
import { coercePolicyGates, type PolicyGate } from '@builderforce/agent-tools';
import { isArcStage, type ArcStage } from '@builderforce/workload';
import { canonicalModelId } from '../llm/modelPool';
import { readPayload, trimmedString } from './runPayloadReaders';

/** The cloud agent that ran a run, parsed off its execution payload. */
export function parseCloudAgentRef(payload: string | undefined): string | undefined {
  return readPayload(payload, (p) => trimmedString(p.cloudAgentRef), undefined);
}

/** Brain chat that originated a dispatched run. Absent for headless/board runs. */
export function parseOriginatingChatId(payload: string | null | undefined): number | undefined {
  return readPayload(payload, (p) => (typeof p.chatId === 'number' && Number.isSafeInteger(p.chatId) && p.chatId > 0 ? p.chatId : undefined), undefined);
}

/**
 * Run-time repo selection off the payload. Returns:
 *   • a trimmed repo id  — pin this run to that repo,
 *   • ''                 — explicitly clear the pin (Auto-resolve),
 *   • undefined          — key absent, leave the existing pin untouched.
 * The tri-state lets "Auto" un-pin without clobbering a pin set by a prior run.
 */
export function parseRepoId(payload: string | undefined): string | undefined {
  return readPayload(payload, (p) => (!('repoId' in p) ? undefined : typeof p.repoId === 'string' ? p.repoId.trim() : ''), undefined);
}

/**
 * The pinned model off an execution payload (trimmed and REWRITTEN through the
 * supersession map), or undefined when absent / blank / the payload is not JSON. The
 * single reader of `payload.model` — the dispatch loop, the durable runner, and
 * `withDefaultModel` all go through this.
 *
 * An execution payload is DURABLE STATE, and long-lived state is exactly what
 * `canonicalModelId` exists for: the payload is written once at dispatch (from a lane
 * agent's `model` column, a manifest role approver, a re-dispatch copying the prior
 * run's pin) and can be read back weeks later, after the vendor has retired that id.
 * The gateway seam (`LlmProxyService.complete`) rewrites `body.model`, but a stale id
 * read HERE still leads the BYO chain and still names the failing model in every
 * diagnostic — measured as **555 reviewer-run failures on `claude-opus-4-8`**, a
 * superseded id no agent row pins, reported as `byo_unavailable` with four providers
 * connected. Rewriting at the reader means no caller can reintroduce it.
 */
export function parseModel(payload: string | undefined): string | undefined {
  return readPayload(payload, (p) => {
    if (typeof p.model !== 'string' || !p.model.trim()) return undefined;
    return canonicalModelId(p.model) || undefined;
  }, undefined);
}

/**
 * Ensure the execution payload carries a model: an explicitly-pinned model wins,
 * otherwise fall back to the agent's own `base_model` so a V2 cloud run executes
 * AS the agent's model rather than the v1 gateway default. Returns the payload
 * unchanged when there is nothing to add (no fallback, or it can't be parsed).
 */
export function withDefaultModel(payload: string | undefined, baseModel: string | undefined): string | undefined {
  if (!baseModel) return payload;
  if (parseModel(payload)) return payload; // already pinned — leave as-is
  let obj: Record<string, unknown> = {};
  if (payload) {
    try { obj = JSON.parse(payload) as Record<string, unknown>; } catch { return payload; }
  }
  obj.model = baseModel;
  return JSON.stringify(obj);
}

/**
 * Parse a client-computed SSM recall bias off a run payload (Learned Model Routing,
 * PRD 13 §6.6). An INTERACTIVE launch may attach `{ routingBias: { <model>: weight } }`
 * — a small nudge map the browser computed on its GPU (embed the task → kNN over this
 * repo's prior winning models). Headless runs omit it. Coerced defensively: only
 * string→finite-number entries survive, capped to a sane magnitude so a malformed
 * client can't dominate the learned score. Returns undefined when absent/empty.
 */
export function parseRoutingBias(payload: string | undefined): Record<string, number> | undefined {
  return readPayload(payload, (p) => {
    const raw = p.routingBias;
    if (!raw || typeof raw !== 'object') return undefined;
    const out: Record<string, number> = {};
    for (const [model, w] of Object.entries(raw as Record<string, unknown>)) {
      const n = typeof w === 'number' ? w : Number(w);
      if (model && Number.isFinite(n) && n !== 0) out[model] = Math.max(-1, Math.min(1, n));
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }, undefined);
}

/**
 * Parse the launching canvas session's ARC STAGE off a run payload — same shape
 * and same reason as {@link parseRoutingBias}: a per-session client fact
 * (`frontend/src/lib/canvasPhases.ts` — "no field anywhere stores it") riding the
 * dispatch payload as an ephemeral nudge rather than becoming a durable column. A
 * task-runner launch outside any canvas simply omits it. Returns undefined on
 * anything but one of the five known stages.
 */
export function parseArcStage(payload: string | undefined): ArcStage | undefined {
  return readPayload(payload, (p) => (isArcStage(p.arcStage) ? p.arcStage : undefined), undefined);
}

/**
 * Parse the compiled governance gates off a run's payload (compile-primitive policy
 * modality). A run started by `deploy()`-and-dispatch carries `{ policyGates: [...] }`;
 * the cloud loop enforces them at its tool seam via `evaluatePolicyGate`. Coerced
 * defensively (only well-formed `{id, effect}` gates survive) so a malformed payload
 * can't crash the loop. Returns `[]` when absent — the loop then gates nothing.
 */
export function parsePolicyGates(payload: string | undefined): PolicyGate[] {
  return readPayload(payload, (p) => coercePolicyGates(p.policyGates), []);
}

/**
 * THE gate merge: the tenant's resolved gates first, then any gates the payload already carried that the tenant does not hold
 * (a sub-agent child inheriting its parent's, a `deploy()` run's own). Supplied gates can only ADD a restriction: they never
 * replace or drop a tenant gate (an id the tenant holds keeps the tenant's gate). Used at `submit` and on a host-forwarded frame.
 */
export function mergeTenantPolicyGates(tenantGates: readonly PolicyGate[], suppliedRaw: unknown): PolicyGate[] {
  const supplied = Array.isArray(suppliedRaw) ? coercePolicyGates(suppliedRaw) : [];
  const tenantIds = new Set(tenantGates.map((g) => g.id));
  return [...tenantGates, ...supplied.filter((g) => !tenantIds.has(g.id))];
}

/** The payload key of a run's write-path allowlist (`cloudAgent/runWritePaths`). Only the server stamps it. */
export const RUN_WRITE_PATHS_KEY = 'writePaths';

/**
 * A client-supplied run payload without `policyGates` or `writePaths`. Governance gates are resolved server-side at `submit`; a
 * gate a client writes into the body would otherwise ride under tenant ids, so the routes drop it here (internal callers, such as
 * a sub-agent child inheriting its parent's gates, do not pass through this and are merged by `RuntimeService.withPolicyGates`).
 * A write-path allowlist is the server's too (HOST-G015): it is stamped by the dispatcher or stored on the ticket, never sent.
 */
export function stripClientPolicyGates(payload: string | undefined): string | undefined {
  if (!payload) return payload;
  let obj: unknown;
  try { obj = JSON.parse(payload); } catch { return payload; }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !('policyGates' in obj || RUN_WRITE_PATHS_KEY in obj)) return payload;
  const { policyGates: _dropped, [RUN_WRITE_PATHS_KEY]: _scope, ...rest } = obj as Record<string, unknown>;
  return JSON.stringify(rest);
}
