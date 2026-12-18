import { executionContainer } from './sandbox/executionContainer';
/**
 * Live container-preview ingress — Replit-parity phase 2.
 *
 * A cloud run on the `container` surface can start a dev server inside its Linux
 * container (`AgentContainerDO`). This proxies a PUBLIC, signed URL
 * (`preview.builderforce.ai/<token>/*`) straight through the container DO to that
 * dev server — HTTP **and** WebSocket (so Vite/Metro HMR works) — so a phone can load
 * a live, hot-reloading preview by scanning a QR.
 *
 * Ingress is decided PER EXECUTION, never deployment-wide: it needs the container binding
 * and an execution whose project is PUBLISHED by its own tenant (`previewPublished`), or
 * one the operator allow-listed (`PREVIEW_INGRESS_EXECUTIONS` / `PREVIEW_INGRESS_TASKS`).
 * Signed tokens remain subject to the current answer on every request.
 *
 * `preview` is already a RESERVED_SUBDOMAINS label, so `preview.builderforce.ai` falls
 * through the R2 site-hosting middleware to here instead of being 404'd as a user site.
 */
import { executionRolloutIds, executionSelected } from './sandbox/executionRollout';
import type { ExecutionRefScope } from './sandbox/executionRolloutTask';
import { executionProjectPublished, previewExecutionRef, PREVIEW_UNPUBLISHED_MESSAGE } from './previewPublished';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { verifyPreviewToken } from './previewToken';
import { touchPreviewSession } from './previewSessions';
import type { Env } from '../../env';
import { PREVIEW_HOST } from '../../domain/shared/previewHosts';
import {
  hostCookieUpgrade,
  hostSetCookie,
  readHostCookieEntry,
  withSetCookies,
  type HostCookieRead,
} from '../../domain/shared/hostCookie';

/**
 * Whether preview can exist on this deployment at all: the container binding is present.
 * Permits resolving a tenant-owned lease or verifying a signed token to learn its execution
 * ID; whether THAT execution may be previewed is {@link previewAccess}.
 */
export function previewIngressConfigured(env: Env): boolean {
  return !!env.AGENT_CONTAINER;
}

/** Why an execution may not be previewed. */
export type PreviewRefusal = 'no_container' | 'no_execution' | 'unpublished';

/** The per-execution preview verdict. */
export type PreviewAccess = { ok: true } | { ok: false; reason: PreviewRefusal };

const ALLOWED: PreviewAccess = { ok: true };
const refused = (reason: PreviewRefusal): PreviewAccess => ({ ok: false, reason });

/**
 * Authorizes preview operations only after their execution is known: container bound AND
 * (allow-listed execution OR allow-listed task OR the execution's project is published).
 */
export async function previewAccess(
  env: Env, executionId: number | undefined, scope: ExecutionRefScope, db?: Db,
): Promise<PreviewAccess> {
  if (!env.AGENT_CONTAINER) return refused('no_container');
  if (!Number.isSafeInteger(executionId) || executionId === undefined || executionId <= 0) return refused('no_execution');
  if (executionSelected(env.PREVIEW_INGRESS_EXECUTIONS, executionId)) return ALLOWED;
  const database = db ?? buildDatabase(env);
  const ref = await previewExecutionRef(env, database, executionId, scope);
  if (!ref) return refused('no_execution');
  if (executionRolloutIds(env.PREVIEW_INGRESS_TASKS).includes(ref.taskId)) return ALLOWED;
  return (await executionProjectPublished(env, database, ref)) ? ALLOWED : refused('unpublished');
}

/** {@link previewAccess} as a yes/no, for callers that need no reason. */
export async function previewEnabled(
  env: Env, executionId: number | undefined, scope: ExecutionRefScope, db?: Db,
): Promise<boolean> {
  return (await previewAccess(env, executionId, scope, db)).ok;
}

/** The plain-words reason a refused preview is reported with — agents and people read it. */
export function previewRefusalMessage(access: Exclude<PreviewAccess, { ok: true }>): string {
  return access.reason === 'unpublished' ? PREVIEW_UNPUBLISHED_MESSAGE : 'Live preview is not enabled.';
}

/** Path prefix the container's dev-server passthrough (`server.mjs`) listens on, so a
 *  preview request can't collide with the container's own `/health` / `/run` ops. */
export const PREVIEW_CONTAINER_PATH_PREFIX = '/__preview__';

/**
 * The cookie that carries the preview token after the FIRST request.
 *
 * A dev server emits ROOT-relative URLs (`/src/main.tsx`, `/@vite/client`, the HMR
 * socket at `/`), because it has no idea it is being served under a `/<token>/` prefix.
 * Without this, the very first module the page asked for would arrive here with no
 * token and 400 — the preview would render an empty white page and every asset would
 * fail. Rewriting the app's own output to inject a prefix is not possible for the WS
 * handshake or for a dynamically-built URL, so the token is pinned to the BROWSER
 * instead: the tokened URL from the QR sets it, and every subsequent root-relative
 * request re-presents it.
 *
 * `HttpOnly` (no script needs it), `Secure`, `SameSite=Lax` — the phone navigates to the
 * URL top-level, and no cross-site POST should ever ride this. It is scoped to the
 * preview host only, and it is still just a bearer of the SAME signed, expiring token:
 * the cookie widens nothing the URL did not already grant. Written as `__Host-bf_preview`
 * (Secure, Path=/, no Domain) so a same-site preview origin cannot shadow it with a
 * `Domain=builderforce.ai` cookie (`hostCookie.ts`).
 */
export const PREVIEW_COOKIE = 'bf_preview';

/** The preview cookie's own attributes, beside the prefix's `Path=/; Secure`. A browser-session cookie. */
const PREVIEW_COOKIE_ATTRIBUTES = 'HttpOnly; SameSite=Lax';

/** The preview token a browser already holds for this host (and which name carried it), if any. */
export function previewCookieEntry(req: Request): HostCookieRead | null {
  return readHostCookieEntry(req.headers.get('cookie'), PREVIEW_COOKIE);
}

/** The `Set-Cookie` that pins a preview token to the browser. */
export function previewCookieHeader(token: string): string {
  return hostSetCookie(PREVIEW_COOKIE, encodeURIComponent(token), PREVIEW_COOKIE_ATTRIBUTES);
}

/** Upgrade on read: a VERIFIED token carried only under the legacy name is re-pinned as `__Host-`. */
export function previewCookieUpgrade(entry: HostCookieRead | null): string[] {
  return hostCookieUpgrade(entry, PREVIEW_COOKIE, PREVIEW_COOKIE_ATTRIBUTES);
}

/** Looks like a preview token (`<id>.<exp>.<hmac>`) rather than an app path segment. */
function looksLikeToken(segment: string): boolean {
  return /^\d+\.\d+\.[0-9a-f]{64}$/.test(segment);
}

/**
 * Handle a preview-host request, or return null when the request isn't for the
 * preview host (so normal routing continues). A returned Response is terminal —
 * including a 101 WebSocket upgrade forwarded from the container.
 */
export async function maybeHandlePreviewIngress(env: Env, req: Request): Promise<Response | null> {
  const host = (req.headers.get('host') ?? '').split(':')[0]?.toLowerCase() ?? '';
  if (host !== PREVIEW_HOST) return null;

  // Inert without the container binding; per-execution access is decided once the token is verified.
  if (!env.AGENT_CONTAINER || !previewIngressConfigured(env)) {
    return new Response('Live preview is not enabled.', { status: 404 });
  }

  const url = new URL(req.url);
  const segments = url.pathname.replace(/^\/+/, '').split('/');
  // A tokened URL (the QR, or a manual paste) pins the token to this browser; every
  // root-relative asset request afterwards arrives WITHOUT one and rides the cookie.
  const fromPath = looksLikeToken(segments[0] ?? '') ? (segments.shift() as string) : '';
  const carried = fromPath ? null : previewCookieEntry(req);
  const token = fromPath || carried?.value || '';
  if (!token) return new Response('Missing preview token.', { status: 400 });

  const secret = env.JWT_SECRET ?? '';
  // Date.now() is available in the Worker runtime (only workflow scripts forbid it).
  const verified = secret ? await verifyPreviewToken(secret, token, Date.now() / 1000) : null;
  // Only a VERIFIED execution ID is ever resolved — an unverified token reaches no database read.
  if (!verified) return new Response('Invalid or expired preview link.', { status: 401 });
  const access = await previewAccess(env, verified.executionId, 'share_token');
  if (!access.ok) return new Response(previewRefusalMessage(access), { status: 404 });

  // Traffic IS the liveness signal — this is what makes idle eviction a measured fact
  // rather than a timeout guess. Throttled and never able to fail the request.
  await touchPreviewSession(env, verified.executionId);

  // Rewrite `/<token>/<rest>` (or a bare `/<rest>`) → `/__preview__/<rest>` and forward
  // the untouched request (method, headers, body, and any WebSocket upgrade) to the
  // run's container DO.
  const rest = segments.join('/');
  const containerUrl = `https://agent-container${PREVIEW_CONTAINER_PATH_PREFIX}/${rest}${url.search}`;
  try {
    const stub = executionContainer(env, env.AGENT_CONTAINER, verified.executionId);
    const proxied = await stub.fetch(new Request(containerUrl, req));
    if (proxied.status === 101) return proxied;
    // A cookie-borne token (already verified above) still under the legacy name is
    // re-pinned as `__Host-` and the legacy cookie expired.
    if (!fromPath) return withSetCookies(proxied, previewCookieUpgrade(carried));
    // Pin the token on the entry request. A 101 carries no settable headers, and a WS
    // handshake is never the entry request anyway (the page loads first).
    const res = new Response(proxied.body, proxied);
    res.headers.append('Set-Cookie', previewCookieHeader(token));
    return res;
  } catch {
    return new Response('Preview container unavailable.', { status: 502 });
  }
}
