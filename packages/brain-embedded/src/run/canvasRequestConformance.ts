/**
 * PRD 51 "one Brain host": the invariants a CANVAS-shaped `BrainRunRequest` must hold, as ONE list.
 *
 * The brain-embedded cross-surface test (`crossSurfaceConformance.test.ts`, which mirrors the canvas request) and the frontend's
 * `canvasBrainRequest.conformance.test.ts` (which builds the REAL one) both assert this list, so the two halves of the claim can never
 * drift into two copies. Pure: it returns what is wrong, and an empty list means the request conforms.
 */
import { effortProfile, reasoningForRun, type Effort } from '../effort';
import { failoverPickFallback, type FailoverPolicy } from '../failoverPolicy';
import type { BrainRunRequest } from '../runStore/runTypes';

/** Fields a surface must NOT own: the model transport is the shared `stream`, the turn and spend ceilings are the shared run's. */
const SURFACE_OWNED_KEYS = ['modelPort', 'transport', 'maxTurns', 'maxIterations', 'turnBudget', 'budget', 'maxRunBudgetUsd'] as const;

/** The failover facts the request was built under: with them the selector's presence is checked against what the web chat produces; without, it is not asserted. */
export interface CanvasFailoverFacts {
  policy: FailoverPolicy;
  strict?: boolean;
}

export function canvasRequestViolations(
  request: BrainRunRequest,
  shaping?: { effort: Effort; thinking: boolean },
  failover?: CanvasFailoverFacts,
): string[] {
  const bad: string[] = [];
  if (request.entryPoint !== 'canvas') bad.push(`entryPoint is ${String(request.entryPoint)}, expected 'canvas'`);
  if (typeof request.resolvedSystemPrompt !== 'string' || request.resolvedSystemPrompt.trim() === '') bad.push('resolvedSystemPrompt is empty');
  if (typeof request.stream !== 'function') bad.push('stream (the shared model transport) is not set');
  if (!request.persistence || typeof request.persistence.sendMessages !== 'function') bad.push('persistence port is not set');
  if (typeof request.userTurn !== 'string') bad.push('userTurn is not set');
  if (!Array.isArray(request.tools)) bad.push('tools is not set');
  if (typeof request.runTool !== 'function') bad.push('runTool is not set');
  if (typeof request.reportRunRecord !== 'function') bad.push('reportRunRecord (the uniform outcome row) is not set');
  if (typeof request.afterSettle !== 'function') bad.push('afterSettle (the surface tail) is not set');
  if (!request.deliveryRungs) bad.push('deliveryRungs (surface data for the shared ladder) is not set');
  // The canvas passes the SAME selector the web chat does, and the web chat OMITS it for policy `none` and a strict `internal` pin
  // (`failoverPickFallback`). So the selector is required only when the request's policy facts say the web chat would pass one.
  if (failover) {
    const expected = failoverPickFallback(failover.policy, { ...(failover.strict ? { strict: true } : {}), internalNext: () => undefined });
    if (expected && typeof request.pickFallbackModel !== 'function') bad.push('pickFallbackModel (the shared failover selector) is not set');
    // The reverse: a selector under `none` or a strict pin would move the turn to another model silently.
    if (!expected && typeof request.pickFallbackModel === 'function') bad.push('pickFallbackModel is set but the failover policy forbids it (a silent failover)');
  }
  // A string run key (`canvas:<sessionId>`) is a session with no server chat of its own: no chat id leaves the machine.
  if (request.serverChatId !== null) bad.push('serverChatId must be null on a string-keyed canvas run');
  for (const key of SURFACE_OWNED_KEYS) {
    if ((request as unknown as Record<string, unknown>)[key] !== undefined) bad.push(`surface-owned field ${key} is set (the shared run owns it)`);
  }
  if (shaping) {
    if (request.maxTokens !== effortProfile(shaping.effort).maxTokens) bad.push('maxTokens is not the shared effort profile\'s');
    if (JSON.stringify(request.reasoning ?? null) !== JSON.stringify(reasoningForRun(shaping) ?? null)) bad.push('reasoning is not the shared run shaping\'s');
  }
  return bad;
}
