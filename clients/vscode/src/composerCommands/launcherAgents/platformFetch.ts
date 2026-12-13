/**
 * The extension host's platform call for the launcher's `agents` plugin (`createLocalLauncher({ platformFetch })`, WC-G021):
 * the page asks the host to call the platform API, and the host attaches the signed-in session (`fetchAuthed`), so the token
 * never reaches the page. The launcher only asks for allowlisted workforce paths (`PLATFORM_RELAY_ROUTES`). Signed out
 * there is no handler at all, so the page's relay has no `platformFetch` and each agent's memory stays the host store's.
 */
import type * as vscode from "vscode";
import { parseLaunchPlatformRequest, WORKFORCE_STATE_RELAY_ROUTES, type LauncherPlatformFetch } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { readJsonResponse } from "@builderforce/agent-workforce";
import { fetchAuthed } from "../../bfApi/transport";

type AuthedFetch = typeof fetchAuthed;

/**
 * The only paths this host relays. `/api/workforce/canvas-tool` is deliberately absent: it is pinned to a cloud run's
 * board, and VS Code has no board pin, so relaying it would let a launched project drive canvas tools on any board the
 * signed-in user can edit.
 */
const HOST_RELAYED_PATHS: ReadonlySet<string> = new Set(["/api/workforce/memory", ...WORKFORCE_STATE_RELAY_ROUTES.map((route) => route.prefix)]);

/**
 * The path as the URL parser and the server will see it, or null when it is not an allowlisted relay path. Anything that
 * a parser would rewrite (backslash, control characters, percent escapes, dot segments) is refused outright.
 */
function canonicalRelayPath(raw: string): string | null {
  if (!raw.startsWith("/") || raw.startsWith("//") || /[\u0000-\u001f\u007f]/.test(raw)) return null;
  // A query is legitimately percent-encoded (URLSearchParams); only the path part must be free of escapes and backslashes.
  const queryAt = raw.indexOf("?");
  const rawPath = queryAt === -1 ? raw : raw.slice(0, queryAt);
  if (/[\\%]/.test(rawPath)) return null;
  const u = new URL(raw, "https://relay.invalid");
  if (u.origin !== "https://relay.invalid") return null;
  return HOST_RELAYED_PATHS.has(u.pathname) ? u.pathname + u.search : null;
}

export function vsixPlatformFetch(secrets: vscode.SecretStorage, authedFetch: AuthedFetch = fetchAuthed, projectId?: string): LauncherPlatformFetch {
  return async (request, signal) => {
    const path = canonicalRelayPath(request.path);
    if (path === null || typeof parseLaunchPlatformRequest({ ...request, path }, projectId) === "string") {
      throw new Error(
        `The VS Code launcher relays only the agents' memory path and authorised project state; it refused ${JSON.stringify(request.path)} (canvas tools are pinned to a cloud run's board, and this host has none).`,
      );
    }
    const response = await authedFetch(secrets, path, {
      method: request.method ?? "GET",
      ...(request.body !== undefined ? { body: request.body, headers: { "content-type": "application/json" } } : {}),
      signal,
    });
    if (!response) throw new Error("Not signed in to Builderforce.");
    return readJsonResponse(response);
  };
}
