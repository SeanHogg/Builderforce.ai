import type * as vscode from "vscode";
import { authed } from "./transport";

/** A row of the workspace's team (`GET /api/roster/team`): a person, or an agent holding a seat. */
interface BfTeamMember { kind: "human" | "agent"; id: string; name: string }

/** The people of the active workspace, by their user ids. None when signed out. */
export async function listTeamPeople(secrets: vscode.SecretStorage): Promise<{ id: string; name: string }[]> {
  const r = await authed<{ members: BfTeamMember[] }>(secrets, "/api/roster/team");
  return (r?.members ?? []).filter((member) => member.kind === "human").map(({ id, name }) => ({ id, name }));
}
