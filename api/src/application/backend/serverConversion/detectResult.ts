/**
 * What detection hands to classification: each route with the AST it was read from,
 * and the inventory the panel shows. Split from `detect.ts` so the detector stays
 * one pass and these shapes have one home.
 */

import type { AstNode } from './ast';
import type { BlockerKind, InventoryRoute, RegistrationOrder, ServerBlocker, ServerFramework, ServerInventory } from './types';

/** A route plus what classification needs to read its handler. */
export interface DetectedRoute extends InventoryRoute {
  framework: Exclude<ServerFramework, 'opaque'>;
  /** The handler function (last argument), or null when it is not a readable function. */
  handler: AstNode | null;
  /** The route call itself — the snippet shown to a person and the agent. */
  call: AstNode;
  source: string;
  /** Why the route itself cannot be served, when it cannot. */
  pathIssue: 'dynamic-path' | 'path-pattern' | 'opaque-entry' | null;
  /** Middleware runs before the handler (its own arguments, or a `use()` above it). */
  middleware: boolean;
  /** Where the server registers it, outermost first (M2); empty for an opaque route. */
  order: RegistrationOrder;
  /** Short text of each guard found in front of it (round 7); empty: none — public once live. */
  guards: string[];
  /** It answers every request it matches and never hands one on (round 7, M1; `planChecks`). */
  terminal: boolean;
  /** Module-level array literals of the route's file — the in-memory stores. */
  stores: ReadonlySet<string>;
  /** Local names bound to a blocked module in the route's file. */
  blockedNames: ReadonlyMap<string, BlockerKind>;
}

export interface DetectResult {
  inventory: ServerInventory;
  routes: DetectedRoute[];
}

const byPathThenMethod = (a: InventoryRoute, b: InventoryRoute): number =>
  a.path < b.path ? -1 : a.path > b.path ? 1 : a.method < b.method ? -1 : a.method > b.method ? 1 : a.line - b.line;

/** Sort the routes deterministically and build the inventory the panel reads. */
export function inventoryOf(
  entry: string,
  framework: ServerFramework,
  routes: DetectedRoute[],
  blockers: ServerBlocker[],
): DetectResult {
  routes.sort(byPathThenMethod);
  return {
    inventory: {
      entry,
      framework,
      routes: routes.map(({ method, path, params, file, line, bodyHash }) => ({ method, path, params, file, line, bodyHash })),
      blockers,
    },
    routes,
  };
}
