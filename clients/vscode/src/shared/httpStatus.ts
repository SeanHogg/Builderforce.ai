/**
 * Did the server refuse this caller (HTTP 403)? Read from the `status` the transport attaches to
 * the error it throws (`bfApi/transport.ts` `authed`), never from the message: a role refusal's
 * message is a localized sentence (`bfApi/roleRefusal.ts`) that names no status.
 */
export const isForbidden = (error: unknown): boolean =>
  (error as { status?: unknown } | null | undefined)?.status === 403;
