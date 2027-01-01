/**
 * Tenant marketing — `/api/marketing/*` (authenticated) and
 * `/api/campaign-track/*` (public).
 *
 * Two routers because they have opposite audiences. The management surface is
 * tenant-scoped and MANAGER-gated for anything that can reach a real person's
 * inbox. The tracking surface is hit BY that person's mail client, so it takes
 * no auth at all and is addressed only by an unguessable per-recipient token —
 * which is also why it can never expose more than one send's state.
 *
 * The unsubscribe endpoint answers GET, deliberately. Mail clients and
 * List-Unsubscribe handlers issue a GET, and a one-click unsubscribe that needs
 * JavaScript or a second confirmation click is the kind of dark pattern that
 * gets a sending domain blocklisted.
 */
import { statusResponse } from '../middleware/errorResponse';
import { Hono } from 'hono';
import { escapeHtml } from '@builderforce/creation-canvas-contract';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import type { Env, HonoEnv } from '../../env';
import type { DbHandle as Db } from '../../application/shared/dbHandle';
import {
  addAudienceMembers,
  createAudience,
  createCampaign,
  createSender,
  forgetCampaign,
  getCampaign,
  listAudiences,
  listCampaigns,
  listSenders,
  recordClick,
  recordOpen,
  recordSmsDeliveryStatus,
  recordUnsubscribe,
  resolveTrackingOrigin,
  runCampaignBatch,
  startCampaign,
  suppressEmails,
  updateCampaign,
  verifyCampaignSmsCallback,
  verifySender,
  TRACKING_PIXEL,
} from '../../application/marketing/campaignEngine';
import { isCampaignChannel, isCampaignTransport } from '../../application/marketing/campaignTransports';
import {
  createAsset,
  createAssetFromSource,
  createTemplate,
  deleteAsset,
  deleteTemplate,
  listAssets,
  listTemplates,
  logoPrompt,
  fetchGeneratedImage,
  readAssetByToken,
  resolveAssetOrigin,
  updateTemplate,
  assetTooLargeMessage,
  isAssetKind,
  maxAssetBytes,
} from '../../application/marketing/templateLibrary';
import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
import { signalPendingWork } from '../../application/operations/workIndicators';
import { parseOptionalBody, z, zJsonObject, zNumberLike } from './requestBody';

// ── Bodies ───────────────────────────────────────────────────────────────────
// Every body here was read `.catch(() => ({}))`, so an absent body still reads as
// `{}` and each handler's own sentence ("Name the audience.") is still what a
// missing field gets — those fields stay optional. Optional strings tolerate
// `null` (the handler hands the service `undefined` for it), and a field the
// handler `String(...)`s accepts a string or a number.

const AudienceBody = z.object({
  name: z.string().nullish(),
  description: z.string().nullish(),
  projectId: z.number().nullish(),
});

/**
 * One imported member — every `AudienceMemberInput` field, because the handler
 * spreads the row into it. A row without an email is still counted as REJECTED by
 * `addAudienceMembers` rather than failing the whole import.
 */
const AudienceMemberBody = z.object({
  email: z.string().default(''),
  name: z.string().nullish(),
  phone: z.string().nullish(),
  attributes: zJsonObject.optional(),
});
const AudienceMembersBody = z.object({ members: z.array(AudienceMemberBody).nullish() });

const SenderBody = z.object({
  fromEmail: zNumberLike.nullish(),
  fromName: z.string().nullish(),
  replyTo: z.string().nullish(),
});

const SuppressionsBody = z.object({ emails: z.array(z.string()).nullish() });

/** `channel`/`transport`/`scheduledAt` are refused by the handler with their own sentences. */
const CampaignCreateBody = z.object({
  name: z.string().nullish(),
  audienceId: z.number().nullish(),
  subject: z.string().nullish(),
  bodyHtml: z.string().nullish(),
  bodyText: z.string().nullish(),
  senderIdentityId: z.number().nullish(),
  projectId: z.number().nullish(),
  sessionId: z.string().nullish(),
  channel: z.string().nullish(),
  transport: z.string().nullish(),
  mailboxConnectionId: z.number().nullish(),
  connectorConnectionId: z.string().nullish(),
  templateId: z.number().nullish(),
  fromName: z.string().nullish(),
  fromNumber: z.string().nullish(),
  scheduledAt: z.unknown().optional(),
});

/**
 * A campaign patch is forwarded to `updateCampaign` as-is (minus the three fields
 * the handler converts), and that function type-guards each field it reads — so the
 * route admits any JSON object, exactly the `Record<string, unknown>` it declared.
 */
const CampaignPatchBody = zJsonObject;

const TemplateCreateBody = z.object({
  name: z.string().nullish(),
  subject: z.string().nullish(),
  bodyHtml: z.string().nullish(),
  description: z.string().nullish(),
  source: z.string().nullish(),
  assetId: z.number().nullish(),
});

/** Every field `updateTemplate` reads; `null` on a text field is ignored as it always was. */
const TemplatePatchBody = z.object({
  name: z.string().nullish(),
  subject: z.string().nullish(),
  bodyHtml: z.string().nullish(),
  description: z.string().nullish(),
  assetId: z.number().nullish(),
});

const AssetSourceBody = z.object({
  source: z.string().nullish(),
  name: zNumberLike.nullish(),
  kind: z.string().nullish(),
});

const GenerateLogoBody = z.object({
  description: z.string().nullish(),
  style: z.string().nullish(),
  name: z.string().nullish(),
});

/**
 * Sentinel for "the caller sent a send time and it was not a date".
 *
 * A distinct value rather than `null`, because `null` already MEANS something
 * here — un-schedule this campaign — and collapsing the two would turn a typo'd
 * timestamp into a silent cancellation of the schedule the author set.
 */
const INVALID_DATE = Symbol('invalid-date');

function parseScheduledAt(value: unknown): Date | null | typeof INVALID_DATE {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string') return INVALID_DATE;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? INVALID_DATE : parsed;
}

export function createGrowthRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);
  const manager = requireRole(TenantRole.MANAGER);

  // ---- audiences -------------------------------------------------------

  router.get('/audiences', async (c) =>
    c.json({ audiences: await listAudiences(db, c.get('tenantId') as number) }));

  router.post('/audiences', manager, async (c) => {
    const body = await parseOptionalBody(c, AudienceBody);
    if (!body.name?.trim()) return c.json({ error: 'Name the audience.' }, 400);
    const audience = await createAudience(db, c.get('tenantId') as number, {
      name: body.name,
      description: body.description ?? undefined,
      projectId: body.projectId ?? null,
    });
    return c.json(audience, 201);
  });

  router.post('/audiences/:id/members', manager, async (c) => {
    const audienceId = Number(c.req.param('id'));
    if (!Number.isInteger(audienceId)) return c.json({ error: 'Invalid audience id.' }, 400);
    const body = await parseOptionalBody(c, AudienceMembersBody);
    const members = body.members?.slice(0, 5_000) ?? [];
    if (members.length === 0) return c.json({ error: 'Add at least one email address.' }, 400);
    const result = await addAudienceMembers(db, c.get('tenantId') as number, audienceId,
      members.map((m) => ({ ...m, name: m.name ?? undefined, source: 'import' })));
    return c.json(result);
  });

  // ---- sender identities -----------------------------------------------

  router.get('/senders', async (c) =>
    c.json({ senders: await listSenders(db, c.get('tenantId') as number) }));

  router.post('/senders', manager, async (c) => {
    const body = await parseOptionalBody(c, SenderBody);
    const result = await createSender(db, c.get('tenantId') as number, {
      fromEmail: String(body.fromEmail ?? ''),
      fromName: body.fromName ?? undefined,
      replyTo: body.replyTo ?? undefined,
    });
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json(result.sender, 201);
  });

  router.post('/senders/:id/verify', manager, async (c) => {
    const senderId = Number(c.req.param('id'));
    if (!Number.isInteger(senderId)) return c.json({ error: 'Invalid sender id.' }, 400);
    const result = await verifySender(db, c.get('tenantId') as number, senderId);
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json(result.sender);
  });

  // ---- suppression -----------------------------------------------------

  router.post('/suppressions', manager, async (c) => {
    const body = await parseOptionalBody(c, SuppressionsBody);
    const emails = body.emails?.slice(0, 5_000) ?? [];
    const added = await suppressEmails(db, c.get('tenantId') as number, emails, 'manual');
    return c.json({ added });
  });

  // ---- campaigns -------------------------------------------------------

  router.get('/campaigns', async (c) =>
    c.json({ campaigns: await listCampaigns(db, c.get('tenantId') as number) }));

  // Readable by whoever may read the list: any member of the workspace that owns it.
  router.get('/campaigns/:id', async (c) => {
    const campaignId = Number(c.req.param('id'));
    if (!Number.isInteger(campaignId)) return c.json({ error: 'Invalid campaign id.' }, 400);
    const campaign = await getCampaign(c.env as Env, db, c.get('tenantId') as number, campaignId);
    return campaign ? c.json({ campaign }) : c.json({ error: 'Campaign not found.' }, 404);
  });

  router.post('/campaigns', manager, async (c) => {
    const body = await parseOptionalBody(c, CampaignCreateBody);
    if (!body.name?.trim()) return c.json({ error: 'Name the campaign.' }, 400);
    if (!Number.isInteger(body.audienceId)) return c.json({ error: 'Pick an audience.' }, 400);
    // An unrecognised channel or transport is rejected rather than silently
    // defaulted: the caller asked to send something specific through something
    // specific, and quietly picking for them delivers the wrong thing from the
    // wrong identity. The channel/transport COMBINATION is checked by
    // `createCampaign`, which owns that rule for every caller.
    if (body.channel !== undefined && !isCampaignChannel(body.channel)) {
      return c.json({ error: 'Unknown channel.' }, 400);
    }
    if (body.transport !== undefined && !isCampaignTransport(body.transport)) {
      return c.json({ error: 'Unknown transport.' }, 400);
    }
    const scheduledAt = parseScheduledAt(body.scheduledAt);
    if (scheduledAt === INVALID_DATE) return c.json({ error: 'That send time is not a valid date.' }, 400);

    const result = await createCampaign(db, c.get('tenantId') as number, {
      name: body.name,
      audienceId: Number(body.audienceId),
      subject: body.subject ?? undefined,
      bodyHtml: body.bodyHtml ?? undefined,
      bodyText: body.bodyText ?? undefined,
      senderIdentityId: body.senderIdentityId ?? null,
      ...(isCampaignChannel(body.channel) ? { channel: body.channel } : {}),
      ...(isCampaignTransport(body.transport) ? { transport: body.transport } : {}),
      mailboxConnectionId: body.mailboxConnectionId ?? null,
      connectorConnectionId: body.connectorConnectionId ?? null,
      templateId: body.templateId ?? null,
      fromName: body.fromName ?? undefined,
      fromNumber: body.fromNumber ?? null,
      scheduledAt,
      projectId: body.projectId ?? null,
      sessionId: body.sessionId ?? null,
    });
    if (!result.ok) return c.json({ error: result.error }, result.status);
    // A send time is work the KV-gated cron must be told about, or it is only noticed
    // on the next floor sweep (the social path signals the same way).
    if (scheduledAt) await signalPendingWork(c.env as Env);
    return c.json(result.campaign, 201);
  });

  router.patch('/campaigns/:id', manager, async (c) => {
    const campaignId = Number(c.req.param('id'));
    if (!Number.isInteger(campaignId)) return c.json({ error: 'Invalid campaign id.' }, 400);
    const body = await parseOptionalBody(c, CampaignPatchBody);
    const { channel, transport, scheduledAt: rawScheduledAt, ...rest } = body;
    if (channel !== undefined && !isCampaignChannel(channel)) {
      return c.json({ error: 'Unknown channel.' }, 400);
    }
    if (transport !== undefined && !isCampaignTransport(transport)) {
      return c.json({ error: 'Unknown transport.' }, 400);
    }
    // `scheduledAt` crosses the wire as an ISO string and the column is a
    // timestamp, so it is converted HERE rather than handed to the service as a
    // string it would silently store wrong. An explicit `null` clears the
    // schedule, which is how a campaign is un-scheduled.
    const scheduledAt = rawScheduledAt === undefined ? undefined : parseScheduledAt(rawScheduledAt);
    if (scheduledAt === INVALID_DATE) return c.json({ error: 'That send time is not a valid date.' }, 400);

    const result = await updateCampaign(db, c.get('tenantId') as number, campaignId, {
      ...rest,
      ...(isCampaignChannel(channel) ? { channel } : {}),
      ...(isCampaignTransport(transport) ? { transport } : {}),
      ...(scheduledAt !== undefined ? { scheduledAt } : {}),
    });
    if (!result.ok) return c.json({ error: result.error }, result.status);
    await forgetCampaign(c.env as Env, c.get('tenantId') as number, campaignId);
    if (scheduledAt) await signalPendingWork(c.env as Env);
    return c.json(result.campaign);
  });

  // ---- templates -------------------------------------------------------

  router.get('/templates', async (c) =>
    c.json({ templates: await listTemplates(db, c.get('tenantId') as number) }));

  /**
   * Create or IMPORT a template. One endpoint for both: an import is a create
   * whose body came from outside, and the sanitizer runs on either path — a
   * separate `/import` route would be a second place to forget it.
   */
  router.post('/templates', manager, async (c) => {
    const body = await parseOptionalBody(c, TemplateCreateBody);
    if (!body.name?.trim()) return c.json({ error: 'Name the template.' }, 400);
    const result = await createTemplate(db, c.get('tenantId') as number, {
      name: body.name,
      subject: body.subject ?? undefined,
      bodyHtml: body.bodyHtml ?? undefined,
      description: body.description ?? undefined,
      source: body.source === 'imported' || body.source === 'generated' ? body.source : 'custom',
      assetId: body.assetId ?? null,
      createdBy: c.get('userId') as string,
    });
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json(result.template, 201);
  });

  router.patch('/templates/:id', manager, async (c) => {
    const templateId = Number(c.req.param('id'));
    if (!Number.isInteger(templateId)) return c.json({ error: 'Invalid template id.' }, 400);
    const body = await parseOptionalBody(c, TemplatePatchBody);
    const result = await updateTemplate(db, c.get('tenantId') as number, templateId, {
      name: body.name ?? undefined,
      subject: body.subject ?? undefined,
      bodyHtml: body.bodyHtml ?? undefined,
      description: body.description ?? undefined,
      assetId: body.assetId,
    });
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json(result.template);
  });

  router.delete('/templates/:id', manager, async (c) => {
    const templateId = Number(c.req.param('id'));
    if (!Number.isInteger(templateId)) return c.json({ error: 'Invalid template id.' }, 400);
    await deleteTemplate(db, c.get('tenantId') as number, templateId);
    return c.body(null, 204);
  });

  // ---- assets (logos + images) -----------------------------------------

  router.get('/assets', async (c) => {
    const kind = c.req.query('kind');
    return c.json({
      assets: await listAssets(
        db,
        c.get('tenantId') as number,
        resolveAssetOrigin(c.env as Env),
        isAssetKind(kind) ? kind : undefined,
      ),
    });
  });

  /**
   * Upload an image or a video. multipart/form-data because the payload is
   * binary — a base64 JSON body would inflate a 2 MB logo to 2.7 MB on the wire.
   *
   * A JSON body `{ source }` is the SECOND encoding of the same act, for a
   * caller that does not hold a `File`: the Creation Canvas, whose generated
   * media lives in a `data:` URI or at a stock URL. It is the same route
   * because it is the same concept — "store this and give me its public
   * URL" — and a second endpoint would be a second place for the size, type and
   * tenant rules to drift apart from each other.
   *
   * The KIND is not restated here. `createAsset` derives it from the bytes, so a
   * caller that says nothing gets `image` for a PNG and `video` for an MP4; only
   * `logo` — a role, not a media type — has to be asked for.
   */
  router.post('/assets', manager, async (c) => {
    if ((c.req.header('content-type') ?? '').includes('application/json')) {
      const body = await parseOptionalBody(c, AssetSourceBody);
      if (!body.source?.trim()) return c.json({ error: 'Supply the file as a data URL or an https URL.' }, 400);
      const stored = await createAssetFromSource(db, c.env as Env, c.get('tenantId') as number, {
        source: body.source,
        name: String(body.name ?? 'Image'),
        ...(isAssetKind(body.kind) ? { kind: body.kind } : {}),
        createdBy: c.get('userId') as string,
      });
      if (!stored.ok) return statusResponse(c, { error: stored.error }, stored.status, { source: 'presentation/routes/campaignRoutes.ts', operation: 'storeAsset' });
      return c.json(stored.asset, 201);
    }
    const form = await c.req.formData().catch(() => null);
    const file = form?.get('file') as File | null;
    if (!file || typeof file.arrayBuffer !== 'function') {
      return c.json({ error: 'Attach a file.' }, 400);
    }
    // Checked before the body is read into memory — the ArrayBuffer below is the
    // whole file, and a size check after it would have already paid the cost.
    // The ceiling depends on WHAT it is; an unknown type gets the smallest one,
    // and `createAsset` is what refuses it by name a moment later.
    const mimeType = file.type || 'application/octet-stream';
    if (file.size > maxAssetBytes(mimeType)) {
      return c.json({ error: assetTooLargeMessage(mimeType) }, 413);
    }

    const kindRaw = String(form?.get('kind') ?? '');
    const result = await createAsset(db, c.env as Env, c.get('tenantId') as number, {
      name: String(form?.get('name') ?? file.name ?? 'Image'),
      bytes: await file.arrayBuffer(),
      mimeType,
      ...(isAssetKind(kindRaw) ? { kind: kindRaw } : {}),
      source: 'uploaded',
      createdBy: c.get('userId') as string,
    });
    if (!result.ok) return statusResponse(c, { error: result.error }, result.status, { source: 'presentation/routes/campaignRoutes.ts', operation: 'uploadAsset' });
    return c.json(result.asset, 201);
  });

  /**
   * Generate a logo and store it.
   *
   * Generation REPLAYS the app's own `/llm/v1/images/generations` route rather
   * than calling the image proxy directly, so the tenant's image-credit budget,
   * plan tier and paid-overflow ceiling are enforced by the one implementation
   * that owns them. Calling the service here would be a second, ungated door to
   * the same vendors.
   */
  router.post('/assets/generate', manager, async (c) => {
    const body = await parseOptionalBody(c, GenerateLogoBody);
    const description = (body.description ?? '').trim();
    if (!description) return c.json({ error: 'Describe the brand or product.' }, 400);

    const prompt = logoPrompt(description, body.style ?? undefined);
    const auth = c.req.header('authorization');
    if (!auth) return c.json({ error: 'Not authorized.' }, 401);

    let image: { url?: string; b64_json?: string } | undefined;
    try {
      const res = await fetch(new URL('/llm/v1/images/generations', new URL(c.req.url).origin), {
        method: 'POST',
        headers: { authorization: auth, 'content-type': 'application/json' },
        body: JSON.stringify({ prompt, n: 1, size: '1024x1024', useCase: 'marketing-logo' }),
      });
      const payload = await res.json().catch(() => ({})) as {
        data?: Array<{ url?: string; b64_json?: string }>;
        error?: { message?: string };
      };
      // Pass the generator's own refusal through — "you are out of image credits"
      // is actionable; "logo generation failed" is not.
      if (!res.ok) {
        return c.json({ error: payload.error?.message ?? 'Image generation is unavailable.' }, 502);
      }
      image = payload.data?.[0];
    } catch (error) {
      reportCaughtError(error, { source: 'presentation/routes/campaignRoutes.ts', operation: 'generateLogo' });
      return c.json({ error: 'Image generation is unavailable.' }, 502);
    }
    if (!image) return c.json({ error: 'The generator returned no image. Try a simpler description.' }, 502);

    const fetched = await fetchGeneratedImage(image);
    if (!fetched) return c.json({ error: 'The generated image could not be stored.' }, 502);

    const result = await createAsset(db, c.env as Env, c.get('tenantId') as number, {
      name: (body.name ?? description).slice(0, 255),
      bytes: fetched.bytes,
      mimeType: fetched.mimeType,
      kind: 'logo',
      source: 'generated',
      prompt,
      createdBy: c.get('userId') as string,
    });
    if (!result.ok) return statusResponse(c, { error: result.error }, result.status, { source: 'presentation/routes/campaignRoutes.ts', operation: 'generateAsset' });
    return c.json(result.asset, 201);
  });

  router.delete('/assets/:id', manager, async (c) => {
    const assetId = Number(c.req.param('id'));
    if (!Number.isInteger(assetId)) return c.json({ error: 'Invalid asset id.' }, 400);
    await deleteAsset(db, c.env as Env, c.get('tenantId') as number, assetId);
    return c.body(null, 204);
  });

  /**
   * Start sending. This materializes the recipient list and immediately runs the
   * FIRST batch, so a small audience completes in one request and the user sees
   * a finished send rather than a spinner; the cron sweep picks up the rest.
   *
   * By then the campaign is ALREADY live (`startCampaign` flipped it and materialised the rows), so a
   * throw from that first batch must not answer 500 for a send that is happening: it is reported, the
   * sweep is signalled so the campaign carries on, and the started campaign is returned with an empty
   * batch.
   */
  router.post('/campaigns/:id/send', manager, async (c) => {
    const campaignId = Number(c.req.param('id'));
    if (!Number.isInteger(campaignId)) return c.json({ error: 'Invalid campaign id.' }, 400);
    const tenantId = c.get('tenantId') as number;
    const started = await startCampaign(c.env as Env, db, tenantId, campaignId);
    if (!started.ok) return c.json({ error: started.error }, started.status);
    let batch: Awaited<ReturnType<typeof runCampaignBatch>>;
    try {
      batch = await runCampaignBatch(c.env, db, tenantId, campaignId, {
        trackingOrigin: resolveTrackingOrigin(c.env),
      });
    } catch (error) {
      reportCaughtError(error, { source: 'presentation/routes/campaignRoutes.ts', operation: 'sendFirstBatch' });
      await signalPendingWork(c.env as Env);
      batch = { sent: 0, failed: 0, remaining: started.queued, status: started.campaign.status };
    }
    await forgetCampaign(c.env as Env, tenantId, campaignId);
    return c.json({ campaign: started.campaign, queued: started.queued, suppressed: started.suppressed, batch });
  });

  return router;
}

/**
 * Public tracking. No auth, no tenant context — a mail client is the caller.
 * Every handler is addressed only by the per-recipient token, and every handler
 * answers successfully even when the token is unknown: a broken pixel or a
 * scary error page in someone's inbox is worse than a silently ignored hit.
 */
export function createCampaignTrackRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/open/:token{.+\\.gif}', async (c) => {
    const token = c.req.param('token').replace(/\.gif$/i, '');
    await recordOpen(db, token, c.env as Env).catch(() => undefined);
    return new Response(TRACKING_PIXEL, {
      headers: {
        'content-type': 'image/gif',
        // Never cache: a cached pixel would silently stop reporting.
        'cache-control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    });
  });

  router.get('/click/:token', async (c) => {
    const target = c.req.query('link') ?? '';
    const destination = await recordClick(db, c.req.param('token'), target, c.env as Env).catch(() => null);
    // An unresolvable destination must not become an open redirect — fall back
    // to our own origin rather than trusting the query string.
    if (!destination) return c.redirect(resolveTrackingOrigin(c.env), 302);
    return c.redirect(destination, 302);
  });

  router.get('/unsubscribe/:token', async (c) => {
    const email = await recordUnsubscribe(db, c.req.param('token')).catch(() => null);
    const message = email
      ? `${escapeHtml(email)} has been unsubscribed. You will not receive further emails.`
      : 'This unsubscribe link is no longer valid.';
    return c.html(unsubscribePage(message));
  });

  /**
   * Twilio's delivery-status callback for one SMS.
   *
   * ── WHY IT LIVES ON THIS ROUTER ─────────────────────────────────────────
   * It is the same shape as the three above: a carrier — not a person, not a
   * session — addressing exactly one send by its unguessable token. Putting it
   * behind `authMiddleware` would mean Twilio could never call it, and minting a
   * second identifier for it would be a second thing to keep unique when the
   * track token already is.
   *
   * ── ANSWERS 204 EVEN WHEN THE TOKEN IS UNKNOWN ─────────────────────────
   * Twilio retries a callback that does not return 2xx, so a 404 for a send that
   * was deleted would become a retry loop that never converges. The token is the
   * only addressing there is, and a wrong one simply has nothing to record.
   *
   * ── SIGNATURE ───────────────────────────────────────────────────────────
   * Verified when the connection's credentials are an Account SID + Auth Token,
   * which is the only pair Twilio signs with. A connection using an API key
   * (`SK…`) genuinely cannot be verified — Twilio does not sign with API key
   * secrets — and falls back to the unguessable token, which is the same access
   * model the open pixel and the unsubscribe link already run on. What a forged
   * callback could do is bounded to the worst case of "one message's delivery
   * state is wrong", which is why the fallback is acceptable rather than a hole.
   */
  router.post('/sms-status/:token', async (c) => {
    const form = await c.req.formData().catch(() => null);
    if (!form) return c.body(null, 204);
    const params: Array<[string, string]> = [];
    for (const [key, value] of form.entries()) {
      if (typeof value === 'string') params.push([key, value]);
    }
    const read = (key: string) => params.find(([k]) => k === key)?.[1] ?? '';

    const status = read('MessageStatus') || read('SmsStatus');
    if (!status) return c.body(null, 204);

    const verified = await verifyCampaignSmsCallback(db, c.env as Env, {
      trackToken: c.req.param('token'),
      url: c.req.url,
      signature: c.req.header('x-twilio-signature') ?? null,
      formParams: params,
    }).catch(() => ({ ok: false as const, reason: 'verification failed' }));
    if (!verified.ok) {
      // A signature that is PRESENT and WRONG is a forgery attempt, not a
      // configuration gap — refused loudly rather than recorded.
      reportCaughtError(new Error(`Twilio status callback rejected: ${verified.reason}`), {
        source: 'presentation/routes/campaignRoutes.ts',
        operation: 'smsStatusCallback',
      });
      return c.body(null, 403);
    }

    await recordSmsDeliveryStatus(db, c.req.param('token'), status, {
      messageSid: read('MessageSid') || read('SmsSid') || null,
      errorCode: read('ErrorCode') || null,
    }).catch((error) => {
      reportCaughtError(error, {
        source: 'presentation/routes/campaignRoutes.ts',
        operation: 'recordSmsDeliveryStatus',
      });
    });
    return c.body(null, 204);
  });

  return router;
}

/**
 * Campaign logos and images. No auth, no tenant context — a recipient's MAIL
 * CLIENT is the caller, and it has no session to authenticate with, so an asset
 * behind `authMiddleware` renders as a broken image in every inbox.
 *
 * The unguessable per-asset token is the whole access model, which is why the
 * route takes a token and nothing else: there is no id to enumerate and no
 * tenant parameter to confuse.
 */
export function createMarketingAssetRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/:token', async (c) => {
    const token = c.req.param('token');
    const asset = await readAssetByToken(db, c.env as Env, token).catch(() => null);
    if (!asset) return c.notFound();
    return new Response(asset.body, {
      headers: {
        'content-type': asset.mimeType,
        // Immutable: the token is minted per asset and never reassigned, so a
        // cached copy can never be the wrong image. A logo re-fetched on every
        // open of every campaign would be a lot of pointless egress.
        'cache-control': 'public, max-age=31536000, immutable',
        // An SVG is a DOCUMENT and can carry script. These two headers are what
        // stop one from executing against our origin if a tenant uploads a
        // hostile one — the CSP neutralises the script, and nosniff stops a
        // mislabelled type being re-interpreted as HTML.
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'x-content-type-options': 'nosniff',
      },
    });
  });

  return router;
}

/**
 * The unsubscribe confirmation. A standalone document rather than a redirect
 * into the app: the reader is not a Builderforce user and must not be asked to
 * sign in to stop receiving mail. Colours are set for both schemes because this
 * page is opened in a mail client's browser with no app shell around it.
 */
function unsubscribePage(message: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Unsubscribed</title>
<style>
  :root { color-scheme: light dark; --bg:#ffffff; --fg:#111827; --muted:#6b7280; --card:#f9fafb; --border:#e5e7eb; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#0b0f19; --fg:#f3f4f6; --muted:#9ca3af; --card:#151b28; --border:#252d3d; }
  }
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
         background:var(--bg); color:var(--fg); padding:24px;
         font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; }
  .card { width:100%; max-width:32rem; background:var(--card); border:1px solid var(--border);
          border-radius:12px; padding:clamp(20px,5vw,32px); }
  h1 { margin:0 0 12px; font-size:clamp(1.25rem,4vw,1.5rem); }
  p { margin:0; color:var(--muted); }
</style></head>
<body><main class="card"><h1>Unsubscribed</h1><p>${message}</p></main></body></html>`;
}
