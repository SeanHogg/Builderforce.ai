/**
 * Shared argument guards and listing projections for the career tool rows.
 */
import { normalizeSeeking, normalizeWorkMode, type CareerListing } from '../../career';
import { replayRoute, requireEnv as requireToolEnv, type BuiltinCtx } from '../builtinToolContext';
import type { Env } from '../../../env';
import { num, str, type Json } from '../builtinToolSchema';

export const strArray = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => str(x).trim()).filter(Boolean) : [];

/**
 * Résumé text is the single most common argument in this catalog and the single most
 * common way a call fails: the caller passes an empty string because the person has not
 * uploaded anything yet. One guard, one message, naming what to do about it.
 */
export function requireResume(value: unknown, argName = 'resumeText'): string {
  const text = str(value).trim();
  if (text.length < 40) {
    throw new Error(`\`${argName}\` is empty or too short to analyse. Ask the person to paste their résumé text (or read it from their listing with listing.get_mine), then call this again. Do not invent a résumé to analyse.`);
  }
  return text;
}

/**
 * The Worker env, or a message that says which door is shut.
 *
 * The five HRMS rows decrypt a tenant's connector credentials and call an
 * external provider, which `BuiltinCtx.env` is what makes possible. A caller that
 * did not thread it (a guest surface, a unit harness) gets this sentence rather
 * than a `TypeError` on `undefined.AUTH_CACHE_KV` three frames down.
 */
export const requireEnv = (ctx: BuiltinCtx): Env => requireToolEnv(
  ctx,
  'This tool reads the connected HR system and is not available in this context. Run it from a signed-in workspace session.',
);

/** The review period a cycle tool reads, defaulting to the current calendar year. */
export function reviewPeriod(value: unknown): string {
  const text = str(value).trim();
  return text || String(new Date().getUTCFullYear());
}

export function requireText(value: unknown, argName: string, min = 20): string {
  const text = str(value).trim();
  if (text.length < min) throw new Error(`\`${argName}\` is required and must be the real text, not a summary of it.`);
  return text;
}

/** Project the API's `/api/freelancers/me` shape onto the domain's listing shape. */
export function toCareerListing(row: Json): CareerListing {
  return {
    headline: row.headline == null ? null : str(row.headline),
    bio: row.bio == null ? null : str(row.bio),
    discipline: row.discipline == null ? null : str(row.discipline),
    skills: strArray(row.skills),
    hourlyRateCents: row.hourlyRateCents == null ? null : num(row.hourlyRateCents),
    currency: str(row.currency ?? 'USD'),
    availability: str(row.availability ?? 'open'),
    location: row.location == null ? null : str(row.location),
    timezone: row.timezone == null ? null : str(row.timezone),
    published: row.published === true,
    slug: row.slug == null ? null : str(row.slug),
    avatarKey: row.avatarUrl == null ? null : str(row.avatarUrl),
    // `/api/freelancers/me` returns the résumé as an object summary (0471); a listing
    // only needs to know one is attached and what it is called.
    resumeTitle: row.resume && typeof row.resume === 'object' && !Array.isArray(row.resume)
      ? str((row.resume as Json).title) || null
      : null,
    seeking: normalizeSeeking(row.seeking),
    targetRoles: strArray(row.targetRoles),
    seniority: row.seniority == null ? null : str(row.seniority),
    desiredSalaryMinCents: row.desiredSalaryMinCents == null ? null : num(row.desiredSalaryMinCents),
    desiredSalaryMaxCents: row.desiredSalaryMaxCents == null ? null : num(row.desiredSalaryMaxCents),
    workMode: normalizeWorkMode(row.workMode),
    noticePeriodDays: row.noticePeriodDays == null ? null : num(row.noticePeriodDays),
    openToRelocation: row.openToRelocation === true,
  };
}

/** Read the caller's own listing through the route that owns it. */
export async function ownListing(ctx: BuiltinCtx): Promise<Json> {
  const row = await replayRoute(ctx, 'GET', '/api/freelancers/me');
  return (row ?? {}) as Json;
}
