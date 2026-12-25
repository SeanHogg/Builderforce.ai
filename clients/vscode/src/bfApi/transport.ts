import * as vscode from "vscode";
import { sendWithTenantSession } from "@builderforce/device-auth";
import { NOT_SIGNED_IN } from "@seanhogg/builderforce-brain-embedded";
import { getBaseUrl } from "../gateway/gateway";
import { assertPlatformRequestAllowed } from "../platform/platformPolicy";
import { platformUrl } from "./platformUrl";
import { trackReachability } from "../sync/outboxStorage";
import { exchangeJwt, tenantOfToken, workspaceTenantId } from "./session";
import { workspacePark, type WorkspacePark } from "./workspacePark";
import { workspaceParkMessage } from "./workspaceParkMessage";
import { roleRefusalError } from "./roleRefusal";

/**
 * A request init that may pin the tenant it must act as. A durable outbox replaying a
 * write passes the tenant the write was queued for; if the token at hand acts as any
 * other tenant the request is NOT sent — it fails (retriably) and the write waits.
 *
 * Omitted means `"current"` (fail closed): the request acts as the workspace selected NOW or
 * is not sent, so a parked re-scope can never leave a call silently acting in the key's
 * tenant while the UI shows another. `"any"` is the explicit opt-out for a call that is
 * person-level / key-level (workspace list, create workspace, identity, key connection) and
 * so is correct under whichever token is at hand. An EXPLICIT `asTenant: undefined` is the
 * same as omitting it: it means "current" (an outbox replay with a null scope therefore
 * requires the current workspace rather than escaping the check).
 */
export type AuthedInit = RequestInit & { asTenant?: number | "current" | "any" };

/**
 * The selected workspace cannot be acted in right now (its re-scope is parked: refused,
 * unreachable or timed out), so the request was NOT sent. Expected and self-healing — the
 * next exchange retries — so error reporting skips it ({@link isWorkspaceParked}).
 */
export class WorkspaceParkedError extends Error {
  readonly code = "workspace_parked";
  /** Why the workspace is parked, when the session recorded it: the message and the policy classifier read it. */
  readonly park?: WorkspacePark;
  constructor(park?: WorkspacePark) {
    super(park
      ? workspaceParkMessage(park)
      : vscode.l10n.t("The workspace you selected can't be reached right now. BuilderForce will retry automatically."));
    this.name = "WorkspaceParkedError";
    this.park = park;
  }
}

/** Is this the expected parked-workspace refusal (not a defect worth filing)? */
export function isWorkspaceParked(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "workspace_parked";
}

function assertActsAs(token: string, asTenant: number | undefined): void {
  if (asTenant !== undefined && tenantOfToken(token) !== asTenant) {
    throw new WorkspaceParkedError(workspacePark());
  }
}

/** The workspace selected NOW; unknown means the request cannot be pinned to it, so it is refused. */
export function currentWorkspaceOrThrow(): number {
  const current = workspaceTenantId();
  if (current === undefined) throw new WorkspaceParkedError(workspacePark());
  return current;
}

const AUTHED_FETCH_TIMEOUT_MS = 60_000;

/**
 * The one authenticated fetch: JWT exchange, act-as assertion, and the 401
 * refresh-and-retry. Resolves `undefined` when there is no credential (signed
 * out, or the forced refresh yielded none) so `authed` can degrade quietly while
 * `authedRaw` turns it into NOT_SIGNED_IN.
 */
export async function fetchAuthed(
  secrets: vscode.SecretStorage,
  path: string,
  authedInit?: AuthedInit,
): Promise<Response | undefined> {
  const { asTenant: requested, ...init } = authedInit ?? {};
  const url = platformUrl(getBaseUrl(), path);
  assertPlatformRequestAllowed(url, init);
  const requestedTenant = requested ?? "current";
  const call = (t: string) => {
    // "current": the workspace selected NOW. A token that still acts as another tenant (a
    // re-scope that failed and fell back to the key's) must not be used.
    assertActsAs(
      t,
      requestedTenant === "any" ? undefined : requestedTenant === "current" ? currentWorkspaceOrThrow() : requestedTenant,
    );
    return trackReachability(fetch(url, {
      ...init,
      // Unbounded, a server that never answers holds the caller for undici's 300 s default;
      // an upload (FormData) may legitimately run longer, so it is left to its caller.
      ...(init.signal || init.body instanceof FormData ? {} : { signal: AbortSignal.timeout(AUTHED_FETCH_TIMEOUT_MS) }),
      // A multipart body (an attachment upload) carries its own boundary in the header
      // fetch writes for it; forcing JSON there would make the body unreadable.
      headers: {
        ...(init.headers ?? {}),
        authorization: `Bearer ${t}`,
        ...(init.body instanceof FormData ? {} : { "content-type": "application/json" }),
      },
    }));
  };
  return sendWithTenantSession((force) => exchangeJwt(secrets, force), call);
}

export async function authed<T>(
  secrets: vscode.SecretStorage,
  path: string,
  authedInit?: AuthedInit,
): Promise<T | undefined> {
  const res = await fetchAuthed(secrets, path, authedInit);
  if (!res) return undefined;
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    // A role refusal (Developer, Manager or Owner) reads as the localized role sentence (status and code kept), never the server's words.
    const refusal = roleRefusalError(res.status, body);
    if (refusal) throw refusal;
    // Status rides ALONGSIDE the message (unchanged, so message-matching callers are
    // unaffected) because "is this worth retrying?" cannot be answered from prose.
    throw Object.assign(new Error(`${path} → HTTP ${res.status} ${body.slice(0, 160)}`), { status: res.status });
  }
  // 204 No Content (e.g. DELETE /api/tasks/:id) has no body to parse.
  if (res.status === 204) return undefined;
  return (await res.json()) as T;
}

/**
 * Like `authed`, but returns the raw status + parsed body instead of throwing on
 * non-2xx — used by dispatch where 202 (approval gate) and 402 (plan limit) are
 * meaningful, expected outcomes the caller must branch on, not failures. Reuses the
 * same JWT exchange + 401-retry as `authed` (DRY). Throws only when signed out (`NOT_SIGNED_IN`, a code callers match).
 *
 * Exported for `errorReporter.ts`, which must treat 422 (no destination project)
 * and 429 (monthly cap) as "nothing more to do" rather than as a second error.
 */
export async function authedRaw<T>(
  secrets: vscode.SecretStorage,
  path: string,
  authedInit?: AuthedInit,
): Promise<{ status: number; body: T | undefined; text: string }> {
  const res = await fetchAuthed(secrets, path, authedInit);
  if (!res) throw new Error(NOT_SIGNED_IN);
  const text = await res.text().catch(() => "");
  let body: T | undefined;
  try {
    body = text ? (JSON.parse(text) as T) : undefined;
  } catch {
    body = undefined;
  }
  return { status: res.status, body, text };
}
