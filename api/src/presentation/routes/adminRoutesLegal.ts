import { Hono } from 'hono';
import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import { statusResponse } from '../middleware/errorResponse';
import { getClientIp, getUserAgent } from '../middleware/requestClaims';
import { listPrivacyRequests, updatePrivacyRequest } from '../../application/legal/privacyRequests';
import {
  amendActiveLegalDoc,
  enhanceLegalContent,
  getLegalCurrent,
  getLegalHistory,
  LegalDocError,
  publishLegalDoc,
} from '../../application/legal/legalDocsService';
import { limitParam } from '../../domain/shared/boundedInt';
import { adminActorId } from './adminRouteAudit';
import { positiveFiniteIdParam } from './adminRouteIdParam';
import { parseBody } from './requestBody';
import { LegalDocBody, LegalEnhanceBody, PrivacyRequestPatchBody } from './adminRoutes.schemas';

type LegalDocType = 'terms' | 'privacy';

function legalDocType(raw: string | undefined): LegalDocType | null {
  return raw === 'terms' || raw === 'privacy' ? raw : null;
}

/** The shared 400 for an unknown `:docType`. */
function badDocType(c: Context<HonoEnv>): Response {
  return c.json({ error: 'docType must be "terms" or "privacy"' }, 400);
}

/** Run a legal-doc use case, turning the service's `LegalDocError` into its own status. */
async function withLegalErrors(c: Context<HonoEnv>, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof LegalDocError) {
      return statusResponse(c, { error: e.message }, e.status, { source: 'presentation/routes/adminRoutesLegal.ts', operation: 'legalDoc' }, e);
    }
    throw e;
  }
}

/** Legal documents (terms / privacy) and the privacy-request fulfilment queue. */
export function createAdminLegalRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/legal/current', async (c) => c.json(await getLegalCurrent(requestDb(c))));

  // Full audit trail of every publish + amend, newest first; ?docType=terms|privacy narrows it.
  router.get('/legal/history', async (c) => {
    const docType = legalDocType(c.req.query('docType')) ?? undefined;
    return c.json({ versions: await getLegalHistory(requestDb(c), docType) });
  });

  router.post('/legal/:docType/publish', async (c) => {
    const docType = legalDocType(c.req.param('docType'));
    if (!docType) return badDocType(c);
    const body = await parseBody(c, LegalDocBody);
    return withLegalErrors(c, async () => {
      // The service owns "version is required" / "content is required".
      const document = await publishLegalDoc(requestDb(c), docType, { version: body.version ?? '', title: body.title, content: body.content ?? '' }, adminActorId(c), c.env);
      return c.json({ document }, 201);
    });
  });

  // Amend the currently-active doc in place (edit title/content without minting a new version; version optional).
  router.patch('/legal/:docType', async (c) => {
    const docType = legalDocType(c.req.param('docType'));
    if (!docType) return badDocType(c);
    const body = await parseBody(c, LegalDocBody);
    return withLegalErrors(c, async () => {
      const document = await amendActiveLegalDoc(requestDb(c), docType, { version: body.version, title: body.title, content: body.content ?? '' }, adminActorId(c), c.env);
      return c.json({ document });
    });
  });

  // AI-draft or improve the document. Returns { content } (clean Markdown); the
  // editor previews it before saving, so nothing is persisted here. Metered
  // through the shared LLM gateway.
  router.post('/legal/:docType/enhance', async (c) => {
    const docType = legalDocType(c.req.param('docType'));
    if (!docType) return badDocType(c);
    const body = await parseBody(c, LegalEnhanceBody);
    return withLegalErrors(c, async () => {
      const content = await enhanceLegalContent(c.env, c.executionCtx, {
        docType,
        content: body.content ?? '',
        instruction: body.instruction,
        title: body.title,
        userId: adminActorId(c),
        requestIp: getClientIp(c),
        origin: c.req.header('Origin') ?? null,
        userAgent: getUserAgent(c),
      });
      return c.json({ content });
    });
  });

  router.get('/privacy-requests', async (c) => {
    // The operator scope of THE privacy-request list (the subject's own list is
    // the same use case at /api/auth/me/privacy-requests).
    const requests = await listPrivacyRequests(requestDb(c), {
      kind: 'platform_admin',
      status: c.req.query('status')?.trim(),
      type: c.req.query('type')?.trim(),
      q: c.req.query('q'),
      limit: limitParam(c.req.query('limit'), 200, 1000),
    });
    return c.json({ requests });
  });

  // The fulfilment step.
  router.patch('/privacy-requests/:id', async (c) => {
    const requestId = positiveFiniteIdParam(c.req.param('id'));
    if (requestId === null) return c.json({ error: 'Invalid request id' }, 400);
    const body = await parseBody(c, PrivacyRequestPatchBody);
    const request = await updatePrivacyRequest(requestDb(c), requestId, { status: body.status, resolution: body.resolution });
    if (!request) return c.json({ error: 'Privacy request not found' }, 404);
    return c.json({ request });
  });

  return router;
}
