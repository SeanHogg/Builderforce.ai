/**
 * Resend transport. The ONE place in the codebase that speaks to api.resend.com —
 * the platform templates, tenant campaigns and the notification fan-out all arrive
 * here through the provider chain.
 */

import {
  EmailDeliveryError,
  MAX_PROVIDER_DETAIL_CHARS,
  type EmailMessage,
  type EmailProvider,
} from './emailProviderTypes';

/** Resend error codes that mean "out of sending quota" — the only Resend failures worth trying another transport for. */
const QUOTA_CODES: ReadonlySet<string> = new Set(['daily_quota_exceeded', 'monthly_quota_exceeded']);

export function isResendQuotaError(error: unknown): boolean {
  return error instanceof EmailDeliveryError
    && error.provider === 'resend'
    && error.code !== undefined
    && QUOTA_CODES.has(error.code);
}

export class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly fromEmail: string,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
        'User-Agent': 'Builderforce/2026.7.206',
      },
      body: JSON.stringify({
        from: message.from ?? this.fromEmail,
        to: [message.to],
        subject: message.subject,
        html: message.html,
      }),
    });
    console.log(`[email:resend] status=${res.status} to=${message.to} subject="${message.subject}"`);
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`[email:resend] error: ${body}`);
      const detail = body.trim().slice(0, MAX_PROVIDER_DETAIL_CHARS);
      let code: string | undefined;
      try {
        const parsed = JSON.parse(body) as { name?: unknown; type?: unknown };
        const candidate = parsed.name ?? parsed.type;
        if (typeof candidate === 'string') code = candidate;
      } catch {
        code = undefined;
      }
      throw new EmailDeliveryError(
        `Resend rejected email delivery with status ${res.status}${detail ? `: ${detail}` : ''}`,
        'resend',
        res.status,
        code,
      );
    }
  }
}
