/**
 * Server conversion (HOST-G015) — the shapes every step shares.
 *
 * Builderforce never hosts arbitrary server code (user decision 2026-12-18, the $0
 * directive). A project with a hand-written Express or Hono server used to run in
 * the in-browser preview and then silently NOT run on the hosted site. At publish,
 * the server is now detected (`detect.ts`), each route classified (`classify.ts`)
 * and the convertible ones written as canvas handlers (`apply.ts`), which DO run on
 * the hosted site. What cannot be converted does not block publish: it is listed,
 * per route, with the reason, for as long as it stays unconverted.
 */

import type {
  ServerBlockerKind,
  ServerNeedsAgentReason,
  ServerUnsupportedReason,
} from '@builderforce/creation-canvas-contract';
import type { HandlerMethod } from '../handlerSpec';

export type ServerFramework = 'express' | 'hono' | 'opaque';

/** One route the server declares. */
export interface InventoryRoute {
  method: HandlerMethod;
  /** Full path as the server serves it, mounts and base paths folded in. */
  path: string;
  /** `:param` names in the path, as written. */
  params: string[];
  /** Workspace path of the file that declares it. */
  file: string;
  line: number;
  /** SHA-256 of the handler function's source — what "the route changed" means. */
  bodyHash: string;
}

/** Things a hosted site can never run — the shared contract's vocabulary. */
export type BlockerKind = ServerBlockerKind;

export interface ServerBlocker {
  kind: BlockerKind;
  file: string;
  line: number;
  /** The import or call that is the blocker (`ws`, `setInterval`, …). */
  detail: string;
}

export interface ServerInventory {
  /** The file the server is created in. */
  entry: string;
  framework: ServerFramework;
  routes: InventoryRoute[];
  blockers: ServerBlocker[];
}

/** Why a route needs the agent — closed, declared in the shared contract the panel translates. */
export type NeedsAgentReason = ServerNeedsAgentReason;

/** Why a route can never run on a hosted site — also closed, also shared. */
export type UnsupportedReason = ServerUnsupportedReason;

/** The request a converted handler is contract-run against (`validateProposal.ts`). */
export interface SampleRequest {
  method: string;
  /** Path the handler is addressed by (the `/api` prefix already removed), params filled. */
  path: string;
  query: Record<string, string>;
  body: Record<string, unknown>;
}

/** Who wrote a converted handler, carried in its `source` block. */
export type ConversionAuthor = 'rule' | 'agent';

/** The block a converted handler carries; `parseHandlerSpec` ignores it. */
export interface HandlerSourceBlock {
  file: string;
  line: number;
  bodyHash: string;
  by: ConversionAuthor;
  /**
   * Hash of the handler document WITHOUT this block, as conversion wrote it. A stored
   * document that no longer hashes to it was edited by a person, so it is theirs now
   * and conversion never touches it again.
   */
  docHash?: string;
  /** The classifier that produced a rule handler; a newer one rewrites what it made. */
  classifier?: number;
  /** Set on an agent-made handler whose route source has changed since. */
  stale?: boolean;
  /** Why the route needed the agent when its handler was approved; a new reason takes the handler offline. */
  reason?: NeedsAgentReason;
}

/**
 * Version of the rule set in `classify.ts`. Bumped when a rule's output changes, so a
 * rule handler made by an older classifier is rewritten even though its route's source
 * is unchanged.
 */
// 3: a dataWrite route needs approval (round 6).
// 4: EVERY rule route needs approval, static respond-only included; a find-by-email goes to the agent (round 7).
// 5: unresolved mounts, chained calls and transitive guard dependencies.
export const CLASSIFIER_VERSION = 5;

export type ConversionOutcome =
  | {
    status: 'rule';
    handlerName: string;
    document: Record<string, unknown>;
    /**
     * Since classifier 4 (round 7) EVERY rule route — a static respond-only one included —
     * is written only once a person has approved its JSON, the same way an agent proposal
     * is: no converted route goes live unreviewed, and the panel shows the guards detection
     * found in front of it (`ClassifiedRoute.guards`).
     */
    sample: SampleRequest;
  }
  | { status: 'needsAgent'; reason: NeedsAgentReason; handlerName: string; sample: SampleRequest }
  | { status: 'unsupported'; reason: UnsupportedReason };

/**
 * Where a server registers a route, outermost first: the root app, then each
 * `[file, offset]` — the mount argument in its parent, then the route call. Two routes
 * compare at the first step they differ; steps in different files have no known order (M2).
 */
export type RegistrationOrder = ReadonlyArray<readonly [file: string, at: number]>;

export interface ClassifiedRoute extends InventoryRoute {
  outcome: ConversionOutcome;
  /** The route's source, capped — shown beside a proposal and given to the agent. */
  snippet: string;
  /** Registration order (`planChecks.registrationOrderConflicts`); absent, only same-file lines compare. */
  order?: RegistrationOrder;
  /** Short source text of each guard detection found in front of the route; empty: none, it is public once live. */
  guards?: readonly string[];
  /**
   * The route answers every request it matches and never calls `next` (a `use` fallback,
   * `app.get('*', …)`): routes it overlaps that register after it are dead on the server (M1).
   */
  terminal?: boolean;
}

export interface ConversionPlan {
  inventory: ServerInventory;
  routes: ClassifiedRoute[];
  /** Normalized names that would combine distinct source stores. */
  ambiguousCollections?: string[];
  /** Identifies this exact plan; `apply` refuses a plan that has changed since it was shown. */
  planHash: string;
}

/** Workspace prefix agent proposals are written under — outside `handlers/`, never live. */
export const PROPOSALS_DIR = '.builderforce/conversion/proposed/';

/** Name prefix of every handler conversion owns. */
export const SERVER_HANDLER_PREFIX = 'srv-';

/** The plan hash `apply` takes when the project no longer has a server: remove what conversion made. */
export const NO_SERVER_PLAN_HASH = 'no-server';

/** One approval: the item's name and the hash of the exact document the person saw. */
export interface ConversionApproval {
  name: string;
  hash: string;
}
