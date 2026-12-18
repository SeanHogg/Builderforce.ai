/**
 * What a site records about WHO submitted a record — the same four facts for every
 * path that writes a site collection on a visitor's behalf: the public form endpoint
 * (`POST /__api/collections/<name>`, `siteServer.ts`) and a converted handler's
 * `dataWrite` step (`backend/siteCollectionWriter.ts`, HOST-G015).
 *
 * One function so the two cannot drift: a record a handler stored must carry the same
 * daily-salted IP hash, user agent, referrer and signed-in owner a form post would, or
 * an owner-scoped read back (`listOwnedSiteRecords`) would not find it.
 */

import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { resolveSiteUser, siteSessionCookie } from './siteAuth';
import { utcDay, visitorHash, visitorSalt } from './siteTraffic';

export interface SiteSubmissionMeta {
  ipHash: string | null;
  userAgent: string | null;
  referrer: string | null;
  /** The signed-in end user (`site_users`) the record belongs to; null when anonymous. */
  siteUserId: number | null;
}

export async function siteSubmissionMeta(
  env: Env,
  db: Db,
  request: Request,
  site: { siteId: number; tenantId: number },
): Promise<SiteSubmissionMeta> {
  const ip = request.headers.get('cf-connecting-ip') ?? undefined;
  const salt = visitorSalt(env);
  const ipHash = ip && salt ? await visitorHash(salt, ip, undefined, utcDay(Date.now())) : null;
  // A submission from a signed-in end user is OWNED by them, which is what makes it
  // readable back. Anonymous posts keep owner null.
  const author = await resolveSiteUser(db, site.siteId, site.tenantId, siteSessionCookie(request.headers.get('cookie')));
  return {
    ipHash,
    userAgent: request.headers.get('user-agent'),
    referrer: request.headers.get('referer'),
    siteUserId: author?.userId ?? null,
  };
}
