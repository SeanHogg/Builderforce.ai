/**
 * The publish panel's read of server conversion (HOST-G015): the plan, plus everything
 * about it that is not cached — what is live, what waits for a person's approval and
 * the exact hash of each document they would be approving, a person's own handlers
 * that already answer a route, and conversion's handlers whose route is gone.
 */

import { loadHandlers } from '../index';
import { routeShape } from '../routeMatch';
import type { RuleApprovalReason } from '@builderforce/creation-canvas-contract';
import { agentHandlerFate, conversionOwned, ruleRewriteReason } from './apply';
import { documentHash, ruleApprovalHash } from './documentHash';
import { handlerRouteFor } from './naming';
import { canvasStore, checkedProposals, planServerConversion, type ConversionScope } from './service';
import { CLASSIFIER_VERSION, NO_SERVER_PLAN_HASH, SERVER_HANDLER_PREFIX, type ConversionPlan, type HandlerSourceBlock } from './types';

export interface ServerConversionView {
  detected: boolean;
  plan: ConversionPlan | null;
  /** The hash `apply` takes: the plan's, or {@link NO_SERVER_PLAN_HASH} once there is no server. */
  planHash: string;
  /** Per route: the srv- handler that answers it now, if any, and whether it is current. */
  live: Record<string, { by: HandlerSourceBlock['by']; stale: boolean }>;
  /**
   * Rule handlers waiting on a person (every rule route since round 7)
   * that apply would write now, by name → the approval hash of the document
   * shown (`ruleApprovalHash`: the document AND the classifier version). Each is written
   * only once a person approves exactly this — the same mechanism as an agent proposal.
   * A route already live and current is not listed; one live but out of date IS.
   */
  ruleApprovals: Record<string, string>;
  /** Why each {@link ruleApprovals} entry waits: new, its generated handler changed, or the conversion rules did. */
  ruleApprovalReasons: Record<string, RuleApprovalReason>;
  /**
   * Round 7: per {@link ruleApprovals} entry, the guards detection found in front of the
   * route (short source text). Empty: none was found, so once live the route is public —
   * the panel says so beside the approval.
   */
  ruleApprovalGuards: Record<string, string[]>;
  proposals: Array<{ name: string; method: string; path: string; snippet: string; guards: string[]; document: Record<string, unknown>; hash: string }>;
  rejectedProposals: Array<{ name: string; reason: string }>;
  /** A person's own handler already answers this route's shape; conversion will not replace it. */
  conflicts: Array<{ method: string; path: string; handler: string }>;
  /** Handlers conversion made whose route — or whole server — is gone. Applying removes them. */
  orphans: string[];
}

export async function serverConversionView(scope: ConversionScope): Promise<ServerConversionView> {
  const plan = await planServerConversion(scope);
  const existing = await canvasStore(scope).readServerHandlers();
  const ours = await conversionOwned(existing);
  const named = new Set(plan?.routes.flatMap((r) => (r.outcome.status === 'unsupported' ? [] : [r.outcome.handlerName])) ?? []);
  const orphans = [...ours.keys()].filter((name) => !named.has(name)).sort();
  if (!plan) {
    return { detected: false, plan: null, planHash: NO_SERVER_PLAN_HASH, live: {}, ruleApprovals: {}, ruleApprovalReasons: {}, ruleApprovalGuards: {}, proposals: [], rejectedProposals: [], conflicts: [], orphans };
  }

  const live: ServerConversionView['live'] = {};
  const ruleApprovals: ServerConversionView['ruleApprovals'] = {};
  const ruleApprovalReasons: ServerConversionView['ruleApprovalReasons'] = {};
  const ruleApprovalGuards: ServerConversionView['ruleApprovalGuards'] = {};
  for (const route of plan.routes) {
    const outcome = route.outcome;
    if (outcome.status === 'unsupported') continue;
    const source = existing.get(outcome.handlerName)?.source as Partial<HandlerSourceBlock> | undefined;
    if (source?.by === 'rule' || source?.by === 'agent') {
      const current = ours.get(outcome.handlerName);
      const retiring = current && outcome.status === 'needsAgent' &&
        (current.by === 'rule' || agentHandlerFate(current, route) === 'offline');
      live[outcome.handlerName] = { by: source.by, stale: source.bodyHash !== route.bodyHash || source.stale === true || !!retiring };
    }
    // Listed exactly when apply would wait on it: a rule route, not a person's file, and
    // what is stored is not current — new, changed, or made by an older classifier.
    const personOwned = existing.has(outcome.handlerName) && !ours.has(outcome.handlerName);
    if (outcome.status === 'rule' && !personOwned) {
      const reason = ruleRewriteReason(ours.get(outcome.handlerName), await documentHash(outcome.document));
      if (reason !== null) {
        ruleApprovals[outcome.handlerName] = await ruleApprovalHash(outcome.document, CLASSIFIER_VERSION);
        ruleApprovalReasons[outcome.handlerName] = reason;
        ruleApprovalGuards[outcome.handlerName] = [...(route.guards ?? [])];
      }
    }
  }

  const { specs } = await loadHandlers(scope.bucket, scope.projectId);
  const conflicts = plan.routes.flatMap((route) => {
    if (route.outcome.status === 'unsupported') return [];
    const shape = routeShape(handlerRouteFor(route.path) ?? route.path);
    const owner = specs.find((s) => !s.name.startsWith(SERVER_HANDLER_PREFIX) && s.method === route.method && routeShape(s.route) === shape);
    return owner ? [{ method: route.method, path: route.path, handler: owner.name }] : [];
  });

  const checked = await checkedProposals(scope, plan);
  return {
    detected: true,
    plan,
    planHash: plan.planHash,
    live,
    ruleApprovals,
    ruleApprovalReasons,
    ruleApprovalGuards,
    proposals: checked.flatMap((p) => (p.ok
      ? [{ name: p.name, method: p.route.method, path: p.route.path, snippet: p.route.snippet, guards: [...(p.route.guards ?? [])], document: p.document, hash: p.hash }]
      : [])),
    rejectedProposals: checked.flatMap((p) => (p.ok ? [] : [{ name: p.name, reason: p.reason }])),
    conflicts,
    orphans,
  };
}
