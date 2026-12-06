/**
 * The shared email chrome: the document header/footer, the paragraph/button
 * primitives and the `{{Placeholder}}` rendering. Written once so a template
 * (registry entry or a sender in its own module) never re-spells any of it.
 *
 * `renderEmailDocument` is the single assembly point — header + body + footer with
 * the `{{Subject}}` / `{{Year}}` / `{{Lang}}` substitution — so `deliver` and the
 * template tests produce byte-identical HTML.
 */

import { escapeHtml } from '@builderforce/creation-canvas-contract';
import { fillCopy, type EmailCopy } from './emailMessages';
import type { EmailLocale } from './emailLocale';

/**
 * Substitute placeholders with every value escaped FIRST — the same substitution
 * as `fill`, differing only in that escaping pass, so the marker syntax has one
 * definition.
 */
export function render(template: string, vars: Record<string, string>): string {
  return fillCopy(
    template,
    Object.fromEntries(Object.entries(vars).map(([key, val]) => [key, escapeHtml(val)])),
  );
}

/**
 * Substitute placeholders into a CATALOG string without escaping — the shared
 * `fillCopy` primitive under the name the templates have always used it by.
 *
 * Catalog copy intentionally contains markup (`<strong>`), so it cannot go through
 * `render()`'s escaping pass — that would print the tags. Values passed here are
 * therefore escaped INDIVIDUALLY by the caller, or are server-controlled counts.
 * Recipient-supplied values (names, workspace titles) must always be left as
 * `{{Placeholder}}` for the outer `render()` call to escape instead of being
 * interpolated here.
 */
export const fill = fillCopy;

/** Wraps every paragraph of body copy identically so templates stay declarative. */
export function p(copy: string, style?: string): string {
  return `\n      <p${style ? ` style="${style}"` : ''}>${copy}</p>`;
}

/** The muted small print used for "you can ignore this" notes across templates. */
export const MUTED = 'font-size:13px; color:#64748b;';

/** A centred call-to-action button. */
export function cta(href: string, label: string): string {
  return `
      <p style="text-align:center; margin: 28px 0;">
        <a href="${href}" class="button">${label}</a>
      </p>`;
}

const HEADER = `<!DOCTYPE html>
<html lang="{{Lang}}"><head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{{Subject}}</title>
  <style>
    body { font-family: Arial, sans-serif; background: #f4f4f4; margin: 0; padding: 0; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; }
    .header { background: #0f172a; padding: 28px 30px; text-align: center; }
    .header h1 { color: #ffffff; margin: 0; font-size: 22px; letter-spacing: -0.5px; }
    .content { padding: 40px 30px; color: #1e293b; font-size: 15px; line-height: 1.6; }
    .button { display: inline-block; background: #6366f1; color: #ffffff !important;
              padding: 13px 28px; border-radius: 6px; text-decoration: none;
              font-weight: 600; font-size: 15px; margin: 8px 0; }
    .footer { background: #f8fafc; padding: 20px 30px; text-align: center;
              font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
    p { margin: 0 0 16px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Builderforce</h1>
    </div>
    <div class="content">`;

/**
 * The footer. `unsubscribeUrl` is supplied ONLY for lifecycle mail (see
 * `application/email/sendEmail`) — a transactional mail must not show an opt-out,
 * so the argument being absent is what enforces that, not a per-template decision.
 */
function footer(copy: EmailCopy, unsubscribeUrl?: string): string {
  const optOut = unsubscribeUrl
    ? `
      <p>${copy.common.unsubscribeLine}
         <a href="${unsubscribeUrl}" style="color:#64748b">${copy.common.unsubscribeLabel}</a>.</p>`
    : '';
  return `
    </div>
    <div class="footer">
      <p>${copy.common.footerRights}</p>${optOut}
    </div>
  </div>
</body></html>`;
}

/** The greeting — named when we know who they are, anonymous when we do not. */
export function greeting(copy: EmailCopy, named: boolean): string {
  return p(named ? copy.common.greeting : copy.common.greetingAnonymous);
}

/** Header + body + footer with every placeholder substituted (and escaped). */
export function renderEmailDocument(args: {
  body: string;
  copy: EmailCopy;
  subject: string;
  locale: EmailLocale;
  vars?: Record<string, string>;
  unsubscribeUrl?: string;
}): string {
  return render(HEADER + args.body + footer(args.copy, args.unsubscribeUrl), {
    Subject: args.subject,
    Lang: args.locale,
    Year: String(new Date().getFullYear()),
    ...args.vars,
  });
}
