import { getBrowserJson, postBrowserJson } from "./client-actions-request.js";
import type { BrowserActionPathResult, BrowserActionTargetOk } from "./client-actions-types.js";
import type {
  BrowserConsoleMessage,
  BrowserNetworkRequest,
  BrowserPageError,
} from "./pw-session.js";

export async function browserConsoleMessages(
  baseUrl: string | undefined,
  opts: { level?: string; targetId?: string; profile?: string } = {},
): Promise<{ ok: true; messages: BrowserConsoleMessage[]; targetId: string }> {
  return await getBrowserJson(baseUrl, "/console", {
    level: opts.level,
    targetId: opts.targetId,
    profile: opts.profile,
  });
}

export async function browserPdfSave(
  baseUrl: string | undefined,
  opts: { targetId?: string; profile?: string } = {},
): Promise<BrowserActionPathResult> {
  const { targetId, profile } = opts;
  return await postBrowserJson(baseUrl, "/pdf", { targetId }, { profile });
}

export async function browserPageErrors(
  baseUrl: string | undefined,
  opts: { targetId?: string; clear?: boolean; profile?: string } = {},
): Promise<{ ok: true; targetId: string; errors: BrowserPageError[] }> {
  return await getBrowserJson(baseUrl, "/errors", {
    targetId: opts.targetId,
    clear: opts.clear,
    profile: opts.profile,
  });
}

export async function browserRequests(
  baseUrl: string | undefined,
  opts: {
    targetId?: string;
    filter?: string;
    clear?: boolean;
    profile?: string;
  } = {},
): Promise<{ ok: true; targetId: string; requests: BrowserNetworkRequest[] }> {
  return await getBrowserJson(baseUrl, "/requests", {
    targetId: opts.targetId,
    filter: opts.filter,
    clear: opts.clear,
    profile: opts.profile,
  });
}

export async function browserTraceStart(
  baseUrl: string | undefined,
  opts: {
    targetId?: string;
    screenshots?: boolean;
    snapshots?: boolean;
    sources?: boolean;
    profile?: string;
  } = {},
): Promise<BrowserActionTargetOk> {
  const { targetId, screenshots, snapshots, sources, profile } = opts;
  return await postBrowserJson(
    baseUrl,
    "/trace/start",
    { targetId, screenshots, snapshots, sources },
    { profile },
  );
}

export async function browserTraceStop(
  baseUrl: string | undefined,
  opts: { targetId?: string; path?: string; profile?: string } = {},
): Promise<BrowserActionPathResult> {
  const { targetId, path, profile } = opts;
  return await postBrowserJson(baseUrl, "/trace/stop", { targetId, path }, { profile });
}

export async function browserHighlight(
  baseUrl: string | undefined,
  opts: { ref: string; targetId?: string; profile?: string },
): Promise<BrowserActionTargetOk> {
  const { targetId, ref, profile } = opts;
  return await postBrowserJson(baseUrl, "/highlight", { targetId, ref }, { profile });
}

export async function browserResponseBody(
  baseUrl: string | undefined,
  opts: {
    url: string;
    targetId?: string;
    timeoutMs?: number;
    maxChars?: number;
    profile?: string;
  },
): Promise<{
  ok: true;
  targetId: string;
  response: {
    url: string;
    status?: number;
    headers?: Record<string, string>;
    body: string;
    truncated?: boolean;
  };
}> {
  const { targetId, url, timeoutMs, maxChars, profile } = opts;
  return await postBrowserJson(
    baseUrl,
    "/response/body",
    { targetId, url, timeoutMs, maxChars },
    { profile },
  );
}
