/**
 * The workspace scan's run (PRD 41 A4): the deterministic part ALWAYS runs. Only the optional
 * overview needs a model route; with none (no local model, no specific model, no key for a route
 * that needs sign-in) the overview is omitted and marked `skipped / no-model-route`, and the
 * agent is grounded on the deterministic map. There are no early returns before the scan.
 *
 * One scan per root at a time: a call while one runs coalesces onto it, and a FORCED call queues at most
 * one trailing forced scan (every further forced call shares it).
 *
 * Ports are injected so the signed-out path is testable without the extension host.
 */

import type { ModelRoute } from "../models/modelRouting";
import type { ScanResult } from "../diagnostics/codebaseScan";
import type { BuilderforceScope } from "./builderforceScopes";
import { combineGrounding, type GroundingPart } from "./combineGrounding";

export interface WorkspaceScanPorts {
  /** The first workspace folder's fs path, if any. */
  root(): string | undefined;
  registerWorkspace(root: string): void;
  refreshSymbolIndex(root: string): Promise<void>;
  policyResolved(): Promise<void>;
  /** The editor key, if signed in. */
  key(): Promise<string | undefined>;
  resolveRoute(): Promise<ModelRoute>;
  /** Why the route cannot serve the overview for a reason signing in will not fix, or null. */
  noModelReason(route: ModelRoute): "no_local_model" | "no_specific_model" | null;
  routeRequiresSignIn(route: ModelRoute): boolean;
  promptNoModel(reason: "no_local_model" | "no_specific_model"): void;
  /**
   * The `.builderforce/` scopes of the open folder (`builderforceScopes`): the folder itself, plus
   * each checkout when it is a container. Omitted ⇒ the folder alone.
   */
  scopes?(root: string): Promise<BuilderforceScope[]>;
  /**
   * Bring one scope's `.builderforce/` up to the published layout (manifest.json) BEFORE the scan writes
   * to it. Rejects when the upgrade failed; the scope's scan still runs. Omitted ⇒ no upgrade.
   */
  upgradeScope?(scope: BuilderforceScope): Promise<void>;
  scan(root: string, route: ModelRoute | null, force: boolean): Promise<ScanResult>;
  setGrounding(grounding: string): void;
  /** The `sync` capability (a session AND the `synchronize` grant): the only state that may publish the digest. */
  syncAllowed(): boolean;
  /** Publishes the digest to the project; only meaningful (and only attempted) when {@link syncAllowed}. */
  afterScan(root: string, scan: ScanResult, symbolsReady: Promise<void>): Promise<void>;
  withProgress(title: string, work: () => Promise<void>): Promise<void>;
  info(message: string): void;
  error(message: string, e: unknown): void;
}

interface Flight {
  done: Promise<void>;
  /** The one forced scan queued behind this one. */
  trailing?: Promise<void>;
}
const flights = new Map<string, Flight>();

function launch(root: string, ports: WorkspaceScanPorts, force: boolean): Promise<void> {
  const flight: Flight = { done: Promise.resolve() };
  flight.done = scanOnce(root, ports, force).finally(() => { if (flights.get(root) === flight) flights.delete(root); });
  flights.set(root, flight);
  return flight.done;
}

export function runWorkspaceScan(ports: WorkspaceScanPorts, force: boolean): Promise<void> {
  const root = ports.root();
  if (!root) return Promise.resolve();
  const running = flights.get(root);
  if (!running) return launch(root, ports, force);
  if (!force) return running.done;
  running.trailing ??= running.done.then(() => launch(root, ports, true));
  return running.trailing;
}

/** True when a cached scan skipped the overview for want of a route (it is stale once a route is usable). */
function skippedForNoRoute(scan: ScanResult): boolean {
  return scan.overviewStatus?.status === "skipped" && scan.overviewStatus.reason === "no-model-route";
}

async function scanOnce(root: string, ports: WorkspaceScanPorts, force: boolean): Promise<void> {
  // Hand the folder to Builderforce Desktop so its index starts now: the local index needs no account.
  ports.registerWorkspace(root);
  // The definition-index refresh is UNGATED: no model, no account, no key.
  const refresh = ports.refreshSymbolIndex(root);
  const symbols = refresh.catch((e) => ports.error("BuilderForce symbol index refresh failed:", e));
  // The route reads the inference mode, which is only real once the policy resolved.
  await ports.policyResolved();
  const key = await ports.key();
  const route = await ports.resolveRoute();
  const noModel = ports.noModelReason(route);
  const usable = !noModel && (!!key || !ports.routeRequiresSignIn(route));
  if (!usable && force && noModel) ports.promptNoModel(noModel);

  /** One scope's scan (the repository's own `.builderforce/` is written in that repository). */
  const scanScope = async (scopeRoot: string): Promise<ScanResult> => {
    const scan = await ports.scan(scopeRoot, usable ? route : null, force);
    // A cache hit that skipped the overview for want of a route is stale once a route is usable: redo it once.
    if (usable && !force && skippedForNoRoute(scan)) return ports.scan(scopeRoot, route, true);
    return scan;
  };

  const work = async () => {
    // A repository is one scope; a container is the folder plus each checkout, scanned in turn.
    let scopes: BuilderforceScope[];
    try {
      scopes = ports.scopes ? await ports.scopes(root) : [{ root, rel: "", kind: "folder" }];
    } catch (e) {
      ports.error("BuilderForce could not list the workspace's repositories:", e);
      scopes = [{ root, rel: "", kind: "folder" }];
    }
    const parts: GroundingPart[] = [];
    for (const scope of scopes) {
      // The layout upgrade runs before anything is written to this scope; a failure is reported and the scan goes on.
      if (ports.upgradeScope) {
        try {
          await ports.upgradeScope(scope);
        } catch (e) {
          ports.error(scope.rel ? `BuilderForce could not upgrade .builderforce/ for ${scope.rel}:` : "BuilderForce could not upgrade .builderforce/:", e);
        }
      }
      try {
        const scan = await scanScope(scope.root);
        parts.push({ rel: scope.rel, grounding: scan.grounding });
        // The digest goes to the project's facts in the background, only when the `sync` capability is granted
        // — for the open folder only: a checkout's scan is written in place, not published separately.
        if (scope.kind === "folder" && key && ports.syncAllowed()) void ports.afterScan(root, scan, refresh).catch((e) => ports.error("BuilderForce workspace digest failed:", e));
      } catch (e) {
        ports.error(scope.rel ? `BuilderForce codebase scan failed for ${scope.rel}:` : "BuilderForce codebase scan failed:", e);
      }
    }
    if (parts.length > 0) ports.setGrounding(combineGrounding(parts));
    await symbols;
  };

  if (force) {
    await ports.withProgress("BuilderForce: rescanning codebase", work);
    ports.info("BuilderForce: codebase knowledge refreshed.");
  } else {
    await work();
  }
}
