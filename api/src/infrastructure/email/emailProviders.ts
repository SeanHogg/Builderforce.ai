/**
 * The provider chain: an ORDERED LIST of transports (data), tried in order.
 *
 * Order is Cloudflare Email Sending (when the `SEND_EMAIL` binding is present) →
 * Resend → SendPulse. Each entry declares when a failure of its own should fall
 * through to the next entry: Cloudflare falls through on any failure (an unverified
 * sender domain or a rate limit should never cost a delivery), Resend only on quota
 * exhaustion (a validation error would fail on every transport and must surface).
 * The last entry always throws.
 */

import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
import { CloudflareEmailProvider, type SendEmailBinding } from './cloudflareEmailProvider';
import type { EmailMessage, EmailProvider, EmailProviderId } from './emailProviderTypes';
import { isResendQuotaError, ResendEmailProvider } from './resendProvider';
import { SendPulseEmailProvider } from './sendPulseProvider';

export type EmailEnv = {
  SEND_EMAIL?: SendEmailBinding;
  RESEND_API_KEY?: string;
  SENDPULSE_API_KEY?: string;
  NOTIFICATION_EMAIL_FROM?: string;
};

export const DEFAULT_NOTIFICATION_FROM = 'Builderforce <notifications@builderforce.ai>';

interface EmailProviderEntry {
  id: EmailProviderId;
  provider: EmailProvider;
  /** Whether a failure from THIS provider should be retried on the next one. */
  fallsThrough(error: unknown): boolean;
}

/** Tries each entry in order; a failure falls through only when that entry says so. */
export class OrderedEmailProvider implements EmailProvider {
  constructor(private readonly entries: readonly EmailProviderEntry[]) {}

  async send(message: EmailMessage): Promise<void> {
    for (let index = 0; index < this.entries.length; index += 1) {
      const entry = this.entries[index]!;
      const isLast = index === this.entries.length - 1;
      try {
        await entry.provider.send(message);
        return;
      } catch (error) {
        if (isLast || !entry.fallsThrough(error)) throw error;
        reportCaughtError(error, {
          source: 'infrastructure/email/emailProviders.ts',
          operation: 'OrderedEmailProvider.send',
          level: 'warning',
          context: { provider: entry.id, next: this.entries[index + 1]!.id },
        });
      }
    }
  }
}

/** The configured transports, in delivery order. Empty when nothing is configured. */
export function buildProviderEntries(env: EmailEnv): EmailProviderEntry[] {
  const from = env.NOTIFICATION_EMAIL_FROM ?? DEFAULT_NOTIFICATION_FROM;
  const entries: EmailProviderEntry[] = [];
  if (env.SEND_EMAIL) {
    entries.push({
      id: 'cloudflare',
      provider: new CloudflareEmailProvider(env.SEND_EMAIL, from),
      fallsThrough: () => true,
    });
  }
  if (env.RESEND_API_KEY) {
    entries.push({
      id: 'resend',
      provider: new ResendEmailProvider(env.RESEND_API_KEY, from),
      fallsThrough: isResendQuotaError,
    });
  }
  if (env.SENDPULSE_API_KEY) {
    entries.push({
      id: 'sendpulse',
      provider: new SendPulseEmailProvider(env.SENDPULSE_API_KEY, from),
      fallsThrough: () => false,
    });
  }
  return entries;
}

/** Whether any transport is configured — the gate notification fan-outs check before doing recipient work. */
export function isEmailConfigured(env: EmailEnv): boolean {
  return buildProviderEntries(env).length > 0;
}

/** The provider chain, or null when no transport is configured so callers degrade gracefully instead of throwing. */
export function getEmailProvider(env: EmailEnv): EmailProvider | null {
  const entries = buildProviderEntries(env);
  if (entries.length === 0) {
    console.warn('[email] No email provider configured (SEND_EMAIL, RESEND_API_KEY, SENDPULSE_API_KEY) — email disabled');
    return null;
  }
  return entries.length === 1 ? entries[0]!.provider : new OrderedEmailProvider(entries);
}
