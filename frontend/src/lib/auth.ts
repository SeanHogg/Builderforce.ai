/**
 * The stored session — tokens, the signed-in user, the selected workspace, and
 * the one way back to sign-in.
 *
 * This module makes NO network request. The calls that used to live here were
 * split by the one property that decides how they may travel:
 *
 *   - `auth/credentials` — login, register, email verification, the magic link
 *     and the web→tenant token exchange. They run BEFORE a session exists (or in
 *     the same tick one is issued), so they genuinely cannot use `apiRequest`:
 *     its 401 handling would bounce a failed sign-in off the page reporting it.
 *     They are the only auth code the transport guard exempts.
 *   - `auth/session` (profile, onboarding, linked accounts, workspaces) and
 *     `auth/members` (the workspace roster and invitations) run WITH a session,
 *     so they go through `apiRequest` like everything else and get the emulation
 *     token, the locale header, the typed 402 and the 401 redirect. They used to
 *     sit under the same exemption as login, which is how a superadmin emulating
 *     a tenant was shown their OWN members.
 */

import type { AuthUser, Tenant } from './types';
import { API_ORIGIN } from './apiOrigin';
import { isSafeRelativePath } from './safeRedirect';
import { decodeTokenClaims, tenantIdFromToken } from './tokenClaims';
import { startClientCacheSession } from '@/infrastructure/http/readThrough';

export const AUTH_API_URL = API_ORIGIN;
/** Fired in the tab that replaced the stored session tokens. */
export const SESSION_RENEWED_EVENT = 'bf:session-renewed';

// ---------------------------------------------------------------------------
// Storage helpers (localStorage)
// ---------------------------------------------------------------------------

const WEB_TOKEN_KEY = 'bf_web_token';
const TENANT_TOKEN_KEY = 'bf_tenant_token';
const USER_KEY = 'bf_user';
const TENANT_KEY = 'bf_tenant';
const LAST_PROJECT_KEY = 'bf_last_project_id';

/**
 * Is this storage key part of the session? Another window writing one of these
 * (a sign-in pop-up, a sign-out in another tab) is a session change this window
 * must pick up. `null` is a whole-storage clear.
 */
export function isSessionStorageKey(key: string | null): boolean {
  return key === null || key === WEB_TOKEN_KEY || key === TENANT_TOKEN_KEY || key === USER_KEY || key === TENANT_KEY;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function getStoredWebToken(): string | null {
  if (!isBrowser()) return null;
  return localStorage.getItem(WEB_TOKEN_KEY);
}

// ---------------------------------------------------------------------------
// Embed-mode auth bridge
//
// When BuilderForce runs inside an <BuilderForceEmbed> iframe, the tenant JWT is
// handed over by the host via postMessage (never localStorage). useEmbedFrame
// calls setEmbedAuth(token); the rest of the auth path is unchanged because
// getStoredTenantToken() + handleApiUnauthorized() consult this override here —
// one place, so embedded and standalone modes share a single auth flow.
// ---------------------------------------------------------------------------

let embedTenantToken: string | null = null;

/**
 * Set/clear the embed-handed tenant token. Passing null exits embed mode. A change is announced (`bfembed:auth`) once the caller is
 * done: a host hands the token over while it renders, and what reads it may not be told in the middle of that.
 */
export function setEmbedAuth(token: string | null): void {
  if (token === embedTenantToken) return;
  embedTenantToken = token;
  followSession();
  if (isBrowser()) queueMicrotask(() => window.dispatchEvent(new CustomEvent('bfembed:auth')));
}

export function isEmbedMode(): boolean {
  return embedTenantToken !== null;
}

export function getStoredTenantToken(): string | null {
  if (embedTenantToken) return embedTenantToken;
  if (!isBrowser()) return null;
  return localStorage.getItem(TENANT_TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  if (!isBrowser()) return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

/**
 * Patch the stored user in place.
 *
 * The persisted copy is what the top bar, the sidebar and the footer roster
 * read, so a write that changes an identity field has to land here too or the
 * shell keeps showing the old value until the next sign-in. One helper rather
 * than a `localStorage.setItem(USER_KEY, …)` at each writer — the key is private
 * to this module for exactly that reason.
 */
export function patchStoredUser(patch: Partial<AuthUser>): AuthUser | null {
  if (!isBrowser()) return null;
  const current = getStoredUser();
  if (!current) return null;
  const next = { ...current, ...patch };
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(next));
  } catch {
    // Quota / private mode — the server copy is authoritative and the next
    // /api/auth/me read restores it.
  }
  return next;
}

/**
 * The selected workspace. In embed mode it is the one the host's token names, and only that: what this browser stored
 * belongs to somebody else's session. The token carries no name for it, so `name` is empty there.
 */
export function getStoredTenant(): Tenant | null {
  if (embedTenantToken) {
    const id = tenantIdFromToken(embedTenantToken);
    const { role } = decodeTokenClaims(embedTenantToken);
    return id === null ? null : { id, name: '', ...(role ? { role } : {}) };
  }
  if (!isBrowser()) return null;
  try {
    const raw = localStorage.getItem(TENANT_KEY);
    return raw ? (JSON.parse(raw) as Tenant) : null;
  } catch {
    return null;
  }
}

/**
 * The default workspace this browser held before the default moved onto the
 * account (2026.10.7), handed over ONCE: read and removed, so the account
 * copy is the only one from then on.
 */
export function takeLegacyDefaultTenantId(): string | null {
  if (!isBrowser()) return null;
  try {
    const id = localStorage.getItem('bf_default_tenant_id');
    if (id !== null) localStorage.removeItem('bf_default_tenant_id');
    return id;
  } catch {
    return null;
  }
}

export function persistLastProjectId(projectId: string): void {
  if (!isBrowser()) return;
  localStorage.setItem(LAST_PROJECT_KEY, projectId);
}

export function persistSession(
  webToken: string,
  user: AuthUser,
  tenantToken?: string,
  tenant?: Tenant
): void {
  if (!isBrowser()) return;
  const secure = window.location?.protocol === 'https:' ? '; Secure' : '';
  localStorage.setItem(WEB_TOKEN_KEY, webToken);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  document.cookie = `bf_web_token=${webToken}; path=/; SameSite=Lax${secure}`;
  if (tenantToken) {
    localStorage.setItem(TENANT_TOKEN_KEY, tenantToken);
    document.cookie = `bf_tenant_token=${tenantToken}; path=/; SameSite=Lax${secure}`;
  }
  if (tenant) localStorage.setItem(TENANT_KEY, JSON.stringify(tenant));
  followSession();
}

/** Replace ONLY the stored web token (a background renewal) — user and workspace stay as they are. */
export function persistWebToken(webToken: string): void {
  if (!isBrowser()) return;
  const secure = window.location?.protocol === 'https:' ? '; Secure' : '';
  localStorage.setItem(WEB_TOKEN_KEY, webToken);
  document.cookie = `bf_web_token=${webToken}; path=/; SameSite=Lax${secure}`;
}

export function persistTenantSession(tenantToken: string, tenant: Tenant): void {
  if (!isBrowser()) return;
  const secure = window.location?.protocol === 'https:' ? '; Secure' : '';
  localStorage.setItem(TENANT_TOKEN_KEY, tenantToken);
  localStorage.setItem(TENANT_KEY, JSON.stringify(tenant));
  document.cookie = `bf_tenant_token=${tenantToken}; path=/; SameSite=Lax${secure}`;
  followSession();
}

/** Past date for cookie expiry so the browser removes the cookie. */
const COOKIE_EXPIRE = 'Thu, 01 Jan 1970 00:00:00 GMT';

const sessionClearHooks = new Set<() => void>();

/**
 * Register cleanup that must run whenever the session ends (sign-out or a 401).
 * `clearSession` is the single exit, so per-user caches register here instead of
 * every logout caller remembering them. Hooks run BEFORE the stored user is removed,
 * so they can still read who is signing out.
 */
export function onSessionCleared(hook: () => void): () => void {
  sessionClearHooks.add(hook);
  return () => { sessionClearHooks.delete(hook); };
}

export function clearSession(): void {
  if (!isBrowser()) return;
  for (const hook of sessionClearHooks) {
    try { hook(); } catch { /* a failing cleanup must not block sign-out */ }
  }
  localStorage.removeItem(WEB_TOKEN_KEY);
  localStorage.removeItem(TENANT_TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(TENANT_KEY);
  localStorage.removeItem(LAST_PROJECT_KEY);
  // Clear cookies (path and expires required for reliable removal)
  document.cookie = `bf_web_token=; path=/; expires=${COOKIE_EXPIRE}; Max-Age=0`;
  document.cookie = `bf_tenant_token=; path=/; expires=${COOKIE_EXPIRE}; Max-Age=0`;
  followSession();
}

// ---------------------------------------------------------------------------
// Whose answers the client cache holds
// ---------------------------------------------------------------------------

/** The workspace requests are answered for, and the person who asks. A renewed token names the same two. */
function sessionIdentity(): string {
  try {
    const workspace = tenantIdFromToken(getStoredTenantToken()) ?? getStoredTenant()?.id ?? '';
    const person = embedTenantToken ? decodeTokenClaims(embedTenantToken).sub : getStoredUser()?.id;
    return `${workspace}|${person ?? ''}`;
  } catch {
    // error-logging: a browser that refuses its storage holds no session, and whoever asks for one there reports it.
    return '|';
  }
}

let followedIdentity = sessionIdentity();

/** Called after every write of the session: the client cache starts afresh when it is another workspace's or person's. */
function followSession(): void {
  const identity = sessionIdentity();
  if (identity === followedIdentity) return;
  followedIdentity = identity;
  startClientCacheSession();
}

// Another tab's sign-in, sign-out or switch of workspace is this tab's too.
if (isBrowser()) window.addEventListener?.('storage', ({ key }) => { if (isSessionStorageKey(key)) followSession(); });

/**
 * THE way back in — `/login` carrying where the person was going.
 *
 * Fifteen call sites hand-built this string, and the hand-built ones disagreed:
 * some encoded `next`, some did not, and an un-encoded path with a query string
 * (`/create/x?share=1`) lost everything after the `&` on the round trip. One
 * spelling, encoded once, so a sign-in never silently drops the destination.
 */
export function signInHref(next?: string): string {
  const target = next ?? (isBrowser() ? window.location.pathname + window.location.search : '');
  return target ? `/login?next=${encodeURIComponent(target)}` : '/login';
}

/**
 * THE way IN — `/register` carrying where the person was standing.
 *
 * The sibling of `signInHref`, and here for the same reason: a guest is offered an
 * account from more than one surface (the header CTA once this browser holds a local
 * board, the canvas account gate, the guest wall), and every one of them has to bring
 * the visitor back to the work they were doing. Hand-built `/register?next=…` strings
 * disagreed about encoding exactly the way the login ones did.
 *
 * Claiming a local board does NOT depend on this — `claimPendingDrafts` works off the
 * local-draft index precisely so a dropped `next` is never data loss — but landing back
 * on the board you were keeping is the difference between "kept" and "kept somewhere".
 */
export function registerHref(next?: string, intent?: string): string {
  const target = next ?? (isBrowser() ? window.location.pathname + window.location.search : '');
  const params = new URLSearchParams();
  if (target) params.set('next', target);
  // What the person came to DO — `startup` lists a company. The register page
  // reads it to pick its marketing panel and its landing, so a CTA carries its
  // intent through sign-up instead of dropping the person on a dashboard.
  if (intent) params.set('intent', intent);
  const query = params.toString();
  return query ? `/register?${query}` : '/register';
}

/**
 * What a person was on their way to DO when the product asked them to sign up —
 * `next` (where) plus `intent` (what, e.g. `install:insights`).
 */
export interface ResumableIntent {
  next?: string | null;
  intent?: string | null;
}

/** Anything with `get(name)`: `URLSearchParams` and Next's `ReadonlyURLSearchParams`. */
export interface IntentParams {
  get(name: string): string | null;
}

/** The intent a page arrived with (`?next=…&intent=…`). */
export function readIntent(params: IntentParams): ResumableIntent {
  return { next: params.get('next'), intent: params.get('intent') };
}

/**
 * THE way back to an interrupted intent — sign-up, email verification and the
 * workspace choice all finish here, so a buyer who clicked "Start free" lands on
 * the set-up page rather than the dashboard.
 *
 * The intent is folded INTO the returned path (`/apps/insights/setup?intent=…`),
 * so every later hop that only carries `next` — the `/tenants?next=` workspace
 * picker, the OAuth round trip, `useRequireSession`'s redirect — keeps it without
 * knowing it exists. Unsafe destinations (another origin, `//host`, a scheme) fall
 * back, the same rule as `safeRedirectPath`.
 */
export function resumeIntent(intent: ResumableIntent | null | undefined, fallback = '/dashboard'): string {
  const next = intent?.next;
  const path = isSafeRelativePath(next) ? next : fallback;
  const what = intent?.intent?.trim();
  if (!what || !path) return path;
  const hashAt = path.indexOf('#');
  const base = hashAt >= 0 ? path.slice(0, hashAt) : path;
  const hash = hashAt >= 0 ? path.slice(hashAt) : '';
  const queryAt = base.indexOf('?');
  const params = new URLSearchParams(queryAt >= 0 ? base.slice(queryAt + 1) : '');
  if (params.has('intent')) return path;
  params.set('intent', what);
  return `${queryAt >= 0 ? base.slice(0, queryAt) : base}?${params.toString()}${hash}`;
}

/** The workspace picker, coming back to the interrupted intent once a workspace is chosen. */
export function workspaceChoiceHref(intent: ResumableIntent | null | undefined): string {
  const target = resumeIntent(intent, '');
  return target ? `/tenants?next=${encodeURIComponent(target)}` : '/tenants';
}

// ---------------------------------------------------------------------------
// Centralized 401 (invalid/expired token) handling — redirect to login
// ---------------------------------------------------------------------------

/**
 * Call when an API response is 401 and we had sent a token.
 * Clears session and redirects to /login?next=currentPath so the user can re-authenticate.
 * Use only in the browser; throws on server.
 */
export function handleApiUnauthorized(): never {
  // In an embed iframe we can't redirect to /login (cross-origin). Drop the
  // stale token and ask the host to re-auth; the embed page surfaces this.
  if (embedTenantToken !== null) {
    embedTenantToken = null;
    followSession();
    if (isBrowser()) window.dispatchEvent(new CustomEvent('bfembed:unauthorized'));
    throw new Error('Embed session expired');
  }
  if (!isBrowser()) {
    throw new Error('Unauthorized');
  }
  clearSession();
  window.location.href = signInHref();
  throw new Error('Session expired');
}

/**
 * If response is 401 and we had sent a bearer token, clear session and redirect to login.
 * Call this after any authenticated fetch so all API paths behave the same.
 */
export function checkUnauthorizedAndRedirect(
  response: Response,
  hadToken: boolean
): void {
  if (response.status === 401 && hadToken) {
    handleApiUnauthorized();
  }
}
