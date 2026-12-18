/**
 * The site collections server conversion owns (H1, M1).
 *
 * A converted in-memory store `todos` is kept in the collection `srv-todos`
 * (`conversionCollectionName`) — never in a collection the site already had, which is
 * how `const signups = []` + `GET /api/signups` would otherwise publish the site's
 * real signup list. Conversion CREATES the collections its handlers use, so a
 * converted write does not 404 on a collection nobody made, and it opens public writes
 * only on a collection a live converted handler actually writes.
 *
 * Ownership is a column on the row (`site_collections.created_by_conversion`, set only
 * by the insert below), never a file in the workspace: a workspace file is writable by
 * anything that edits the project, so it could claim a collection someone else made.
 * A `srv-` collection whose row is not marked was made by someone else, and a route
 * that would use it goes to the agent (`collection-taken`) instead of binding to it.
 *
 * What conversion needs is read from the live conversion handlers themselves
 * (`handlers/srv-*.json` whose source block still matches — `apply.conversionOwned`).
 * Those need a site row, which exists only once the project is published, so they are
 * ensured when the plan is applied (a republish), by the publish itself
 * (`publishSync.ts`, which covers the first publish), and whenever a person saves or
 * deletes a handler (`handlerWrites.ts`, M6).
 *
 * Only a handler writes a conversion-owned collection: the public form endpoint refuses
 * one even while it accepts writes (`siteData.submitSiteRecord`, `origin`, M5).
 */

import { and, eq, inArray, like } from 'drizzle-orm';
import type { Db } from '../../../infrastructure/database/connection';
import { siteCollections } from '../../../infrastructure/database/schema';
import { appsDatabaseOf } from '../../ide/appsDatabase';
import { CONVERSION_COLLECTION_PREFIX, isConversionCollection } from '../../ide/collectionName';
import { siteForProject } from '../../ide/siteTraffic';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { conversionOwned } from './apply';
import { readHandlerDocuments } from './serverHandlerDocs';
import { SERVER_HANDLER_PREFIX } from './types';

/** One collection a set of converted handlers uses, and whether one of them writes to it. */
export interface OwnedCollection {
  name: string;
  writes: boolean;
}

/** The `srv-` collections a set of handler documents read or write. */
export function collectionsUsedBy(documents: Iterable<Record<string, unknown>>): OwnedCollection[] {
  const used = new Map<string, boolean>();
  for (const doc of documents) {
    for (const step of Array.isArray(doc.steps) ? (doc.steps as Array<Record<string, unknown>>) : []) {
      const name = typeof step.collection === 'string' ? step.collection : '';
      if (!isConversionCollection(name) || (step.kind !== 'data' && step.kind !== 'dataWrite')) continue;
      used.set(name, (used.get(name) ?? false) || step.kind === 'dataWrite');
    }
  }
  return [...used].map(([name, writes]) => ({ name, writes })).sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** `srv-` collections this project's site already has that conversion did NOT create. */
export async function takenConversionCollections(db: Db, tenantId: number, projectId: number): Promise<Set<string>> {
  const rows = await appsDatabaseOf(db)
    .select({ name: siteCollections.name })
    .from(siteCollections)
    .where(and(
      eq(siteCollections.tenantId, tenantId),
      eq(siteCollections.projectId, projectId),
      like(siteCollections.name, `${CONVERSION_COLLECTION_PREFIX}%`),
      eq(siteCollections.createdByConversion, false),
    ));
  return new Set(rows.map((r) => r.name));
}

/**
 * What the project's live handlers need. `used` (what conversion creates) comes from the
 * `srv-` handlers conversion still owns; `written` (where writes stay on) comes from
 * EVERY live handler — a converted write route a person has since edited (L4), and a
 * person's own non-`srv-` handler that writes a conversion-owned collection (L7) — so
 * neither silently starts to fail because conversion closed the collection under it.
 */
async function liveConversionCollections(bucket: R2Bucket, projectId: number): Promise<{ used: OwnedCollection[]; written: Set<string> }> {
  const all = await readHandlerDocuments(bucket, projectId);
  const docs = new Map([...all].filter(([name]) => name.startsWith(SERVER_HANDLER_PREFIX)));
  const ours = await conversionOwned(docs);
  const used = collectionsUsedBy([...ours.keys()].map((name) => docs.get(name)!));
  const written = new Set(collectionsUsedBy(all.values()).filter((c) => c.writes).map((c) => c.name));
  return { used, written };
}

/**
 * Bring the site's conversion-owned collections in line with the live handlers.
 * Idempotent: the ones in use are created (`ON CONFLICT DO NOTHING` on (site, name), so
 * someone else's same-named row is never claimed); then, on the rows conversion owns
 * ONLY, public writes are on exactly where a live handler writes and off everywhere
 * else — a write route that was removed, or rewritten into a read, stops accepting
 * public writes. Best-effort from the publish path — a publish never fails on it.
 */
export async function ensureConversionCollections(args: {
  db: Db;
  bucket: R2Bucket;
  tenantId: number;
  projectId: number;
}): Promise<void> {
  const { db, bucket, tenantId, projectId } = args;
  const site = await siteForProject(db, tenantId, projectId);
  if (!site) return;
  const { used, written } = await liveConversionCollections(bucket, projectId);
  const apps = appsDatabaseOf(db);
  if (used.length > 0) {
    await apps
      .insert(siteCollections)
      .values(used.map((c) => ({ siteId: site.siteId, tenantId, projectId, name: c.name, acceptsPublicWrites: c.writes, createdByConversion: true })))
      .onConflictDoNothing();
  }
  const owned = (await apps
    .select({ name: siteCollections.name })
    .from(siteCollections)
    .where(and(eq(siteCollections.siteId, site.siteId), eq(siteCollections.tenantId, tenantId), eq(siteCollections.createdByConversion, true))))
    .map((r) => r.name);
  if (owned.length === 0) return;
  const open = owned.filter((name) => written.has(name));
  const closed = owned.filter((name) => !written.has(name));
  const scoped = (names: string[]) => and(
    eq(siteCollections.siteId, site.siteId), eq(siteCollections.tenantId, tenantId),
    eq(siteCollections.createdByConversion, true), inArray(siteCollections.name, names),
  );
  if (open.length > 0) await apps.update(siteCollections).set({ acceptsPublicWrites: true }).where(scoped(open));
  if (closed.length > 0) await apps.update(siteCollections).set({ acceptsPublicWrites: false }).where(scoped(closed));
}

/** {@link ensureConversionCollections} for the publish path: reported, never thrown. */
export async function ensureConversionCollectionsQuietly(args: Parameters<typeof ensureConversionCollections>[0]): Promise<void> {
  await ensureConversionCollections(args).catch((error) => {
    reportCaughtError(error, { source: 'application/backend/serverConversion/collections.ts', operation: 'ensureConversionCollections' });
  });
}
