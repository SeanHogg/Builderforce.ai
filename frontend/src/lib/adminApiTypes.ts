/**
 * Platform / operations types for the admin API (mirror api/admin routes). Marketing
 * types live in `adminApiTypesMarketing`, access types in `adminApiTypesAccess`;
 * `adminApi` re-exports all three so consumers import everything from `@/lib/adminApi`.
 */

import type { LlmModelStatus, VendorId } from './builderforceApi';
import type { PublicPricingPlan } from './publicPricing';
import type { OutcomeMetric, OutcomeMetricFamilyRef } from './outcomeMetrics';

export type { LlmModelStatus, VendorId };
export type {
  AdminUser, AdminTenant, AdminPlanState, AdminDirectoryQuery, AdminDirectoryPage,
  AdminManagedAgentHostRequest, ManagedAgentHostRequestStatus,
} from './adminDirectoryApi';
export type {
  AdminTenantApiKey,
  AdminMintedTenantApiKey,
  AdminTenantApiKeyUsageRow,
  AdminTenantApiKeyUsageResult,
} from './adminTenantKeysApi';
export type {
  AdminLlmTraceSummary,
  AdminLlmTraceAttempt,
  AdminLlmTraceDetail,
  LlmModelStat,
  LlmDailyStat,
  LlmFailoverStat,
  LlmUsageStats,
  VendorHealthStatus,
  VendorHealthModel,
  VendorHealthSnapshot,
  VendorHealthRow,
  LlmRatingBucket,
  LlmRatingLeader,
  LlmRatingSummary,
} from './adminLlmApi';

export interface AdminPricingDocument {
  currency: string;
  managedAgentHostMonthly: number;
  plans: PublicPricingPlan[];
}

export interface AdminDiscountCode {
  id: string;
  code: string;
  percentOff: number;
  applicablePlan: 'pro' | 'teams';
  billingCycle: 'monthly' | 'yearly';
  durationYears: number;
  isActive: boolean;
  redemptionCount: number;
  redeemedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminHealth {
  status: string;
  db: { ok: boolean; latencyMs: number };
  platform: {
    userCount: number;
    tenantCount: number;
    agentHostCount: number;
    executionCount: number;
    errorCount: number;
    paidTenantCount: number;
  };
  llm: {
    pool: number;
    models: LlmModelStatus[];
    free: LlmModelStatus[];
    pro: LlmModelStatus[];
    /** Always-on premium-fallback tail appended to every chain [1430]. */
    premiumFallback?: LlmModelStatus[];
  };
  timestamp: string;
}

export interface AdminCreationSessionInvitation {
  id: string;
  email: string;
  role: string;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
}

export interface AdminCreationSession {
  id: string;
  tenantId: number;
  tenantName: string;
  segmentId: string | null;
  title: string;
  status: string;
  revision: number | string;
  creatorEmail: string | null;
  objectCount: number;
  memberCount: number;
  createdAt: string;
  lastActivityAt: string;
  invitations: AdminCreationSessionInvitation[];
}

/** One shape for every surface that renders a value metric. */
export type AdminOutcomeMetric = OutcomeMetric;

export interface AdminOutcomeRollup {
  scope: 'platform' | 'tenant' | 'project';
  filters: { days: number; tenantId?: number; projectId?: number };
  period: { start: string; end: string; days: number };
  previousPeriod: { start: string; end: string };
  sampleSize: number;
  deliveredSessions: number;
  /** Sessions whose proof had its kill condition graded — the north star's numerator. */
  gradedSessions: number;
  /** Which definition set produced these numbers; quoted by any deck that uses them. */
  definitionVersion: string;
  northStarKey: string;
  families: OutcomeMetricFamilyRef[];
  metrics: AdminOutcomeMetric[];
  trends: Array<{ day: string; sessions: number; deliveries: number; graded: number }>;
  tenants: Array<{ tenantId: number; tenantName: string; sessions: number; deliveries: number; graded: number }>;
  projects: Array<{ projectId: number; projectName: string; tenantId: number; tenantName: string; sessions: number; deliveries: number; graded: number }>;
  generatedAt: string;
  privacy: { contentFree: true; minimumExternalCohort: number; externalClaimsEligible: boolean };
}

/** One account flagged by the pre-OTP review (`GET /api/admin/accounts/suspect`). */
export interface AdminSuspectAccount {
  id: string;
  email: string;
  username: string;
  createdAt: string;
  lastLoginAt: string | null;
  emailVerifiedAt: string | null;
  /** Verified in the same second it was created — the migration-0285 signature. */
  backfilledVerification: boolean;
  neverSignedIn: boolean;
  disposableDomain: boolean;
  tenantCount: number;
}

export interface AdminSystemTable {
  name: string;
  totalBytes: number;
  estimatedRows: number;
  insertsSinceStatsReset: number;
  updatesSinceStatsReset: number;
  deletesSinceStatsReset: number;
  lastAutovacuum: string | null;
  lastAnalyze: string | null;
}

export interface AdminSystemDatabase {
  name: 'primary' | 'transactional';
  ok: boolean;
  latencyMs: number;
  databaseName: string | null;
  totalBytes: number;
  /** Bytes the plan allows one Neon branch — what `totalBytes` is judged against. */
  ceilingBytes: number;
  /** totalBytes / ceilingBytes. */
  ratio: number;
  /** The storage-pressure sweep's own verdict on `ratio`: past `warn` it shortens every
   *  compressible retention window on its next nightly tick, and past `critical` it takes
   *  each of them to its declared floor. Sent by the server rather than re-derived in the
   *  UI so the panel and the sweep can never disagree about which one is in force. */
  tier: 'ok' | 'warn' | 'critical';
  tables: AdminSystemTable[];
  error?: string;
}

export interface AdminSystemHealth {
  timestamp: string;
  worker: {
    version: string;
    environment: string;
    bindings: Record<string, boolean>;
  };
  runtime: {
    agentHosts: number;
    onlineAgentHosts: number;
    activeExecutions: number;
    failedExecutions24h: number;
  };
  databases: AdminSystemDatabase[];
}

/** One zero-filled daily point (matches the API MetricPoint). */
export interface AdminMetricPoint { day: string; value: number; }

export interface AdminPlatformRollup {
  windowDays: number;
  totals: { newUsers: number; newTenants: number; tokens: number; spendUsd: number; errorEvents: number };
  series: {
    newUsers: AdminMetricPoint[];
    newTenants: AdminMetricPoint[];
    tokens: AdminMetricPoint[];
    spendUsd: AdminMetricPoint[];
    errorEvents: AdminMetricPoint[];
  };
}

export interface AdminError {
  id: number;
  /** Scope hint written by the reporter — not an enforced foreign key. */
  tenantId: number | null;
  method: string | null;
  path: string | null;
  /** Reporting module, e.g. `application/llm/builtinMcpService.ts`. */
  source: string | null;
  /** Reporting function within that module. */
  operation: string | null;
  /** true = intentionally caught, false = surfaced as an HTTP 500. */
  handled: boolean;
  /** Sanitized, secret-redacted context supplied at the call site. */
  context: Record<string, unknown>;
  message: string | null;
  stack: string | null;
  createdAt: string;
}

/** One source+operation fault in the error-log rollup. */
export interface AdminErrorGroup {
  source: string | null;
  operation: string | null;
  sampleMessage: string | null;
  sampleId: number;
  count: number;
  handledCount: number;
  unhandledCount: number;
  tenantCount: number;
  firstSeen: string;
  lastSeen: string;
}

export interface AdminErrorSummary {
  total: number;
  unhandled: number;
  handled: number;
  distinctFaults: number;
  windowHours: number | null;
  groups: AdminErrorGroup[];
}

export interface AdminErrorFilters {
  q?: string;
  source?: string;
  operation?: string;
  path?: string;
  handled?: boolean;
  tenantId?: number;
  sinceHours?: number;
  limit?: number;
  offset?: number;
}

export interface AdminErrorPage {
  errors: AdminError[];
  total: number;
  returned: number;
  offset: number;
  hasMore: boolean;
  summary: AdminErrorSummary;
  /** Distinct sources in the window — powers the source filter. */
  sources: string[];
}

export interface AdminEmailDeliveryFailure {
  id: number;
  recipient: string;
  deliveryType: string;
  provider: string;
  providerStatus: number | null;
  errorMessage: string;
  createdAt: string;
}

export interface AdminEmailDeliveryFailurePage {
  failures: AdminEmailDeliveryFailure[];
  total: number;
  returned: number;
  offset: number;
  hasMore: boolean;
  summary: {
    total: number;
    last24Hours: number;
    affectedRecipients: number;
    latestAt: string | null;
  };
  deliveryTypes: string[];
}

export type * from './adminApiTypesMarketing';
export type * from './adminApiTypesAccess';
