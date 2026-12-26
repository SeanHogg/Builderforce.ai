import {
  resolveBlueBubblesServerAccount,
  type BlueBubblesAccountResolveOpts,
} from "./account-resolve.js";
import { getCachedBlueBubblesPrivateApiStatus } from "./probe.js";
import { blueBubblesFetchWithTimeout, buildBlueBubblesApiUrl } from "./types.js";

export type PrivateApiRequestOpts = BlueBubblesAccountResolveOpts & { timeoutMs?: number };

/** Trims a required argument; throws naming the action and field when it is blank. */
export function requireText(value: string, action: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`BlueBubbles ${action} requires ${field}`);
  }
  return trimmed;
}

export function jsonRequest(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

/** Calls an endpoint that needs the server's Private API and throws when it fails. */
export async function requestPrivateApi(params: {
  opts: PrivateApiRequestOpts;
  path: string;
  /** Names the call in failure errors, e.g. "BlueBubbles rename failed (500): …". */
  action: string;
  /** Named in the error when the Private API is disabled; omit to skip the call silently. */
  feature?: string;
  /** What to send, or a sender for bodies that need their own transport. */
  request: RequestInit | ((url: string) => Promise<Response>);
}): Promise<void> {
  const { opts, path, action, feature, request } = params;
  const { baseUrl, password, accountId } = resolveBlueBubblesServerAccount(opts);
  if (getCachedBlueBubblesPrivateApiStatus(accountId) === false) {
    if (feature === undefined) {
      return;
    }
    throw new Error(
      `BlueBubbles ${feature} requires Private API, but it is disabled on the BlueBubbles server.`,
    );
  }

  const url = buildBlueBubblesApiUrl({ baseUrl, path, password });
  const res =
    typeof request === "function"
      ? await request(url)
      : await blueBubblesFetchWithTimeout(url, request, opts.timeoutMs);
  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    throw new Error(`BlueBubbles ${action} failed (${res.status}): ${errorText || "unknown"}`);
  }
}
