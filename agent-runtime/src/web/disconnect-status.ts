function ownStatusCode(err: unknown): number | undefined {
  return (
    (err as { output?: { statusCode?: number } } | null | undefined)?.output?.statusCode ??
    (err as { status?: number } | null | undefined)?.status
  );
}

/**
 * The status WhatsApp ended a connection with. Baileys hands the error over in two shapes: bare, or wrapped as the
 * `{ error, date }` of `lastDisconnect` (what `waitForWaConnection` rejects with). Both are read here.
 */
export function getStatusCode(err: unknown): number | undefined {
  return ownStatusCode(err) ?? ownStatusCode((err as { error?: unknown } | null | undefined)?.error);
}
