import type { WorkspaceCanvasSession } from "./workspaceSession";

/** What an opening asks of the board, besides showing it. */
export interface Opening {
  /** The address's query, which the page reads as the web does (`readBoardEntry`). */
  query?: string;
  /** The object to select. Absent: the one the query names. */
  focusId?: string;
  /** The session's conversation opens with it. */
  chat?: boolean;
}

/** How many openings asked for something: a panel that is kept tells a repeat by it. */
let openings = 0;

/** The session as it is opened now. One that is only shown is left as it is. */
export function openedAt(session: WorkspaceCanvasSession, { query, focusId, chat }: Opening): WorkspaceCanvasSession {
  const focus = focusId ?? (new URLSearchParams(query).get("focus") || undefined);
  if (!query && !focus && !chat) return session;
  return { ...session, ...(query ? { query } : {}), ...(focus ? { focusId: focus } : {}), ...(chat ? { chat } : {}), focusRequest: ++openings };
}
