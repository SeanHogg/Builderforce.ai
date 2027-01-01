import type * as vscode from "vscode";
import { listAgentPool } from "../bfApi/brainChats";
import { listCreationSessions } from "../bfApi/creationSessions";
import { listMeetings } from "../bfApi/meetings";
import { listTeamPeople } from "../bfApi/roster";
import { logLine } from "../diagnostics/errorReporter";
import { messageOf } from "../shared/messageOf";
import type { AgentWorldRoomBindingsReply } from "../panels/agentWorldFrames";

/**
 * Whom a piece of the World's room can belong to, from the account's own lists: the workspace's people and agents, its upcoming
 * meetings and its sessions. One list that cannot be read leaves the others usable and says so. Signed out, they are empty. The
 * agents at work in the World right now are the webview's to add: only it knows them.
 */
export async function loadWorldRoomBindings(secrets: vscode.SecretStorage): Promise<AgentWorldRoomBindingsReply> {
  let incomplete = false;
  const missing = (what: string, error: unknown): void => {
    incomplete = true;
    logLine(`[agent world] the ${what} a piece can belong to could not be read: ${messageOf(error)}`);
  };
  const read = <T>(what: string, load: Promise<T[]>): Promise<T[]> => load.catch((error: unknown) => {
    missing(what, error);
    return [];
  });
  const [person, agents, meetings, sessions] = await Promise.all([
    read("people", listTeamPeople(secrets)),
    // The pool is merged from several lists: the agents that were read are offered, and the reply says that some are missing.
    read("agents", listAgentPool(secrets).then((pool) => {
      for (const error of pool.failures) missing("agents", error);
      return pool.agents;
    })),
    read("meetings", listMeetings(secrets)),
    read("sessions", listCreationSessions(secrets)),
  ]);
  return {
    choices: {
      person,
      agent: agents.map(({ ref, name }) => ({ id: ref, name })),
      meeting: meetings.map(({ meeting }) => ({ id: meeting.id, name: meeting.title })),
      session: sessions.map(({ id, title }) => ({ id, name: title })),
    },
    incomplete,
  };
}
