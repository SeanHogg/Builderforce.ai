/**
 * TenantRateLimiterDO — Cloudflare Durable Object for per-tenant API rate limiting.
 *
 * Uses a sliding window algorithm (1-minute window by default).
 * One DO instance per tenant, keyed by tenantId.
 *
 * HTTP interface (internal only — called by rateLimitMiddleware):
 *
 *   POST /check
 *     Body: { limit: number, windowMs?: number, cost?: number }
 *     `cost` (default 1) is how many units this check spends; it is admitted only
 *     when the whole cost fits under `limit`.
 *     Response: { allowed: boolean, current: number, limit: number, resetAt: string }
 *
 * The DO stores a Map of timestamp buckets (1-second granularity) and evicts
 * buckets outside the sliding window on each check call.
 */

import { readJsonBody } from '../../domain/shared/json';
import { invalidJsonResponse, jsonResponse } from '../http/jsonResponse';

export class TenantRateLimiterDO {
  /** Map<second_bucket (unix seconds), request_count> */
  private counts: Map<number, number> = new Map();
  private loaded = false;
  /** Unix second of the last storage write (0 = never). */
  private lastSavedSec = 0;

  constructor(private readonly state: DurableObjectState) {}

  private async loadCounts(): Promise<void> {
    if (this.loaded) return;
    const stored = await this.state.storage.get<Record<string, number>>('counts');
    if (stored) {
      for (const [k, v] of Object.entries(stored)) {
        this.counts.set(Number(k), v);
      }
    }
    this.loaded = true;
  }

  private async saveCounts(): Promise<void> {
    await this.state.storage.put('counts', Object.fromEntries(this.counts));
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/check') {
      return new Response('Not found', { status: 404 });
    }

    const body = await readJsonBody<{ limit: number; windowMs?: number; cost?: number }>(request);
    if (body === null) return invalidJsonResponse();
    if (typeof body.limit !== 'number') {
      return Response.json({ error: 'limit is required' }, { status: 400 });
    }

    const windowMs = body.windowMs ?? 60_000; // default: 1 minute
    const limit    = body.limit;
    const cost     = typeof body.cost === 'number' && Number.isFinite(body.cost) && body.cost >= 1 ? Math.floor(body.cost) : 1;

    await this.loadCounts();

    const nowMs      = Date.now();
    const windowSec  = Math.ceil(windowMs / 1000);
    const nowSec     = Math.floor(nowMs / 1000);
    const windowStart = nowSec - windowSec + 1;

    // Evict stale buckets
    let current = 0;
    for (const [bucket, count] of this.counts) {
      if (bucket < windowStart) this.counts.delete(bucket);
      else if (bucket >= windowStart) current += count;
    }

    const allowed = current + cost <= limit;

    if (allowed) {
      // Increment current second
      this.counts.set(nowSec, (this.counts.get(nowSec) ?? 0) + cost);
      // Counts live in memory; persist at most once per window so a restart loses
      // at most one window of history instead of writing storage on every request.
      if (nowSec - this.lastSavedSec >= windowSec) {
        this.lastSavedSec = nowSec;
        await this.saveCounts();
      }
    }

    const resetAt = new Date((windowStart + windowSec) * 1000).toISOString();

    return jsonResponse({ allowed, current: allowed ? current + cost : current, limit, resetAt });
  }
}
