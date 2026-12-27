/**
 * Server conversion — the use cases the routes call (HOST-G015).
 *
 *   planServerConversion   detect + classify + check, the detection cached by the source
 *                          it was computed from
 *   applyServerConversion  ensure the backend, then sync the plan (and the person's
 *                          approvals) into `handlers/` through `apply.ts`, and create the
 *                          collections the converted handlers use
 *   serverConversionView   (view.ts) the plan as the publish panel shows it
 *
 * No new store: the source is read from the project's workspace, the handlers are
 * the canvas `handlers/*.json` every adapter already reads through `loadHandlers`
 * (so a converted route also exports to a self-hosted target), and proposals live
 * in the same workspace under `.builderforce/conversion/proposed/`.
 *
 * ── CACHING ─────────────────────────────────────────────────────────────────
 * Detection reads and parses the server's files, so it is cached — keyed by a hash of
 * each candidate file's path and R2 ETag plus the connected connectors. The key IS the
 * content address: a write to any source file changes its ETag and therefore the key,
 * so no write path needs an invalidation hook and none can forget one. What changes
 * WITHOUT the source changing is not cached: which `srv-` collections someone else has
 * made (`collection-taken`), and all handler state.
 */

import type { ParseProgram } from '@builderforce/agent-tools/run-delta';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { getOrSetCached } from '../../../infrastructure/cache/readThroughCache';
import { sha256Hex } from '../../../domain/shared/hash';
import { parseJsonOr } from '../../../domain/shared/json';
import { deleteWorkspaceFile, listWorkspaceFiles, readWorkspaceFile } from '../../ide/workspaceStore';
import { BUILTIN_CONNECTORS } from '../../connectors/defaults';
import { connectionCountsByConnector } from '../../connectors/connectorService';
import { oxcParse } from '../../runtime/oxcParse';
import { ensureProjectBackend, removeHandler, saveHandler } from '../index';
import { applyPlan, type AcceptedProposal, type ApplyResult, type ConversionHandlerStore } from './apply';
import { classifyRoute, type ConnectorTarget } from './classify';
import { collectionsUsedBy, ensureConversionCollections, takenConversionCollections } from './collections';
import { readServerHandlerDocuments } from './serverHandlerDocs';
import { detectServer } from './detect';
import { ruleApprovalHash } from './documentHash';
import { ambiguousCollections, dedupeRoutes, downgradeTakenCollections, registrationOrderConflicts } from './planChecks';
import { PATH_CONFIG_FILES, readPathAliases, readSources, serverCandidates, serverSources, unreadCodePaths } from './sources';
import { validateProposal, validateRuleRoute } from './validateProposal';
import {
  CLASSIFIER_VERSION,
  NO_SERVER_PLAN_HASH,
  PROPOSALS_DIR,
  type ClassifiedRoute,
  type ConversionApproval,
  type ConversionPlan,
} from './types';

/** Bumped whenever what the cached detection holds changes shape or meaning. */
const PLAN_VERSION = 'v7'; // v7: unresolved mounts, guard dependencies and chained registration order

/**
 * The cache key's version: the plan shape AND the classifier that filled it, so a
 * newer rule set (`CLASSIFIER_VERSION`) never serves a plan an older one computed.
 */
const PLAN_CACHE_VERSION = `${PLAN_VERSION}.c${CLASSIFIER_VERSION}`;

export interface ConversionScope {
  env: Env;
  db: Db;
  bucket: R2Bucket;
  tenantId: number;
  projectId: number;
  /** The parser; the Worker's oxc binding unless a caller (a test) brings its own. */
  parse?: ParseProgram;
}

/** The connected built-in connectors a `fetch` may be converted onto. */
async function connectedTargets(db: Db, tenantId: number): Promise<ConnectorTarget[]> {
  const counts = await connectionCountsByConnector(db, tenantId);
  const targets: ConnectorTarget[] = [];
  for (const key of [...counts.keys()].sort()) {
    const manifest = BUILTIN_CONNECTORS.get(key);
    if (!manifest) continue;
    const actions = manifest.actions.filter((a) => !a.baseUrl).map((a) => ({ key: a.key, method: a.method, path: a.path }));
    targets.push({ key: manifest.key, baseUrl: manifest.baseUrl, actions });
  }
  return targets;
}

/** `srv-` collections someone other than conversion made — only asked when a rule route uses one. */
async function takenCollections(scope: ConversionScope, routes: readonly ClassifiedRoute[]): Promise<Set<string>> {
  const used = collectionsUsedBy(routes.flatMap((r) => (r.outcome.status === 'rule' ? [r.outcome.document] : [])));
  if (used.length === 0) return new Set();
  return takenConversionCollections(scope.db, scope.tenantId, scope.projectId);
}

/** Detect + classify + check. Null when the project has no server. */
export async function planServerConversion(scope: ConversionScope): Promise<ConversionPlan | null> {
  const { env, db, bucket, tenantId, projectId } = scope;
  const listing = await listWorkspaceFiles(bucket, projectId);
  const candidates = serverCandidates(listing);
  if (candidates.length === 0) return null;
  const connectors = await connectedTargets(db, tenantId);
  const unread = unreadCodePaths(listing, candidates);
  const configs = listing.filter((f) => (PATH_CONFIG_FILES as readonly string[]).includes(f.path));
  const key = await sha256Hex(JSON.stringify([
    candidates.map((f) => [f.path, f.etag ?? f.size]), connectors.map((c) => c.key), unread, configs.map((f) => [f.path, f.etag ?? f.size]),
  ]));

  const cached = await getOrSetCached<{ plan: Omit<ConversionPlan, 'planHash'> | null }>(
    env,
    `server-conversion:${PLAN_CACHE_VERSION}:${projectId}:${key}`,
    async () => {
      const aliases = await readPathAliases(bucket, projectId, configs.map((f) => f.path));
      const files = serverSources(await readSources(bucket, projectId, candidates.map((f) => f.path)), aliases);
      const detected = files.length > 0 ? await detectServer(files, scope.parse ?? oxcParse, { listed: new Set(unread), aliases }) : null;
      if (!detected) return { plan: null };
      const routes = await Promise.all(detected.routes.map((r) => validateRuleRoute(classifyRoute(r, connectors))));
      const ambiguous = ambiguousCollections(detected.routes);
      const checked = registrationOrderConflicts(dedupeRoutes(routes));
      return { plan: {
        inventory: detected.inventory,
        routes: downgradeTakenCollections(checked, ambiguous, 'multiple-stores'),
        ambiguousCollections: [...ambiguous].sort(),
      } };
    },
    { kvTtlSeconds: 24 * 3600, l1TtlMs: 60_000 },
  );
  if (!cached.plan) return null;
  const routes = downgradeTakenCollections(cached.plan.routes, await takenCollections(scope, cached.plan.routes));
  const planHash = await sha256Hex(JSON.stringify([cached.plan.ambiguousCollections, routes.map((r) => [r.method, r.path, r.bodyHash, r.outcome])]));
  return { ...cached.plan, routes, planHash };
}

/** The production handler store: the canvas, through the same functions the authoring API uses. */
export function canvasStore(scope: ConversionScope): ConversionHandlerStore {
  const { env, bucket, projectId } = scope;
  return {
    readServerHandlers: () => readServerHandlerDocuments(bucket, projectId),
    save: (name, document) => saveHandler(env, bucket, projectId, name, document),
    remove: async (name) => { await removeHandler(env, bucket, projectId, name); },
  };
}

const proposalPath = (name: string): string => `${PROPOSALS_DIR}${name}.json`;

export type CheckedProposal =
  | { name: string; route: ClassifiedRoute; ok: true; document: Record<string, unknown>; hash: string }
  | { name: string; ok: false; reason: string };

/** Every proposal the agent wrote for a route that still needs it, validated and hashed. */
export async function checkedProposals(scope: ConversionScope, plan: ConversionPlan): Promise<CheckedProposal[]> {
  const files = (await listWorkspaceFiles(scope.bucket, scope.projectId)).filter((f) => f.path.startsWith(PROPOSALS_DIR) && f.path.endsWith('.json'));
  const routes = files.flatMap((file) => {
    const name = file.path.slice(PROPOSALS_DIR.length, -'.json'.length);
    const route = plan.routes.find((r) => r.outcome.status === 'needsAgent' && r.outcome.handlerName === name);
    return route ? [{ name, path: file.path, route }] : []; // a proposal for a route that no longer needs one is ignored
  });
  const taken = routes.length > 0 ? await takenConversionCollections(scope.db, scope.tenantId, scope.projectId) : new Set<string>();
  const out: CheckedProposal[] = [];
  for (const { name, path, route } of routes) {
    const raw = parseJsonOr<unknown>((await readWorkspaceFile(scope.bucket, scope.projectId, path)) ?? '', null);
    const verdict = await validateProposal(raw, route);
    if (!verdict.ok) { out.push({ name, ok: false, reason: verdict.reason }); continue; }
    const collections = collectionsUsedBy([verdict.document]);
    const ambiguous = collections.find((c) => plan.ambiguousCollections?.includes(c.name));
    if (ambiguous) { out.push({ name, ok: false, reason: `${ambiguous.name} would combine separate in-memory stores` }); continue; }
    const clash = collections.find((c) => taken.has(c.name));
    if (clash) { out.push({ name, ok: false, reason: `${clash.name} is a collection conversion did not create; a proposal may not use it` }); continue; }
    out.push({ name, route, ok: true, document: verdict.document, hash: await ruleApprovalHash(verdict.document, CLASSIFIER_VERSION) });
  }
  return out;
}

export type ApplyOutcome =
  | { ok: true; result: ApplyResult; rejected: Array<{ name: string; reason: string }> }
  | { ok: false; status: 404 | 409; reason: string };

const CHANGED_SINCE_SHOWN = (name: string) => `${name} changed since it was shown; reload and review it again`;

/**
 * Apply the plan the person was shown, with the documents they approved. Refused (409)
 * when the source changed since, or when an approved document is not the one they saw
 * (its hash differs) — writing something nobody reviewed is the one thing this must
 * not do. With no server left (`planHash` = {@link NO_SERVER_PLAN_HASH}), it removes
 * the handlers conversion made.
 */
export async function applyServerConversion(
  scope: ConversionScope,
  planHash: string,
  accept: readonly ConversionApproval[],
): Promise<ApplyOutcome> {
  const plan = await planServerConversion(scope);
  if (!plan) {
    if (planHash !== NO_SERVER_PLAN_HASH) return { ok: false, status: 404, reason: 'No server was detected in this project' };
    const removed = await applyPlan({ routes: [] }, canvasStore(scope));
    await ensureConversionCollections(scope); // nothing writes any more: public writes close
    return { ok: true, result: removed, rejected: [] };
  }
  if (plan.planHash !== planHash) return { ok: false, status: 409, reason: 'The server code changed since this plan was shown; reload it' };

  const checked = await checkedProposals(scope, plan);
  const accepted: AcceptedProposal[] = [];
  const approvedRules = new Set<string>();
  const rejected: Array<{ name: string; reason: string }> = [];
  for (const approval of accept) {
    const rule = plan.routes.find((r) => r.outcome.status === 'rule' && r.outcome.handlerName === approval.name);
    if (rule?.outcome.status === 'rule') {
      // Bound to the classifier too: an approval given under an older rule set is stale.
      if ((await ruleApprovalHash(rule.outcome.document, CLASSIFIER_VERSION)) !== approval.hash) return { ok: false, status: 409, reason: CHANGED_SINCE_SHOWN(approval.name) };
      approvedRules.add(approval.name);
      continue;
    }
    const proposal = checked.find((p) => p.name === approval.name);
    if (proposal?.ok) {
      if (proposal.hash !== approval.hash) return { ok: false, status: 409, reason: CHANGED_SINCE_SHOWN(approval.name) };
      accepted.push({ name: approval.name, document: proposal.document });
    } else {
      rejected.push({ name: approval.name, reason: proposal && !proposal.ok ? proposal.reason : 'No valid proposal for this route' });
    }
  }

  await ensureProjectBackend(scope.env, scope.db, scope.tenantId, scope.projectId);
  const result = await applyPlan(plan, canvasStore(scope), accepted, approvedRules);
  for (const name of accepted.map((a) => a.name).filter((n) => result.written.includes(n))) {
    await deleteWorkspaceFile(scope.bucket, scope.projectId, proposalPath(name));
  }
  // The collections the now-live handlers use are created, and public writes follow
  // exactly what those handlers write (`collections.ts`).
  await ensureConversionCollections(scope);
  return { ok: true, result, rejected };
}
