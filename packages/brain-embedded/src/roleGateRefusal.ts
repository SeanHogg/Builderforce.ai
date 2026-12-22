/**
 * The API's role-gate refusal, parsed and advised on. Split out of `brainDiagnosticsCompute.ts`
 * (which reads it per failing step) so that module stays a measurement and not a grab-bag;
 * `brainTriage.ts` re-exports both names, so callers are unchanged.
 */

/**
 * The remediation for a role-gate refusal, stated once here so the report and every
 * surface agree on the advice.
 */
export const ROLE_GATE_REMEDIATION =
  'Re-select the workspace or ask a manager to raise your role.';

/**
 * Parse a `BuiltinToolForbiddenError` message — the API's role gate for mutating
 * built-in tools throws exactly one shape
 * (`'tasks.create' changes workspace data and requires at least the 'developer' role (caller has 'contributor')`
 * — `api/.../builtinToolAuthority.ts`), but nothing about it was STRUCTURED, so a run
 * that died on a role gate read as an unexplained refusal. Returns both roles, or nulls
 * for any other message — a parser that guesses on unrelated text manufactures causes.
 */
export function parseRoleGateRefusal(message: string | null | undefined): {
  requiredRole: string | null;
  callerRole: string | null;
} {
  const m = typeof message === 'string'
    ? message.match(/requires at least the '([^']+)' role \(caller has '([^']+)'\)/)
    : null;
  return { requiredRole: m?.[1] ?? null, callerRole: m?.[2] ?? null };
}
