/**
 * A native chat session ending (the session object disposed) is a SOFT close of the chat on the run host (`BrainRunHost.chatDisposed`):
 * the content can be disposed while the owner's run is still live (the editor closed the tab or re-provided the content), so the host only
 * marks the chat's owners ended and retires them once idle with no live or unreported children. Pending reviewer waits and writers a live
 * run still needs are kept. The HARD release (`chatClosed`: stop the chat's runs, wipe the writers) is for deleting or archiving the chat.
 *
 * ONLY the session's own `dispose` is bound. The `provideChatSessionContent` cancellation token is NOT a session close: it cancels
 * that one content REQUEST (the editor abandoned loading the tab's content, e.g. while switching tabs), and the session lives on and
 * is opened again. The proposed chat-sessions API declares no other session-ended event (there is no typing for it in `@types/vscode`
 * or any `vscode.proposed.*.d.ts` in this repo), so `dispose` is the only real signal; revisit when the proposal grows one.
 */

/** The host's side of a disposed chat session (the soft close). */
export interface ChatCloser {
  chatDisposed(chatId: number): void;
}

/**
 * Bind the close of the native session showing local chat `chatId`: returns the `close` to hang on the session as its `dispose`.
 * A session with no known chat id closes nothing. Idempotent: the first dispose wins.
 */
export function bindSessionClose(closer: ChatCloser, chatId: number | undefined): () => void {
  let closed = false;
  return (): void => {
    if (closed) return;
    closed = true;
    if (chatId !== undefined) closer.chatDisposed(chatId);
  };
}
