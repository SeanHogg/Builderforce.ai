/**
 * The `/demo` doors and the marketing funnel behind them.
 *
 *  - `startDemoSession(persona)` signs the visitor in to one of the five seeded
 *    DEMO ACCOUNTS (`POST /api/demo/session`): a real, short-lived session on a
 *    shared server workspace full of demo data. The workspaces are wiped and
 *    reseeded weekly (operation `demo-reseed`), so a visitor's changes are
 *    temporary. A signed-out visitor who is NOT in a demo sees each
 *    destination's marketing teaser instead — never sample data in the browser.
 *  - `trackDemoEvent` attaches the persona to a journey event and hands it to
 *    `visitorJourney`.
 *  - `submitSalesLead` posts a "book a demo" / exit-intent lead.
 */
import { apiRequest, apiRequestStream } from './apiClient';
import { AUTH_API_URL, persistSession } from './auth';
import type { AuthUser, Tenant } from './types';
import { getVisitorId } from './visitor';
import { trackVisitorEvent } from './visitorJourney';


export type DemoPersona = 'ai-team' | 'insights' | 'pmo' | 'talent' | 'governance';

export const DEMO_PERSONAS: DemoPersona[] = ['ai-team', 'insights', 'pmo', 'talent', 'governance'];

interface DemoSessionResponse {
  persona: DemoPersona;
  entryPath: string;
  webToken: string;
  tenantToken: string;
  user: { id: number | string; email: string; username?: string; displayName?: string };
  tenant: { id: number | string; name: string; slug: string; role: string };
}

/**
 * Sign in to the persona's demo account and return where it opens.
 *
 * The caller does a full-page navigation to `entryPath` so the AuthProvider
 * rehydrates the stored session, the same way the OAuth return does. Throws an
 * ApiRequestError with the server's code (`demo_limit_reached`, `demo_disabled`, …).
 */
export async function startDemoSession(persona: DemoPersona): Promise<{ entryPath: string }> {
  // The visitor holds no credential yet; the statuses below are the door's own
  // error state (DemoShowcase), not a support toast. The thrown ApiRequestError
  // carries the server's code (`demo_limit_reached`, `demo_disabled`, …).
  const data = await apiRequest<DemoSessionResponse>('/api/demo/session', {
    method: 'POST',
    auth: 'none',
    baseUrl: AUTH_API_URL,
    body: JSON.stringify({ persona, visitorId: getVisitorId() }),
    expectedErrors: [400, 429, 503],
  });
  const user: AuthUser = {
    id: String(data.user.id),
    email: data.user.email,
    name: data.user.displayName ?? data.user.username ?? data.user.email,
    isSuperadmin: false,
    accountType: 'standard',
    accountTypeSelected: true,
  };
  const tenant: Tenant = {
    id: String(data.tenant.id),
    name: data.tenant.name,
    slug: data.tenant.slug,
    role: data.tenant.role,
  };
  persistSession(data.webToken, user, data.tenantToken, tenant);
  return { entryPath: data.entryPath };
}

// ---------------------------------------------------------------------------
// Funnel telemetry.
//
// The demo's funnel is one persona-shaped slice of the SITE's journey, not a
// separate stream — so it records through `visitorJourney`, which owns the visit
// token, the batching and the endpoint. This file used to carry its own copy of
// all three, which is how the demo ended up as the only surface on the platform
// whose navigation was measured.
//
// This wrapper exists only to attach the persona; a caller that has no persona
// should use `visitorJourney` directly. The only door that fires it unloads the
// page right after, so it fires immediately — `visitorJourney` owns the batching
// and the page-hide flush for everything that stays on the page.
// ---------------------------------------------------------------------------

export interface DemoEventInput {
  kind: string;
  persona?: DemoPersona | null;
  path?: string;
  metadata?: Record<string, unknown>;
  occurredAt?: string;
}

/** Fire one demo funnel event immediately (best-effort). */
export function trackDemoEvent(event: DemoEventInput): void {
  trackVisitorEvent(event);
}

// ---------------------------------------------------------------------------
// Book-a-demo / sales lead capture.
// ---------------------------------------------------------------------------

export interface SalesLeadInput {
  name: string;
  email: string;
  company?: string;
  interest?: string;
  message?: string;
  source: string;
}

export async function submitSalesLead(input: SalesLeadInput): Promise<void> {
  const visitorId = getVisitorId();
  // The locale header comes from the shared transport now — no per-call copy.
  const res = await apiRequestStream('/api/demo/leads', {
    method: 'POST',
    auth: 'none',
    body: JSON.stringify({ ...input, visitorId }),
    expectedErrors: [400, 429],
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new Error(body.error ?? body.code ?? `lead_failed_${res.status}`);
  }
}
