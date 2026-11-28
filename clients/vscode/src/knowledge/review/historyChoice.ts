/**
 * Whether a root's reviews read the git history is the person's choice, made once (the welcome card's "skip the
 * history") and kept per root in the workspace state next to the schedule's choice. A request that names `history`
 * updates it; a request that does not (the Review button, an update, a scheduled review) uses what was kept.
 * Default: read it.
 *
 * Ports only: the memento is the host's.
 */

export interface HistoryMemento {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Thenable<void>;
}

/** The workspaceState key of a root's choice. */
export const historyKey = (rootId: string): string => `builderforce.knowledge.history.${rootId}`;

/** The root's kept choice: false only when the person skipped the history. */
export const keptHistory = (memento: HistoryMemento | undefined, rootId: string): boolean => memento?.get<unknown>(historyKey(rootId)) !== false;

/**
 * Whether this review reads the history: the request's own `history` when it names one (and it is kept for the next
 * review), else the kept choice. A memento that cannot save is reported through `onError`; the review still runs.
 */
export function resolveHistory(memento: HistoryMemento | undefined, rootId: string, requested: boolean | undefined, onError: (error: unknown) => void): boolean {
  if (requested === undefined) return keptHistory(memento, rootId);
  if (memento && keptHistory(memento, rootId) !== requested) {
    Promise.resolve(memento.update(historyKey(rootId), requested)).catch(onError);
  }
  return requested;
}
