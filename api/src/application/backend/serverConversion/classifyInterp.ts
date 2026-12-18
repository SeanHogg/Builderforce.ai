/**
 * The interpreter state `classify.ts` walks a handler with, and the refusal it throws
 * when a construct is past what a rule may convert. Shared by `classify.ts` and
 * `classifyFetch.ts`.
 */

import type { DetectedRoute } from './detectResult';
import type { NeedsAgentReason } from './types';

/** What a connected connector offers, for matching a `fetch` against it. */
export interface ConnectorTarget {
  key: string;
  baseUrl: string;
  actions: ReadonlyArray<{ key: string; method: string; path: string }>;
}

export interface Interp {
  route: DetectedRoute;
  connectors: readonly ConnectorTarget[];
  req: string | null;
  res: string | null;
  ctx: string | null;
  aliases: Map<string, unknown>;
  /** A bound fetch response's alias → the id of the connector step that made it. */
  fetches: Map<string, string>;
  steps: Array<Record<string, unknown>>;
  store: string | null;
  respond: Record<string, unknown> | null;
}

export class NeedsAgent extends Error {
  constructor(readonly reason: NeedsAgentReason) {
    super(reason);
  }
}

/** Refuse: the construct needs the agent, for this reason. */
export const needs = (reason: NeedsAgentReason): never => {
  throw new NeedsAgent(reason);
};

/** A fetch's response object, bound by `const r = await fetch(…)`. */
export const FETCH_RESPONSE = Symbol('fetch-response');

const WHOLE_TEMPLATE_RE = /^\{\{[^{}]+\}\}$/;
export const isWholeTemplate = (v: unknown): v is string => typeof v === 'string' && WHOLE_TEMPLATE_RE.test(v);
export const hasTemplate = (v: unknown): boolean => JSON.stringify(v ?? null).includes('{{');
export const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A step id not yet used in this handler: `call`, then `call2`, `call3`, … */
export function stepId(it: Interp, base: string): string {
  const used = new Set(it.steps.map((s) => s.id));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}
