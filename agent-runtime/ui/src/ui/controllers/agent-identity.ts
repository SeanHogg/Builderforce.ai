import type { GatewayBrowserClient } from "../gateway.ts";
import type { AgentIdentityResult } from "../types.ts";

export type AgentIdentityState = {
  client: GatewayBrowserClient | null;
  connected: boolean;
  agentIdentityLoading: boolean;
  agentIdentityError: string | null;
  agentIdentityById: Record<string, AgentIdentityResult>;
};

const concurrency = 4;
type Batch = { client: GatewayBrowserClient; ids: Set<string>; queue: string[]; done: Promise<void> };
const batches = new WeakMap<AgentIdentityState, Batch>();

export function loadAgentIdentity(state: AgentIdentityState, agentId: string) {
  return loadAgentIdentities(state, [agentId]);
}

export async function loadAgentIdentities(state: AgentIdentityState, agentIds: string[]) {
  const client = state.client;
  if (!client || !state.connected) return;
  const missing = agentIds.filter((id) => !Object.hasOwn(state.agentIdentityById, id));
  if (!missing.length) return;
  const active = batches.get(state);
  if (active?.client === client) {
    for (const id of missing) {
      if (!active.ids.has(id)) active.queue.push(id);
      active.ids.add(id);
    }
    return active.done;
  }

  const ids = new Set(missing);
  const queue = [...ids];
  const done = Promise.resolve().then(async () => {
    const results = new Map<string, AgentIdentityResult>();
    let error: string | null = null;
    try {
      let cursor = 0;
      while (state.connected && state.client === client && batches.get(state)?.ids === ids) {
        const group = queue.slice(cursor, cursor + concurrency);
        cursor += group.length;
        if (!group.length) {
          if (results.size) {
            state.agentIdentityById = { ...state.agentIdentityById, ...Object.fromEntries(results) };
          }
          state.agentIdentityError = error;
          return;
        }
        const replies = await Promise.allSettled(group.map(async (agentId) =>
          client.request<AgentIdentityResult | null>("agent.identity.get", { agentId }),
        ));
        replies.forEach((reply, index) => {
          if (reply.status === "rejected") error ??= String(reply.reason);
          else if (reply.value) results.set(group[index]!, reply.value);
        });
      }
    } finally {
      if (batches.get(state)?.ids === ids) {
        batches.delete(state);
        state.agentIdentityLoading = false;
      }
    }
  });
  batches.set(state, { client, ids, queue, done });
  state.agentIdentityLoading = true;
  state.agentIdentityError = null;
  return done;
}
