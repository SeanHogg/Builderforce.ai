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
import { B, N, num, obj, S, str } from '../builtinToolSchema';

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
    tool: 'mailbox.list_connections', mutates: false,
    description: 'List the Microsoft 365 and Gmail mailboxes connected to this workspace, with the account address, whether the grant is still live (`status`), and whether campaigns are allowed to send from it (`allowSending`). Call this FIRST when asked to read an inbox or send from "my email" — it is what tells you which mailbox the user means and whether you need to ask.',
    parameters: obj({}),
    run: async (ctx) => {
      const { listMailboxConnections } = await import('../../mailbox/mailboxService');
      return { connections: await listMailboxConnections(ctx.db, ctx.tenantId) };
    },
  },
  {
    tool: 'mailbox.list_messages', mutates: false,
    description: 'READ AND FILTER a connected mailbox. Returns a COMPACT projection of each message (sender, subject, received time, unread flag, and a ~600-character excerpt) — enough to triage, rank, summarise or answer "which of these need a reply?" without pulling whole emails into context. Filters combine: `q` free-text search, `from` sender substring, `subject` substring, `unread`, `hasAttachments`, and `after`/`before` ISO instants. Identify the mailbox by `accountEmail` or `connectionId`; with exactly one mailbox connected you may omit both. When a message needs reading in full, call mailbox.get_message with its id.',
    parameters: obj({
      connectionId: N, accountEmail: S, q: S, from: S, subject: S,
      unread: B, hasAttachments: B, after: S, before: S, limit: N,
    }, []),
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
    tool: 'mailbox.get_message', mutates: false,
    description: 'Read ONE message from a connected mailbox in full — the complete plain-text body, every recipient, and a link into the provider\'s web client. Use after mailbox.list_messages has narrowed things down; reading many messages this way will exhaust your context.',
    parameters: obj({ messageId: S, connectionId: N, accountEmail: S }, ['messageId']),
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
    tool: 'mailbox.list_attachments', mutates: false,
    description: 'List what is attached to ONE message — filename, MIME type, size in bytes, and whether it is `inline` (a signature logo or tracking pixel embedded in the body, rather than a real attachment somebody meant to send). Returns a `downloadUrl` per attachment for the person to open; the BYTES are never returned to you, because one PDF would evict this conversation from your context. Use `mailbox.list_messages` with `hasAttachments: true` to find candidate messages first.',
    parameters: obj({ messageId: S, connectionId: N, accountEmail: S }, ['messageId']),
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
    tool: 'mailbox.send', mutates: true,
    description: 'Send ONE email from a connected mailbox — a reply, an introduction, a single follow-up. This is for individual correspondence; to email a LIST, build a campaign (campaign.create then campaign.send) so that suppression, one-click unsubscribe and the per-recipient delivery ledger all apply. The From address is always the connected mailbox and cannot be forged. A recipient on a do-not-contact list, or an address that cannot be read, is refused and nothing is sent.',
    parameters: obj({ to: S, subject: S, html: S, connectionId: N, accountEmail: S, replyTo: S }, ['to', 'subject', 'html']),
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
    tool: 'marketing.list_templates', mutates: false,
    description: 'List this workspace\'s reusable email templates — name, subject, and `mergeFields` (the placeholders each body references beyond the always-available name/email/logo). Use `mergeFields` to check the audience actually carries those attributes BEFORE building a campaign from a template; a missing one renders as an empty gap in a real person\'s inbox.',
    parameters: obj({}),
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
    tool: 'marketing.create_template', mutates: true,
    description: 'Save an email template for reuse. `bodyHtml` is sanitized on write (script/iframe/event handlers stripped). Use `{{name}}`, `{{email}}`, `{{logo}}` and `{{unsubscribe}}` for the always-available fields, and any other `{{field}}` to pull from an audience member\'s attributes. Write table-based HTML with inline styles and state both text and background colours explicitly — mail clients strip stylesheets, and a body that inherits its colours renders black-on-black in a dark-mode inbox.',
    parameters: obj({ name: S, subject: S, bodyHtml: S, description: S }, ['name', 'bodyHtml']),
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
    tool: 'marketing.list_assets', mutates: false,
    description: 'List the workspace\'s campaign logos and images with their public URLs — the URLs a template\'s <img src> must point at, because a recipient\'s mail client has no session and cannot load an authenticated one. A template using `{{logo}}` resolves the most recent asset of kind "logo" automatically.',
    parameters: obj({ kind: S }, []),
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
    tool: 'marketing.generate_logo', mutates: true,
    description: 'Generate a logo from a description of the brand and store it as a reusable campaign asset, returning its public URL. Describe the BUSINESS, not the picture ("a boutique coffee roaster in Melbourne") — the prompt is shaped for you into a flat, text-free mark that stays legible at 40 pixels tall in an email header. Counts against the workspace\'s image-generation credits.',
    parameters: obj({ description: S, style: S, name: S }, ['description']),
    run: (ctx, a) => replayRoute(ctx, 'POST', '/api/growth/assets/generate', {
      description: str(a.description),
      ...argPatch(a, { style: patchStr, name: patchStr }),
    }),
  },
  {
    tool: 'campaign.create', mutates: true,
    description: 'Draft a marketing campaign against an audience. Creating it does NOT send it — the draft is reviewable and editable until campaign.send. Choose `channel`: "email" (default) or "sms". For EMAIL, choose `transport`: "platform" (default) sends from a DNS-verified sender identity through Builderforce; "mailbox" sends from a connected Microsoft 365 / Gmail account (pass `mailboxConnectionId`); "sendgrid" sends through the workspace\'s Twilio SendGrid connection (pass `connectorConnectionId` AND a verified `senderIdentityId`, because SendGrid enforces its own sender verification). For SMS the transport is always "twilio": pass `connectorConnectionId` (the workspace\'s Twilio connection), `fromNumber` (your Twilio number in E.164, e.g. +14155551234) and `bodyText` instead of `bodyHtml` — an SMS reaches only the audience members who have a mobile number on file and have not replied STOP, and every message automatically carries "Reply STOP to opt out." Pass `templateId` to inherit that template\'s subject and body, which are COPIED in — editing the template afterwards will not change this campaign. Pass `scheduledAt` (ISO 8601) to have it send itself at that time instead of waiting for campaign.send.',
    parameters: obj({
      name: S, audienceId: N, subject: S, bodyHtml: S, bodyText: S, templateId: N,
      channel: S, transport: S, senderIdentityId: N, mailboxConnectionId: N, connectorConnectionId: S,
      fromName: S, fromNumber: S, scheduledAt: S, projectId: N,
    }, ['name', 'audienceId']),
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
    tool: 'campaign.schedule', mutates: true,
    description: 'Schedule a DRAFT campaign to send itself at a given time, or clear its schedule by passing `scheduledAt: null`. Scheduling is not sending: every precondition — a resolvable sender, a body, a non-empty audience, suppression — is re-checked at the moment it actually starts, so a campaign scheduled for Tuesday that loses its mailbox connection on Monday refuses to send rather than failing halfway through the audience. Prefer this to calling campaign.send at a chosen time; nothing has to stay awake for it.',
    parameters: obj({ campaignId: N, scheduledAt: S }, ['campaignId']),
    run: (ctx, a) => replayRoute(ctx, 'PATCH', `/api/growth/campaigns/${idArg(a.campaignId, 'campaignId')}`, {
      // Explicit null clears the schedule — `str()` would turn it into "", which
      // the route also reads as "clear", but passing the null through keeps the
      // tool's contract and the route's the same shape.
      scheduledAt: a.scheduledAt == null ? null : str(a.scheduledAt),
    }),
  },
  {
    tool: 'campaign.send', mutates: true,
    description: 'SEND a draft campaign to its whole audience NOW. THIS REACHES REAL PEOPLE AND CANNOT BE UNDONE — confirm with the user before calling it, and never call it speculatively or to "test" a campaign. Suppressed addresses are excluded; an email carries a working one-click unsubscribe and an SMS carries the STOP notice. Returns what was queued, what was suppressed, how many the channel could not reach (`unreachable` — members with no mobile number, or who replied STOP), and the first batch\'s result; a large audience finishes on the background sweep.',
    parameters: obj({ campaignId: N }, ['campaignId']),
    run: (ctx, a) => replayRoute(ctx, 'POST', `/api/growth/campaigns/${idArg(a.campaignId, 'campaignId')}/send`),
  },
  {
    tool: 'campaign.list', mutates: false,
    description: 'List this workspace\'s marketing campaigns with their channel, status, schedule and delivery counters (recipients, sent, failed, suppressed, opened, clicked). The counters are maintained by the send engine, so they are what actually happened rather than what was intended — and for SMS they are corrected when the carrier reports back, so a message handed over but never delivered counts as failed rather than sent.',
    parameters: obj({}),
    run: (ctx) => replayRoute(ctx, 'GET', '/api/growth/campaigns'),
  },
];
