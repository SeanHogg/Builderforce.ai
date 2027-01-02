/**
 * The runs this TAB holds, by project and board card — what the browser executor of the `runtime.*`
 * agent tools answers from. A browser run lives only in the tab that started it, so the
 * preview surface publishes its session here when it starts one and withdraws it when
 * it lets go; a tool call in this tab for that project reaches it, any other is routed
 * to the server (which answers for a container, or says the run is not reachable).
 */
import type { AppBlueprint } from '@builderforce/creation-canvas-contract';
import { cardKey, ofCard, type OfCard } from './runOfCard';
import type { RunSession } from './runTarget';
import type { TargetDecline } from './runTargetRegistry';

export interface ActiveRun extends OfCard {
  session: RunSession;
  /** Why other targets did not run it — what `preview_status` reports. */
  declined: TargetDecline[];
  /** The blueprint it was started from (its verify commands). */
  blueprint: AppBlueprint | null;
}

/** In the order they were published. At most one for each card of a project, and one that names no card. */
let runs: readonly ActiveRun[] = [];
const runListeners = new Set<() => void>();

function replace(next: readonly ActiveRun[]): void {
  runs = next;
  runListeners.forEach((listener) => listener());
}

/** Publish a run, or publish it again under the card it turned out to be: a session is one entry of its project, never two. */
export function publishActiveRun(run: ActiveRun): void {
  const key = cardKey(run);
  const same = (held: ActiveRun) => cardKey(held) === key || (held.projectId === run.projectId && held.session === run.session);
  replace([...runs.filter((held) => !same(held)), run]);
}

/** Withdraw `session` for its project — only if it is still one that is published. */
export function withdrawActiveRun(projectId: string, session: RunSession): void {
  const left = runs.filter((run) => run.projectId !== projectId || run.session !== session);
  if (left.length !== runs.length) replace(left);
}

/** The project's run; with a card, that card's, never another card's (`ofCard`). */
export const activeRunFor = (projectId: string, siteId?: string | null): ActiveRun | undefined => ofCard(runs, projectId, siteId);

/** Every run this tab holds (a tab runs at most one browser application at a time). */
export function activeRuns(): ActiveRun[] {
  return [...runs];
}

/** Hear every publish and withdrawal. Returns the unsubscribe. */
export function subscribeActiveRuns(listener: () => void): () => void {
  runListeners.add(listener);
  return () => { runListeners.delete(listener); };
}
