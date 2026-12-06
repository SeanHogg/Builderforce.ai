/** SendPulse transport — the last entry of the provider chain. */

import {
  EmailDeliveryError,
  MAX_PROVIDER_DETAIL_CHARS,
  splitSender,
  type EmailMessage,
  type EmailProvider,
} from './emailProviderTypes';

function base64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

export class SendPulseEmailProvider implements EmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly fromEmail: string,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const sender = splitSender(message.from ?? this.fromEmail);
    const res = await fetch('https://api.sendpulse.com/smtp/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
        'User-Agent': 'Builderforce/2026.7.206',
      },
      body: JSON.stringify({
        email: {
          html: base64Utf8(message.html),
          subject: message.subject,
          from: sender,
          to: [{ email: message.to }],
        },
      }),
    });
    console.log(`[email:sendpulse] status=${res.status} to=${message.to} subject="${message.subject}"`);
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).trim().slice(0, MAX_PROVIDER_DETAIL_CHARS);
      throw new EmailDeliveryError(
        `SendPulse rejected email delivery with status ${res.status}${detail ? `: ${detail}` : ''}`,
        'sendpulse',
        res.status,
      );
    }
  }
}
