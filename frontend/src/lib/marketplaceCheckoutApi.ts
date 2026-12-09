/**
 * Marketplace commerce client — gigs (a ticket published as hireable work) and the paid
 * workforce-agent checkout. Split out of `builderforceApi.ts`; same transport
 * (`apiClient.apiRequest`), so auth, emulation and locale headers are unchanged.
 */

import { apiRequest } from './apiClient';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

// ---------------------------------------------------------------------------
// Gigs — a ticket, published as hireable work
// ---------------------------------------------------------------------------

/**
 * A gig is published FROM AN EXISTING TICKET, not authored on a form.
 *
 * That is why the storefront's "Publish a listing" under Talent → Gigs opens a
 * board picker rather than a slug/version/repo form: the server derives the
 * scope, the title and the requirements from the work item, so there is nothing
 * for a form to collect that the ticket does not already say better.
 */
export interface GigPosting {
  id: string;
  title: string;
  status: string;
  postingType: string;
  engagementType: string | null;
  visibility: string;
  sourceTicketId: number | null;
  projectId: number | null;
  rateMinCents: number | null;
  rateMaxCents: number | null;
  /** The WHOLE-JOB total for fixed-price work (0985). Never a rate: `rateMin`/`rateMax`
   *  are a per-hour band, and `engagementType` says which of the two to read. */
  budgetTotalCents?: number | null;
  experienceLevel?: string | null;
  projectLength?: string | null;
  discipline?: string | null;
  specialty?: string | null;
  screeningQuestions?: Array<{ id: string; prompt: string; type: string; required: boolean }>;
  attachments?: Array<{ id: string; key: string; name: string; mime: string | null; size: number }>;
  createdAt: string | null;
}

export const gigMarketplaceApi = {
  publish: (input: {
    ticketId: number;
    rateMinCents?: number | null;
    rateMaxCents?: number | null;
    /** Fixed-price TOTAL. The API refuses it on hourly work rather than storing a number
     *  whose unit contradicts the posting's shape. */
    budgetTotalCents?: number | null;
    currency?: string;
    visibility?: 'public' | 'private';
    postingType?: string;
    engagementType?: string;
    discipline?: string;
    specialty?: string;
    experienceLevel?: string;
    projectLength?: string;
    requirements?: string;
    screeningQuestions?: Array<{ id?: string; prompt: string; type: string; required: boolean }>;
  }): Promise<{ jobId: string; posting: GigPosting | null; reused?: boolean }> =>
    apiRequest('/api/marketplace/publish', {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(input),
    }),

  unpublish: (ticketId: number): Promise<void> =>
    apiRequest('/api/marketplace/unpublish', {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ ticketId }),
    }).then(() => undefined),
};

// ---------------------------------------------------------------------------
// Marketplace agent checkout — paying for a priced workforce agent
// ---------------------------------------------------------------------------

/**
 * `ide_agents.price_cents` was decoration until now: hire recorded a row and
 * bumped a counter without ever reading the price. These three calls are the
 * paid path that replaced that, and they mirror the knowledge-listing checkout
 * exactly — start, come back, then acquire.
 *
 * `startCheckout` returns ONE of three shapes and the caller must branch on all
 * three: `{ free: true }` (nothing to pay — go straight to hire),
 * `{ purchased: true }` (this workspace already bought it — likewise), or
 * `{ checkoutUrl }` (send the browser to the processor).
 */
export interface AgentCheckoutStart {
  free?: boolean;
  purchased?: boolean;
  checkoutUrl?: string;
}

export interface AgentPurchaseRecord {
  purchaseId: number;
  agentId: string;
  priceCents: number;
  /** Zero while the seller is under the platform's lifetime take-rate threshold. */
  commissionCents: number;
  sellerCents: number;
}

/** What `POST /hire` answers with when the agent is priced and unpaid (402). */
export interface AgentPurchaseRequired {
  error: string;
  checkoutRequired: true;
  priceCents: number;
}

export const agentCheckoutApi = {
  /**
   * Ask for a hosted payment page. `returnUrl` is where the processor sends the
   * buyer back; only its origin and path survive — the server re-attaches the
   * agent id and the session placeholder itself, so a return url cannot smuggle
   * a query string through the processor.
   */
  startCheckout: (agentId: string, returnUrl: string, buyerEmail?: string): Promise<AgentCheckoutStart> =>
    apiRequest<AgentCheckoutStart>(`/api/workforce/agents/${encodeURIComponent(agentId)}/checkout`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ returnUrl, ...(buyerEmail ? { buyerEmail } : {}) }),
    }),

  /**
   * Settle the session the processor redirected back with. Grants nothing on its
   * own authority: the server re-reads the session FROM the processor first.
   */
  completeCheckout: (agentId: string, checkoutSessionId: string): Promise<{ purchased: true; purchase: AgentPurchaseRecord }> =>
    apiRequest(`/api/workforce/agents/${encodeURIComponent(agentId)}/checkout/complete`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ checkoutSessionId }),
    }),

  /**
   * Acquire the agent into this workspace. 402s with {@link AgentPurchaseRequired}
   * when the agent is priced and this workspace has not paid, which is the signal
   * to call {@link agentCheckoutApi.startCheckout}. On success the response carries
   * `agent_handle`: the handle of the workspace identity the hire PROVISIONED, which is what
   * makes the agent assignable and dispatchable here rather than merely counted.
   */
  hire: (agentId: string): Promise<{ id: string; name: string; agent_handle: number | null }> =>
    apiRequest(`/api/workforce/agents/${encodeURIComponent(agentId)}/hire`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({}),
    }),
};
