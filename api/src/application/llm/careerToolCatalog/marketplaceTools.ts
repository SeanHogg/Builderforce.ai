import { marketplaceTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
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
import { num, str, type Json } from '../builtinToolSchema';
import { ownListing, requireText, strArray, toCareerListing } from './helpers';

export const MARKETPLACE_TOOLS: BuiltinTool[] = [
  {
    ...definitions['listing.get_mine'],
    run: async (ctx) => ownListing(ctx),
  },
  {
    ...definitions['listing.update'],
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
    ...definitions['listing.set_available_for_hire'],
    run: async (ctx, a) => replayRoute(ctx, 'POST', '/api/freelancers/me/availability', { available: a.available === true }),
  },
  {
    ...definitions['listing.audit'],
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
    ...definitions['hr.career360_state'],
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
    ...definitions['jobs.search'],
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
    ...definitions['jobs.get'],
    run: async (ctx, a) => replayRoute(ctx, 'GET', `/api/jobs/${encodeURIComponent(requireText(a.jobId, 'jobId', 1))}`),
  },
  {
    ...definitions['proposals.submit'],
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/jobs/${encodeURIComponent(requireText(a.jobId, 'jobId', 1))}/proposals`, {
      coverNote: requireText(a.coverNote, 'coverNote', 20),
      ...(a.rateCents == null ? {} : { rateCents: num(a.rateCents) }),
    }),
  },
  {
    ...definitions['proposals.mine'],
    run: async (ctx) => replayRoute(ctx, 'GET', '/api/jobs/proposals/mine'),
  },
  {
    ...definitions['proposals.withdraw'],
    run: async (ctx, a) => replayRoute(ctx, 'POST', `/api/jobs/proposals/${encodeURIComponent(requireText(a.proposalId, 'proposalId', 1))}/withdraw`, {}),
  },
  {
    ...definitions['recruiter.source_candidates'],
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
