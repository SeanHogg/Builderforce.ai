/**
 * The API base every Insights module posts to, and the ONE way an endpoint is
 * cleaned up. Errors, feedback and replay each used to carry their own
 * trailing-slash trim (and feedback its own default host).
 */

import { REPLAY_API_ORIGIN } from '@builderforce/interaction-contract';

/** The Builderforce API origin — the default when a caller names no endpoint. */
export const DEFAULT_API_BASE = REPLAY_API_ORIGIN;

/**
 * Trim whitespace and trailing slashes, and a mistakenly-included `/submit`, off an
 * endpoint. A missing or blank endpoint resolves to `fallback`.
 */
export function normalizeEndpoint(endpoint: string | undefined, fallback: string = DEFAULT_API_BASE): string {
  const base = (endpoint ?? fallback).trim().replace(/\/+$/, '');
  return base.replace(/\/submit$/, '') || fallback;
}
