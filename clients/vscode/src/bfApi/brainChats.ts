import { isAgentArea, type AgentArea } from "@builderforce/agent-world/identity";
import type * as vscode from "vscode";
import type { SpendSavingsSummary } from "@seanhogg/builderforce-brain-embedded";
import { authed, authedRaw } from "./transport";

/** A server-side Brain conversation (GET /api/brain/chats). The SAME unified chat
 *  store the web app and the in-editor Brain webview share. */
export interface BfBrainChat {
  id: number;
  title: string;
  projectId: number | null;
  origin?: string;
  /** The chat's owner (`chatColumns.ownerId`) — a shared chat's is a colleague. */
  ownerId?: string | null;
  createdAt?: string;
  updatedAt?: string;
  /** Agents/humans invited into the chat (multi-party chat). Refs resolve to
   *  display names via {@link listAgentPool}. Absent on older servers. */
  participants?: Array<{ ref: string; kind: string }>;
  /** Linked-ticket count from GET /api/brain/chats. Absent on older servers. */
  ticketCount?: number;
  /** Overall linked-ticket progress 0–100, or null when none are linked. */
  ticketProgressPct?: number | null;
  /** Non-cancelled linked tickets below 100%. Absent on older servers (unknown, not 0). */
  ticketOpenCount?: number;
  /** Non-cancelled linked tickets at 100%. Absent on older servers (unknown, not 0). */
  ticketDoneCount?: number;
  /** What the chat cost and what memory saved it (`attachChatSpend`). Absent on older servers. */
  spend?: SpendSavingsSummary | null;
}

/** An agent in the tenant's pool: what a participant ref is drawn with. */
interface BfAgentPoolEntry {
  ref: string;
  name: string;
  /** The area the workspace gave it. Absent when it has none. */
  area?: AgentArea;
}

type WorkforceRow = { id: string | number; name: string; area?: unknown };

/**
 * The tenant's agent pool (workforce owned/purchased + registered agents), so a
 * chat's participant refs can be shown as names/initials. Stable tenant data —
 * the caller should fetch once and cache. No agents when signed out.
 *
 * It is merged from three lists. Never rejects: `agents` is what could be read, and
 * `failures` says why the rest could not, which the caller has to report.
 */
export async function listAgentPool(secrets: vscode.SecretStorage): Promise<{ agents: BfAgentPoolEntry[]; failures: unknown[] }> {
  const failures: unknown[] = [];
  // Signed out, `authed` answers undefined: nothing to read, which is not a failure.
  const read = <T>(path: string): Promise<T | undefined> => authed<T>(secrets, path).catch((error: unknown) => {
    failures.push(error);
    return undefined;
  });
  const [mine, purchased, registered] = await Promise.all([
    read<WorkforceRow[]>('/api/workforce/agents/mine'),
    read<WorkforceRow[]>('/api/workforce/agents/purchased'),
    // PRD 39 §3 push 1: `/api/agent-registrations` returns `{agents}` with
    // `status`/`framework` (not the legacy bare array with `isActive`).
    read<{ agents: Array<{ id: string | number; name: string; status?: string }> }>('/api/agent-registrations'),
  ]);
  const byRef = new Map<string, BfAgentPoolEntry>();
  const add = ({ id, name, area }: WorkforceRow) => byRef.set(String(id), { ref: String(id), name, ...(isAgentArea(area) && { area }) });
  for (const a of [...(mine ?? []), ...(purchased ?? [])]) add(a);
  for (const a of registered?.agents ?? []) if (a.status !== 'inactive') add(a);
  return { agents: [...byRef.values()], failures };
}

/**
 * List the tenant's Brain conversations (GET /api/brain/chats) for the Sessions
 * sidebar — the SAME conversations the webview's `/api/brain` persistence loads, so
 * the sidebar, the in-panel switcher and the web app all show one unified history.
 * Degrades to [] when signed out / unreachable.
 */
export async function listBrainChats(
  secrets: vscode.SecretStorage,
  limit = 50,
): Promise<BfBrainChat[]> {
  try {
    const r = await authed<{ chats: BfBrainChat[] }>(secrets, `/api/brain/chats?limit=${limit}`);
    return r?.chats ?? [];
  } catch {
    return [];
  }
}

/**
 * Create a Brain conversation (POST /api/brain/chats) and return its id — the BIND of a
 * local chat (PRD 36, `chatAccount.ts`): a title and a project, never the transcript.
 * Returns null when signed out / unreachable (the chat then stays local).
 */
export async function createBrainChat(
  secrets: vscode.SecretStorage,
  input: { title?: string; projectId?: number | null },
): Promise<number | null> {
  try {
    const r = await authed<{ id?: number }>(secrets, `/api/brain/chats`, {
      method: "POST",
      body: JSON.stringify({ title: input.title, projectId: input.projectId ?? null }),
    });
    return typeof r?.id === "number" ? r.id : null;
  } catch {
    return null;
  }
}

/** Rename a Brain conversation (PATCH /api/brain/chats/:id). */
export async function renameBrainChat(
  secrets: vscode.SecretStorage,
  id: number,
  title: string,
): Promise<void> {
  await authed(secrets, `/api/brain/chats/${id}`, { method: "PATCH", body: JSON.stringify({ title }) });
}

/** Delete a Brain conversation (DELETE /api/brain/chats/:id). */
export async function deleteBrainChat(secrets: vscode.SecretStorage, id: number): Promise<void> {
  await authed(secrets, `/api/brain/chats/${id}`, { method: "DELETE" });
}

/**
 * Adopt a project onto a Brain chat (PATCH /api/brain/chats/:id) — used by the native
 * participant's self-heal (`nativeChatProject.ts`): when the chat it runs on has no
 * project but the IDE has one SELECTED, bind it so the NEXT turn trains that project's
 * Evermind (parity with the webview's adopt-on-open — see `adoptedProjectRef` in
 * `webview/src/chat/useChatMemory.ts`). Both are gated on the IDE having a project
 * SELECTED: with no selection there is nothing to adopt and the chat stays global by
 * design.
 *
 * Never throws; answers whether the server took the bind, so the caller can release its
 * one-shot guard on a failure and retry on a later turn.
 */
export async function updateBrainChatProject(
  secrets: vscode.SecretStorage,
  chatId: number,
  projectId: number,
): Promise<boolean> {
  try {
    const r = await authedRaw(secrets, `/api/brain/chats/${chatId}`, {
      method: "PATCH",
      body: JSON.stringify({ projectId }),
    });
    return r.status >= 200 && r.status < 300;
  } catch {
    return false; // signed out or unreachable — the chat stays unscoped until next time
  }
}
