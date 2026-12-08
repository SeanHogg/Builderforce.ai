/** Marketing / growth / compliance types for the admin API (visitors, leads, newsletter, release notes, legal, privacy). */

import type { ReleaseNoteStage } from './releaseNotesApi';

export interface AdminGuestSession {
  id: string;
  visitorId: string;
  guestChatCount: number;
  guestChatTokens: number;
  toolRuns: number;
  landingPath: string | null;
  referrer: string | null;
  converted: boolean;
  convertedUserId: string | null;
  convertedEmail: string | null;
  convertedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  isPaid: boolean;
  /** What they asked for. Derived server-side from `marketing_session_prompts` —
   *  never a column on the lead row, so it cannot drift from the prompts. */
  promptCount: number;
  firstPrompt: string | null;
  lastPrompt: string | null;
  lastPromptAt: string | null;
  lastSurface: string | null;
}

/** The funnel in five numbers, above the leads list. */
export interface AdminGuestFunnelSummary {
  sessions: number;
  sessionsWithPrompt: number;
  prompts: number;
  registered: number;
  paid: number;
  conversionPct: number;
}

export interface AdminGuestSessionsPage {
  summary: AdminGuestFunnelSummary;
  sessions: AdminGuestSession[];
}

/** One prompt in a visitor's history — the drill-in. */
export interface AdminGuestPrompt {
  id: string;
  prompt: string;
  surface: string;
  sessionRef: string | null;
  mode: string | null;
  createdAt: string;
}

/** A superadmin message to visitors, and how it performed. */
export interface AdminBroadcast {
  id: number;
  key: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'critical';
  ctaLabel: string | null;
  ctaHref: string | null;
  dismissible: boolean;
  status: 'draft' | 'live' | 'archived';
  audience: { scope: 'all' | 'guest' | 'registered' | 'paid'; visitorIds: string[]; minPrompts: number };
  startsAt: string | null;
  endsAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  impressions: number;
  clicks: number;
  dismissals: number;
  reach: number;
  clickThroughPct: number;
}

/** The vocabulary the server offers, so the composer never hard-codes a second copy. */
export interface AdminBroadcastVocabulary {
  tones: readonly AdminBroadcast['tone'][];
  statuses: readonly AdminBroadcast['status'][];
  scopes: readonly AdminBroadcast['audience']['scope'][];
  maxVisitorIds: number;
}

export interface AdminBroadcastPage {
  broadcasts: AdminBroadcast[];
  vocabulary: AdminBroadcastVocabulary;
}

/** The writable half of a broadcast. */
export type AdminBroadcastInput = Partial<Pick<AdminBroadcast,
  'message' | 'tone' | 'ctaLabel' | 'ctaHref' | 'dismissible' | 'status' | 'audience' | 'startsAt' | 'endsAt'>>;

/** One step in the anonymous funnel. Mirrors `VisitorFlowNode` on the server. */
export interface AdminVisitorFlowNode {
  id: string;
  kind: 'prompt' | 'page' | 'error' | 'exit' | 'converted';
  label: string;
  visitors: number;
  events: number;
  /** Visitors whose visit ENDED here — the leak, per step. */
  exits: number;
  medianStepIndex: number;
}

/** One transition between steps. The leak lives here, not on a stage count. */
export interface AdminVisitorFlowEdge {
  from: string;
  to: string;
  visitors: number;
  events: number;
}

export interface AdminVisitorFlow {
  nodes: AdminVisitorFlowNode[];
  edges: AdminVisitorFlowEdge[];
  totals: {
    visitors: number;
    visits: number;
    returningVisitors: number;
    visitsWithPrompt: number;
    visitsWithError: number;
    convertedVisitors: number;
  };
  windowDays: number;
  /** The scan hit its ceiling — the graph is of the most recent slice. */
  truncated: boolean;
}

export interface AdminVisitorJourneyStep {
  at: string;
  kind: string;
  path: string | null;
  prompt: string | null;
  metadata: Record<string, unknown> | null;
}

export interface AdminVisitorVisit {
  visitId: string | null;
  startedAt: string;
  endedAt: string;
  durationMs: number | null;
  steps: AdminVisitorJourneyStep[];
}

export interface AdminVisitorJourney {
  visitorId: string;
  visits: AdminVisitorVisit[];
  totals: { visits: number; pageViews: number; prompts: number; errors: number };
}

export type SalesLeadStatus = 'new' | 'contacted' | 'qualified' | 'closed';

export interface AdminSalesLead {
  id: string;
  name: string;
  email: string;
  company: string | null;
  interest: string | null;
  message: string | null;
  source: string | null;
  locale: string | null;
  visitorId: string | null;
  status: SalesLeadStatus;
  createdAt: string;
}

export interface LegalDocument {
  documentType: 'terms' | 'privacy';
  version: string;
  title: string;
  content: string;
  publishedAt: string;
}

export interface AdminLegalCurrent {
  terms: LegalDocument;
  privacy: LegalDocument;
}

export interface LegalDocVersion {
  id: number;
  documentType: 'terms' | 'privacy';
  version: string;
  title: string;
  content: string;
  changeKind: 'publish' | 'amend' | 'draft';
  changedBy: string | null;
  createdAt: string;
}

export interface AdminNewsletterSubscriber {
  id: number;
  userId: string | null;
  email: string;
  firstName: string | null;
  lastName: string | null;
  source: string;
  status: 'subscribed' | 'unsubscribed' | 'suppressed';
  subscribedAt: string | null;
  unsubscribedAt: string | null;
  unsubscribeReason: string | null;
  lastCommunicationAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  userDisplayName?: string | null;
  userUsername?: string | null;
}

export interface AdminNewsletterTemplate {
  id: number;
  name: string;
  slug: string;
  subject: string;
  preheader: string | null;
  bodyMarkdown: string;
  isActive: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export type AdminReleaseNoteCategory = 'new' | 'improvement' | 'fix';

export interface AdminReleaseNote {
  id: string;
  version: string;
  title: string;
  body: string | null;
  category: string;
  stage: string;
  betaOptIn: boolean;
  betaTerms: string | null;
  stageEndsAt: string | null;
  publishedAt: string | null;
  emailedAt: string | null;
  /** People currently IN this beta — 0 for anything not opened for enrolment. */
  participants: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminReleaseNoteInput {
  version: string;
  title: string;
  body?: string | null;
  category?: AdminReleaseNoteCategory;
  stage?: ReleaseNoteStage;
  betaOptIn?: boolean;
  betaTerms?: string | null;
  /** ISO date — "scheduled for release" on a beta, sunset date on a sunset. */
  stageEndsAt?: string | null;
  publish?: boolean;
}

export interface ReleaseDigestResult {
  notes: number;
  recipients: number;
  sent: number;
  suppressed: number;
  failed: number;
}

export interface AdminNewsletterEvent {
  id: number;
  eventType: string;
  metadata: string | null;
  createdAt: string | null;
  subscriberId: number;
  email: string;
  templateId: number | null;
  templateName: string | null;
  templateSlug: string | null;
}

export interface AdminPrivacyRequest {
  id: number;
  userId: string | null;
  email: string;
  requestType: 'ccpa' | 'gdpr';
  status: 'pending' | 'completed' | 'closed';
  details: string | null;
  resolution: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  closedAt: string | null;
}
