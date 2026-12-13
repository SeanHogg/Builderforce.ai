import { WORKFORCE_NO_MODEL, WORKFORCE_NOT_DECLARED, WORKFORCE_NOT_LAUNCHED } from './runtimeTools.js';

/**
 * The ONE mapping of the runtime's workforce answer (`createWorkforceRuntime().call`, a `WorkforceToolResult`) onto the
 * contract's tool answer — the stable `code`s every executor answers with (the browser tab, the cloud container), so a
 * model reads the same refusal wherever the workforce runs. Only `target` differs. Structural types: the runtime's own
 * are not imported here.
 */
type Json = Record<string, unknown>;

/** The runtime's `WorkforceRefusal`, as it crosses a wire. */
export interface WorkforceRefusalAnswer {
  code: string;
  detail: string;
  grants?: string;
}

/** The runtime's `WorkforceToolResult`, as it crosses a wire. */
export type WorkforceRuntimeAnswer = { ok: true; result: Json } | { ok: false; refusal: WorkforceRefusalAnswer };

export interface WorkforceToolAnswerOptions {
  /** Where the workforce runs: `'browser'` (the tab) or `'container'` (the session's headless container). */
  target: 'browser' | 'container';
  /** The `agentId` argument of the call, echoed on a refused assign. */
  agentId?: unknown;
  /** The reason a `not-declared` refusal states (the host knows whether the agents are missing or the run predates them). */
  notDeclaredReason?: string;
  /** What the model must tell the person while the grant review waits (`grants: 'pending'`); omitted when the host has no review. */
  grantsNote?: string;
}

export const WORKFORCE_NOT_DECLARED_REASON = "The running app's manifest declares no agents.";
export const WORKFORCE_NO_MODEL_REASON = 'The manifest declares agents but no `ai` resource for them to think with. Add one (`resources: { ai: { type: "ai" } }`).';
export const WORKFORCE_NOT_LAUNCHED_REASON = 'No workforce is launched for this app. Call runtime.workforce_launch first.';

/** The contract's answer for one runtime reply. */
export function workforceToolAnswer(answer: WorkforceRuntimeAnswer, options: WorkforceToolAnswerOptions): Json {
  const base = { target: options.target };
  const grantsNote = (grants: unknown): Json => (grants === 'pending' && options.grantsNote ? { grantsNote: options.grantsNote } : {});
  if (answer.ok) return { ok: true, ...base, ...answer.result, ...grantsNote(answer.result.grants) };
  const { refusal } = answer;
  switch (refusal.code) {
    case 'not-declared':
      return { ok: false, ...base, code: WORKFORCE_NOT_DECLARED, reason: options.notDeclaredReason ?? WORKFORCE_NOT_DECLARED_REASON };
    case 'no-model':
      return { ok: false, ...base, code: WORKFORCE_NO_MODEL, reason: WORKFORCE_NO_MODEL_REASON };
    case 'not-launched':
      return { ok: false, ...base, code: WORKFORCE_NOT_LAUNCHED, reason: WORKFORCE_NOT_LAUNCHED_REASON };
    case 'invalid-argument':
      return { ok: false, ...base, code: 'invalid_argument', reason: refusal.detail };
    case 'refused': {
      const agentId = typeof options.agentId === 'string' ? options.agentId.trim() : undefined;
      return { ok: false, ...base, code: 'refused', ...(agentId ? { agentId } : {}), reason: refusal.detail, ...(refusal.grants ? { grants: refusal.grants, ...grantsNote(refusal.grants) } : {}) };
    }
    default:
      return { ok: false, ...base, code: refusal.code, reason: refusal.detail };
  }
}
