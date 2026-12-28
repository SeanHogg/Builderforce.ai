import { mailboxTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * CONNECTED MAILBOXES + EMAIL MARKETING built-in tools.
 *
 * What "show me my inbox and email that list" needs the model to be able to do.
 * Five reads and four writes, split along the line that matters: reading a
 * mailbox, drafting a campaign and SCHEDULING one are safe to do
 * speculatively, whereas `campaign.send` reaches thousands of real strangers
 * and is the one call here that cannot be taken back.
 *
 * `campaign.schedule` sits on the safe side of that line deliberately, and it
 * is the interesting case: it is a WRITE that arranges a send, so the instinct
 * is to gate it like one. It is not gated, because scheduling decides nothing
 * — `startDueCampaigns` re-runs every precondition at the moment the campaign
 * actually starts, and refuses there. A scheduled campaign that should not go
 * does not go.
 *
 * Two design notes that are load-bearing rather than stylistic:
 *
 *  • `mailbox.list_messages` returns the TRIAGE projection, not full messages.
 *    The Brain re-sends its whole transcript every turn, so 25 full marketing
 *    emails is tens of thousands of tokens that evict the actual conversation.
 *    A model that needs one message in full asks for it by id.
 *  • Every mailbox tool takes `accountEmail` as an alternative to a numeric id.
 *    A user says "send it from hello@acme.com"; an agent has no id to hand, and
 *    forcing one would cost a disambiguation round-trip on every single call.
 */

import { argPatch, patchId, patchStr } from '../builtinToolPatch';
import { replayRoute, type BuiltinCtx, type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { num, str } from '../builtinToolSchema';

/** The mailbox a tool names — by `connectionId` or `accountEmail` — or the reason there is none. */
async function resolveNamedMailbox(ctx: BuiltinCtx, a: Record<string, unknown>, forSending = false) {
  const { resolveMailbox } = await import('../../mailbox/mailboxService');
  const resolved = await resolveMailbox(ctx.db, ctx.tenantId, {
    connectionId: a.connectionId != null ? idArg(a.connectionId, 'connectionId') : null,
    accountEmail: a.accountEmail != null ? str(a.accountEmail) : null,
  }, forSending ? { forSending: true } : undefined);
  if (!resolved.ok) throw new Error(resolved.error);
  return resolved;
}

export const MAILBOX_TOOLS: BuiltinTool[] = [
  {
    ...definitions['mailbox.list_connections'],
    run: async (ctx) => {
      const { listMailboxConnections } = await import('../../mailbox/mailboxService');
      return { connections: await listMailboxConnections(ctx.db, ctx.tenantId) };
    },
  },
  {
    ...definitions['mailbox.list_messages'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('reading a mailbox needs the platform environment');
      const { readMailbox, toTriageMessages } = await import('../../mailbox/mailboxService');
      const resolved = await resolveNamedMailbox(ctx, a);
      const result = await readMailbox(ctx.db, ctx.env, ctx.tenantId, resolved.connection.id, {
        search: a.q != null ? str(a.q) : undefined,
        from: a.from != null ? str(a.from) : undefined,
        subject: a.subject != null ? str(a.subject) : undefined,
        unreadOnly: a.unread === true,
        hasAttachments: a.hasAttachments === true,
        afterISO: a.after != null ? str(a.after) : undefined,
        beforeISO: a.before != null ? str(a.before) : undefined,
        limit: a.limit != null ? num(a.limit) : undefined,
      });
      if (!result.ok) throw new Error(result.error);
      return {
        accountEmail: result.accountEmail,
        provider: result.provider,
        total: result.messages.length,
        messages: toTriageMessages(result.messages),
      };
    },
  },
  {
    ...definitions['mailbox.get_message'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('reading a mailbox needs the platform environment');
      const { readMailboxMessage } = await import('../../mailbox/mailboxService');
      const resolved = await resolveNamedMailbox(ctx, a);
      const result = await readMailboxMessage(ctx.db, ctx.env, ctx.tenantId, resolved.connection.id, str(a.messageId));
      if (!result.ok) throw new Error(result.error);
      return result.message;
    },
  },
  {
    /**
     * METADATA only, and there is deliberately no tool that returns the bytes.
     *
     * An attachment is megabytes of base64 and the Brain re-sends its whole
     * transcript every turn, so one PDF in a tool result evicts the conversation
     * it was supposed to help with. A model's job here is to FIND the right file
     * and hand back its `downloadUrl`; opening it is the person's, in a browser
     * that can stream it.
     */
    ...definitions['mailbox.list_attachments'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('reading a mailbox needs the platform environment');
      const { listMailboxAttachments } = await import('../../mailbox/mailboxService');
      const resolved = await resolveNamedMailbox(ctx, a);
      const messageId = str(a.messageId);
      const result = await listMailboxAttachments(ctx.db, ctx.env, ctx.tenantId, resolved.connection.id, messageId);
      if (!result.ok) throw new Error(result.error);
      return {
        accountEmail: resolved.connection.accountEmail,
        attachments: result.attachments.map((attachment) => ({
          ...attachment,
          // The route, not a provider URL: a provider URL needs the mailbox's own
          // access token, and handing one to a model or a browser would leak a
          // credential that can read the whole mailbox and send as its owner.
          downloadUrl: `/api/mailbox/connections/${resolved.connection.id}/messages/`
            + `${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachment.id)}`,
        })),
      };
    },
  },
  {
    ...definitions['mailbox.send'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('sending from a mailbox needs the platform environment');
      const { sendFromMailbox } = await import('../../mailbox/mailboxService');
      const resolved = await resolveNamedMailbox(ctx, a, true);
      // No person is in the loop to be warned, so a do-not-contact recipient (any address in `to`) is refused.
      const { isDoNotContact } = await import('../../marketing/suppression');
      if (await isDoNotContact(ctx.db, ctx.tenantId, str(a.to))) {
        throw new Error('That recipient is on a do-not-contact list, or the address could not be read, so the message was NOT sent. If the address is malformed, correct it; if the person is on a list, do not try another route to them.');
      }
      const result = await sendFromMailbox(ctx.db, ctx.env, ctx.tenantId, resolved.connection.id, {
        to: str(a.to),
        subject: str(a.subject),
        html: str(a.html),
        replyTo: a.replyTo != null ? str(a.replyTo) : undefined,
      });
      if (!result.ok) throw new Error(result.error);
      return { sent: true, from: result.accountEmail, id: result.id };
    },
  },
  {
    ...definitions['marketing.list_templates'],
    run: async (ctx) => {
      const { listTemplates } = await import('../../marketing/templateLibrary');
      const templates = await listTemplates(ctx.db, ctx.tenantId);
      // Bodies are omitted: a template is several KB of table markup and the
      // model needs the CONTRACT (subject + merge fields), not the HTML.
      return {
        templates: templates.map(({ bodyHtml: _body, ...rest }) => ({ ...rest, bytes: _body.length })),
      };
    },
  },
  {
    ...definitions['marketing.create_template'],
    run: async (ctx, a) => {
      const { createTemplate } = await import('../../marketing/templateLibrary');
      const result = await createTemplate(ctx.db, ctx.tenantId, {
        name: str(a.name),
        subject: a.subject != null ? str(a.subject) : '',
        bodyHtml: str(a.bodyHtml),
        description: a.description != null ? str(a.description) : '',
        source: 'generated',
        createdBy: ctx.userId ?? null,
      });
      if (!result.ok) throw new Error(result.error);
      return result.template;
    },
  },
  {
    ...definitions['marketing.list_assets'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('listing assets needs the platform environment');
      const { listAssets, resolveAssetOrigin } = await import('../../marketing/templateLibrary');
      const kind = str(a.kind);
      return {
        assets: await listAssets(
          ctx.db, ctx.tenantId, resolveAssetOrigin(ctx.env),
          kind === 'logo' || kind === 'image' ? kind : undefined,
        ),
      };
    },
  },
  {
    ...definitions['marketing.generate_logo'],
    run: (ctx, a) => replayRoute(ctx, 'POST', '/api/growth/assets/generate', {
      description: str(a.description),
      ...argPatch(a, { style: patchStr, name: patchStr }),
    }),
  },
  {
    ...definitions['campaign.create'],
    run: (ctx, a) => replayRoute(ctx, 'POST', '/api/growth/campaigns', {
      name: str(a.name),
      audienceId: idArg(a.audienceId, 'audienceId'),
      ...argPatch(a, {
        subject: patchStr, bodyHtml: patchStr, bodyText: patchStr, templateId: patchId,
        channel: patchStr, transport: patchStr, senderIdentityId: patchId, mailboxConnectionId: patchId,
        connectorConnectionId: patchStr, fromName: patchStr, fromNumber: patchStr, scheduledAt: patchStr, projectId: patchId,
      }),
    }),
  },
  {
    ...definitions['campaign.schedule'],
    run: (ctx, a) => replayRoute(ctx, 'PATCH', `/api/growth/campaigns/${idArg(a.campaignId, 'campaignId')}`, {
      // Explicit null clears the schedule — `str()` would turn it into "", which
      // the route also reads as "clear", but passing the null through keeps the
      // tool's contract and the route's the same shape.
      scheduledAt: a.scheduledAt == null ? null : str(a.scheduledAt),
    }),
  },
  {
    ...definitions['campaign.send'],
    run: (ctx, a) => replayRoute(ctx, 'POST', `/api/growth/campaigns/${idArg(a.campaignId, 'campaignId')}/send`),
  },
  {
    ...definitions['campaign.list'],
    run: (ctx) => replayRoute(ctx, 'GET', '/api/growth/campaigns'),
  },
];
