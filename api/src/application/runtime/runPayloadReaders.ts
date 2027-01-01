/** The primitives every execution-payload reader and stamper is built on. */
import { asJsonRecord } from '../../domain/shared/json';

/** Run `read` over the parsed payload object; a missing or unparseable payload yields `fallback`. */
export function readPayload<T>(payload: string | null | undefined, read: (p: Record<string, unknown>) => T, fallback: T): T {
  if (!payload) return fallback;
  try { return read(JSON.parse(payload) as Record<string, unknown>); } catch { return fallback; }
}

/** The payload as a mutable object ({} when missing or unparseable). */
export function payloadObject(payload: string | null | undefined): Record<string, unknown> {
  return readPayload(payload, (p) => p, {});
}

/**
 * Merge `patch` onto a dispatch payload, preserving everything already on it. A non-JSON payload is the caller's
 * instructions, which cannot carry a stamp: it is returned untouched, so the STAMP is lost, never the payload.
 */
export function stampPayload(payload: string | undefined, patch: Record<string, unknown>): string {
  if (!payload) return JSON.stringify(patch);
  let parsed: unknown;
  try { parsed = JSON.parse(payload); } catch { return payload; }
  return JSON.stringify({ ...asJsonRecord(parsed), ...patch });
}

/** A non-blank string, trimmed; anything else is undefined. */
export function trimmedString(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}
