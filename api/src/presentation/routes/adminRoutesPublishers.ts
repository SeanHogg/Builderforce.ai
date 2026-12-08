/**
 * Superadmin marketplace-publisher routes — /api/admin/publishers/:tenantId/*
 * (PRD 24): the decisions only an operator may make.
 *
 *   - `identity_verified` gates CHARGING MONEY (`mayCharge`); a workspace that
 *     could promote itself past it could take payments by pressing a button.
 *     Domain verification IS self-serve; identity needs a person to have looked
 *     at a document, so the endpoint records a decision rather than a check.
 *   - suspension stands a vendor down, hiding every listing they have at once.
 *   - a partner TRACK and Featured placement have a human at the top of the
 *     funnel, and Featured's entire value is that not everybody has it.
 *
 * Every one is audited: a trust decision nobody can attribute is one that will
 * eventually be disputed.
 */
import { Hono, type Context } from 'hono';
import type { HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import {
  PublisherError,
  setPublisherState,
  setPublisherSuspended,
} from '../../application/developer/publishers';
import { setPartnerTrack } from '../../application/developer/partnerPrograms';
import { invalidatePublicCatalog } from '../../application/developer/extensionRepository';
import { auditAdminNoIp } from './adminRouteAudit';
import { PartnerTrackBody, PublisherStateBody, PublisherSuspensionBody } from './adminRoutes.schemas';
import { parseOptionalBody } from './requestBody';

/** The `:tenantId` path param, or null when it is not a finite number. */
function publisherTenantId(c: Context<HonoEnv>): number | null {
  const tenantId = Number(c.req.param('tenantId'));
  return Number.isFinite(tenantId) ? tenantId : null;
}

/** A publisher operation that failed: the service's own status for a `PublisherError`, else 400. */
function publisherFailure(c: Context<HonoEnv>, error: unknown, fallback: string) {
  return c.json(
    { error: error instanceof Error ? error.message : fallback },
    error instanceof PublisherError ? error.status : 400,
  );
}

export function createAdminPublisherRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.post('/publishers/:tenantId/state', async (c) => {
    const tenantId = publisherTenantId(c);
    if (tenantId === null) return c.json({ error: 'Invalid tenantId' }, 400);
    const body = await parseOptionalBody(c, PublisherStateBody);
    try {
      const publisher = await setPublisherState(requestDb(c), c.env, { tenantId, state: body.state ?? '' });
      await auditAdminNoIp(c, 'PUBLISHER_STATE_SET', {
        tenantId,
        metadata: { state: publisher.state, note: body.note ?? null },
      });
      return c.json({ publisher });
    } catch (error) {
      return publisherFailure(c, error, 'Could not set the publisher state');
    }
  });

  router.post('/publishers/:tenantId/suspension', async (c) => {
    const tenantId = publisherTenantId(c);
    if (tenantId === null) return c.json({ error: 'Invalid tenantId' }, 400);
    const body = await parseOptionalBody(c, PublisherSuspensionBody);
    if (typeof body.suspended !== 'boolean') return c.json({ error: 'suspended must be true or false' }, 400);
    try {
      const publisher = await setPublisherSuspended(requestDb(c), c.env, {
        tenantId,
        suspended: body.suspended,
        reason: body.reason ?? null,
      });
      // The catalogue caches a suspended publisher's listings out of existence,
      // so the invalidation is part of the decision rather than a later sweep.
      await invalidatePublicCatalog(c.env);
      await auditAdminNoIp(c, body.suspended ? 'PUBLISHER_SUSPENDED' : 'PUBLISHER_RESTORED', {
        tenantId,
        metadata: { reason: body.reason ?? null },
      });
      return c.json({ publisher });
    } catch (error) {
      return publisherFailure(c, error, 'Could not change the suspension');
    }
  });

  router.post('/publishers/:tenantId/track', async (c) => {
    const tenantId = publisherTenantId(c);
    if (tenantId === null) return c.json({ error: 'Invalid tenantId' }, 400);
    const body = await parseOptionalBody(c, PartnerTrackBody);
    try {
      const standing = await setPartnerTrack(requestDb(c), c.env, {
        tenantId,
        track: body.track ?? 'none',
        featured: body.featured,
      });
      await auditAdminNoIp(c, 'PUBLISHER_TRACK_SET', {
        tenantId,
        metadata: { track: standing.track, featured: standing.featuredAtISO !== null },
      });
      return c.json({ standing });
    } catch (error) {
      return publisherFailure(c, error, 'Could not set the partner track');
    }
  });

  return router;
}
