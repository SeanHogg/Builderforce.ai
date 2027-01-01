/**
 * The runs this TAB holds, by project — what the browser executor of the `runtime.*`
 * agent tools answers from. A browser run lives only in the tab that started it, so the
 * preview surface publishes its session here when it starts one and withdraws it when
 * it lets go; a tool call in this tab for that project reaches it, any other is routed
 * to the server (which answers for a container, or says the run is not reachable).
 */
import type { AppBlueprint } from '@builderforce/creation-canvas-contract';
import type { RunSession } from './runTarget';
import type { TargetDecline } from './runTargetRegistry';

export interface ActiveRun {
  projectId: string;
  /** The board's card that runs it, when one does: a copied card has the same project. */
  siteId?: string;
  session: RunSession;
  /** Why other targets did not run it — what `preview_status` reports. */
  declined: TargetDecline[];
  /** The blueprint it was started from (its verify commands). */
  blueprint: AppBlueprint | null;
}

const runs = new Map<string, ActiveRun>();
const runListeners = new Set<() => void>();

export function publishActiveRun(run: ActiveRun): void {
  runs.set(run.projectId, run);
  runListeners.forEach((listener) => listener());
}

/** Withdraw `session` for its project — only if it is still the one published. */
export function withdrawActiveRun(projectId: string, session: RunSession): void {
  if (runs.get(projectId)?.session !== session) return;
  runs.delete(projectId);
  runListeners.forEach((listener) => listener());
}

export function activeRunFor(projectId: string): ActiveRun | undefined {
  return runs.get(projectId);
}

/** Every run this tab holds (a tab runs at most one browser application at a time). */
export function activeRuns(): ActiveRun[] {
  return [...runs.values()];
}

/** Hear every publish and withdrawal. Returns the unsubscribe. */
export function subscribeActiveRuns(listener: () => void): () => void {
  runListeners.add(listener);
  return () => { runListeners.delete(listener); };
}
