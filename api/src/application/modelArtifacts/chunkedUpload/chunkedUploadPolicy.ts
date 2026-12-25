/**
 * The chunked upload's fixed numbers and the part arithmetic every step agrees on. Pure.
 *
 * Part size: R2 needs every part but the last to be the same size and at least 5 MiB. A part is
 * STREAMED to R2 while it is hashed (never held whole in the isolate), and its size is the
 * package's {@link ARTIFACT_DIGEST_PART_BYTES} (32 MiB) — the part the `sha256-parts-32MiB` file
 * digest is defined over, so the digest is computed from the parts' own digests at complete.
 * Part 1 keeps the package's ARTIFACT_HEADER_BYTES for the format validator (the one header budget
 * both upload doors share).
 */
import { ARTIFACT_DIGEST_PART_BYTES } from '@builderforce/model-artifact';
import type { UploadCaller, UploadSessionRecord, UploadSessionRepository } from './uploadSessionPorts';

/** The chunked part size IS the digest's part size (one constant, from the package). */
export const CHUNKED_PART_BYTES = ARTIFACT_DIGEST_PART_BYTES;
/** R2 takes at most 10 000 parts; 8 192 parts of 32 MiB is 256 GiB. */
export const CHUNKED_MAX_PARTS = 8192;
export const CHUNKED_FILE_MAX_BYTES = CHUNKED_PART_BYTES * CHUNKED_MAX_PARTS;
/**
 * The most parts one upload declares across its files (1 TiB). A complete reads one row per part and
 * the manifest digests come from them, so without a bound an upload could be sent whole and then be too
 * large to complete; it is refused when it opens instead.
 */
export const CHUNKED_MAX_UPLOAD_PARTS = 32_768;
/** An upload that received no part for this long is abandoned; the next upload of the tenant aborts it. */
export const STALE_UPLOAD_MS = 24 * 60 * 60 * 1000;
export const STALE_SWEEP_LIMIT = 10;
/**
 * How long one sweep may go on STARTING on uploads. It runs in `waitUntil`, which the platform cancels
 * about 30 s after the response; half of that leaves the last upload started as long again to finish.
 * One cut off part-way keeps its retired row ({@link UPLOAD_RETIRED_AT}), so a later sweep finishes it.
 */
export const STALE_SWEEP_BUDGET_MS = 15 * 1000;
/**
 * The claim stamp of a RETIRED upload: it ended without an artifact, and its R2 bytes are being
 * removed. Far in the future, so it never goes stale: no complete can claim the upload again, no part
 * lands, and no artifact can be registered from it. Only its removal is left, by whoever retired it or,
 * if that request was cut off, by the stale sweep. To a caller it already reads as absent.
 */
export const UPLOAD_RETIRED_AT = new Date('9999-01-01T00:00:00.000Z');

export function isRetired(session: Pick<UploadSessionRecord, 'completingAt'>): boolean {
  return session.completingAt?.getTime() === UPLOAD_RETIRED_AT.getTime();
}
/**
 * A complete claim older than this belonged to a complete that crashed (a Worker request cannot
 * run this long): it may be claimed again, and the stale sweep may drop the session.
 */
export const COMPLETE_CLAIM_STALE_MS = 15 * 60 * 1000;

/** The instant before which a complete claim is stale. */
export function claimStaleBefore(now: Date): Date {
  return new Date(now.getTime() - COMPLETE_CLAIM_STALE_MS);
}

/** True while a live (not stale) complete holds `session`: parts and aborts must wait. */
export function completeClaimHeld(session: Pick<UploadSessionRecord, 'completingAt'>, now: Date): boolean {
  return !!session.completingAt && session.completingAt.getTime() >= claimStaleBefore(now).getTime();
}

/**
 * R2's `InvalidPart` (error 10025) from a multipart complete: a listed part is not stored, or its
 * etag is not the stored one (a part re-sent while the complete read the list). The client can
 * re-send the part and complete again, so it is RETRYABLE — the ONE test for it.
 */
export function isInvalidPartError(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  if (code === 'InvalidPart' || code === 10025) return true;
  const message = err instanceof Error ? err.message : String(err);
  return /\bInvalidPart\b|\(10025\)/.test(message);
}

/** How many parts a file of `bytes` is sent in. */
export function partCount(bytes: number): number {
  return Math.ceil(bytes / CHUNKED_PART_BYTES);
}

/** The exact size part `n` (1-based) of a file of `fileBytes` must have, or null when there is no such part. */
export function expectedPartBytes(fileBytes: number, n: number): number | null {
  const parts = partCount(fileBytes);
  if (!Number.isInteger(n) || n < 1 || n > parts) return null;
  return n < parts ? CHUNKED_PART_BYTES : fileBytes - CHUNKED_PART_BYTES * (parts - 1);
}

/**
 * The upload `id` as `caller` may see it: the tenant's, AND opened by the same kind of caller —
 * a job token continues only an upload its own job opened, a person's session only one a person
 * opened. Anything else reads as absent, so an id never confirms it exists; so does a retired upload.
 */
export async function findOwnedSession(sessions: Pick<UploadSessionRepository, 'findForTenant'>, caller: UploadCaller, id: string): Promise<UploadSessionRecord | null> {
  const session = await sessions.findForTenant(caller.tenantId, id);
  return session && session.jobId === caller.jobId && !isRetired(session) ? session : null;
}
