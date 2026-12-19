/**
 * Gate an agent's handler proposal before a person ever sees it.
 *
 * The agent writes proposals to `.builderforce/conversion/proposed/<name>.json`,
 * outside `handlers/`, so nothing it writes is ever live. A proposal reaches the
 * panel — and, once approved, `handlers/` through `apply.ts` — only when:
 *   1. it parses with the SAME parser the ingress uses (`parseHandlerSpec`);
 *   2. it claims exactly the route and method of the source route it converts, and
 *      was made from the route's CURRENT source (its `bodyHash` matches);
 *   3. it reads and writes only conversion-owned `srv-` collections, and has no
 *      `entity` step (`outOfScopeStep`);
 *   4. a contract run — `executeHandler`, the runtime every hosted request goes
 *      through, with stubbed dependencies — answers the sample request the
 *      classifier recorded without a failed step or a 5xx.
 * Stubs are deliberate: the run proves the spec is well-formed and internally
 * consistent (every template resolves, every step runs), without spending a model
 * call, a connector action or a real write on a proposal nobody has approved.
 */

import { executeHandler, type HandlerRuntimeDeps } from '../handlerRuntime';
import { parseHandlerSpec, type HandlerSpec } from '../handlerSpec';
import { matchRoute } from '../routeMatch';
import { CONVERSION_COLLECTION_PREFIX, isConversionCollection, normalizeCollectionName } from '../../ide/collectionName';
import { isEmailKey } from '../../ide/handlerRecordPayload';
import { isConvertedStepKind } from './convertedSteps';
import { handlerRouteFor } from './naming';
import type { ClassifiedRoute, SampleRequest } from './types';

export type ProposalVerdict =
  | { ok: true; spec: HandlerSpec; document: Record<string, unknown> }
  | { ok: false; reason: string };

/** Dependencies that succeed without touching anything. */
const CONTRACT_STUBS: HandlerRuntimeDeps = {
  llm: async () => 'ok',
  callConnector: async () => ({ ok: true, status: 200, data: {}, durationMs: 0 }),
  readCollection: async ({ collection }) => ({ collection, count: 0, records: [] }),
  readEntities: async ({ domain, objectKind }) => ({ domain, kind: objectKind, count: 0, items: [] }),
  writeCollection: async () => ({ ok: true, id: 1 }),
};

/** Run a spec against a sample request with stubbed dependencies; null when it passes. */
async function contractFailure(spec: HandlerSpec, sample: SampleRequest): Promise<string | null> {
  const params = matchRoute(spec.route, sample.path);
  if (!params) return `The sample request ${sample.path} does not reach ${spec.route}`;
  try {
    const run = await executeHandler(
      spec,
      { body: sample.body, query: sample.query, headers: {}, project: { id: 0, name: 'contract', ingressUrl: '' }, params },
      CONTRACT_STUBS,
    );
    const failed = run.steps.find((s) => !s.ok);
    if (failed) return `Step ${failed.id} failed: ${failed.error ?? 'unknown error'}`;
    if (run.status >= 500) return `The handler answered ${run.status}`;
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'The handler threw';
  }
}

/**
 * Gate a RULE conversion the same way (M8): a document the rules generated is parsed
 * by the ingress's parser and contract-run before it is offered. A rule that produced
 * something the runtime would refuse (a duplicate step id, an unresolvable template)
 * is a classifier bug, and the route goes to the agent instead of shipping it.
 */
export async function validateRuleRoute(route: ClassifiedRoute): Promise<ClassifiedRoute> {
  const outcome = route.outcome;
  if (outcome.status !== 'rule') return route;
  const parsed = parseHandlerSpec(outcome.document, outcome.handlerName);
  const failure = parsed.ok ? (outOfScopeStep(parsed.spec) ?? await contractFailure(parsed.spec, outcome.sample)) : parsed.reason;
  if (!failure) return route;
  return { ...route, outcome: { status: 'needsAgent', reason: 'computation', handlerName: outcome.handlerName, sample: outcome.sample } };
}

/**
 * A step a converted route may never have, worded for the panel; null when every step
 * is in scope. A server's in-memory store becomes a conversion-owned `srv-` collection
 * and nothing else: reading or writing any other collection would publish (or let the
 * public overwrite) data the site collected for itself, and an `entity` step reads the
 * WORKSPACE's own domain data, which no hand-written server ever had.
 */
export function outOfScopeStep(spec: HandlerSpec): string | null {
  for (const step of spec.steps) {
    const kind: string = step.kind;
    if (!isConvertedStepKind(kind)) {
      return kind === 'entity'
        ? `Step ${step.id} reads workspace domain data (an entity step), which a converted route may not`
        : `Step ${step.id} is a ${kind} step, which a converted route may not use`;
    }
    if (step.kind === 'data' && step.matchField && (isEmailKey(step.matchField) || step.matchField.includes('{{'))) {
      return `Step ${step.id} must match a literal field that is visible in the converted collection`;
    }
    if ((step.kind === 'data' || step.kind === 'dataWrite') &&
      (!isConversionCollection(step.collection) || normalizeCollectionName(step.collection) !== step.collection)) {
      return `Step ${step.id} uses the collection ${step.collection}; a converted route may use only ${CONVERSION_COLLECTION_PREFIX}… collections`;
    }
  }
  return null;
}

/** Validate one proposal against the route it claims to convert. */
export async function validateProposal(raw: unknown, route: ClassifiedRoute): Promise<ProposalVerdict> {
  if (route.outcome.status !== 'needsAgent') return { ok: false, reason: 'This route does not need the agent' };
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, reason: 'A proposal must be a JSON object' };
  const document = raw as Record<string, unknown>;
  const parsed = parseHandlerSpec(document, route.outcome.handlerName);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };
  if (parsed.spec.route !== handlerRouteFor(route.path) || parsed.spec.method !== route.method) {
    return { ok: false, reason: `A proposal for ${route.method} ${route.path} must claim exactly that route` };
  }
  const source = document.source as { bodyHash?: unknown } | undefined;
  if (source?.bodyHash !== route.bodyHash) return { ok: false, reason: 'The proposal was made from an older version of this route' };
  const outOfScope = outOfScopeStep(parsed.spec);
  if (outOfScope) return { ok: false, reason: outOfScope };
  const failure = await contractFailure(parsed.spec, route.outcome.sample);
  return failure ? { ok: false, reason: failure } : { ok: true, spec: parsed.spec, document };
}
