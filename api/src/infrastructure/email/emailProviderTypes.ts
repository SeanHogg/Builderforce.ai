/**
 * The email transport contract: the message shape, the provider port and the safe
 * failure type. Lives apart from any provider so every provider (and the chain that
 * orders them) depends on this module and never on each other.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  from?: string;
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

/** The transports we can deliver through, in the vocabulary of `EmailDeliveryError.provider`. */
export type EmailProviderId = 'cloudflare' | 'resend' | 'sendpulse';

/** Safe provider failure metadata persisted for SuperAdmin diagnostics. */
export class EmailDeliveryError extends Error {
  constructor(
    message: string,
    readonly provider: EmailProviderId,
    readonly status: number | null,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'EmailDeliveryError';
  }
}

/** Provider diagnostics are operational evidence, but bounded so an upstream proxy can never make the failure ledger unbounded. */
export const MAX_PROVIDER_DETAIL_CHARS = 1_500;

/** `"Name <addr>"` or a bare address → its parts. */
export function splitSender(value: string): { name: string; email: string } {
  const match = value.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/);
  return match
    ? { name: match[1]!.trim() || 'Builderforce', email: match[2]!.trim() }
    : { name: 'Builderforce', email: value.trim() };
}
