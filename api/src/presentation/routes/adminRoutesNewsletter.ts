/**
 * Superadmin newsletter routes — /api/admin/newsletter/*
 * (subscribers, templates, engagement events).
 */
import { Hono } from 'hono';
import { slugify } from '@builderforce/creation-canvas-contract';
import type { HonoEnv } from '../../env';
import { limitParam } from '../../domain/shared/boundedInt';
import { requestDb } from '../../application/shared/dbHandle';
import {
  createNewsletterTemplate,
  listNewsletterEvents,
  listNewsletterSubscribers,
  listNewsletterTemplates,
  patchNewsletterTemplate,
  recordNewsletterEvent,
} from '../../application/admin/adminNewsletter';
import { adminActorId } from './adminRouteAudit';
import { positiveFiniteIdParam } from './adminRouteIdParam';
import { NewsletterEventBody, NewsletterTemplateBody } from './adminRoutes.schemas';
import { parseBody } from './requestBody';

export function createAdminNewsletterRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/newsletter/subscribers', async (c) => {
    const subscribers = await listNewsletterSubscribers(requestDb(c), {
      status: c.req.query('status')?.trim(),
      q: c.req.query('q')?.trim(),
      limit: limitParam(c.req.query('limit'), 200, 1000),
    });
    return c.json({ subscribers });
  });

  router.get('/newsletter/templates', async (c) => c.json({ templates: await listNewsletterTemplates(requestDb(c)) }));

  router.post('/newsletter/templates', async (c) => {
    const body = await parseBody(c, NewsletterTemplateBody);

    const name = body.name?.trim() ?? '';
    const subject = body.subject?.trim() ?? '';
    const bodyMarkdown = body.bodyMarkdown?.trim() ?? '';
    const slug = (body.slug?.trim() || slugify(name, { maxLength: 180 }));
    const preheader = body.preheader?.trim() || null;
    const isActive = body.isActive ?? true;

    if (!name) return c.json({ error: 'name is required' }, 400);
    if (!subject) return c.json({ error: 'subject is required' }, 400);
    if (!bodyMarkdown) return c.json({ error: 'bodyMarkdown is required' }, 400);
    if (!slug) return c.json({ error: 'slug is required' }, 400);

    const template = await createNewsletterTemplate(
      requestDb(c),
      { name, slug, subject, preheader, bodyMarkdown, isActive },
      adminActorId(c),
    );
    if (!template) return c.json({ error: `Template slug '${slug}' already exists` }, 409);
    return c.json({ template }, 201);
  });

  router.patch('/newsletter/templates/:id', async (c) => {
    const templateId = positiveFiniteIdParam(c.req.param('id'));
    if (templateId === null) return c.json({ error: 'Invalid template id' }, 400);

    const body = await parseBody(c, NewsletterTemplateBody);
    const template = await patchNewsletterTemplate(requestDb(c), templateId, body, adminActorId(c));
    if (!template) return c.json({ error: 'Template not found' }, 404);
    return c.json({ template });
  });

  router.get('/newsletter/events', async (c) => {
    const events = await listNewsletterEvents(requestDb(c), limitParam(c.req.query('limit'), 300, 1000));
    return c.json({ events });
  });

  router.post('/newsletter/events', async (c) => {
    const body = await parseBody(c, NewsletterEventBody);

    const email = body.subscriberEmail?.trim().toLowerCase();
    const eventType = body.eventType;
    if (!email || !email.includes('@')) return c.json({ error: 'subscriberEmail is required' }, 400);
    if (!eventType) return c.json({ error: 'eventType is required' }, 400);

    const recorded = await recordNewsletterEvent(requestDb(c), {
      email,
      eventType,
      templateId: body.templateId,
      metadata: body.metadata,
    });
    if (!recorded) return c.json({ error: 'Subscriber not found' }, 404);
    return c.json({ ok: true }, 201);
  });

  return router;
}
