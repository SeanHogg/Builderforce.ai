import * as vscode from "vscode";
import type { ApiKeyCheck } from "@seanhogg/builderforce-local-inference";

/** What a key check found, in the person's language, with the provider's own reason when it gave one. */
export function apiKeyCheckText(check: ApiKeyCheck, provider: string): string {
  switch (check.outcome) {
    case "ok": return vscode.l10n.t("{0} accepts this key.", provider);
    case "malformed": return vscode.l10n.t("This does not look like a complete API key. Copy it again from the provider's page.");
    case "no_models": return vscode.l10n.t("{0} accepts this key, but the key may not use any model.", provider);
    case "refused": {
      const said = `HTTP ${check.status}${check.message ? `: ${check.message}` : ""}`;
      return check.rejected
        ? vscode.l10n.t("{0} does not accept this key ({1}).", provider, said)
        : vscode.l10n.t("{0} does not let this key list its models ({1}). Check the key's permissions and your credit there.", provider, said);
    }
    case "unavailable": {
      const said = [check.status && `HTTP ${check.status}`, check.message].filter(Boolean).join(": ");
      return said
        ? vscode.l10n.t("{0} could not check this key now ({1}).", provider, said)
        : vscode.l10n.t("{0} did not answer, so this key could not be checked.", provider);
    }
  }
}
