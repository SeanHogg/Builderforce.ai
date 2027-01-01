import { useEffect, useMemo, useState } from 'react';
import type { DirectedRecipient } from '@seanhogg/builderforce-brain-embedded';
import type { AgentArea } from '@builderforce/agent-world/identity';
import type { ChatTicketsAdapter, AgentOptionVM, ChatAgentVM, ChatMemberVM } from './types';

/** A participant, with the area the workspace gave it when it is an agent that has one. */
export interface ChatParticipant extends DirectedRecipient {
  area?: AgentArea;
}

/** The areas of a chat's participants, by ref: what the host's `AgentAreasProvider` is given. */
export const participantAreas = (participants: readonly ChatParticipant[]): ReadonlyMap<string, AgentArea> =>
  new Map(participants.flatMap(({ ref, area }) => (area ? [[ref, area] as const] : [])));

/**
 * The invited participants of a chat, resolved to display names, as addressable
 * recipients — the shared source for a composer's recipient picker and any
 * participant roster. Reads the invited list (changes on invite/remove → keyed on
 * `refreshSignal`) and the stable agent pool (the adapter caches it, so this
 * shares the ChatTicketsPanel's fetch rather than duplicating it).
 *
 * Lives here (not in a host) so the web app and the VS Code webview derive the
 * exact same participant set the same way.
 */
export function useChatParticipants(
  adapter: ChatTicketsAdapter,
  chatId: number | null,
  refreshSignal = 0,
): ChatParticipant[] {
  const [pool, setPool] = useState<AgentOptionVM[]>([]);
  const [invited, setInvited] = useState<ChatAgentVM[]>([]);
  const [members, setMembers] = useState<ChatMemberVM[]>([]);

  useEffect(() => {
    if (chatId == null) { setInvited([]); setMembers([]); return; }
    let ok = true;
    adapter.listAgents(chatId).then((a) => { if (ok) setInvited(a); }).catch(() => { if (ok) setInvited([]); });
    adapter.listMembers(chatId).then((m) => { if (ok) setMembers(m); }).catch(() => { if (ok) setMembers([]); });
    return () => { ok = false; };
  }, [adapter, chatId, refreshSignal]);

  // The agent POOL is now only a FALLBACK, so it is fetched only when it is needed:
  // when some invited agent came back without a name (a client talking to an API that
  // predates the named roster, or an agent no longer in this workspace).
  //
  // It used to load unconditionally, which is what the browser-side name resolution
  // required — but that is a three-endpoint fan-out (`/workforce/agents/mine`,
  // `/purchased`, `/agents`) on every chat open, to print names the invited rows now
  // carry. The adapter memoises the promise for its lifetime, so the fallback path still
  // costs one fetch at most; the common path costs none.
  const needsPool = invited.some((a) => !a.name);
  useEffect(() => {
    if (!needsPool) return;
    let ok = true;
    adapter.loadAgentPool().then((p) => { if (ok) setPool(p); }).catch(() => { if (ok) setPool([]); });
    return () => { ok = false; };
  }, [adapter, needsPool]);

  return useMemo(
    () => [
      // The NAME comes off the invited row, which the server resolves in one batched
      // query. The pool lookup behind it is the legacy path, kept only for a client
      // talking to an API that predates the named roster: an agent that has since left
      // the pool (unhired, archived) still has to render as something a human can read,
      // and a raw uuid in the recipient picker is how a chat's participants became
      // unreadable in the first place.
      ...invited.map((a) => {
        const known = pool.find((p) => p.ref === a.agentRef);
        const area = a.area ?? known?.area;
        return { kind: 'agent' as const, ref: a.agentRef, name: a.name || known?.name || a.agentRef, ...(area && { area }) };
      }),
      // Active human members are addressable too (kind='human', ref=user id).
      ...members
        .filter((m) => m.status === 'active' && m.userId)
        .map((m) => ({ kind: 'human' as const, ref: m.userId as string, name: m.name })),
    ],
    [invited, pool, members],
  );
}
