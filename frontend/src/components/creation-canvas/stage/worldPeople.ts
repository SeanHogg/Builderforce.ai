/**
 * The people in the room as the world's person rows: everyone who is not an agent, the viewer marked as `you`, and what
 * the viewer last sent to the Brain as their `said` (the world shows it as a brief bubble over their figure).
 */

import type { AgentWorldSurfaceProps } from '@builderforce/knowledge-graph-view';

type PersonRow = NonNullable<AgentWorldSurfaceProps['people']>[number];

export interface RoomSeat {
  userId: string;
  displayName?: string | null;
  kind?: 'agent' | 'human';
}

/** The text of the latest message the viewer sent in the board's chat, if any. */
export function lastUserSaid(messages: readonly { messageRole: string; body: string }[] | undefined): string | undefined {
  if (!messages) return undefined;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (message.messageRole === 'user') return message.body.trim() || undefined;
  }
  return undefined;
}

export function worldPeople(occupants: readonly RoomSeat[] | undefined, selfId?: string | null, said?: string): PersonRow[] | undefined {
  return occupants?.filter(seat => seat.kind !== 'agent').map(seat => {
    const you = !!selfId && seat.userId === selfId;
    return { id: 'person:' + seat.userId, title: seat.displayName || seat.userId, ...(you && { you: true }), ...(you && said && { said }) };
  });
}
