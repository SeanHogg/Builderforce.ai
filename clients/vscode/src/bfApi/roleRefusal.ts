import * as vscode from "vscode";
import { isDeveloperRoleRefusal } from "@builderforce/tenant-role";

/**
 * The server's Developer-role refusal as the error the extension SHOWS.
 *
 * `requireRole` and the project write gate answer 403 with `code: "role_required"` and the role
 * the action needs (`@builderforce/tenant-role`). Where the extension turns a non-2xx answer into
 * an error (`authed`, and the callers that read the body themselves such as `publishSite`) it asks
 * this once, so the person reads the localized "Requires Developer role" — the web's wording —
 * instead of the server's English sentence. The error keeps `status` and `code`, and the
 * server's own words as its `cause`. Any other answer (every other 403 included) is null: the
 * caller throws what it always threw.
 *
 * `body` is the parsed JSON body or its raw text.
 */
export function roleRefusalError(status: number, body: unknown): Error | null {
  const fields = (typeof body === "string" ? parsed(body) : body) as { code?: unknown; details?: unknown; error?: unknown } | null | undefined;
  if (!isDeveloperRoleRefusal(status, fields?.code, fields?.details)) return null;
  const said = typeof fields?.error === "string" ? fields.error : `HTTP ${status}`;
  return Object.assign(new Error(vscode.l10n.t("Requires Developer role")), { status, code: fields?.code, cause: new Error(said) });
}

function parsed(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    // error-logging: a non-JSON body (an HTML error page) has no code to read, so it is not a role refusal; the caller still throws its own error.
    return null;
  }
}
