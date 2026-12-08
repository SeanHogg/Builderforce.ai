/**
 * The tenant rows that replay the routes already owning this data: the signed-in
 * person's listing, the Career 360 state, the jobs / proposals pipeline and the talent
 * directory. Not guest-safe — every one of them reaches a tenant resource.
 */
import {
  auditProfile, declaredRoleSkillTokens, listingReadiness, postingTypesFor, ROLE_PROFILES,
} from '../../career';
import { displaySkill } from '@builderforce/creation-canvas-contract';
import { replayRoute, type BuiltinTool } from '../builtinToolContext';
import { B, N, num, obj, S, SA, str, type Json } from '../builtinToolSchema';
import { ownListing, requireText, strArray, toCareerListing } from './helpers';

export const MARKETPLACE_TOOLS: BuiltinTool[] = [
  {
    tool: 'listing.get_mine',
    mutates: false,
    description: 'Read the signed-in person\'s own "list my services / hire me" listing, including their career intent (what they are seeking, target roles, seniority, salary expectation, work mode, notice period) and their marketplace stats. Call this before advising on their listing or drafting an application, so you are working from what is actually published rather than what they remember publishing.',
    parameters: obj({}),
    run: async (ctx) => ownListing(ctx),
  },
  {
    tool: 'listing.update',
    mutates: true,
    description: 'Update the signed-in person\'s listing. This is ONE listing serving two kinds of demand: set `seeking` to "services" (project/contract work), "employment" (full-time roles), "both", or "not_looking". The career fields — targetRoles, seniority, desiredSalaryMin/MaxCents, workMode ("remote"|"hybrid"|"onsite"), noticePeriodDays, openToRelocation — are what an employment search matches on; without them a strong profile never surfaces for a job. Send only the fields you are changing after the person has approved the exact wording of anything public.',
    parameters: obj({
      headline: S, bio: S, discipline: S, skills: SA, hourlyRateCents: N, currency: S,
      visibility: S, availability: S, published: B, location: S, timezone: S, slug: S, displayName: S,
      seeking: S, targetRoles: SA, seniority: S, desiredSalaryMinCents: N, desiredSalaryMaxCents: N,
      workMode: S, noticePeriodDays: N, openToRelocation: B,
    }),
    run: async (ctx, a) => {
      // PATCH /me replaces the row, so a partial patch would silently blank every field
      // the caller did not send. Read-merge-write against the live listing instead: an
      // agent asked to "set me to open for employment" must not erase the bio.
      const current = await ownListing(ctx);
      const merged: Json = {
        headline: current.headline ?? null, bio: current.bio ?? null, discipline: current.discipline ?? null,
        skills: strArray(current.skills), hourlyRateCents: current.hourlyRateCents ?? null,
        currency: current.currency ?? 'USD', visibility: current.visibility ?? 'private',
        availability: current.availability ?? 'open', published: current.published === true,
        location: current.location ?? null, timezone: current.timezone ?? null,
        seeking: current.seeking ?? 'services', targetRoles: strArray(current.targetRoles),
        seniority: current.seniority ?? null,
        desiredSalaryMinCents: current.desiredSalaryMinCents ?? null,
        desiredSalaryMaxCents: current.desiredSalaryMaxCents ?? null,
        workMode: current.workMode ?? null, noticePeriodDays: current.noticePeriodDays ?? null,
        openToRelocation: current.openToRelocation === true,
      };
      for (const [key, value] of Object.entries(a)) {
        if (value !== undefined && value !== null) merged[key] = value;
      }
      await replayRoute(ctx, 'PATCH', '/api/freelancers/me', merged);
      return { ok: true, listing: await ownListing(ctx) };
    },
  },
  {
    tool: 'listing.set_available_for_hire',
    mutates: true,
    description: 'Turn the "available for hire" opt-in on or off. This is the gate on the whole supply side: with it off the person cannot bid on a posting or apply to a role, and their listing is unpublished from browse (the profile itself is kept, not discarded). Turning it on also provisions their public profile. Confirm with the person before switching it off — it removes them from every search.',
    parameters: obj({ available: B }, ['available']),
    run: async (ctx, a) => replayRoute(ctx, 'POST', '/api/freelancers/me/availability', { available: a.available === true }),
  },
  {
    tool: 'listing.audit',
    mutates: false,
    description: 'Grade the signed-in person\'s live public listing 0–100 against the fields that actually drive discovery, with each check weighted and explained. Use it to answer "why is nobody contacting me?". For the per-channel view of what is blocking services versus employment discovery specifically, use listing.readiness.',
    parameters: obj({}),
    run: async (ctx) => {
      const row = await ownListing(ctx);
      const listing = toCareerListing(row);
      return {
        audit: auditProfile({
          headline: listing.headline, bio: listing.bio, skills: listing.skills,
          discipline: listing.discipline, hourlyRateCents: listing.hourlyRateCents,
          location: listing.location, timezone: listing.timezone, avatarKey: listing.avatarKey,
          slug: listing.slug, published: listing.published, availability: listing.availability,
          resumeTitle: listing.resumeTitle, seeking: listing.seeking, targetRoles: listing.targetRoles,
        }),
        readiness: listingReadiness(listing),
      };
    },
  },
  {
    tool: 'hr.career360_state',
    mutates: false,
    description: 'Career 360 state: the signed-in person\'s listing, the destinations they have declared as targets, and the full catalogue of destinations the planner can reason about. Call this to orient before suggesting targets, so the plan starts from what they have already said they want rather than from scratch.',
    parameters: obj({}),
    run: async (ctx) => {
      const row = await ownListing(ctx);
      const listing = toCareerListing(row);
      return {
        seeking: listing.seeking,
        declaredTargets: listing.targetRoles,
        seniority: listing.seniority,
        offeredPostingTypes: postingTypesFor(listing.seeking),
        availableTargets: ROLE_PROFILES.map((r) => ({ id: r.id, title: r.title, family: r.family, level: r.level })),
        // The skills every destination above is scored on. Without it the model rates a
        // résumé against skills it made up, and the gap it names is one no plan closes.
        skillVocabulary: declaredRoleSkillTokens().map(displaySkill),
        instruction: 'If `declaredTargets` is empty, run hr.career360_suggest_targets over their résumé and offer the top results. If it is not, plan against what they already chose rather than re-litigating the choice.',
      };
    },
  },
  {
    tool: 'jobs.search',
    mutates: false,
    description: 'Search OPEN postings on the marketplace — both project/contract gigs and full-time roles (postingType "fte"). Filter by free text, discipline or skill. This is the demand side of "hire me": use it to find work for the person you are helping, then jobs.get for the detail and recruiter.match_job to decide whether applying is worth their afternoon.',
    parameters: obj({ q: S, discipline: S, skill: S }),
    run: async (ctx, a) => {
      const params = new URLSearchParams();
      if (str(a.q).trim()) params.set('q', str(a.q).trim().slice(0, 200));
      if (str(a.discipline).trim()) params.set('discipline', str(a.discipline).trim());
      if (str(a.skill).trim()) params.set('skill', str(a.skill).trim());
      const query = params.toString();
      // The unfiltered public slice is served from the shared read-through cache by the
      // route itself, so repeated agent searches cost one real query per fill.
      return replayRoute(ctx, 'GET', `/api/jobs${query ? `?${query}` : ''}`);
    },
  },
  {
    tool: 'jobs.get',
    mutates: false,
    description: 'Read one job posting in full — description, requirements, skills, rate range, posting type — plus whether the signed-in person has already applied to it (`myProposal`). Check that field before drafting an application: applying twice to the same posting is the most common self-inflicted wound in a job search.',
    parameters: obj({ jobId: S }, ['jobId']),
    run: async (ctx, a) => replayRoute(ctx, 'GET', `/api/jobs/${encodeURIComponent(requireText(a.jobId, 'jobId', 1))}`),
  },
  {
    tool: 'proposals.submit',
    mutates: true,
    description: 'Apply. Submits the signed-in person\'s proposal to a posting — a bid on a gig, or a job application on a full-time ("fte") posting: both are the same object on this platform, which is why the pipeline (submitted → shortlisted → accepted → declined) is the same too. Requires "available for hire" to be on. NEVER submit without showing the person the exact cover note first and getting explicit approval: this is outward-facing and it goes out under their name.',
    parameters: obj({ jobId: S, coverNote: S, rateCents: N }, ['jobId', 'coverNote']),
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/jobs/${encodeURIComponent(requireText(a.jobId, 'jobId', 1))}/proposals`, {
      coverNote: requireText(a.coverNote, 'coverNote', 20),
      ...(a.rateCents == null ? {} : { rateCents: num(a.rateCents) }),
    }),
  },
  {
    tool: 'proposals.mine',
    mutates: false,
    description: 'List every proposal and application the signed-in person has submitted, with its current stage. THIS IS THE APPLICATION PIPELINE — the job search as one list instead of forty browser tabs. Use it to answer "where am I up to?", to spot what has gone quiet, and to decide what to follow up before sending anything new.',
    parameters: obj({}),
    run: async (ctx) => replayRoute(ctx, 'GET', '/api/jobs/proposals/mine'),
  },
  {
    tool: 'proposals.withdraw',
    mutates: true,
    description: 'Withdraw one of the signed-in person\'s own submitted proposals or applications. Confirm before calling: withdrawing is visible to the employer and cannot be undone by re-applying to the same posting.',
    parameters: obj({ proposalId: S }, ['proposalId']),
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/jobs/proposals/${encodeURIComponent(requireText(a.proposalId, 'proposalId', 1))}/withdraw`, {}),
  },
  {
    tool: 'recruiter.source_candidates',
    mutates: false,
    description: 'Search the talent directory for people who have opted in to being hired, filtered by free text, discipline, skill or rate range. Each result carries their listing and reputation. Pair with recruiter.screen_candidate to evaluate a shortlist against a posting\'s stated criteria — and screen only on what the posting stated.',
    parameters: obj({ q: S, discipline: S, skill: S, minRate: N, maxRate: N, page: N, pageSize: N }),
    run: async (ctx, a) => {
      const params = new URLSearchParams();
      for (const key of ['q', 'discipline', 'skill', 'sort'] as const) {
        if (str(a[key]).trim()) params.set(key, str(a[key]).trim().slice(0, 200));
      }
      for (const key of ['minRate', 'maxRate', 'page', 'pageSize'] as const) {
        if (a[key] != null) params.set(key, String(num(a[key])));
      }
      const query = params.toString();
      return replayRoute(ctx, 'GET', `/api/freelancers${query ? `?${query}` : ''}`);
    },
  },
];
