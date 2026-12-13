/**
 * The host's side of "show this view" (`visualizer.view`): the ask is sent to the Visualization panel and answered when the
 * webview posts `knowledge.viewApplied`. Pure (never imports `vscode`), so the wait and its timeout are tested without a panel.
 *
 * The frame stays PENDING until it is confirmed: a panel that was still booting when the ask was posted takes it on mount
 * (`takeView`), as it takes a focus. An ask nobody confirms within {@link VIEW_APPLY_MS} rejects with a message that says what to
 * do, never a hang.
 */

import type { KnowledgeViewAppliedFrame, KnowledgeViewFrame } from "../knowledgeDossierProtocol";

/** How long an ask waits for the webview to confirm (the panel may be opening and loading its graph). */
export const VIEW_APPLY_MS = 20_000;

interface Waiter {
  resolve(frame: KnowledgeViewAppliedFrame): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

export class ViewBroker {
  private pending: KnowledgeViewFrame | null = null;
  private readonly waiters = new Map<string, Waiter>();
  private sequence = 0;

  constructor(private readonly timeoutMs: number = VIEW_APPLY_MS) {}

  /** A fresh id for one ask. */
  nextId(): string {
    return `view-${++this.sequence}`;
  }

  /** Registers `frame` as pending and resolves when the webview confirms it; rejects on timeout or {@link cancel}. */
  expect(frame: KnowledgeViewFrame): Promise<KnowledgeViewAppliedFrame> {
    // A newer ask supersedes an unconfirmed one: its caller hears that, not silence.
    for (const id of [...this.waiters.keys()]) this.cancel(id, new Error("A newer view replaced this one before the visualizer applied it."));
    this.pending = frame;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters.delete(frame.requestId);
        if (this.pending?.requestId === frame.requestId) this.pending = null;
        reject(new Error(`The visualizer did not confirm the view within ${Math.round(this.timeoutMs / 1000)}s. Open the Visualization panel and ask again.`));
      }, this.timeoutMs);
      this.waiters.set(frame.requestId, { resolve, reject, timer });
    });
  }

  /** The unconfirmed frame, for a webview that mounted after it was posted; null when none. */
  pendingFrame(): KnowledgeViewFrame | null {
    return this.pending;
  }

  /** The webview applied a spec: resolves its ask. A confirmation of an ask no one waits for (a timeout passed) is dropped. */
  applied(frame: KnowledgeViewAppliedFrame): void {
    if (this.pending?.requestId === frame.requestId) this.pending = null;
    const waiter = this.waiters.get(frame.requestId);
    if (!waiter) return;
    clearTimeout(waiter.timer);
    this.waiters.delete(frame.requestId);
    // The view says why it could not show the spec (an empty or failed graph): the asker hears that, not a timeout that blames the panel.
    if (frame.error) waiter.reject(new Error(`The visualizer could not show the view: ${frame.error}`));
    else waiter.resolve(frame);
  }

  /** Rejects the ask (the panel could not open). */
  cancel(requestId: string, error: Error): void {
    const waiter = this.waiters.get(requestId);
    if (this.pending?.requestId === requestId) this.pending = null;
    if (!waiter) return;
    clearTimeout(waiter.timer);
    this.waiters.delete(requestId);
    waiter.reject(error);
  }
}

/** The extension's one broker (one Visualization panel, one pending view). */
export const viewBroker = new ViewBroker();
