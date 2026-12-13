/**
 * The extension host's platform call for the launcher's `agents` plugin (`createLocalLauncher({ platformFetch })`, WC-G021):
 * the page asks the host to call the platform API, and the host attaches the signed-in session (`fetchAuthed`), so the token
 * never reaches the page. The launcher only asks for allowlisted workforce paths (`PLATFORM_RELAY_ROUTES`). Signed out
 * there is no handler at all, so the page's relay has no `platformFetch` and each agent's memory stays the host store's.
 */
import type * as vscode from "vscode";
import type { LauncherPlatformFetch } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { readJsonResponse } from "@builderforce/agent-workforce";
import { fetchAuthed } from "../../bfApi/transport";

type AuthedFetch = typeof fetchAuthed;

export function vsixPlatformFetch(secrets: vscode.SecretStorage, authedFetch: AuthedFetch = fetchAuthed): LauncherPlatformFetch {
  return async (request, signal) => {
    const response = await authedFetch(secrets, request.path, {
      method: request.method ?? "GET",
      ...(request.body !== undefined ? { body: request.body, headers: { "content-type": "application/json" } } : {}),
      signal,
    });
    if (!response) throw new Error("Not signed in to Builderforce.");
    return readJsonResponse(response);
  };
}
