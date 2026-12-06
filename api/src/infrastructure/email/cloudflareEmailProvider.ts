/**
 * Cloudflare Email Sending transport — the Workers `send_email` binding.
 *
 * The binding's builder form takes structured fields and assembles the RFC 5322
 * message itself, so this module builds the builder payload (`buildCloudflareMessage`,
 * pure and unit-tested) rather than hand-rolling MIME.
 */

import {
  EmailDeliveryError,
  MAX_PROVIDER_DETAIL_CHARS,
  splitSender,
  type EmailMessage,
  type EmailProvider,
} from './emailProviderTypes';

/** The slice of the Workers `SendEmail` binding this provider uses. */
export interface SendEmailBinding {
  send(message: {
    from: string | { name: string; email: string };
    to: string | string[];
    subject: string;
    html?: string;
    text?: string;
  }): Promise<unknown>;
}

/** Tags and entities stripped, whitespace collapsed — the plain-text alternative a client without HTML falls back to. */
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6])>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

/** Our `EmailMessage` → the binding's builder payload (HTML + a text alternative, a named sender). */
export function buildCloudflareMessage(message: EmailMessage, defaultFrom: string) {
  return {
    from: splitSender(message.from ?? defaultFrom),
    to: message.to,
    subject: message.subject,
    html: message.html,
    text: htmlToPlainText(message.html),
  };
}

export class CloudflareEmailProvider implements EmailProvider {
  constructor(
    private readonly binding: SendEmailBinding,
    private readonly fromEmail: string,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    try {
      await this.binding.send(buildCloudflareMessage(message, this.fromEmail));
    } catch (error) {
      const detail = (error instanceof Error ? error.message : String(error)).trim().slice(0, MAX_PROVIDER_DETAIL_CHARS);
      const code = (error as { code?: unknown } | null)?.code;
      throw new EmailDeliveryError(
        `Cloudflare Email rejected delivery${detail ? `: ${detail}` : ''}`,
        'cloudflare',
        null,
        typeof code === 'string' ? code : undefined,
      );
    }
    console.log(`[email:cloudflare] sent to=${message.to} subject="${message.subject}"`);
  }
}
