/**
 * Sync a conversion plan into `handlers/` — idempotent, and never at a person's expense.
 *
 *   • A rule-converted route becomes `handlers/srv-<method>-<slug>-<hash>.json`, carrying
 *     a `source: { file, line, bodyHash, by, docHash, classifier }` block
 *     (`parseHandlerSpec` ignores it).
 *   • Nothing changed ⇒ NO write: a handler whose stored document still hashes to what
 *     the current rules generate is left alone, so republishing an untouched project
 *     touches nothing. A newer classifier that generates something else rewrites it.
 *   • EVERY rule route (round 7) — a static one included — is written only once a person
 *     has approved its JSON; until then it waits, and is reported.
 *   • A `srv-` handler whose route has vanished from the server — or the whole server
 *     has — is removed.
 *   • An agent-made handler is never replaced by a guess: when its route's source
 *     changes, it is flagged `stale` and kept until a new proposal is approved.
 *   • A person's handler is never overwritten. A `srv-` file with no `source` block,
 *     or whose document no longer hashes to the `docHash` conversion recorded, was
 *     written or edited by a person: it is reported and never touched. Writes go
 *     through `saveHandler`, which refuses a second handler on the same route shape
 *     with a 409 — that refusal is surfaced, not retried around.
 */

import type { RuleApprovalReason } from '@builderforce/creation-canvas-contract';
import type { HandlerWriteResult } from '../index';
import { documentHash } from './documentHash';
import { CLASSIFIER_VERSION, SERVER_HANDLER_PREFIX, type ClassifiedRoute, type HandlerSourceBlock } from './types';

/** The handler storage conversion writes through (`saveHandler` / `removeHandler` in production). */
export interface ConversionHandlerStore {
  /** Raw documents of every `srv-` handler, by name. */
  readServerHandlers(): Promise<Map<string, Record<string, unknown>>>;
  save(name: string, document: Record<string, unknown>): Promise<HandlerWriteResult>;
  remove(name: string): Promise<void>;
}

/** An approved agent proposal, already through `validateProposal` and its hash check. */
export interface AcceptedProposal {
  name: string;
  document: Record<string, unknown>;
}

export interface ApplyResult {
  written: string[];
  removed: string[];
  flaggedStale: string[];
  unchanged: string[];
  /** Rule handlers that are not current and have not been approved yet. */
  awaitingApproval: string[];
  conflicts: Array<{ name: string; reason: string }>;
}

const sourceOf = (doc: Record<string, unknown> | undefined): HandlerSourceBlock | null => {
  const source = doc?.source;
  if (typeof source !== 'object' || source === null) return null;
  const s = source as Partial<HandlerSourceBlock>;
  return typeof s.bodyHash === 'string' && (s.by === 'rule' || s.by === 'agent') ? (s as HandlerSourceBlock) : null;
};

/**
 * Conversion's own handlers, by name: a `srv-` document with a source block whose
 * recorded hash the stored document still has. Anything else is a person's.
 */
export async function conversionOwned(existing: ReadonlyMap<string, Record<string, unknown>>): Promise<Map<string, HandlerSourceBlock>> {
  const ours = new Map<string, HandlerSourceBlock>();
  for (const [name, doc] of existing) {
    const source = sourceOf(doc);
    if (source?.docHash && source.docHash === await documentHash(doc)) ours.set(name, source);
  }
  return ours;
}

/**
 * Why a rule route's handler would be (re)written now, or null when what conversion
 * stored is current — THE up-to-date test, shared by {@link applyPlan} and the panel's
 * approval list (`view.ts`), so a live handler that apply would rewrite is always shown.
 */
export function ruleRewriteReason(current: HandlerSourceBlock | undefined, docHash: string): RuleApprovalReason | null {
  if (!current) return 'new';
  if (current.by !== 'rule' || current.docHash !== docHash) return 'changed';
  return current.classifier === CLASSIFIER_VERSION ? null : 'classifier';
}

/**
 * THE agent-handler offline rule, shared by {@link applyPlan} and the publish path
 * (`publishSync.ts`). An agent's handler is kept while only its route's body moved on
 * (`stale` — flagged once, then kept); it goes `offline`, like a rule handler for a body
 * the rules no longer convert, when the route needs the agent for a NEW reason or its
 * guards changed (round 6, M1) — a handler approved for a public route must not stay
 * live once the route sits behind a guard.
 */
export function agentHandlerFate(current: HandlerSourceBlock, route: ClassifiedRoute): 'offline' | 'keep' | 'stale' {
  const reason = route.outcome.status === 'needsAgent' ? route.outcome.reason : null;
  const moved = current.bodyHash !== route.bodyHash;
  // A handler stamped before reasons were recorded has `reason` undefined: only a guard takes it offline.
  if (current.reason !== undefined && current.reason !== reason) return 'offline';
  if (reason === 'middleware' && (moved || current.reason === undefined)) return 'offline';
  return !moved || current.stale ? 'keep' : 'stale';
}

/**
 * The removal pass shared by Apply and publish. Unsupported routes have no live name,
 * just like routes that disappeared. Only Apply can supply an approved replacement.
 */
export async function removeUnsafeHandlers(
  store: ConversionHandlerStore,
  ours: ReadonlyMap<string, HandlerSourceBlock>,
  routes: readonly ClassifiedRoute[],
  accepted: readonly AcceptedProposal[] = [],
): Promise<string[]> {
  const live = new Map<string, ClassifiedRoute>();
  for (const route of routes) {
    if (route.outcome.status !== 'unsupported') live.set(route.outcome.handlerName, route);
  }
  const removed: string[] = [];
  for (const [name, current] of ours) {
    if (!name.startsWith(SERVER_HANDLER_PREFIX)) continue;
    const route = live.get(name);
    if (route) {
      if (route.outcome.status === 'rule' || accepted.some((p) => p.name === name)) continue;
      if (current.by === 'agent' && agentHandlerFate(current, route) !== 'offline') continue;
    }
    await store.remove(name);
    removed.push(name);
  }
  return removed;
}

/** The document as conversion writes it: its content, plus a source block that records its hash. */
async function stamped(
  document: Record<string, unknown>,
  route: ClassifiedRoute,
  by: HandlerSourceBlock['by'],
): Promise<Record<string, unknown>> {
  const { source: _drop, ...content } = document;
  const source: HandlerSourceBlock = {
    file: route.file, line: route.line, bodyHash: route.bodyHash, by,
    docHash: await documentHash(content),
    ...(by === 'rule' ? { classifier: CLASSIFIER_VERSION } : {}),
    ...(by === 'agent' && route.outcome.status === 'needsAgent' ? { reason: route.outcome.reason } : {}),
  };
  return { ...content, source };
}

export async function applyPlan(
  plan: { routes: readonly ClassifiedRoute[] },
  store: ConversionHandlerStore,
  accepted: readonly AcceptedProposal[] = [],
  /** Names of rule routes a person approved (their hashes already checked). */
  approvedRules: ReadonlySet<string> = new Set(),
): Promise<ApplyResult> {
  const result: ApplyResult = { written: [], removed: [], flaggedStale: [], unchanged: [], awaitingApproval: [], conflicts: [] };
  const existing = await store.readServerHandlers();
  const ours = await conversionOwned(existing);
  result.removed = await removeUnsafeHandlers(store, ours, plan.routes, accepted);

  const write = async (name: string, document: Record<string, unknown>, bucket: string[]) => {
    const saved = await store.save(name, document);
    if (saved.ok) bucket.push(name);
    else result.conflicts.push({ name, reason: saved.reason });
  };
  /** A `srv-` file conversion did not write, or a person has edited since: report it, never touch it. */
  const personOwned = (name: string): boolean => {
    if (!existing.has(name) || ours.has(name)) return false;
    result.conflicts.push({ name, reason: `${name} was written or edited by a person; it is left as it is` });
    return true;
  };

  for (const route of plan.routes) {
    const outcome = route.outcome;
    if (outcome.status === 'unsupported') continue;
    const name = outcome.handlerName;
    if (personOwned(name)) continue;
    const current = ours.get(name);
    const proposal = accepted.find((p) => p.name === name);

    if (proposal) {
      await write(name, await stamped(proposal.document, route, 'agent'), result.written);
      continue;
    }
    if (outcome.status === 'rule') {
      const next = await stamped(outcome.document, route, 'rule');
      if (ruleRewriteReason(current, (next.source as HandlerSourceBlock).docHash!) === null) result.unchanged.push(name);
      else if (!approvedRules.has(name)) result.awaitingApproval.push(name);
      else await write(name, next, result.written);
      continue;
    }
    // The removal pass already took unsafe handlers offline. Only Apply marks stale ones.
    if (current?.by === 'agent') {
      const fate = agentHandlerFate(current, route);
      if (fate === 'keep') result.unchanged.push(name);
      if (fate === 'stale') await write(name, { ...existing.get(name)!, source: { ...current, stale: true } }, result.flaggedStale);
    }
  }
  return result;
}
