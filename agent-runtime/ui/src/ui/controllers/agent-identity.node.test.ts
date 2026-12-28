import { expect, it, vi } from "vitest";
import { loadAgentIdentities, loadAgentIdentity, type AgentIdentityState } from "./agent-identity.ts";

it("bounds concurrent requests and merges late results once despite a failure", async () => {
  let active = 0;
  let peak = 0;
  const request = vi.fn(async (_method: string, { agentId }: { agentId: string }) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    if (agentId === "bad") throw Error("failed");
    return { agentId };
  });
  let writes = 0;
  let cache = {};
  const state: AgentIdentityState = {
    connected: true, client: { request } as unknown as AgentIdentityState["client"],
    agentIdentityLoading: false, agentIdentityError: null,
    get agentIdentityById() { return cache; },
    set agentIdentityById(value) { writes++; cache = value; },
  };
  const first = loadAgentIdentities(state, ["a", "bad", "b", "a", "c", "d"]);
  await Promise.resolve();
  await Promise.all([first, loadAgentIdentity(state, "e"), loadAgentIdentity(state, "b")]);
  expect(peak).toBe(4);
  expect(request).toHaveBeenCalledTimes(6);
  expect(writes).toBe(1);
  expect(Object.keys(cache)).toEqual(["a", "b", "c", "d", "e"]);
  expect(state.agentIdentityError).toContain("failed");
  expect(state.agentIdentityLoading).toBe(false);
});
