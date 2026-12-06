import type { PlanLimitError } from './planLimitError';

/**
 * The ONE plan-limit wall's state: which refusal is showing, and what to do when it closes.
 *
 * A module store rather than React context because its first writer is not a component: the API
 * client's 402 interception (`planLimitErrorFromResponse`) opens the wall from outside the tree,
 * and `usePlanLimitWall` opens it from a component that caught the same error. Opening the error
 * that is already showing changes nothing, so both paths can fire without a second panel.
 */
export interface PlanLimitWallState {
  error: PlanLimitError;
  /** Runs once when the person dismisses the wall (a redirect the opener wanted after it). */
  onClose?: () => void;
}

let current: PlanLimitWallState | null = null;
const listeners = new Set<() => void>();

function publish(next: PlanLimitWallState | null): void {
  current = next;
  listeners.forEach((listener) => listener());
}

export function openPlanLimitWall(error: PlanLimitError, onClose?: () => void): void {
  if (current?.error === error) {
    if (onClose) publish({ error, onClose });
    return;
  }
  publish({ error, onClose });
}

export function closePlanLimitWall(): void {
  const closing = current;
  if (!closing) return;
  publish(null);
  closing.onClose?.();
}

export function subscribePlanLimitWall(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function planLimitWallSnapshot(): PlanLimitWallState | null {
  return current;
}
