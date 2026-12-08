/**
 * The two request shapes every admin client method is built from: a query string
 * and a JSON write. Keeping them here is what stops each `adminXxxApi` file from
 * hand-rolling its own `URLSearchParams` loop and `{ method, body: JSON.stringify }`.
 */

import { adminRequest } from './apiClient';

type QueryValue = string | number | boolean | null | undefined;

/**
 * `''` or `'?a=b&c=d'`. Every falsy value (`undefined`, `null`, `''`, `0`, `false`) is left
 * out, exactly like the old `if (params.x) q.set(...)` builders, so a caller can pass an
 * optional filter object straight through. A value that must be sent even when `0`/`false`
 * is appended by the caller.
 */
export function adminQuery<T extends { [K in keyof T]: QueryValue }>(
  params?: T,
  /** Keys the old builders guarded with `!= null`: sent when `0`/`false`, left out only when null/undefined. */
  keepFalsy: readonly string[] = [],
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {}) as Array<[string, QueryValue]>) {
    if (value || (value != null && keepFalsy.includes(key))) search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

/**
 * Append one param that must be sent even when it is `0`/`false` (the old `!= null` builders),
 * to a string `adminQuery` returned. `null`/`undefined` are still left out.
 */
export function withQueryParam(qs: string, key: string, value: string | number | boolean | null | undefined): string {
  if (value === undefined || value === null) return qs;
  return `${qs ? `${qs}&` : '?'}${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`;
}

/**
 * A write to the admin API. `body` is JSON-serialised; pass nothing (not `{}`) for a
 * request that carries no payload — a `{}` is still sent as the literal `{}`.
 */
export function adminSend<T = unknown>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  return adminRequest<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}
