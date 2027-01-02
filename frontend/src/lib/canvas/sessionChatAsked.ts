/**
 * A session's chat asked for from the World, which has none of its own: the session's board is gone to, and opens its conversation
 * where it keeps it (its dock on the web, the host's chat in the editor) as soon as it stands.
 */
import { useMemo } from 'react';
import { createSessionAsk } from './sessionAsk';

const chat = createSessionAsk<'chat'>();

/** The session whose chat is asked for and not open yet. For a host that opens its board in another page, which cannot see it here. */
export const sessionChatAsked = (): string | null => chat.waiting()?.sessionId ?? null;

export const askForSessionChat = (sessionId: string): void => chat.ask(sessionId, 'chat');

/** The person goes somewhere without asking for a chat: one that was asked for before and never opened is not wanted any more. */
export const forgetSessionChat = (): void => chat.forget();

/** The board of this session opens its chat once for each time it was asked for. */
export function useSessionChatAsked(sessionId: string | undefined, open: (() => void) | undefined): void {
  // What opens a chat may take one of its own to open: this one names none.
  chat.useAsked(sessionId, useMemo(() => open && (() => open()), [open]));
}
