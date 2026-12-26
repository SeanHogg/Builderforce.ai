import type { ExecAsk, ExecHost, ExecSecurity } from "./exec-approvals.js";

const EXEC_HOSTS: readonly ExecHost[] = ["sandbox", "gateway", "node"];
const EXEC_SECURITIES: readonly ExecSecurity[] = ["deny", "allowlist", "full"];
const EXEC_ASKS: readonly ExecAsk[] = ["off", "on-miss", "always"];

/** The allowed value `raw` spells (trimmed, case-insensitive), or undefined. */
function matchOption<T extends string>(
  raw: string | null | undefined,
  allowed: readonly T[],
): T | undefined {
  const normalized = raw?.trim().toLowerCase();
  return allowed.find((option) => option === normalized);
}

export const normalizeExecHost = (raw?: string | null): ExecHost | undefined =>
  matchOption(raw, EXEC_HOSTS);

export const normalizeExecSecurity = (raw?: string | null): ExecSecurity | undefined =>
  matchOption(raw, EXEC_SECURITIES);

export const normalizeExecAsk = (raw?: string | null): ExecAsk | undefined =>
  matchOption(raw, EXEC_ASKS);
