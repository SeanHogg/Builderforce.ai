import { invalidateActiveEngagements } from '../../application/activity/activeEngagements';
import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
/**
 * Freelancer marketplace routes — /api/freelancers/* and /api/engagements/*.
 *
 * A freelancer (users.account_type='freelancer') owns ONE for-hire profile
 * (skills / résumé / hourly rate) with a public-or-private visibility toggle.
 * Employers browse the marketplace and HIRE freelancers
 * across many tenants/projects via engagements (invite → interview → active →
 * terminate). Public browse is world-readable for `visibility='public'` profiles;
 * `private` profiles require any signed-in user.
 *
 * Self-management uses the WEB JWT (a freelancer may not belong to a tenant).
 * Employer engagement actions use the TENANT JWT (the hiring workspace).
 *
 * ── THE RÉSUMÉ (0471) ────────────────────────────────────────────────────────────
 * The résumé is a Canvas object this platform owns, not a third-party embed. Upload
 * extracts text server-side (PDF/DOCX included), structures it into JSON Resume, and
 * stores it as a revision family the person can name, restyle and branch. The routes
 * below own the PROFILE's view of that object; `application/resume/profileResume.ts`
 * owns its persistence.
 */
import { Hono } from 'hono';
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import {
  isResumeTemplateId,
  masterResumeRevision,
  projectPublicResumeFamily,
  type CanvasResumeDocument,
  type ResumePrivacy,
} from '@builderforce/creation-canvas-contract';
import { authMiddleware } from '../middleware/authMiddleware';
import { webAuthMiddleware } from '../middleware/webAuthMiddleware';
import { optionalWebUserId } from '../middleware/webAuthMiddleware';
import { bumpCacheVersion, getCacheVersion, getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { extractResumeText } from '../../application/career/resumeExtract';
import { requestDocuments } from '../../application/documents/requestDocuments';
import { resumeDocumentFromText } from '@builderforce/creation-canvas-contract';
import {
  readProfileResume,
  saveImportedResume,
  writeProfileResumeFamily,
} from '../../application/resume/profileResume';
import { resolveOwnWorkspaceTenantId } from '../../application/tenant/starterWorkspace';
import { notify } from '../../application/notifications/notify';
import { provisionForHireProfile } from '../../application/freelance/provisionForHire';
import { normalizeSeeking, normalizeWorkMode } from '../../application/career/listing';
import { parseJsonArray } from '../../domain/shared/json';
import { recordActivity, resolveActorFromContext } from '../../application/activity/activityLog';
import {
  addScheduleMilestone,
  deleteDraftMilestone,
  milestoneTenantForFreelancer,
  moveMilestone,
  readEngagementSchedule,
  readFreelancerMilestones,
} from '../../application/marketplace/milestones';
import { summariseEscrow, type MilestoneAction } from '../../application/marketplace/escrow';
import {
  disputeTenantForFreelancer,
  fileDisputeStatement,
  listFreelancerDisputes,
  raiseDispute,
  withdrawDispute,
} from '../../application/marketplace/disputes';
import {
  AVATAR_WIDTHS,
  deleteAvatarWithVariants,
  parseAvatarWidth,
  readAvatarVariant,
} from '../../application/media/imageVariants';
import { invalidateEarnings } from '../../application/finance/earningsLedger';
import { hireShape } from '../../application/marketplace/engagementShape';
import { requestDb } from '../../application/shared/dbHandle';
import {
  freelancerEngagements,
  freelancerProfiles,
  freelancerReviews,
  tenants,
  users,
} from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { refusalResponse } from '../middleware/errorResponse';
import { ESCROW_REFUSAL_STATUS } from './disputeRoutes';
import { BookingError, listServicesForHost, reserveForHost } from '../../application/commerce/bookings';
import { parseBody, z, zNonEmptyString, zOptionalString } from './requestBody';

/** `freelancer_profiles.*` under the SNAKE_CASE keys every consumer below (and the
 *  cached browse payload) has always seen — the response shape is the contract. */
const profileColumns = {
  user_id: freelancerProfiles.userId,
  headline: freelancerProfiles.headline,
  bio: freelancerProfiles.bio,
  slug: freelancerProfiles.slug,
  avatar_key: freelancerProfiles.avatarKey,
  discipline: freelancerProfiles.discipline,
  skills: freelancerProfiles.skills,
  hourly_rate_cents: freelancerProfiles.hourlyRateCents,
  // Advisory session price (1183). In the ONE projection every profile surface reads,
  // for the same reason career intent is: the browse card, the detail page and the
  // tools must not be able to disagree about whether someone takes unpaid sessions.
  session_price_cents: freelancerProfiles.sessionPriceCents,
  currency: freelancerProfiles.currency,
  visibility: freelancerProfiles.visibility,
  published: freelancerProfiles.published,
  availability: freelancerProfiles.availability,
  location: freelancerProfiles.location,
  timezone: freelancerProfiles.timezone,
  resume_object_id: freelancerProfiles.resumeObjectId,
  // Career intent (0462) — the same listing offered to employment demand as well as
  // project demand. Selected in the ONE projection every profile surface reads, so the
  // browse card, the detail page and the tools cannot disagree about what someone wants.
  seeking: freelancerProfiles.seeking,
  target_roles: freelancerProfiles.targetRoles,
  seniority: freelancerProfiles.seniority,
  desired_salary_min_cents: freelancerProfiles.desiredSalaryMinCents,
  desired_salary_max_cents: freelancerProfiles.desiredSalaryMaxCents,
  work_mode: freelancerProfiles.workMode,
  notice_period_days: freelancerProfiles.noticePeriodDays,
  open_to_relocation: freelancerProfiles.openToRelocation,
  is_advisor: freelancerProfiles.isAdvisor,
  created_at: freelancerProfiles.createdAt,
  updated_at: freelancerProfiles.updatedAt,
} as const;

/** Profile + the joined global user fields the talent card renders. */
const profileWithUserColumns = {
  ...profileColumns,
  display_name: users.displayName,
  avatar_url: users.avatarUrl,
} as const;

/** Review aggregate for a profile row. `direction`/`would_work_again` are real DB
 *  columns that the Drizzle `freelancerReviews` model does not declare yet, so the
 *  correlated aggregates stay as SQL fragments (still parameter-safe). */
const ratingColumns = {
  avg_rating: sql<string | null>`(SELECT ROUND(AVG(rating)::numeric, 2) FROM freelancer_reviews r WHERE r.freelancer_user_id = ${freelancerProfiles}.user_id AND r.direction = 'employer_to_freelancer')`,
  rating_count: sql<number>`(SELECT COUNT(*) FROM freelancer_reviews r WHERE r.freelancer_user_id = ${freelancerProfiles}.user_id AND r.direction = 'employer_to_freelancer')::int`,
} as const;

/** Extra reputation inputs the browse card's derived badge/JSS needs (list only). */
const reputationColumns = {
  again_count: sql<number>`(SELECT COUNT(*) FROM freelancer_reviews r WHERE r.freelancer_user_id = ${freelancerProfiles}.user_id AND r.direction = 'employer_to_freelancer' AND r.would_work_again = true)::int`,
  distinct_clients: sql<number>`(SELECT COUNT(DISTINCT e.tenant_id) FROM freelancer_engagements e WHERE e.freelancer_user_id = ${freelancerProfiles}.user_id AND e.hired_at IS NOT NULL)::int`,
  repeat_clients: sql<number>`(SELECT COUNT(*) FROM (SELECT e.tenant_id FROM freelancer_engagements e WHERE e.freelancer_user_id = ${freelancerProfiles}.user_id AND e.hired_at IS NOT NULL GROUP BY e.tenant_id HAVING COUNT(*) > 1) x)::int`,
  awarded: sql<number>`(SELECT COUNT(*) FROM freelancer_engagements e WHERE e.freelancer_user_id = ${freelancerProfiles}.user_id AND e.hired_at IS NOT NULL)::int`,
  activity_signals: sql<number>`(SELECT COUNT(*) FROM activity_signals s WHERE s.user_id = ${freelancerProfiles}.user_id AND s.occurred_at >= now() - interval '90 days')::int`,
  earned_cents: sql<string>`(SELECT COALESCE(SUM(amount_cents), 0) FROM freelancer_invoices i WHERE i.freelancer_user_id = ${freelancerProfiles}.user_id AND i.status = 'paid')::bigint`,
} as const;

/** Bound to an active booking_service the person hosts (`booking_hosts.host_ref`). */
const bookableColumns = {
  bookable: sql<boolean>`exists (
    select 1 from booking_hosts h
    inner join booking_services s on s.id = h.service_id
    where h.host_ref = ${freelancerProfiles.userId}
      and h.is_active = true
      and s.is_active = true
      and s.tenant_id is not null
  )`,
} as const;

/** `freelancer_engagements.*` under the snake_case keys `mapEngagement` reads. */
const engagementColumns = {
  id: freelancerEngagements.id,
  tenant_id: freelancerEngagements.tenantId,
  project_id: freelancerEngagements.projectId,
  freelancer_user_id: freelancerEngagements.freelancerUserId,
  status: freelancerEngagements.status,
  access_scope: freelancerEngagements.accessScope,
  rate_cents: freelancerEngagements.rateCents,
  currency: freelancerEngagements.currency,
  title: freelancerEngagements.title,
  note: freelancerEngagements.note,
  created_by_user_id: freelancerEngagements.createdByUserId,
  invited_at: freelancerEngagements.invitedAt,
  hired_at: freelancerEngagements.hiredAt,
  terminated_at: freelancerEngagements.terminatedAt,
  terminated_reason: freelancerEngagements.terminatedReason,
  created_at: freelancerEngagements.createdAt,
  updated_at: freelancerEngagements.updatedAt,
} as const;

/**
 * VERSION key for the talent browse. The browse keyspace is unbounded (every
 * filter × sort × page combination is its own entry), so the profile writers bump
 * this token rather than enumerating keys, and every cached page that embedded
 * the old token is orphaned at once. Exported so the writers below and any future
 * one bump the SAME token.
 */
export const FREELANCER_PUBLIC_LIST_CACHE_KEY = 'fl:public:list';
const PUBLIC_LIST_TTL = 120;
/** Hard ceiling on a browse page. */
const TALENT_PAGE_MAX = 48;

/** Cache key for a freelancer's reputation stat block. Exported so the engagement /
 *  invoice writers invalidate the SAME key (one format, no drift). */
export function freelancerStatsCacheKey(userId: string): string {
  return `fl:stats:${userId}`;
}
// Stats are an aggregate over continuously-streaming activity signals, so they are
// TTL-bounded (not per-write invalidated) — a signal-level bust would fire on every
// heartbeat. The award/earnings/proposal counts ARE invalidated on their writes.
const STATS_TTL = 180;

/** The reputation numbers shown on a for-hire profile: how much the worker leans on
 *  AI, how active they've been, work won vs. in-flight bids, and lifetime earnings. */
export interface FreelancerStats {
  aiActions: number;         // AI/agent-driven signals (trailing 90d)
  activitySignals: number;   // all activity signals (trailing 90d)
  activeDays: number;        // distinct days with activity (trailing 90d)
  projectsAwarded: number;   // engagements ever hired (work won)
  activeEngagements: number; // engagements currently active
  proposalsActive: number;   // open bids (submitted | shortlisted)
  earnedToDateCents: number; // lifetime paid earnings
  currency: string;
  // Reputation (two-way reviews / JSS / badges — 0299):
  avgReceivedRating: number | null; // AVG of employer→freelancer ratings, or null
  reviewCount: number;              // number of received reviews
  jss: number | null;               // Job Success Score 0..100, null until 2+ reviews
  badge: 'top_rated' | 'rising_talent' | null; // derived trust badge
}

/** Derive a Job Success Score (0..100) + trust badge from the freelancer's received
 *  reviews, re-hire signals and client loyalty. Explainable blend: rating dominates,
 *  with an explicit "would work again" signal and repeat-client loyalty. Returns a
 *  null JSS until there are 2+ reviews (not enough signal to score honestly). */
export function deriveReputation(input: {
  avgRating: number | null; reviewCount: number; againCount: number;
  distinctClients: number; repeatClients: number; projectsAwarded: number; activitySignals: number; earnedCents: number;
}): { jss: number | null; badge: 'top_rated' | 'rising_talent' | null } {
  let jss: number | null = null;
  if (input.reviewCount >= 2 && input.avgRating != null) {
    const ratingC = input.avgRating / 5;
    const againC = input.reviewCount > 0 ? input.againCount / input.reviewCount : 0;
    const repeatC = input.distinctClients > 0 ? input.repeatClients / input.distinctClients : 0;
    jss = Math.round(100 * (0.65 * ratingC + 0.20 * againC + 0.15 * repeatC));
  }
  let badge: 'top_rated' | 'rising_talent' | null = null;
  if (jss != null && jss >= 90 && input.reviewCount >= 3 && input.earnedCents > 0) badge = 'top_rated';
  else if ((jss != null && jss >= 80 && input.reviewCount >= 1) || (input.reviewCount < 2 && input.projectsAwarded >= 1 && input.activitySignals >= 20)) badge = 'rising_talent';
  return { jss, badge };
}

/** Compute (and cache) a freelancer's stat block in ONE DB round-trip. Shared by the
 *  owner's own profile (GET /me) and the public detail (GET /:id) so both render the
 *  identical numbers. `fallbackCurrency` is used when the worker has no paid invoice yet. */
async function computeFreelancerStats(db: Db, env: HonoEnv['Bindings'], userId: string, fallbackCurrency: string): Promise<FreelancerStats> {
  return getOrSetCached(env as Env, freelancerStatsCacheKey(userId), async () => {
    // Fourteen correlated scalar aggregates in ONE round-trip — expressible only as
    // raw SQL, so this rides the Drizzle escape hatch (params still bound, never
    // concatenated). It also reads freelancer_reviews.direction/would_work_again,
    // which the Drizzle model does not declare.
    const [r] = (await db.execute(sql`
      SELECT
        (SELECT COUNT(*) FROM freelancer_engagements e
           WHERE e.freelancer_user_id = ${userId} AND e.hired_at IS NOT NULL)::int AS awarded,
        (SELECT COUNT(*) FROM freelancer_engagements e
           WHERE e.freelancer_user_id = ${userId} AND e.status = 'active' AND e.terminated_at IS NULL)::int AS active_eng,
        (SELECT COUNT(*) FROM job_proposals jp
           WHERE jp.freelancer_user_id = ${userId} AND jp.status IN ('submitted', 'shortlisted'))::int AS proposals_active,
        (SELECT COALESCE(SUM(amount_cents), 0) FROM freelancer_invoices i
           WHERE i.freelancer_user_id = ${userId} AND i.status = 'paid')::bigint AS earned_cents,
        (SELECT i.currency FROM freelancer_invoices i
           WHERE i.freelancer_user_id = ${userId} AND i.status = 'paid'
           ORDER BY i.paid_at DESC NULLS LAST LIMIT 1) AS earned_currency,
        (SELECT COUNT(*) FROM activity_signals s
           WHERE s.user_id = ${userId} AND s.occurred_at >= now() - interval '90 days')::int AS activity_signals,
        (SELECT COUNT(DISTINCT date_trunc('day', s.occurred_at)) FROM activity_signals s
           WHERE s.user_id = ${userId} AND s.occurred_at >= now() - interval '90 days')::int AS active_days,
        (SELECT COUNT(*) FROM activity_signals s
           WHERE s.user_id = ${userId} AND s.occurred_at >= now() - interval '90 days'
             AND (s.source IN ('vscode', 'agent') OR s.kind IN ('agent_run', 'agent_message', 'tool_exec')))::int AS ai_actions,
        -- Reputation inputs (received reviews only — direction-scoped so the reverse
        -- freelancer→employer rows never inflate the freelancer's own score).
        (SELECT ROUND(AVG(rating)::numeric, 2) FROM freelancer_reviews rv
           WHERE rv.freelancer_user_id = ${userId} AND rv.direction = 'employer_to_freelancer') AS avg_rating,
        (SELECT COUNT(*) FROM freelancer_reviews rv
           WHERE rv.freelancer_user_id = ${userId} AND rv.direction = 'employer_to_freelancer')::int AS review_count,
        (SELECT COUNT(*) FROM freelancer_reviews rv
           WHERE rv.freelancer_user_id = ${userId} AND rv.direction = 'employer_to_freelancer' AND rv.would_work_again = true)::int AS again_count,
        (SELECT COUNT(DISTINCT e.tenant_id) FROM freelancer_engagements e
           WHERE e.freelancer_user_id = ${userId} AND e.hired_at IS NOT NULL)::int AS distinct_clients,
        (SELECT COUNT(*) FROM (SELECT e.tenant_id FROM freelancer_engagements e
           WHERE e.freelancer_user_id = ${userId} AND e.hired_at IS NOT NULL GROUP BY e.tenant_id HAVING COUNT(*) > 1) x)::int AS repeat_clients
    `)).rows as Record<string, unknown>[];
    const avgRating = r?.avg_rating == null ? null : Number(r.avg_rating);
    const earnedCents = Number(r?.earned_cents ?? 0);
    const { jss, badge } = deriveReputation({
      avgRating, reviewCount: Number(r?.review_count ?? 0), againCount: Number(r?.again_count ?? 0),
      distinctClients: Number(r?.distinct_clients ?? 0), repeatClients: Number(r?.repeat_clients ?? 0),
      projectsAwarded: Number(r?.awarded ?? 0), activitySignals: Number(r?.activity_signals ?? 0), earnedCents,
    });
    return {
      aiActions: Number(r?.ai_actions ?? 0),
      activitySignals: Number(r?.activity_signals ?? 0),
      activeDays: Number(r?.active_days ?? 0),
      projectsAwarded: Number(r?.awarded ?? 0),
      activeEngagements: Number(r?.active_eng ?? 0),
      proposalsActive: Number(r?.proposals_active ?? 0),
      earnedToDateCents: earnedCents,
      currency: (r?.earned_currency as string) ?? fallbackCurrency,
      avgReceivedRating: avgRating,
      reviewCount: Number(r?.review_count ?? 0),
      jss,
      badge,
    };
  }, { kvTtlSeconds: STATS_TTL });
}

const DISCIPLINES = ['developer', 'dba', 'designer', 'devops', 'qa', 'pm', 'data', 'security', 'other'] as const;
const VISIBILITIES = ['public', 'private'] as const;
const AVAILABILITIES = ['open', 'limited', 'unavailable'] as const;

// ── Request bodies ─────────────────────────────────────────────────────────────
// Every field the profile editor binds is optional AND nullable: the form sends the
// whole profile back, and a field the person cleared arrives as `null`, not absent.

/** PATCH /me. `discipline` is a plain string rather than the enum because the editor
 *  sends `''` for "not chosen" — the handler reads that as null, as it always has.
 *  `seeking` / `workMode` are normalised by the career domain, which owns their
 *  vocabulary (see the handler). */
const ProfilePatchBody = z.object({
  headline: z.string().nullable().optional(),
  bio: z.string().nullable().optional(),
  discipline: z.string().nullable().optional(),
  skills: z.array(z.string()).nullable().optional(),
  hourlyRateCents: z.number().nullable().optional(),
  sessionPriceCents: z.number().nullable().optional(),
  currency: z.string().nullable().optional(),
  visibility: z.enum(VISIBILITIES).nullable().optional(),
  availability: z.enum(AVAILABILITIES).nullable().optional(),
  published: z.boolean().nullable().optional(),
  location: z.string().nullable().optional(),
  timezone: z.string().nullable().optional(),
  seeking: z.string().nullable().optional(),
  workMode: z.string().nullable().optional(),
  targetRoles: z.array(z.string()).nullable().optional(),
  seniority: z.string().nullable().optional(),
  desiredSalaryMinCents: z.number().nullable().optional(),
  desiredSalaryMaxCents: z.number().nullable().optional(),
  noticePeriodDays: z.number().nullable().optional(),
  openToRelocation: z.boolean().nullable().optional(),
  slug: z.string().nullable().optional(),
  displayName: z.string().nullable().optional(),
});

/** PATCH /me/resume. Each field is applied only when it names something real (a known
 *  template, a known privacy, a revision in the family) — the handler keeps those
 *  checks because they read the stored family, which a schema cannot. */
const ResumePatchBody = z.object({
  templateId: z.string().optional(),
  privacy: z.string().optional(),
  masterRevisionId: z.string().optional(),
});

const AvailabilityBody = z.object({ available: z.boolean().optional() });

const ENGAGEMENT_OPEN_STATUSES = ['invited', 'interviewing', 'active'] as const;

/** POST /engagements — a hire. `status` defaults to an invite; `engagementType` is
 *  normalised by `hireShape`, which owns that vocabulary. */
const HireBody = z.object({
  freelancerUserId: zNonEmptyString,
  projectId: z.number().int().nullable().optional(),
  rateCents: z.number().nullable().optional(),
  title: zOptionalString,
  note: zOptionalString,
  status: z.enum(ENGAGEMENT_OPEN_STATUSES).optional(),
  engagementType: z.string().nullable().optional(),
});

const EngagementPatchBody = z.object({
  status: z.enum(['invited', 'interviewing', 'active', 'declined']).nullable().optional(),
  rateCents: z.number().nullable().optional(),
  title: z.string().nullable().optional(),
});

/** DELETE /engagements/:id — the reason is optional; the body may be `{}`. */
const TerminateBody = z.object({ reason: zOptionalString });

const RespondBody = z.object({ accept: z.boolean().optional() });

/** Both review directions: 1..5, clamped by the handler as it always was. */
const ReviewBody = z.object({
  rating: z.number(),
  comment: zOptionalString,
  wouldWorkAgain: z.boolean().nullable().optional(),
});

/** An escrow move's optional note — the surface sends `{ note: null }` for none. */
const MilestoneNoteBody = z.object({ note: zOptionalString });

const RaiseDisputeBody = z.object({ reason: zNonEmptyString, detail: zOptionalString });

const DisputeStatementBody = z.object({ position: zNonEmptyString, evidence: z.unknown().optional() });

/** POST /:id/reservations — a founder books a published talent's bound service. */
const TalentReserveBody = z.object({
  serviceId: z.union([z.number().int().positive(), z.string().min(1)]),
  startsAt: zNonEmptyString,
  timezone: zOptionalString,
  bookerEmail: zOptionalString,
});

/** POST /:id/milestones — a deliverable. Always lands in `draft`. */
const CreateMilestoneBody = z.object({
  title: zNonEmptyString,
  description: zOptionalString,
  amountCents: z.number().int().nonnegative().optional(),
  currency: zOptionalString,
  sequence: z.number().optional(),
  dueAt: zOptionalString,
});
const RESUME_MIME = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
]);
const RESUME_MAX_BYTES = 10 * 1024 * 1024;

const AVATAR_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

// Slugs a freelancer may NOT claim (collide with routes / reserved words).
const RESERVED_SLUGS = new Set([
  'me', 'admin', 'api', 'talent', 'freelancer', 'freelancers', 'new', 'edit',
  'settings', 'login', 'register', 'about', 'help', 'support', 'search', 'null', 'undefined',
]);

/** Parse the stored skills JSON column into a string[]. */

/** Normalize a candidate slug to the canonical form (lowercase, hyphen-joined). */
function normalizeSlug(raw: string): string {
  return raw.toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')   // non-alnum runs → single hyphen
    .replace(/^-+|-+$/g, '')       // trim leading/trailing hyphens
    .slice(0, 40);
}

/** A slug is valid when it's 3–40 chars, lowercase alnum + interior hyphens, not reserved. */
function isValidSlug(slug: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug) && !RESERVED_SLUGS.has(slug);
}

/** Map skills/headline keywords → a discipline for résumé auto-fill. First hit wins. */
function inferDiscipline(text: string): string | null {
  const t = text.toLowerCase();
  const rules: [string, RegExp][] = [
    ['security', /\b(security|infosec|penetration|appsec|ciso|vulnerab)/],
    ['devops', /\b(devops|kubernetes|terraform|ci\/cd|sre|platform engineer)/],
    ['dba', /\b(dba|database administrat|postgres admin|oracle dba|sql server admin)/],
    ['data', /\b(data (engineer|scientist|analyst)|machine learning|\bml\b|analytics|etl)/],
    ['designer', /\b(designer|ux|ui\/ux|figma|product design|graphic)/],
    ['qa', /\b(qa|quality assurance|test engineer|sdet|automation test)/],
    ['pm', /\b(product manager|project manager|scrum master|program manager)/],
    ['developer', /\b(developer|engineer|full[- ]?stack|frontend|backend|software)/],
  ];
  for (const [discipline, re] of rules) if (re.test(t)) return discipline;
  return null;
}

/** Shape of a suggestion set the profile editor uses to prefill fields. */
interface ResumeSuggestions {
  available: boolean;
  headline: string | null;
  summary: string | null;
  skills: string[];
  discipline: string | null;
}

/**
 * Prefill fields from a structured résumé document.
 *
 * Reads the SAME `CanvasResumeDocument` the editor renders, rather than a second text
 * scan — the profile and the résumé must never disagree about what someone's headline
 * is. (This replaced a private text heuristic that could only read `text/*` uploads,
 * which is why a PDF résumé used to yield nothing without hired.video.)
 */
function suggestionsFromDocument(document: CanvasResumeDocument | undefined): ResumeSuggestions {
  const basics = document?.basics ?? {};
  const headline = typeof basics.label === 'string' && basics.label.trim() ? basics.label.trim().slice(0, 200) : null;
  const summary = typeof basics.summary === 'string' && basics.summary.trim() ? basics.summary.trim().slice(0, 1200) : null;
  const skills = (document?.skills ?? [])
    .map((skill) => (typeof skill.name === 'string' ? skill.name.trim() : ''))
    .filter((skill) => skill.length >= 2 && skill.length <= 40)
    .slice(0, 30);
  return {
    available: Boolean(headline || summary || skills.length),
    headline,
    summary,
    skills,
    discipline: inferDiscipline(`${headline ?? ''} ${skills.join(' ')}`),
  };
}

/** The PUBLIC projection — never leaks the résumé's private revision history. */
function mapPublicProfile(row: Record<string, unknown>): Record<string, unknown> {
  return {
    userId: row.user_id,
    slug: row.slug ?? null,
    displayName: row.display_name ?? null,
    avatarUrl: row.avatar_url ?? null,
    headline: row.headline ?? null,
    bio: row.bio ?? null,
    discipline: row.discipline ?? null,
    skills: parseJsonArray<string>(row.skills),
    hourlyRateCents: row.hourly_rate_cents == null ? null : Number(row.hourly_rate_cents),
    // Advisory session price (1183). `0` must survive this mapping intact: it is the
    // pro-bono signal, and a `||` or a `??  0` here would either erase it or invent it.
    sessionPriceCents: row.session_price_cents == null ? null : Number(row.session_price_cents),
    currency: row.currency ?? 'USD',
    visibility: row.visibility ?? 'private',
    availability: row.availability ?? 'open',
    location: row.location ?? null,
    timezone: row.timezone ?? null,
    // Career intent (0462). Projected on the PUBLIC shape on purpose: an employer
    // browsing talent has to be able to see who is open to employment, which is the
    // whole point of the listing carrying it. See application/career/listing.ts.
    seeking: row.seeking ?? 'services',
    targetRoles: parseJsonArray<string>(row.target_roles),
    seniority: row.seniority ?? null,
    desiredSalaryMinCents: row.desired_salary_min_cents == null ? null : Number(row.desired_salary_min_cents),
    desiredSalaryMaxCents: row.desired_salary_max_cents == null ? null : Number(row.desired_salary_max_cents),
    workMode: row.work_mode ?? null,
    noticePeriodDays: row.notice_period_days == null ? null : Number(row.notice_period_days),
    openToRelocation: Boolean(row.open_to_relocation),
    hasResume: Boolean(row.resume_object_id),
    rating: row.avg_rating == null ? null : Number(row.avg_rating),
    ratingCount: row.rating_count == null ? 0 : Number(row.rating_count),
    // Trust badge/JSS for the browse card — derived from the row's reputation inputs
    // when the list query supplied them (the SAME deriveReputation the detail uses, so
    // the badge never disagrees across surfaces). Absent on rows without the inputs.
    ...(row.again_count === undefined ? {} : (() => {
      const { jss, badge } = deriveReputation({
        avgRating: row.avg_rating == null ? null : Number(row.avg_rating),
        reviewCount: Number(row.rating_count ?? 0), againCount: Number(row.again_count ?? 0),
        distinctClients: Number(row.distinct_clients ?? 0), repeatClients: Number(row.repeat_clients ?? 0),
        projectsAwarded: Number(row.awarded ?? 0), activitySignals: Number(row.activity_signals ?? 0), earnedCents: Number(row.earned_cents ?? 0),
      });
      return { jss, badge };
    })()),
    updatedAt: row.updated_at ?? null,
    bookable: Boolean(row.bookable),
  };
}

/** The browse criteria, normalised from the query string. */
interface TalentFilters {
  q?: string; discipline?: string; skill?: string; minRate?: number; maxRate?: number;
  category?: string;  // 'advisors' filters to opted-in advisors
  sort: 'recent' | 'rate_asc' | 'rate_desc' | 'rating'; page: number; pageSize: number;
}

function parseTalentFilters(q: Record<string, string | undefined>): TalentFilters {
  const text = (q.q ?? '').trim();
  const num = (raw: string | undefined) => (raw && Number.isFinite(Number(raw)) ? Number(raw) : undefined);
  const sort = q.sort === 'rate_asc' || q.sort === 'rate_desc' || q.sort === 'rating' ? q.sort : 'recent';
  return {
    ...(text ? { q: text } : {}),
    ...(q.discipline ? { discipline: q.discipline } : {}),
    ...(q.skill ? { skill: q.skill } : {}),
    ...(num(q.minRate) != null ? { minRate: num(q.minRate) } : {}),
    ...(num(q.maxRate) != null ? { maxRate: num(q.maxRate) } : {}),
    ...(q.category ? { category: q.category } : {}),
    sort,
    page: Math.max(1, Number(q.page) || 1),
    pageSize: Math.min(TALENT_PAGE_MAX, Math.max(1, Number(q.pageSize) || 24)),
  };
}

/**
 * The browse criteria as SQL, so a matching freelancer is found wherever they sit
 * in the table. This was an in-memory filter over the first 200 rows by recency,
 * which meant a profile past row 200 could never be found by any search.
 *
 * `skills` is a JSON string[] stored as text; membership is the quoted skill as a
 * substring of the JSON, which is exact for a plain skill name and never fails on a
 * row whose text does not parse (a `::jsonb` cast would). `q` matches the same
 * three fields the in-memory version concatenated.
 */
function talentFilterConditions(f: TalentFilters) {
  const conds = [];
  if (f.discipline) conds.push(eq(freelancerProfiles.discipline, f.discipline));
  if (f.skill) conds.push(sql`lower(${freelancerProfiles.skills}) like ${'%"' + f.skill.toLowerCase().replace(/[%_\\]/g, '\\$&') + '"%'}`);
  if (f.minRate != null) conds.push(gte(freelancerProfiles.hourlyRateCents, f.minRate));
  if (f.maxRate != null) conds.push(lte(freelancerProfiles.hourlyRateCents, f.maxRate));
  if (f.category === 'advisors') conds.push(eq(freelancerProfiles.isAdvisor, true));
  if (f.q) {
    const needle = `%${f.q.replace(/[%_\\]/g, '\\$&')}%`;
    conds.push(or(ilike(users.displayName, needle), ilike(freelancerProfiles.headline, needle), ilike(freelancerProfiles.skills, needle)));
  }
  return conds;
}

function talentOrder(sort: TalentFilters['sort']) {
  switch (sort) {
    case 'rate_asc': return [sql`${freelancerProfiles.hourlyRateCents} asc nulls last`, desc(freelancerProfiles.updatedAt)];
    case 'rate_desc': return [sql`${freelancerProfiles.hourlyRateCents} desc nulls last`, desc(freelancerProfiles.updatedAt)];
    // The rating is a correlated aggregate in the select list; Postgres orders by
    // the output column's name.
    case 'rating': return [sql`"avg_rating" desc nulls last`, desc(freelancerProfiles.updatedAt)];
    default: return [desc(freelancerProfiles.updatedAt), asc(freelancerProfiles.userId)];
  }
}

export function createFreelancerRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  /**
   * The workspace this person's résumé object lives in, provisioning it if missing.
   *
   * A thin adapter now: the resolve-or-provision decision moved to
   * `tenant/starterWorkspace.resolveOwnWorkspaceTenantId` when the withdrawal-method
   * surface needed the same answer, because two places deciding where a tenantless
   * person's private data lives is how a credential gets sealed under one workspace and
   * read back under another. All this adds is the user row the shared helper needs.
   */
  async function resolveResumeTenantId(db: Db, env: Env, userId: string): Promise<number | null> {
    const [user] = await db.select({ email: users.email, displayName: users.displayName })
      .from(users).where(eq(users.id, userId)).limit(1);
    if (!user) return null;
    return resolveOwnWorkspaceTenantId(env, db, { id: userId, email: user.email, displayName: user.displayName });
  }

  /** The owner's own profile row (profile + joined user fields + email). */
  const loadOwnProfile = (db: Db, userId: string) =>
    db.select({ ...profileWithUserColumns, email: users.email })
      .from(freelancerProfiles)
      .innerJoin(users, eq(users.id, freelancerProfiles.userId))
      .where(eq(freelancerProfiles.userId, userId));

  // ------------------------------------------------------------------ SELF ----
  // Registered before the public :id route so "me" isn't swallowed by it.

  // GET /me — the signed-in freelancer's own full profile (creates a stub row on
  // first read so the edit form always has something to bind to).
  router.get('/me', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const [row] = await loadOwnProfile(db, userId);
    if (!row) {
      await db.insert(freelancerProfiles).values({ userId }).onConflictDoNothing();
      const [fresh] = await loadOwnProfile(db, userId);
      if (!fresh) throw new Error('freelancer_profiles insert returned no row');
      const stats = await computeFreelancerStats(db, c.env, userId, (fresh.currency as string) ?? 'USD');
      return c.json({ ...mapPublicProfile(fresh), published: false, email: fresh.email, stats });
    }
    const stats = await computeFreelancerStats(db, c.env, userId, (row.currency as string) ?? 'USD');
    const resume = row.resume_object_id ? await readProfileResume(db, userId) : null;
    const master = resume ? masterResumeRevision(resume.family) : null;
    return c.json({
      ...mapPublicProfile(row),
      published: Boolean(row.published),
      // The résumé summary the editor binds to. The FAMILY itself is fetched separately
      // by `GET /me/resume` so the profile read stays small.
      resume: resume && master ? {
        objectId: resume.objectId,
        title: resume.title,
        privacy: resume.family.privacy,
        templateId: master.templateId,
        revisionCount: resume.family.revisions.length,
        updatedAt: master.updatedAt,
      } : null,
      // Auto-fill lights up when the stored résumé actually parsed into something.
      canAutofill: Boolean(master?.document),
      email: row.email,
      stats,
    });
  });

  // PATCH /me — update editable fields. Also owns the freelancer's display name
  // (users.display_name, since a freelancer is a global account) and vanity slug.
  router.patch('/me', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const b = await parseBody(c, ProfilePatchBody);
    const headline = b.headline?.slice(0, 200) ?? null;
    const bio = b.bio?.slice(0, 5000) ?? null;
    const discipline = DISCIPLINES.includes(b.discipline as never) ? (b.discipline as string) : null;
    const skills = b.skills ? JSON.stringify(b.skills.slice(0, 50)) : null;
    const rate = typeof b.hourlyRateCents === 'number' && b.hourlyRateCents >= 0 ? Math.round(b.hourlyRateCents) : null;
    const currency = b.currency?.slice(0, 3).toUpperCase() ?? 'USD';
    const visibility: string = b.visibility ?? 'private';
    const availability: string = b.availability ?? 'open';
    const published = b.published === true;
    const location = b.location?.slice(0, 120) ?? null;
    const timezone = b.timezone?.slice(0, 60) ?? null;

    // Career intent (0462). The two enumerations are normalised by the CAREER DOMAIN
    // rather than re-listed here: `application/career/listing.ts` owns what "seeking"
    // and "work mode" may be, and the readings over them (readiness per channel, which
    // posting types this listing is offered) read the same constants. A second copy of
    // the vocabulary in this route is exactly how the two would drift apart.
    const seeking = normalizeSeeking(b.seeking);
    const workMode = normalizeWorkMode(b.workMode);
    const targetRoles = b.targetRoles
      ? JSON.stringify(b.targetRoles.filter((r) => r.trim()).slice(0, 12))
      : null;
    const seniority = b.seniority?.slice(0, 30) ?? null;
    const cents = (v: number | null | undefined): number | null =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
    const desiredSalaryMinCents = cents(b.desiredSalaryMinCents);
    const desiredSalaryMaxCents = cents(b.desiredSalaryMaxCents);
    // Advisory session price (1183) through the SAME `cents` normaliser as every other
    // money field, which is what makes the pro-bono case work: it keeps a literal `0`
    // as `0` and turns a negative, a NaN or a non-number into `null`. A bespoke check
    // here (`>= 0 ? ... : null` copied from the rate above) would be a second money
    // rule to keep in step with the first.
    const sessionPriceCents = cents(b.sessionPriceCents);
    const noticePeriodDays = typeof b.noticePeriodDays === 'number' && Number.isFinite(b.noticePeriodDays) && b.noticePeriodDays >= 0
      ? Math.min(365, Math.round(b.noticePeriodDays))
      : null;
    const openToRelocation = b.openToRelocation === true;

    // Slug: validate + enforce case-insensitive uniqueness. Empty string clears it.
    let slug: string | null | undefined;
    if (typeof b.slug === 'string') {
      const trimmed = b.slug.trim();
      if (trimmed === '') { slug = null; }
      else {
        const norm = normalizeSlug(trimmed);
        if (!isValidSlug(norm)) return c.json({ error: 'Invalid slug. Use 3–40 lowercase letters, numbers, or hyphens.', code: 'SLUG_INVALID' }, 400);
        const [taken] = await db.select({ user_id: freelancerProfiles.userId })
          .from(freelancerProfiles)
          .where(and(sql`lower(${freelancerProfiles.slug}) = ${norm}`, ne(freelancerProfiles.userId, userId)));
        if (taken) return c.json({ error: 'That alias is already taken.', code: 'SLUG_TAKEN' }, 409);
        slug = norm;
      }
    }

    // Display name lives on the global users row (shown on the talent card).
    if (typeof b.displayName === 'string') {
      const name = b.displayName.trim().slice(0, 255) || null;
      await db.update(users).set({ displayName: name, updatedAt: sql`NOW()` }).where(eq(users.id, userId));
    }

    await db.insert(freelancerProfiles).values({
      userId, headline, bio, discipline, skills,
      hourlyRateCents: rate, sessionPriceCents, currency, visibility, availability, published, location, timezone,
      seeking, targetRoles, seniority, desiredSalaryMinCents, desiredSalaryMaxCents,
      workMode, noticePeriodDays, openToRelocation,
      updatedAt: sql`NOW()`,
    }).onConflictDoUpdate({
      target: freelancerProfiles.userId,
      set: {
        headline: sql`EXCLUDED.headline`, bio: sql`EXCLUDED.bio`, discipline: sql`EXCLUDED.discipline`,
        skills: sql`EXCLUDED.skills`, hourlyRateCents: sql`EXCLUDED.hourly_rate_cents`,
        sessionPriceCents: sql`EXCLUDED.session_price_cents`, currency: sql`EXCLUDED.currency`,
        visibility: sql`EXCLUDED.visibility`, availability: sql`EXCLUDED.availability`, published: sql`EXCLUDED.published`,
        location: sql`EXCLUDED.location`, timezone: sql`EXCLUDED.timezone`,
        seeking: sql`EXCLUDED.seeking`, targetRoles: sql`EXCLUDED.target_roles`, seniority: sql`EXCLUDED.seniority`,
        desiredSalaryMinCents: sql`EXCLUDED.desired_salary_min_cents`, desiredSalaryMaxCents: sql`EXCLUDED.desired_salary_max_cents`,
        workMode: sql`EXCLUDED.work_mode`, noticePeriodDays: sql`EXCLUDED.notice_period_days`,
        openToRelocation: sql`EXCLUDED.open_to_relocation`,
        updatedAt: sql`NOW()`,
      },
    });
    // Slug is only touched when the caller sends the field (undefined = leave as-is).
    if (slug !== undefined) {
      await db.update(freelancerProfiles).set({ slug, updatedAt: sql`NOW()` }).where(eq(freelancerProfiles.userId, userId));
    }
    await bumpCacheVersion(c.env as Env, FREELANCER_PUBLIC_LIST_CACHE_KEY);
    return c.json({ ok: true, slug: slug === undefined ? undefined : slug });
  });

  // GET /me/slug-check?slug= — is this alias available? Returns validity + suggestions
  // so the editor can guide the user to a free one before they save.
  router.get('/me/slug-check', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const raw = c.req.query('slug') ?? '';
    const norm = normalizeSlug(raw);
    if (!isValidSlug(norm)) {
      return c.json({ slug: norm, valid: false, available: false, reason: 'invalid', suggestions: [] as string[] });
    }
    const [taken] = await db.select({ user_id: freelancerProfiles.userId })
      .from(freelancerProfiles)
      .where(and(sql`lower(${freelancerProfiles.slug}) = ${norm}`, ne(freelancerProfiles.userId, userId)));
    if (!taken) return c.json({ slug: norm, valid: true, available: true, suggestions: [] as string[] });
    // Offer a few free variants.
    const candidates = [`${norm}-1`, `${norm}-2`, `${norm}-dev`, `${norm}-io`, `${norm}-${userId.slice(0, 4)}`].filter(isValidSlug);
    // No candidates → nothing to look up (the `= ANY('{}')` this replaces matched nothing).
    const rows = candidates.length === 0 ? [] : await db
      .select({ slug: sql<string>`lower(${freelancerProfiles.slug})` })
      .from(freelancerProfiles)
      .where(inArray(sql`lower(${freelancerProfiles.slug})`, candidates));
    const used = new Set(rows.map((r) => r.slug));
    const suggestions = candidates.filter((s) => !used.has(s)).slice(0, 3);
    return c.json({ slug: norm, valid: true, available: false, suggestions });
  });

  // POST /me/resume — upload a résumé. The file's TEXT is extracted server-side
  // (PDF and DOCX included), structured into JSON Resume, and stored as a revision of
  // the person's Canvas résumé object. The original bytes are kept in R2 and referenced
  // by the revision so the source stays retrievable — but they are no longer the résumé.
  //
  // A second upload never overwrites the first: it lands as a new revision, because the
  // variants someone tailored from an earlier version must survive a re-upload.
  router.post('/me/resume', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const form = await c.req.formData();
    const entry = form.get('file');
    if (!entry || typeof entry === 'string') return c.json({ error: 'file is required' }, 400);
    const file = entry as unknown as File;
    if (file.size > RESUME_MAX_BYTES) return c.json({ error: 'File too large (max 10MB)' }, 413);
    const type = file.type || 'application/octet-stream';
    if (!RESUME_MIME.has(type)) return c.json({ error: 'Unsupported file type' }, 415);

    const tenantId = await resolveResumeTenantId(db, c.env as Env, userId);
    if (tenantId === null) return c.json({ error: 'Resume storage unavailable' }, 503);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const extracted = await extractResumeText(bytes, { contentType: type, filename: file.name }, requestDocuments(c));
    if (!extracted.ok) {
      // A scan has no text layer. Say so precisely — the person can convert the file,
      // and the canvas import path can still read it with a model.
      return c.json({ error: extracted.message, code: extracted.code }, 422);
    }

    // The source file is kept, but it is now an ATTACHMENT of the revision rather than
    // the résumé itself, so a missing bucket degrades to "no source" and not to failure.
    const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const key = `resumes/${userId}/${crypto.randomUUID()}.${ext}`;
    if (c.env.UPLOADS) {
      await c.env.UPLOADS.put(key, bytes, { httpMetadata: { contentType: type } });
    }

    const document = resumeDocumentFromText(extracted.text);
    const title = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 120) || 'Resume';
    await saveImportedResume(db, c.env as Env, {
      userId,
      tenantId,
      title,
      markdown: extracted.text,
      document,
      sourceFile: { key: c.env.UPLOADS ? key : null, name: file.name, mimeType: type, size: file.size },
    });

    // Prefill skills when the profile has none yet — the same courtesy the old
    // hired.video path did, now from our own parse.
    const suggestions = suggestionsFromDocument(document);
    const [row] = await db.select({ skills: freelancerProfiles.skills })
      .from(freelancerProfiles).where(eq(freelancerProfiles.userId, userId));
    if (parseJsonArray<string>(row?.skills).length === 0 && suggestions.skills.length > 0) {
      await db.update(freelancerProfiles)
        .set({ skills: JSON.stringify(suggestions.skills.slice(0, 50)), updatedAt: sql`NOW()` })
        .where(eq(freelancerProfiles.userId, userId));
      await bumpCacheVersion(c.env as Env, FREELANCER_PUBLIC_LIST_CACHE_KEY);
    }

    return c.json({ ok: true, resumeTitle: title, canAutofill: suggestions.available });
  });

  // GET /me/resume — the full révision family, for the profile's own résumé viewer
  // and editor. Owner-only: this is the one projection that includes every variant.
  router.get('/me/resume', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const resume = await readProfileResume(db, c.get('userId') as string);
    if (!resume) return c.json({ resume: null });
    return c.json({
      resume: {
        objectId: resume.objectId,
        sessionId: resume.sessionId,
        title: resume.title,
        family: resume.family,
      },
    });
  });

  // PATCH /me/resume — the person choosing how their résumé looks and who may see it:
  // its template (style), which revision is master, and its privacy.
  router.patch('/me/resume', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const body = await parseBody(c, ResumePatchBody);
    const resume = await readProfileResume(db, userId);
    if (!resume) return c.json({ error: 'No resume yet' }, 404);

    const family = { ...resume.family, revisions: [...resume.family.revisions] };
    if (isResumeTemplateId(body.templateId)) {
      family.defaultTemplateId = body.templateId;
      // The template is stored per revision as well, so restyling from the profile has
      // to reach the revision the profile actually shows — otherwise the picker
      // appears to do nothing.
      const masterId = family.masterRevisionId;
      family.revisions = family.revisions.map((revision) => revision.id === masterId
        ? { ...revision, templateId: body.templateId as typeof revision.templateId, updatedAt: new Date().toISOString() }
        : revision);
    }
    const PRIVACIES: readonly ResumePrivacy[] = ['public', 'recruiter_only', 'connections', 'private', 'draft'];
    if (body.privacy !== undefined && PRIVACIES.includes(body.privacy as ResumePrivacy)) {
      family.privacy = body.privacy as ResumePrivacy;
    }
    if (body.masterRevisionId !== undefined && family.revisions.some((r) => r.id === body.masterRevisionId)) {
      family.masterRevisionId = body.masterRevisionId;
    }

    await writeProfileResumeFamily(db, c.env as Env, { ...resume, userId }, family);
    // `hasResume` and the public card depend on the résumé being publicly visible.
    await bumpCacheVersion(c.env as Env, FREELANCER_PUBLIC_LIST_CACHE_KEY);
    return c.json({ ok: true, family });
  });

  // GET /me/resume/suggestions — {headline, summary, skills, discipline} the editor
  // uses to prefill profile fields. Never writes — the user reviews + saves.
  router.get('/me/resume/suggestions', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const resume = await readProfileResume(db, c.get('userId') as string);
    const empty: ResumeSuggestions = { available: false, headline: null, summary: null, skills: [], discipline: null };
    if (!resume) return c.json(empty);
    return c.json(suggestionsFromDocument(masterResumeRevision(resume.family).document));
  });

  // POST /me/avatar — upload a profile picture. Stored in R2; the public serve URL
  // (GET /:id/avatar) is mirrored onto users.avatar_url so every talent surface that
  // joins users renders it. Freelancer profiles are public, so the served object is too.
  router.post('/me/avatar', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const form = await c.req.formData();
    const entry = form.get('file');
    if (!entry || typeof entry === 'string') return c.json({ error: 'file is required' }, 400);
    const file = entry as unknown as File;
    if (file.size > AVATAR_MAX_BYTES) return c.json({ error: 'Image too large (max 5MB)' }, 413);
    const type = file.type || 'application/octet-stream';
    if (!AVATAR_MIME.has(type)) return c.json({ error: 'Unsupported image type (PNG, JPEG, WebP, or GIF)' }, 415);
    if (!c.env.UPLOADS) return c.json({ error: 'Image storage not configured' }, 503);

    // What is being replaced, read BEFORE the upsert overwrites the pointer to it.
    // Every avatar key carries a fresh UUID, so nothing else can be referencing the old
    // one once this row moves on — and with derived sizes in the bucket beside it, an
    // uncleaned upload now orphans SIX objects rather than one.
    const [previous] = await db.select({ avatarKey: freelancerProfiles.avatarKey })
      .from(freelancerProfiles).where(eq(freelancerProfiles.userId, userId)).limit(1);

    const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : type === 'image/gif' ? 'gif' : 'jpg';
    const key = `avatars/${userId}/${crypto.randomUUID()}.${ext}`;
    await c.env.UPLOADS.put(key, file.stream(), { httpMetadata: { contentType: type } });

    // Absolute, cache-busted public URL → users.avatar_url (surfaced by the joins).
    const origin = new URL(c.req.url).origin;
    const avatarUrl = `${origin}/api/freelancers/${userId}/avatar?v=${Date.now()}`;
    await db.insert(freelancerProfiles)
      .values({ userId, avatarKey: key, updatedAt: sql`NOW()` })
      .onConflictDoUpdate({
        target: freelancerProfiles.userId,
        set: { avatarKey: key, updatedAt: sql`NOW()` },
      });
    await db.update(users).set({ avatarUrl, updatedAt: sql`NOW()` }).where(eq(users.id, userId));
    // Only AFTER the pointer has moved: deleting first would leave a window in which the
    // profile still names an object that no longer exists.
    if (previous?.avatarKey && previous.avatarKey !== key) {
      await deleteAvatarWithVariants(c.env.UPLOADS, previous.avatarKey);
    }
    await bumpCacheVersion(c.env as Env, FREELANCER_PUBLIC_LIST_CACHE_KEY);
    return c.json({ ok: true, avatarUrl });
  });

  // POST /me/availability { available } — an EXISTING builder opts IN or OUT of being
  // hired talent, WITHOUT changing their account type (they keep the full builder shell).
  //  - opt IN  → flag the user + provision the for-hire profile stub (idempotent). The
  //              profile starts private/unpublished; the profile editor publishes it.
  //  - opt OUT → clear the flag + UNPUBLISH the profile so they drop out of the talent
  //              marketplace and the hire gate (the profile row is kept, just hidden).
  router.post('/me/availability', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const b = await parseBody(c, AvailabilityBody);
    const available = b.available === true;

    await db.update(users).set({ availableForHire: available, updatedAt: sql`NOW()` }).where(eq(users.id, userId));
    if (available) {
      const [u] = await db.select({ email: users.email, display_name: users.displayName })
        .from(users).where(eq(users.id, userId));
      if (u?.email) {
        await provisionForHireProfile(c.env as Env, { id: userId, email: u.email as string, name: (u.display_name as string) ?? null });
      }
    } else {
      // Hide them from browse + hire without discarding the profile they built.
      await db.update(freelancerProfiles).set({ published: false, updatedAt: sql`NOW()` })
        .where(eq(freelancerProfiles.userId, userId));
      await bumpCacheVersion(c.env as Env, FREELANCER_PUBLIC_LIST_CACHE_KEY);
    }
    return c.json({ availableForHire: available });
  });

  // --------------------------------------------------------------- PUBLIC -----

  // GET / — browse the marketplace with search/filter/pagination. Public profiles
  // are world-readable; private ones only surface for a signed-in viewer (any
  // signed-in viewer — the slice is not per person, so it caches). Every criterion
  // is SQL, the page carries its exact total through a window count, and the cache
  // key folds in the version token the profile writers bump. Review aggregate
  // (rating) is joined in.
  router.get('/', async (c) => {
    const db = requestDb(c);
    const viewer = await optionalWebUserId(c);
    const filters = parseTalentFilters(c.req.query());
    const version = await getCacheVersion(c.env as Env, FREELANCER_PUBLIC_LIST_CACHE_KEY);
    const key = `fl:browse:bookable:v:${version}:${viewer ? 'member' : 'public'}:${JSON.stringify(filters)}`;

    const page = await getOrSetCached(c.env as Env, key, async () => {
      const rows = await (db
        .select({ ...profileWithUserColumns, ...ratingColumns, ...reputationColumns, ...bookableColumns, total: sql<number>`count(*) over()::int` })
        .from(freelancerProfiles)
        .innerJoin(users, eq(users.id, freelancerProfiles.userId))
        .where(and(
          eq(freelancerProfiles.published, true),
          viewer ? inArray(freelancerProfiles.visibility, ['public', 'private']) : eq(freelancerProfiles.visibility, 'public'),
          ...talentFilterConditions(filters),
        ))
        .orderBy(...talentOrder(filters.sort))
        .limit(filters.pageSize)
        .offset((filters.page - 1) * filters.pageSize) as unknown as Promise<Array<Record<string, unknown> & { total: number }>>);
      return { items: rows.map(mapPublicProfile), total: Number(rows[0]?.total ?? 0) };
    }, { kvTtlSeconds: PUBLIC_LIST_TTL });

    return c.json({ ...page, page: filters.page, pageSize: filters.pageSize });
  });

  // GET /:id/avatar[?w=] — serve a freelancer's uploaded profile picture from R2. Public
  // (profiles are public), so the talent card / detail / marketplace <img> all resolve
  // without a token. Registered before /:id so it isn't swallowed by it.
  //
  // ── THE `w` PARAMETER ────────────────────────────────────────────────────────────
  // Without it this serves the ORIGINAL bytes, exactly as it always has — every
  // `users.avatar_url` already stored points at that URL and must keep working. With it
  // the response is a square WebP at one of `AVATAR_WIDTHS`, derived once and kept in R2
  // beside the original (see `application/media/imageVariants.ts` for why R2 rather than
  // the edge cache, and why the widths are a closed set rather than any integer).
  //
  // A browse page of twenty-four 40px cards was pulling up to 24 × 5 MB to draw about a
  // thousand pixels of image; `?w=64` makes that a few kilobytes.
  router.get('/:id/avatar', async (c) => {
    const db = requestDb(c);
    const id = c.req.param('id');
    if (!c.env.UPLOADS) return c.json({ error: 'Not found' }, 404);

    const width = parseAvatarWidth(c.req.query('w'));
    // A width that is not on the list is refused rather than quietly served full-size:
    // an unbounded integer here is a resource-exhaustion vector with an R2 write behind
    // every step, and a silent fallback would hide the typo that caused it.
    if (width === 'invalid') {
      return c.json({ error: `w must be one of ${AVATAR_WIDTHS.join(', ')}` }, 400);
    }

    const [row] = await db.select({ avatar_key: freelancerProfiles.avatarKey })
      .from(freelancerProfiles)
      .where(or(eq(freelancerProfiles.userId, id), sql`lower(${freelancerProfiles.slug}) = ${id.toLowerCase()}`));
    const key = row?.avatar_key as string | undefined;
    if (!key) return c.json({ error: 'Not found' }, 404);

    if (width === null) {
      const obj = await c.env.UPLOADS.get(key);
      if (!obj) return c.json({ error: 'Not found' }, 404);
      const headers = new Headers();
      headers.set('Content-Type', obj.httpMetadata?.contentType ?? 'image/jpeg');
      headers.set('Cache-Control', 'public, max-age=86400');
      return new Response(obj.body, { headers });
    }

    // The transform reads the ORIGINAL through this same route with no `w`, so there is
    // no recursion: the un-sized branch above answers it directly from R2.
    const sourceUrl = `${new URL(c.req.url).origin}/api/freelancers/${encodeURIComponent(id)}/avatar`;
    const variant = await readAvatarVariant(c.env.UPLOADS, key, width, sourceUrl);
    if (!variant) return c.json({ error: 'Not found' }, 404);

    const headers = new Headers();
    headers.set('Content-Type', variant.contentType);
    // A DERIVED size is immutable — the key contains the original's UUID, so this exact
    // response can never change and may be cached hard. An ORIGINAL served because the
    // transform was unavailable must NOT be: caching the fallback for a day would pin a
    // full-size image at a small width long after the resize started working.
    headers.set('Cache-Control', variant.origin === 'derived'
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=300');
    // Says which was served, so a cache, a probe or a person can tell a real resize from
    // the honest fallback without measuring the bytes.
    headers.set('X-Image-Variant', variant.origin);
    return new Response(variant.body, { headers });
  });

  // GET /:id — one freelancer's public detail (+ rating + recent reviews). `:id` is
  // EITHER the raw user guid OR the vanity slug. Private profiles require auth.
  router.get('/:id', async (c) => {
    const db = requestDb(c);
    const id = c.req.param('id');
    const viewer = await optionalWebUserId(c);
    const [row] = await db.select({ ...profileWithUserColumns, ...ratingColumns, ...bookableColumns })
      .from(freelancerProfiles)
      .innerJoin(users, eq(users.id, freelancerProfiles.userId))
      .where(and(
        or(eq(freelancerProfiles.userId, id), sql`lower(${freelancerProfiles.slug}) = ${id.toLowerCase()}`),
        eq(freelancerProfiles.published, true),
      ));
    if (!row) return c.json({ error: 'Not found' }, 404);
    if (row.visibility === 'private' && !viewer) {
      return c.json({ error: 'This profile is only visible to signed-in members', code: 'AUTH_REQUIRED' }, 401);
    }
    const uid = row.user_id as string;
    const reviews = await db.select({
      rating: freelancerReviews.rating,
      comment: freelancerReviews.comment,
      created_at: freelancerReviews.createdAt,
      reviewer_name: users.displayName,
    }).from(freelancerReviews)
      .leftJoin(users, eq(users.id, freelancerReviews.reviewerUserId))
      // `direction` is a real column the Drizzle model does not declare yet.
      .where(and(eq(freelancerReviews.freelancerUserId, uid), sql`freelancer_reviews.direction = 'employer_to_freelancer'`))
      .orderBy(desc(freelancerReviews.createdAt))
      .limit(20);
    const stats = await computeFreelancerStats(db, c.env, uid, (row.currency as string) ?? 'USD');
    return c.json({
      ...mapPublicProfile(row),
      resume: await publicResumeFor(db, uid, Boolean(viewer)),
      stats,
      reviews: reviews.map((r) => ({ rating: Number(r.rating), comment: r.comment ?? null, createdAt: r.created_at, reviewerName: r.reviewer_name ?? null })),
    });
  });

  // GET /:id/booking-services — active services this published talent hosts.
  // The bind is host_ref, not the viewer's tenant. practice-ops stays authed.
  router.get('/:id/booking-services', async (c) => {
    const db = requestDb(c);
    const id = c.req.param('id');
    const viewer = await optionalWebUserId(c);
    const [row] = await db.select({
      userId: freelancerProfiles.userId,
      visibility: freelancerProfiles.visibility,
    })
      .from(freelancerProfiles)
      .where(and(
        or(eq(freelancerProfiles.userId, id), sql`lower(${freelancerProfiles.slug}) = ${id.toLowerCase()}`),
        eq(freelancerProfiles.published, true),
      ));
    if (!row) return c.json({ error: 'Not found' }, 404);
    if (row.visibility === 'private' && !viewer) {
      return c.json({ error: 'This profile is only visible to signed-in members', code: 'AUTH_REQUIRED' }, 401);
    }
    const services = await listServicesForHost(db, row.userId);
    return c.json({ services });
  });

  // POST /:id/reservations — founder Books into the advisor's tenant.
  router.post('/:id/reservations', authMiddleware, async (c) => {
    const db = requestDb(c);
    const id = c.req.param('id');
    const bookerRef = c.get('userId') as string;
    const [row] = await db.select({
      userId: freelancerProfiles.userId,
    })
      .from(freelancerProfiles)
      .where(and(
        or(eq(freelancerProfiles.userId, id), sql`lower(${freelancerProfiles.slug}) = ${id.toLowerCase()}`),
        eq(freelancerProfiles.published, true),
      ));
    if (!row) return c.json({ error: 'Not found' }, 404);
    if (row.userId === bookerRef) return c.json({ error: 'You cannot book your own session' }, 400);
    const b = await parseBody(c, TalentReserveBody);
    const serviceId = typeof b.serviceId === 'number' ? b.serviceId : Number(b.serviceId);
    if (!Number.isInteger(serviceId) || serviceId < 1) {
      return c.json({ error: 'serviceId must be a positive integer' }, 400);
    }
    const startsAt = new Date(b.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      return c.json({ error: 'startsAt must be an ISO timestamp' }, 400);
    }
    try {
      const actor = await resolveActorFromContext(c.env as Env, db, c);
      const reserved = await reserveForHost(db, c.env as Env, actor, row.userId, {
        serviceId,
        startsAt,
        bookerRef,
        bookerEmail: b.bookerEmail ?? null,
        timezone: b.timezone ?? undefined,
      });
      return c.json({
        id: reserved.id,
        serviceId: reserved.serviceId,
        startsAt: reserved.startsAt,
        endsAt: reserved.endsAt,
        status: reserved.status,
        timezone: reserved.timezone,
      }, 201);
    } catch (err) {
      if (err instanceof BookingError) return c.json({ error: err.message }, err.status);
      throw err;
    }
  });

  return router;
}

/**
 * The résumé a VISITOR may see on someone's public profile.
 *
 * This is the replacement for the hired.video iframe, and it is deliberately a
 * projection rather than the object: a viewer gets exactly one revision — the master —
 * with the revision history and the uploaded file's storage key removed, because the
 * variants someone tailored for specific employers are nobody else's business.
 *
 * Signing in widens the audience but never the depth: `recruiter_only` and
 * `connections` résumés become visible, still as one revision.
 */
async function publicResumeFor(
  db: Db,
  userId: string,
  signedIn: boolean,
): Promise<{ title: string; family: unknown } | null> {
  const resume = await readProfileResume(db, userId);
  if (!resume) return null;
  const family = projectPublicResumeFamily(resume.family, { audience: signedIn ? 'recruiter' : 'public' });
  return family ? { title: resume.title, family } : null;
}

/**
 * Engagement routes — /api/engagements/*.
 * Employer actions require the tenant JWT; a worker viewing their own
 * engagements uses the web JWT.
 */
/** The escrow moves that belong to the CLIENT. `submit` is absent on purpose — it is
 *  the freelancer's, and this list is what stops a tenant-authenticated caller from
 *  reaching it through the shared action route. */
const CLIENT_ESCROW_ACTIONS: readonly MilestoneAction[] = ['fund', 'approve', 'reject', 'release', 'cancel'];

export function createEngagementRoutes(_db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  const mapEngagement = (r: Record<string, unknown>) => ({
    id: r.id,
    tenantId: Number(r.tenant_id),
    tenantName: r.tenant_name ?? null,
    projectId: r.project_id == null ? null : Number(r.project_id),
    freelancerUserId: r.freelancer_user_id,
    freelancerName: r.freelancer_name ?? null,
    status: r.status,
    rateCents: r.rate_cents == null ? null : Number(r.rate_cents),
    currency: r.currency ?? 'USD',
    title: r.title ?? null,
    note: r.note ?? null,
    invitedAt: r.invited_at ?? null,
    hiredAt: r.hired_at ?? null,
    terminatedAt: r.terminated_at ?? null,
  });

  // GET /engagements — as EMPLOYER: this tenant's engagements. (Worker view is
  // GET /engagements/mine below.)
  router.get('/', authMiddleware, async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const rows = await db.select({ ...engagementColumns, freelancer_name: users.displayName })
      .from(freelancerEngagements)
      .innerJoin(users, eq(users.id, freelancerEngagements.freelancerUserId))
      .where(and(eq(freelancerEngagements.tenantId, tenantId), isNull(freelancerEngagements.terminatedAt)))
      .orderBy(desc(freelancerEngagements.invitedAt))
      .limit(500);
    return c.json(rows.map(mapEngagement));
  });

  // GET /engagements/mine — as WORKER (web JWT): every tenant I'm engaged with.
  router.get('/mine', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const rows = await db.select({ ...engagementColumns, tenant_name: tenants.name })
      .from(freelancerEngagements)
      .innerJoin(tenants, eq(tenants.id, freelancerEngagements.tenantId))
      .where(and(eq(freelancerEngagements.freelancerUserId, userId), isNull(freelancerEngagements.terminatedAt)))
      .orderBy(desc(freelancerEngagements.invitedAt))
      .limit(500);
    return c.json(rows.map(mapEngagement));
  });

  // POST /engagements — an employer HIRES / invites a freelancer (optionally onto
  // a project). status 'active' hires immediately; 'interviewing'/'invited' opens
  // an interview first. Idempotent-ish: reuses the active engagement if one exists.
  router.post('/', authMiddleware, async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const actor = c.get('userId') as string;
    const b = await parseBody(c, HireBody);
    // Must be a PUBLISHED for-hire profile — the same gate the marketplace browse
    // uses. This covers both dedicated 'freelancer' accounts AND standard builders
    // who opted in to being hired (available_for_hire), so hiring never checks the
    // account type directly.
    const [prof] = await db.select({
      user_id: freelancerProfiles.userId,
      hourly_rate_cents: freelancerProfiles.hourlyRateCents,
      currency: freelancerProfiles.currency,
    }).from(freelancerProfiles)
      .innerJoin(users, eq(users.id, freelancerProfiles.userId))
      .where(and(eq(freelancerProfiles.userId, b.freelancerUserId), eq(freelancerProfiles.published, true)));
    if (!prof) return c.json({ error: 'Freelancer not found' }, 404);
    const status: string = b.status ?? 'invited';
    const rate = typeof b.rateCents === 'number' ? Math.round(b.rateCents) : (prof.hourly_rate_cents as number | null);
    const projectId = b.projectId ?? null;

    const [existing] = await db.select({ id: freelancerEngagements.id })
      .from(freelancerEngagements)
      .where(and(
        eq(freelancerEngagements.tenantId, tenantId),
        eq(freelancerEngagements.freelancerUserId, b.freelancerUserId),
        sql`COALESCE(${freelancerEngagements.projectId}, 0) = COALESCE(${projectId}, 0)`,
        isNull(freelancerEngagements.terminatedAt),
      ));
    const [ten] = await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId));
    const tenantName = (ten?.name as string) ?? 'A workspace';
    const notifyKind = status === 'active' ? 'hired' : status === 'interviewing' ? 'interview' : 'invite';
    if (existing) {
      await db.update(freelancerEngagements).set({
        status,
        updatedAt: sql`NOW()`,
        hiredAt: sql`CASE WHEN ${status} = 'active' AND ${freelancerEngagements.hiredAt} IS NULL THEN NOW() ELSE ${freelancerEngagements.hiredAt} END`,
      }).where(scopedToTenant(freelancerEngagements, tenantId, eq(freelancerEngagements.id, existing.id)));
      await notify(db, c.env, { userId: b.freelancerUserId, tenantId, kind: notifyKind, title: `${tenantName} updated your engagement`, body: b.note ?? null, ref: existing.id as string });
      await invalidateCached(c.env as Env, freelancerStatsCacheKey(b.freelancerUserId));
      await invalidateActiveEngagements(c.env as Env, b.freelancerUserId);
      return c.json({ id: existing.id, status, reused: true });
    }
    const id = crypto.randomUUID();
    await db.insert(freelancerEngagements).values({
      id,
      tenantId,
      projectId,
      freelancerUserId: b.freelancerUserId,
      status,
      rateCents: rate,
      currency: (prof.currency as string) ?? 'USD',
      title: b.title ?? null,
      note: b.note ?? null,
      createdByUserId: actor,
      // The shape at the time of hire. A direct hire has no posting to derive it from,
      // which is the whole reason the column exists (0928) — an unstated shape stays
      // null and the escrow work gate reads it as not-fixed-price.
      engagementType: hireShape(b.engagementType),
      hiredAt: status === 'active' ? new Date() : null,
    });
    await notify(db, c.env, { userId: b.freelancerUserId, tenantId, kind: notifyKind, title: status === 'active' ? `${tenantName} hired you` : `${tenantName} wants to ${status === 'interviewing' ? 'interview' : 'engage'} you`, body: b.title ?? b.note ?? null, ref: id });
    await invalidateCached(c.env as Env, freelancerStatsCacheKey(b.freelancerUserId));
    await invalidateActiveEngagements(c.env as Env, b.freelancerUserId);

    // Unified audit stream: a hire / engagement decision, attributed to the
    // manager who made it. Target is the external talent + the new engagement.
    c.executionCtx.waitUntil((async () => {
      const actorIdentity = await resolveActorFromContext(c.env as Env, db, c);
      await recordActivity(c.env as Env, db, {
        tenantId,
        projectId,
        actor: actorIdentity,
        verb: status === 'active' ? 'member.hired' : 'engagement.created',
        targetType: 'engagement',
        targetId: id,
        targetLabel: b.title ?? 'Engagement',
        summary: status === 'active' ? `Hired external talent (${status})` : `Invited external talent (${status})`,
        metadata: { engagementId: id, freelancerUserId: b.freelancerUserId, status, projectId },
      });
    })().catch((error) => {
      reportCaughtError(error, { source: "presentation/routes/freelancerRoutes.ts", operation: "createEngagementRoutes" });
    }));
    return c.json({ id, status }, 201);
  });

  // PATCH /engagements/:id — move an engagement's status (interview → active, or
  // decline). Tenant-scoped so an employer can only touch its own engagements.
  router.patch('/:id', authMiddleware, async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const id = c.req.param('id');
    const b = await parseBody(c, EngagementPatchBody);
    const status: string | null = b.status ?? null;
    if (!status && b.rateCents == null && b.title == null) return c.json({ error: 'nothing to update' }, 400);
    const rows = await db.update(freelancerEngagements).set({
      status: sql`COALESCE(${status}, ${freelancerEngagements.status})`,
      rateCents: sql`COALESCE(${typeof b.rateCents === 'number' ? Math.round(b.rateCents) : null}, ${freelancerEngagements.rateCents})`,
      title: sql`COALESCE(${b.title ?? null}, ${freelancerEngagements.title})`,
      hiredAt: sql`CASE WHEN ${status} = 'active' AND ${freelancerEngagements.hiredAt} IS NULL THEN NOW() ELSE ${freelancerEngagements.hiredAt} END`,
      updatedAt: sql`NOW()`,
    }).where(and(
      eq(freelancerEngagements.id, id),
      eq(freelancerEngagements.tenantId, tenantId),
      isNull(freelancerEngagements.terminatedAt),
    )).returning({
      id: freelancerEngagements.id,
      status: freelancerEngagements.status,
      freelancer_user_id: freelancerEngagements.freelancerUserId,
    });
    const updated = rows[0];
    if (!updated) return c.json({ error: 'Not found' }, 404);
    await invalidateCached(c.env as Env, freelancerStatsCacheKey(updated.freelancer_user_id as string));
    await invalidateActiveEngagements(c.env as Env, updated.freelancer_user_id as string);
    return c.json({ id, status: updated.status });
  });

  // DELETE /engagements/:id — TERMINATE employment. Soft delete (terminated_at)
  // so hours/timecards keep their provenance; the engagement drops out of active
  // lists. Idempotent.
  router.delete('/:id', authMiddleware, async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const id = c.req.param('id');
    const reason = (await parseBody(c, TerminateBody)).reason ?? null;
    const rows = await db.update(freelancerEngagements).set({
      terminatedAt: sql`NOW()`,
      terminatedReason: reason,
      status: 'terminated',
      updatedAt: sql`NOW()`,
    }).where(and(
      eq(freelancerEngagements.id, id),
      eq(freelancerEngagements.tenantId, tenantId),
      isNull(freelancerEngagements.terminatedAt),
    )).returning({ freelancer_user_id: freelancerEngagements.freelancerUserId });
    if (rows[0]) {
      const [ten] = await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId));
      await notify(db, c.env, { userId: rows[0].freelancer_user_id as string, tenantId, kind: 'terminated', title: `${(ten?.name as string) ?? 'A workspace'} ended your engagement`, body: reason, ref: id });
      await invalidateCached(c.env as Env, freelancerStatsCacheKey(rows[0].freelancer_user_id as string));
      await invalidateActiveEngagements(c.env as Env, rows[0].freelancer_user_id as string);
    }
    return c.json({ ok: true });
  });

  // POST /:id/respond — WORKER (web JWT) accepts or declines an invite/interview.
  // Accept → 'active' (sets hired_at); decline → 'declined'. Only the engaged
  // freelancer may respond; notifies the employer who created it.
  router.post('/:id/respond', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const id = c.req.param('id');
    const b = await parseBody(c, RespondBody);
    const target = b.accept ? 'active' : 'declined';
    const rows = await db.update(freelancerEngagements).set({
      status: target,
      hiredAt: sql`CASE WHEN ${target} = 'active' AND ${freelancerEngagements.hiredAt} IS NULL THEN NOW() ELSE ${freelancerEngagements.hiredAt} END`,
      updatedAt: sql`NOW()`,
    }).where(and(
      eq(freelancerEngagements.id, id),
      eq(freelancerEngagements.freelancerUserId, userId),
      isNull(freelancerEngagements.terminatedAt),
      inArray(freelancerEngagements.status, ['invited', 'interviewing']),
    )).returning({
      tenant_id: freelancerEngagements.tenantId,
      created_by_user_id: freelancerEngagements.createdByUserId,
    });
    const row = rows[0];
    if (!row) return c.json({ error: 'Not found or not pending' }, 404);
    await invalidateCached(c.env as Env, freelancerStatsCacheKey(userId));
    await invalidateActiveEngagements(c.env as Env, userId);
    const [me] = await db.select({ display_name: users.displayName }).from(users).where(eq(users.id, userId));
    if (row.created_by_user_id) {
      await notify(db, c.env, {
        userId: row.created_by_user_id as string, tenantId: Number(row.tenant_id),
        kind: b.accept ? 'accepted' : 'declined',
        title: `${(me?.display_name as string) ?? 'A freelancer'} ${b.accept ? 'accepted' : 'declined'} the engagement`, ref: id,
      });
    }
    return c.json({ ok: true, status: target });
  });

  // POST /:id/review — EMPLOYER (tenant JWT) rates the freelancer for this engagement
  // (1..5 + comment + optional "would work again"). One review per engagement PER
  // DIRECTION; feeds the freelancer's rating + Job Success Score.
  router.post('/:id/review', authMiddleware, async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const actor = c.get('userId') as string;
    const id = c.req.param('id');
    const b = await parseBody(c, ReviewBody);
    const rating = Math.max(1, Math.min(5, Math.round(b.rating)));
    const [eng] = await db.select({
      id: freelancerEngagements.id,
      freelancer_user_id: freelancerEngagements.freelancerUserId,
    }).from(freelancerEngagements)
      .where(and(eq(freelancerEngagements.id, id), eq(freelancerEngagements.tenantId, tenantId)));
    if (!eng) return c.json({ error: 'Engagement not found' }, 404);
    const wouldWorkAgain = typeof b.wouldWorkAgain === 'boolean' ? b.wouldWorkAgain : null;
    await db.insert(freelancerReviews).values({
      id: crypto.randomUUID(), engagementId: id, tenantId,
      freelancerUserId: eng.freelancer_user_id as string, reviewerUserId: actor,
      rating, comment: b.comment ?? null, direction: 'employer_to_freelancer', wouldWorkAgain,
    }).onConflictDoUpdate({
      target: [freelancerReviews.engagementId, freelancerReviews.direction],
      set: { rating, comment: b.comment ?? null, wouldWorkAgain, updatedAt: new Date() },
    });
    // Rating + JSS show on the (cached) public list and the freelancer's stat block.
    await bumpCacheVersion(c.env as Env, FREELANCER_PUBLIC_LIST_CACHE_KEY);
    await invalidateCached(c.env as Env, freelancerStatsCacheKey(eng.freelancer_user_id as string));
    await invalidateActiveEngagements(c.env as Env, eng.freelancer_user_id as string);
    await notify(db, c.env, { userId: eng.freelancer_user_id as string, tenantId, kind: 'review', title: `You received a ${rating}★ review`, body: b.comment ?? null, ref: id });
    return c.json({ ok: true, rating });
  });

  // POST /:id/review-client — FREELANCER (web JWT) rates the CLIENT for this
  // engagement (the reverse direction). Builds the client's two-way reputation shown
  // on job postings so other freelancers can vet who they bid with.
  router.post('/:id/review-client', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const id = c.req.param('id');
    const b = await parseBody(c, ReviewBody);
    const rating = Math.max(1, Math.min(5, Math.round(b.rating)));
    const [eng] = await db.select({
      id: freelancerEngagements.id,
      tenant_id: freelancerEngagements.tenantId,
      created_by_user_id: freelancerEngagements.createdByUserId,
    }).from(freelancerEngagements)
      .where(and(
        eq(freelancerEngagements.id, id),
        eq(freelancerEngagements.freelancerUserId, userId),
        isNotNull(freelancerEngagements.hiredAt),
      ));
    if (!eng) return c.json({ error: 'Engagement not found' }, 404);
    const wouldWorkAgain = typeof b.wouldWorkAgain === 'boolean' ? b.wouldWorkAgain : null;
    await db.insert(freelancerReviews).values({
      id: crypto.randomUUID(), engagementId: id, tenantId: Number(eng.tenant_id),
      freelancerUserId: userId, reviewerUserId: userId, rating,
      comment: b.comment ?? null, direction: 'freelancer_to_employer', wouldWorkAgain,
    }).onConflictDoUpdate({
      target: [freelancerReviews.engagementId, freelancerReviews.direction],
      set: { rating, comment: b.comment ?? null, wouldWorkAgain, updatedAt: new Date() },
    });
    // Client rating rides the (cached) open-jobs list — bust it so it reflects promptly.
    await invalidateCached(c.env as Env, 'jobs:public:open');
    if (eng.created_by_user_id) {
      await notify(db, c.env, { userId: eng.created_by_user_id as string, tenantId: Number(eng.tenant_id), kind: 'review', title: `A freelancer left you a ${rating}★ review`, body: b.comment ?? null, ref: id });
    }
    return c.json({ ok: true, rating });
  });

  // ---- Fixed-price milestones + escrow ---------------------------------------
  //
  // Hourly work is transacted through timecards; this is the fixed-bid equivalent.
  // Every decision about WHO may do WHAT is `application/marketplace/escrow.ts` — these
  // routes only resolve the caller's party and translate a refusal into a status code.
  //
  // The two halves are split by AUTHORITY, not by convenience: the client acts with the
  // tenant JWT (`authMiddleware`) and the freelancer with the web JWT
  // (`webAuthMiddleware`), which is what makes "only the freelancer may submit" and
  // "only the client may approve" structural rather than a role check somebody could
  // forget. The `/mine/...` prefix mirrors the split `GET /` and `GET /mine` above
  // already draw, and is declared BEFORE `/:id/...` so `mine` is never read as an id.

  // A refusal's HTTP status is `ESCROW_REFUSAL_STATUS` (owned by `disputeRoutes`): ONE
  // table for both doors, because `DisputeRefusal` extends `EscrowRefusal` precisely so
  // one translation serves both.

  // GET /mine/milestones — WORKER: every milestone I am engaged on, with the money
  // rolled up. The "what am I owed" view.
  router.get('/mine/milestones', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const milestones = await readFreelancerMilestones(db, c.get('userId') as string);
    return c.json({ milestones, summary: summariseEscrow(milestones) });
  });

  // POST /mine/milestones/:milestoneId/submit — WORKER: deliver a funded milestone.
  // The only escrow move a freelancer may make, and it is unavailable until the client
  // has funded — which is the funded-before-work gate, enforced by the machine rather
  // than by asking the surface to hide a button.
  router.post('/mine/milestones/:milestoneId/submit', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const milestoneId = c.req.param('milestoneId');
    // Scoped BY the acting user, so the tenant comes from the row rather than from the
    // caller — see `milestoneTenantForFreelancer`.
    const tenantId = await milestoneTenantForFreelancer(db, milestoneId, userId);
    if (tenantId === null) return c.json({ error: 'Not found' }, 404);
    const b = await parseBody(c, MilestoneNoteBody);
    const result = await moveMilestone(c.env as Env, db, {
      tenantId, milestoneId, action: 'submit', party: 'freelancer', actorUserId: userId, note: b.note ?? null,
    });
    return result.ok
      ? c.json({ milestone: result.milestone })
      : refusalResponse(c, result.reason, ESCROW_REFUSAL_STATUS);
  });

  // ----------------------------------------------------------- DISPUTES (worker) ----
  //
  // The freelancer's half of mediation. The CLIENT's half — and the mediator's — is
  // `/api/disputes` (tenant JWT); the split is the same authority split every other
  // escrow route draws, and it is what makes "either party may raise a dispute"
  // structural: the two doors authenticate two different subjects and each supplies its
  // own `party` rather than reading one off the request body.

  // GET /mine/disputes — every dispute I am party to, across every workspace that has
  // hired me. Includes disputes the CLIENT raised: those are the ones I most need to
  // answer, and filtering on who raised it would hide exactly them.
  router.get('/mine/disputes', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const disputes = await listFreelancerDisputes(db, c.env as Env, c.get('userId') as string);
    return c.json({ disputes });
  });

  // POST /mine/milestones/:milestoneId/dispute — WORKER: raise a dispute. The money
  // stays held; nothing moves until somebody rules.
  router.post('/mine/milestones/:milestoneId/dispute', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const milestoneId = c.req.param('milestoneId');
    const tenantId = await milestoneTenantForFreelancer(db, milestoneId, userId);
    if (tenantId === null) return c.json({ error: 'not_found' }, 404);
    const b = await parseBody(c, RaiseDisputeBody);
    const result = await raiseDispute(c.env as Env, db, {
      tenantId, milestoneId, party: 'freelancer', actorUserId: userId, reason: b.reason, detail: b.detail ?? null,
    });
    return result.ok
      ? c.json({ dispute: result.dispute }, 201)
      : refusalResponse(c, result.reason, ESCROW_REFUSAL_STATUS);
  });

  // POST /mine/disputes/:disputeId/statement — WORKER: file (or revise) my position and
  // the evidence behind it.
  router.post('/mine/disputes/:disputeId/statement', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const disputeId = Number(c.req.param('disputeId'));
    if (!Number.isInteger(disputeId)) return c.json({ error: 'not_found' }, 404);
    // Resolved BY the acting user, so the tenant comes from the row — the same reason
    // `milestoneTenantForFreelancer` exists rather than a tenant parameter.
    const tenantId = await disputeTenantForFreelancer(db, disputeId, userId);
    if (tenantId === null) return c.json({ error: 'not_found' }, 404);
    const b = await parseBody(c, DisputeStatementBody);
    const result = await fileDisputeStatement(c.env as Env, db, {
      tenantId, disputeId, party: 'freelancer', authorRef: userId, position: b.position, evidence: b.evidence,
    });
    return result.ok
      ? c.json({ dispute: result.dispute })
      : refusalResponse(c, result.reason, ESCROW_REFUSAL_STATUS);
  });

  // POST /mine/disputes/:disputeId/withdraw — WORKER: call off a dispute I raised. The
  // module refuses one raised by the other side, in the predicate rather than after it.
  router.post('/mine/disputes/:disputeId/withdraw', webAuthMiddleware, async (c) => {
    const db = requestDb(c);
    const userId = c.get('userId') as string;
    const disputeId = Number(c.req.param('disputeId'));
    if (!Number.isInteger(disputeId)) return c.json({ error: 'not_found' }, 404);
    const tenantId = await disputeTenantForFreelancer(db, disputeId, userId);
    if (tenantId === null) return c.json({ error: 'not_found' }, 404);
    const result = await withdrawDispute(c.env as Env, db, { tenantId, disputeId, actorUserId: userId });
    return result.ok
      ? c.json({ dispute: result.dispute })
      : refusalResponse(c, result.reason, ESCROW_REFUSAL_STATUS);
  });

  // GET /:id/milestones — CLIENT: one engagement's schedule, its escrow summary, and
  // whether work is authorised.
  router.get('/:id/milestones', authMiddleware, async (c) => {
    const db = requestDb(c);
    const view = await readEngagementSchedule(db, c.get('tenantId') as number, c.req.param('id'));
    return c.json(view);
  });

  // POST /:id/milestones — CLIENT: add a deliverable. Always lands in `draft`; writing
  // a milestone down never funds it.
  router.post('/:id/milestones', authMiddleware, async (c) => {
    const db = requestDb(c);
    const tenantId = c.get('tenantId') as number;
    const engagementId = c.req.param('id');
    const b = await parseBody(c, CreateMilestoneBody);
    const amountCents = b.amountCents ?? 0;
    // The engagement must be this tenant's, and the line inherits its freelancer — the
    // shared authoring use case owns that rule (milestones.ts `addScheduleMilestone`).
    const milestone = await addScheduleMilestone(db, {
      tenantId,
      parent: { kind: 'engagement', engagementId },
      title: b.title,
      description: b.description ?? null,
      amountCents,
      currency: b.currency,
      sequence: b.sequence ?? 0,
      dueAt: b.dueAt ? new Date(b.dueAt) : null,
      createdByUserId: c.get('userId') as string,
    });
    if (!milestone) return c.json({ error: 'Engagement not found' }, 404);
    return c.json({ milestone }, 201);
  });

  // POST /milestones/:milestoneId/:action — CLIENT: fund, approve, reject, release or
  // cancel. ONE route rather than five, because the five differ only in a word the
  // state machine already understands — five endpoints would be five places to forget
  // the gate.
  router.post('/milestones/:milestoneId/:action', authMiddleware, async (c) => {
    const db = requestDb(c);
    const action = c.req.param('action');
    if (!CLIENT_ESCROW_ACTIONS.includes(action as MilestoneAction)) {
      return c.json({ error: 'unknown_action' }, 400);
    }
    const b = await parseBody(c, MilestoneNoteBody);
    const result = await moveMilestone(c.env as Env, db, {
      tenantId: c.get('tenantId') as number,
      milestoneId: c.req.param('milestoneId'),
      action: action as MilestoneAction,
      party: 'client',
      actorUserId: c.get('userId') as string,
      note: b.note ?? null,
    });
    // A move that moved money changed the freelancer's statement. Invalidated HERE
    // rather than inside `moveMilestone` because that module is the escrow writer and
    // knows nothing about the earnings report — and a report that lagged a release by
    // its TTL would tell somebody they had not been paid for work they had been.
    if (result.ok && result.movedMoney && result.milestone.freelancerUserId) {
      await invalidateEarnings(c.env as Env, result.milestone.freelancerUserId);
    }
    return result.ok
      // `payoutConfigured: false` is not an error — the ledger entry is the platform's
      // own record and a self-hosted deployment with no payout webhook still releases.
      // The surface reads it to say "recorded, settle manually" rather than "paid".
      ? c.json({ milestone: result.milestone, movedMoney: result.movedMoney, payoutConfigured: result.payoutConfigured })
      : refusalResponse(c, result.reason, ESCROW_REFUSAL_STATUS);
  });

  // POST /milestones/:milestoneId/dispute — CLIENT: raise a dispute.
  //
  // Deliberately NOT folded into the shared `:action` route above. That route's whole
  // safety property is that `CLIENT_ESCROW_ACTIONS` is a closed list of moves the escrow
  // machine already understands, and `dispute` is not one of them — adding a word to
  // that list that `evaluateEscrow` cannot judge would put an unjudged verb through the
  // gate the list exists to be.
  router.post('/milestones/:milestoneId/dispute', authMiddleware, async (c) => {
    const db = requestDb(c);
    const b = await parseBody(c, RaiseDisputeBody);
    const result = await raiseDispute(c.env as Env, db, {
      tenantId: c.get('tenantId') as number,
      milestoneId: c.req.param('milestoneId'),
      party: 'client',
      actorUserId: c.get('userId') as string,
      reason: b.reason,
      detail: b.detail ?? null,
    });
    return result.ok
      ? c.json({ dispute: result.dispute }, 201)
      : refusalResponse(c, result.reason, ESCROW_REFUSAL_STATUS);
  });

  // DELETE /milestones/:milestoneId — CLIENT: drop a draft. Refuses anything further
  // along, because a milestone that has held money is a financial record.
  router.delete('/milestones/:milestoneId', authMiddleware, async (c) => {
    const db = requestDb(c);
    const deleted = await deleteDraftMilestone(db, c.get('tenantId') as number, c.req.param('milestoneId'));
    return deleted ? c.json({ ok: true }) : c.json({ error: 'wrong_status' }, 409);
  });

  return router;
}
