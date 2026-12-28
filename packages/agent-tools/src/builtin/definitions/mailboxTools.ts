import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const mailboxTools = named({
  'mailbox.list_connections': {
    description: 'List the Microsoft 365 and Gmail mailboxes connected to this workspace, with the account address, whether the grant is still live (`status`), and whether campaigns are allowed to send from it (`allowSending`). Call this FIRST when asked to read an inbox or send from "my email" — it is what tells you which mailbox the user means and whether you need to ask.',
    parameters: obj({}),
    mutates: false,
  },
  'mailbox.list_messages': {
    description: 'READ AND FILTER a connected mailbox. Returns a COMPACT projection of each message (sender, subject, received time, unread flag, and a ~600-character excerpt) — enough to triage, rank, summarise or answer "which of these need a reply?" without pulling whole emails into context. Filters combine: `q` free-text search, `from` sender substring, `subject` substring, `unread`, `hasAttachments`, and `after`/`before` ISO instants. Identify the mailbox by `accountEmail` or `connectionId`; with exactly one mailbox connected you may omit both. When a message needs reading in full, call mailbox.get_message with its id.',
    parameters: obj({
      connectionId: N, accountEmail: S, q: S, from: S, subject: S,
      unread: B, hasAttachments: B, after: S, before: S, limit: N,
    }, []),
    mutates: false,
  },
  'mailbox.get_message': {
    description: 'Read ONE message from a connected mailbox in full — the complete plain-text body, every recipient, and a link into the provider\'s web client. Use after mailbox.list_messages has narrowed things down; reading many messages this way will exhaust your context.',
    parameters: obj({ messageId: S, connectionId: N, accountEmail: S }, ['messageId']),
    mutates: false,
  },
  'mailbox.list_attachments': {
    description: 'List what is attached to ONE message — filename, MIME type, size in bytes, and whether it is `inline` (a signature logo or tracking pixel embedded in the body, rather than a real attachment somebody meant to send). Returns a `downloadUrl` per attachment for the person to open; the BYTES are never returned to you, because one PDF would evict this conversation from your context. Use `mailbox.list_messages` with `hasAttachments: true` to find candidate messages first.',
    parameters: obj({ messageId: S, connectionId: N, accountEmail: S }, ['messageId']),
    mutates: false,
  },
  'mailbox.send': {
    description: 'Send ONE email from a connected mailbox — a reply, an introduction, a single follow-up. This is for individual correspondence; to email a LIST, build a campaign (campaign.create then campaign.send) so that suppression, one-click unsubscribe and the per-recipient delivery ledger all apply. The From address is always the connected mailbox and cannot be forged. A recipient on a do-not-contact list, or an address that cannot be read, is refused and nothing is sent.',
    parameters: obj({ to: S, subject: S, html: S, connectionId: N, accountEmail: S, replyTo: S }, ['to', 'subject', 'html']),
    mutates: true,
  },
  'marketing.list_templates': {
    description: 'List this workspace\'s reusable email templates — name, subject, and `mergeFields` (the placeholders each body references beyond the always-available name/email/logo). Use `mergeFields` to check the audience actually carries those attributes BEFORE building a campaign from a template; a missing one renders as an empty gap in a real person\'s inbox.',
    parameters: obj({}),
    mutates: false,
  },
  'marketing.create_template': {
    description: 'Save an email template for reuse. `bodyHtml` is sanitized on write (script/iframe/event handlers stripped). Use `{{name}}`, `{{email}}`, `{{logo}}` and `{{unsubscribe}}` for the always-available fields, and any other `{{field}}` to pull from an audience member\'s attributes. Write table-based HTML with inline styles and state both text and background colours explicitly — mail clients strip stylesheets, and a body that inherits its colours renders black-on-black in a dark-mode inbox.',
    parameters: obj({ name: S, subject: S, bodyHtml: S, description: S }, ['name', 'bodyHtml']),
    mutates: true,
  },
  'marketing.list_assets': {
    description: 'List the workspace\'s campaign logos and images with their public URLs — the URLs a template\'s <img src> must point at, because a recipient\'s mail client has no session and cannot load an authenticated one. A template using `{{logo}}` resolves the most recent asset of kind "logo" automatically.',
    parameters: obj({ kind: S }, []),
    mutates: false,
  },
  'marketing.generate_logo': {
    description: 'Generate a logo from a description of the brand and store it as a reusable campaign asset, returning its public URL. Describe the BUSINESS, not the picture ("a boutique coffee roaster in Melbourne") — the prompt is shaped for you into a flat, text-free mark that stays legible at 40 pixels tall in an email header. Counts against the workspace\'s image-generation credits.',
    parameters: obj({ description: S, style: S, name: S }, ['description']),
    mutates: true,
  },
  'campaign.create': {
    description: 'Draft a marketing campaign against an audience. Creating it does NOT send it — the draft is reviewable and editable until campaign.send. Choose `channel`: "email" (default) or "sms". For EMAIL, choose `transport`: "platform" (default) sends from a DNS-verified sender identity through Builderforce; "mailbox" sends from a connected Microsoft 365 / Gmail account (pass `mailboxConnectionId`); "sendgrid" sends through the workspace\'s Twilio SendGrid connection (pass `connectorConnectionId` AND a verified `senderIdentityId`, because SendGrid enforces its own sender verification). For SMS the transport is always "twilio": pass `connectorConnectionId` (the workspace\'s Twilio connection), `fromNumber` (your Twilio number in E.164, e.g. +14155551234) and `bodyText` instead of `bodyHtml` — an SMS reaches only the audience members who have a mobile number on file and have not replied STOP, and every message automatically carries "Reply STOP to opt out." Pass `templateId` to inherit that template\'s subject and body, which are COPIED in — editing the template afterwards will not change this campaign. Pass `scheduledAt` (ISO 8601) to have it send itself at that time instead of waiting for campaign.send.',
    parameters: obj({
      name: S, audienceId: N, subject: S, bodyHtml: S, bodyText: S, templateId: N,
      channel: S, transport: S, senderIdentityId: N, mailboxConnectionId: N, connectorConnectionId: S,
      fromName: S, fromNumber: S, scheduledAt: S, projectId: N,
    }, ['name', 'audienceId']),
    mutates: true,
  },
  'campaign.schedule': {
    description: 'Schedule a DRAFT campaign to send itself at a given time, or clear its schedule by passing `scheduledAt: null`. Scheduling is not sending: every precondition — a resolvable sender, a body, a non-empty audience, suppression — is re-checked at the moment it actually starts, so a campaign scheduled for Tuesday that loses its mailbox connection on Monday refuses to send rather than failing halfway through the audience. Prefer this to calling campaign.send at a chosen time; nothing has to stay awake for it.',
    parameters: obj({ campaignId: N, scheduledAt: S }, ['campaignId']),
    mutates: true,
  },
  'campaign.send': {
    description: 'SEND a draft campaign to its whole audience NOW. THIS REACHES REAL PEOPLE AND CANNOT BE UNDONE — confirm with the user before calling it, and never call it speculatively or to "test" a campaign. Suppressed addresses are excluded; an email carries a working one-click unsubscribe and an SMS carries the STOP notice. Returns what was queued, what was suppressed, how many the channel could not reach (`unreachable` — members with no mobile number, or who replied STOP), and the first batch\'s result; a large audience finishes on the background sweep.',
    parameters: obj({ campaignId: N }, ['campaignId']),
    mutates: true,
  },
  'campaign.list': {
    description: 'List this workspace\'s marketing campaigns with their channel, status, schedule and delivery counters (recipients, sent, failed, suppressed, opened, clicked). The counters are maintained by the send engine, so they are what actually happened rather than what was intended — and for SMS they are corrected when the carrier reports back, so a message handed over but never delivered counts as failed rather than sent.',
    parameters: obj({}),
    mutates: false,
  },
});
