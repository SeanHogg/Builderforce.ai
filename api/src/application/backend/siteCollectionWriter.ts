/**
 * The platform's `dataWrite` port — a handler's append to its site's own collection.
 *
 * It is the public form endpoint's write and nothing else: `submitSiteRecord` is the
 * function `POST /__api/collections/<name>` calls, so the collection must exist and
 * accept writes, the payload is sanitized and size-capped, and the
 * per-collection daily write ceiling is the SAME counted window — a handler cannot
 * spend a collection's budget any faster than a form can, and there is no second
 * limiter to drift from the first (HOST-G015, user decision 2026-12-18). The one
 * difference is the write's `origin`: only a handler may write a collection server
 * conversion owns, which the public endpoint refuses (`ide/collectionAccess.ts`).
 *
 * The record carries the same submitter facts a form post does (IP hash, user agent,
 * referrer, signed-in owner — `siteSubmissionMeta.ts`), and a refusal keeps the
 * endpoint's own status, which the runtime answers the request with.
 *
 * The SITE is resolved from the handler's own project, already tenant-scoped by the
 * ingress target, never from the spec or the request: a spec names only a
 * collection, so it cannot reach another site's.
 */

import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { submitSiteRecord } from '../ide/siteData';
import { siteSubmissionMeta } from '../ide/siteSubmissionMeta';
import { siteForProject } from '../ide/siteTraffic';
import type { WriteCollection } from './dataWriteStep';

/** Seams for the test; production passes neither. */
export interface SiteCollectionWriterDeps {
  findSite: typeof siteForProject;
  submit: typeof submitSiteRecord;
  meta: typeof siteSubmissionMeta;
}

const PRODUCTION: SiteCollectionWriterDeps = { findSite: siteForProject, submit: submitSiteRecord, meta: siteSubmissionMeta };

export function siteCollectionWriter(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  /** The request the handler is answering; absent for a server-to-server write (no visitor facts). */
  request?: Request,
  deps: SiteCollectionWriterDeps = PRODUCTION,
): WriteCollection {
  return async ({ collection, record }) => {
    const site = await deps.findSite(db, tenantId, projectId);
    if (!site) return { ok: false, status: 404, error: 'This project has no published site to write to.' };
    const meta = request ? await deps.meta(env, db, request, { siteId: site.siteId, tenantId }) : {};
    // `origin: 'handler'` is what may write a conversion-owned collection, and what binds a `srv-` name only to one (M5, L6).
    const result = await deps.submit({ db, siteId: site.siteId, tenantId, collectionName: collection, body: record, origin: 'handler', ...meta, env });
    return result.ok ? { ok: true, id: result.recordId } : { ok: false, status: result.status, error: result.error };
  };
}
