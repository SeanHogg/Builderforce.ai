import * as vscode from "vscode";
import { getWebBaseUrl } from "../gateway/gateway";

/** Plan-limit refusal codes (`PLAN_LIMIT_CODES` of `@builderforce/spend-contract`; a refusal is HTTP 402). */
const TOKEN_LIMIT_CODES: ReadonlySet<string> = new Set([
  "ai_credits_exhausted",
  "container_minutes_exhausted",
  "storage_cap_reached",
  "byo_fee_unfunded",
  "api_balance_exhausted",
  "api_key_budget_exceeded",
  "plan_feature_unavailable",
  "auto_window_exhausted",
  "daily_token_limit_reached",
  "seat_spend_cap_reached",
]);

/** Is this dispatch failure a coded plan-limit or empty-wallet refusal (a bare 402 stays the generic run-limit prompt)? */
export function isTokenLimitError(error: { code?: string } | undefined): boolean {
  return (error?.code !== undefined && TOKEN_LIMIT_CODES.has(error.code));
}

/**
 * The plan-limit (HTTP 402) outcome of a platform dispatch: the API's plan-tailored reason
 * (e.g. "Plan daily token limit reached (10,000 tokens)…") with a direct upgrade / usage path,
 * instead of the raw dispatch error.
 */
export async function showTokenLimitNotice(label: string, serverMessage: string | undefined): Promise<void> {
  const reason = serverMessage ?? vscode.l10n.t("Your workspace has reached a plan limit or is out of AI credits for now.");
  const upgrade = vscode.l10n.t("Upgrade to Pro");
  const usage = vscode.l10n.t("View Usage");
  const action = await vscode.window.showErrorMessage(
    vscode.l10n.t("BuilderForce: can't run {0} — {1}", label, reason),
    upgrade,
    usage,
  );
  if (action === upgrade) void vscode.env.openExternal(vscode.Uri.parse(`${getWebBaseUrl()}/pricing`));
  else if (action === usage) void vscode.env.openExternal(vscode.Uri.parse(`${getWebBaseUrl()}/settings`));
}
