/**
 * Run records of reviews NO panel started (the schedule's, after a commit or at night): each open Knowledge panel listens, so its Reviews tab, its chip and its
 * Answer line show a review that has no webview of its own. A review a panel started posts its record on its own stream; this carries only the unattended ones.
 * Ports only, no `vscode`.
 */

import type { KnowledgeStoredRun } from "../knowledgeProtocol";

type Listener = (run: KnowledgeStoredRun) => void;
const listeners = new Set<Listener>();

/** A panel listens for run records of unattended reviews; returns the unsubscribe. */
export function onUnattendedRun(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * The scheduled sessions' sink: one record, to every listening panel. A listener that throws (a closed panel's post)
 * never stops the others; the error goes to `onError`, never swallowed.
 */
export function broadcastUnattendedRun(run: KnowledgeStoredRun, onError: (error: unknown) => void): void {
  for (const listener of [...listeners]) {
    try {
      listener(run);
    } catch (error) {
      onError(error);
    }
  }
}
