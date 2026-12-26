import * as vscode from "vscode";
import { TenantRole, refusedRole } from "@builderforce/tenant-role";

/**
 * The server's tenant-role refusal as the error the extension SHOWS.
 *
 * `requireRole`, the project write gate and the manager/owner gates answer 403 with
 * `code: "role_required"` and the role the action needs (`@builderforce/tenant-role`). Where the
 * extension turns a non-2xx answer into an error (`authed`, and the callers that read the body
 * themselves such as `publishSite`) it asks this once, so the person reads the localized
 * "Requires Developer role" / "Requires Manager role" / "Requires Owner role" — the web's wording —
 * instead of the server's English sentence. The error keeps `status`, `code` and `details` (so a
 * caller can ask `refusedRole` which role), and the server's own words as its `cause`. Any other
 * answer (every other 403 included) is null: the caller throws what it always threw.
 *
 * `body` is the parsed JSON body or its raw text.
 */
export function roleRefusalError(status: number, body: unknown): Error | null {
  const fields = (typeof body === "string" ? parsed(body) : body) as { code?: unknown; details?: unknown; error?: unknown } | null | undefined;
  const sentence = roleSentence(refusedRole(status, fields?.code, fields?.details));
  if (sentence === null) return null;
  const said = typeof fields?.error === "string" ? fields.error : `HTTP ${status}`;
  return Object.assign(new Error(sentence), { status, code: fields?.code, details: fields?.details, cause: new Error(said) });
}

/** The localized sentence for a refused role; null for a role with none (each a literal, so the l10n export finds it). */
function roleSentence(role: TenantRole | null): string | null {
  switch (role) {
    case TenantRole.DEVELOPER: return vscode.l10n.t("Requires Developer role");
    case TenantRole.MANAGER: return vscode.l10n.t("Requires Manager role");
    case TenantRole.OWNER: return vscode.l10n.t("Requires Owner role");
    default: return null;
  }
}

function parsed(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    // error-logging: a non-JSON body (an HTML error page) has no code to read, so it is not a role refusal; the caller still throws its own error.
    return null;
  }
}
