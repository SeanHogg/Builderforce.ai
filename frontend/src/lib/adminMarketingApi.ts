/** Visitors, broadcasts, sales leads, legal, newsletter, release notes, privacy. Spread onto `adminApi`. */

import { adminRequest } from './apiClient';
import { adminQuery, adminSend } from './adminHttp';
import type {
  AdminBroadcast, AdminBroadcastInput, AdminBroadcastPage, AdminGuestPrompt, AdminGuestSessionsPage,
  AdminLegalCurrent, AdminNewsletterEvent, AdminNewsletterSubscriber, AdminNewsletterTemplate,
  AdminPrivacyRequest, AdminReleaseNote, AdminReleaseNoteInput, AdminSalesLead, AdminVisitorFlow,
  AdminVisitorJourney, LegalDocument, LegalDocVersion, ReleaseDigestResult, SalesLeadStatus,
} from './adminApiTypesMarketing';

type LegalDocType = 'terms' | 'privacy';

export const adminMarketingApi = {
  async guestSessions(): Promise<AdminGuestSessionsPage> {
    return adminRequest<AdminGuestSessionsPage>('/api/admin/guest-sessions');
  },

  /** One visitor's prompts, newest first. */
  async guestPrompts(visitorId: string): Promise<AdminGuestPrompt[]> {
    const res = await adminRequest<{ prompts: AdminGuestPrompt[] }>(`/api/admin/guest-sessions/${encodeURIComponent(visitorId)}`);
    return res.prompts;
  },

  /** Erase everything a visitor typed. Personal data keyed by an opaque visitor
   *  id, which no account deletion would ever reach — so this is the actioning
   *  half of a privacy request that names one. Returns how many rows went. */
  async forgetGuestPrompts(visitorId: string): Promise<number> {
    const res = await adminSend<{ erased: number }>('DELETE', `/api/admin/guest-sessions/${encodeURIComponent(visitorId)}/prompts`);
    return res.erased;
  },

  // Platform broadcasts: the channel to visitors who have no workspace to reach them
  // through. Writes publish immediately — the server drops its delivery caches and
  // pushes one frame to the shared relay room, so an open tab shows the banner.
  async broadcasts(): Promise<AdminBroadcastPage> {
    return adminRequest<AdminBroadcastPage>('/api/admin/broadcasts');
  },
  async createBroadcast(input: AdminBroadcastInput): Promise<AdminBroadcast> {
    const res = await adminSend<{ broadcast: AdminBroadcast }>('POST', '/api/admin/broadcasts', input);
    return res.broadcast;
  },
  async updateBroadcast(id: number, patch: AdminBroadcastInput): Promise<void> {
    await adminSend('PATCH', `/api/admin/broadcasts/${id}`, patch);
  },
  async deleteBroadcast(id: number): Promise<void> {
    await adminSend('DELETE', `/api/admin/broadcasts/${id}`);
  },

  // Demo-account conversion funnel + book-a-demo pipeline (migration 0360).
  /** The anonymous funnel as a directed graph over a trailing window. */
  async visitorFlow(days: number): Promise<AdminVisitorFlow> {
    return adminRequest<AdminVisitorFlow>(`/api/admin/visitor-flow${adminQuery({ days })}`);
  },
  /** One visitor's journey — the evidence behind a number in the graph. */
  async visitorJourney(visitorId: string): Promise<AdminVisitorJourney> {
    return adminRequest<AdminVisitorJourney>(`/api/admin/visitor-flow/${encodeURIComponent(visitorId)}`);
  },
  async salesLeads(status?: SalesLeadStatus): Promise<AdminSalesLead[]> {
    const res = await adminRequest<{ leads: AdminSalesLead[] }>(`/api/admin/sales-leads${adminQuery({ status })}`);
    return res.leads;
  },
  async updateSalesLead(id: string, status: SalesLeadStatus): Promise<void> {
    await adminSend('PATCH', `/api/admin/sales-leads/${id}`, { status });
  },

  // Legal
  async legalCurrent(): Promise<AdminLegalCurrent> {
    return adminRequest<AdminLegalCurrent>('/api/admin/legal/current');
  },
  /** Full publish + amend audit trail (newest first); scope with docType. */
  async legalHistory(docType?: LegalDocType): Promise<LegalDocVersion[]> {
    const res = await adminRequest<{ versions: LegalDocVersion[] }>(`/api/admin/legal/history${adminQuery({ docType })}`);
    return res.versions;
  },
  async publishLegal(docType: LegalDocType, data: { version: string; title?: string; content: string }): Promise<{ document: LegalDocument }> {
    return adminSend('POST', `/api/admin/legal/${docType}/publish`, data);
  },
  async amendLegal(docType: LegalDocType, data: { version?: string; title?: string; content: string }): Promise<{ document: LegalDocument }> {
    return adminSend('PATCH', `/api/admin/legal/${docType}`, data);
  },

  // Newsletter
  async newsletterSubscribers(params?: {
    status?: 'subscribed' | 'unsubscribed' | 'suppressed';
    q?: string;
    limit?: number;
  }): Promise<AdminNewsletterSubscriber[]> {
    const res = await adminRequest<{ subscribers: AdminNewsletterSubscriber[] }>(`/api/admin/newsletter/subscribers${adminQuery(params)}`);
    return res.subscribers;
  },
  async newsletterTemplates(): Promise<AdminNewsletterTemplate[]> {
    const res = await adminRequest<{ templates: AdminNewsletterTemplate[] }>('/api/admin/newsletter/templates');
    return res.templates;
  },
  async createNewsletterTemplate(data: {
    name: string;
    slug?: string;
    subject: string;
    preheader?: string;
    bodyMarkdown: string;
    isActive?: boolean;
  }): Promise<{ template: AdminNewsletterTemplate }> {
    return adminSend('POST', '/api/admin/newsletter/templates', data);
  },
  async newsletterEvents(limit = 300): Promise<AdminNewsletterEvent[]> {
    const res = await adminRequest<{ events: AdminNewsletterEvent[] }>(`/api/admin/newsletter/events${adminQuery({ limit: Math.min(limit, 1000) })}`);
    return res.events;
  },
  async trackNewsletterEvent(data: {
    subscriberEmail: string;
    templateId?: number | null;
    eventType: 'template_sent' | 'email_opened' | 'email_clicked';
    metadata?: string;
  }): Promise<{ ok: boolean }> {
    return adminSend('POST', '/api/admin/newsletter/events', data);
  },

  // Release notes — the platform changelog marketed to users (footer "What's new"
  // panel + weekly digest). Authoring is superadmin-only; the public GET is separate.
  async releaseNotes(): Promise<AdminReleaseNote[]> {
    const res = await adminRequest<{ releaseNotes: AdminReleaseNote[] }>('/api/release-notes/admin');
    return res.releaseNotes;
  },
  async createReleaseNote(data: AdminReleaseNoteInput): Promise<{ releaseNote: AdminReleaseNote }> {
    return adminSend('POST', '/api/release-notes', data);
  },
  async updateReleaseNote(id: string, data: Partial<AdminReleaseNoteInput>): Promise<{ releaseNote: AdminReleaseNote }> {
    return adminSend('PUT', `/api/release-notes/${id}`, data);
  },
  async deleteReleaseNote(id: string): Promise<{ ok: boolean }> {
    return adminSend('DELETE', `/api/release-notes/${id}`);
  },
  async sendReleaseDigest(): Promise<{ result: ReleaseDigestResult }> {
    return adminSend('POST', '/api/release-notes/send-digest');
  },
  /** Manually email ONE published note now; it then drops out of the weekly digest. */
  async sendReleaseNote(id: string): Promise<{ result: ReleaseDigestResult }> {
    return adminSend('POST', `/api/release-notes/${id}/send`);
  },

  // Privacy
  async privacyRequests(params?: { status?: string; type?: string; q?: string; limit?: number }): Promise<AdminPrivacyRequest[]> {
    const res = await adminRequest<{ requests: AdminPrivacyRequest[] }>(`/api/admin/privacy-requests${adminQuery(params)}`);
    return res.requests;
  },
  async updatePrivacyRequest(id: number, data: { status?: string; resolution?: string | null }): Promise<{ request: AdminPrivacyRequest }> {
    return adminSend('PATCH', `/api/admin/privacy-requests/${id}`, data);
  },
};
