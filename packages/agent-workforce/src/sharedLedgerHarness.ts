/** What the shared-ledger tests build workforces and ledgers from (not a test itself). */
import type { ModelCompletion, ModelTransport } from "@builderforce/agent-run";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { createEventLog, type WorkforceEvent } from "./events.js";
import { readWorkforce, type WorkforceAgent } from "./org.js";
import type { PriceLookup } from "./pricing.js";
import { createSpend, type SpendDeps } from "./spend.js";
import type { WorkforceLimits } from "./types.js";
import { createWorkforce, type WorkforceSnapshot, type WorkforceStore } from "./workforce.js";

/** A checkpoint store held in memory: what was last saved, and how many saves there were. */
export function memoryStore(): WorkforceStore & { saved?: WorkforceSnapshot; saves: number } {
  const store: WorkforceStore & { saved?: WorkforceSnapshot; saves: number } = {
    saves: 0,
    load: () => (store.saved ? structuredClone(store.saved) : undefined),
    save: (snapshot) => {
      store.saves += 1;
      store.saved = structuredClone(snapshot);
    },
  };
  return store;
}

/** Which agent a request is for: the workforce briefs every run with `You are "<id>"`. */
export const agentOf = (request: { messages: unknown }): string | undefined => /You are \\"([a-z-]+)\\"/.exec(JSON.stringify(request.messages))?.[1];

export const noEnvironment = (): EnvironmentToolPort => ({ call: async (tool) => ({ ok: false, refusal: { code: "tool-not-allowed", tool, detail: "none" } }) });
export const agent = { id: "writer", role: "writer" } as WorkforceAgent;
export const settleLater = (ms = 25) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A workforce of agents named by `agentIds` under `budget`, and every event it emits. */
export function workforceOf(budget: { usdPerDay?: number; usdPerMonth?: number }, model: ModelTransport, agentIds = ["a", "b"], extra: { store?: WorkforceStore; priceBook?: PriceLookup; allowedModels?: () => readonly string[]; tools?: string[]; limits?: WorkforceLimits; persistDebounceMs?: number } = {}) {
  const { tools = [], ...deps } = extra;
  const workforce = createWorkforce({
    org: readWorkforce({
      name: "Capped",
      agents: Object.fromEntries(agentIds.map((id) => [id, { role: "writer", tools }])),
      capabilities: { workforce: { budget } },
    }),
    model,
    environment: noEnvironment,
    correlation: { environmentId: "env-1", runtimeId: "rt-1" },
    ...deps,
  });
  const events: WorkforceEvent[] = [];
  workforce.events.subscribe((event) => events.push(event));
  return { workforce, events };
}

/** A completion that cost exactly `mc` millicents. */
export const priced = (mc: number): ModelCompletion => ({ content: "Done.", usage: { costMc: mc, pricedMc: mc, inputTokens: 10, outputTokens: 5 } });

/** A bare ledger with the events it emits and the reasons it suspended with. */
export function ledgerOf(options: Partial<Pick<SpendDeps, "usdPerDay" | "usdPerMonth" | "priceBook" | "persistSoon" | "persistNow" | "onResume">> & { models?: readonly string[]; at?: () => number } = {}) {
  const log = createEventLog();
  const events: WorkforceEvent[] = [];
  log.subscribe((event) => events.push(event));
  const reasons: string[] = [];
  const { models, at, ...deps } = options;
  const spend = createSpend({ log, now: at ?? (() => Date.UTC(2026, 11, 8)), allowedModels: () => models, onSuspend: (reason) => reasons.push(reason), ...deps });
  return { spend, events, reasons };
}

export const thresholds = (events: readonly WorkforceEvent[]) => events.filter((event) => event.type === "budget.threshold.reached");
