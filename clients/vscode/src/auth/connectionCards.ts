import { LLM_PROVIDER_INFO } from "@builderforce/model-catalog";
import { API_KEY_RUNTIMES, type ApiKeyRuntimeId, type LocalRuntime } from "@seanhogg/builderforce-local-inference";
import type { ConnectionAgent, ConnectionCard } from "../panels/connectionsProtocol";

/** A workspace provider's counterparts on this computer: the runtime that takes its key, and its maker's own agent. */
const ON_THIS_COMPUTER: Readonly<Record<string, { key?: ApiKeyRuntimeId; agent?: string }>> = {
  anthropic: { key: "key-anthropic", agent: "claude-code" },
  openai: { key: "key-openai", agent: "codex" },
  xai: { key: "key-xai", agent: "grok" },
  kimi: { agent: "kimi" },
  google: { key: "key-gemini", agent: "gemini" },
  moonshot: { key: "key-moonshot" },
};

/** "OpenRouter (your key)" → "OpenRouter": on this page the name stands for the provider. */
const providerName = (runtime: LocalRuntime) => runtime.label.replace(/ \(your key\)$/, "");

interface ProviderRow { id: string; label: string; keyPlaceholder: string; plan: ConnectionCard["plan"]; workspace: boolean; runtime?: LocalRuntime; agentId?: string }

function providerRows(): ProviderRow[] {
  const rows: ProviderRow[] = LLM_PROVIDER_INFO.filter((info) => info.credential === "api_key").map((info) => {
    const here = ON_THIS_COMPUTER[info.id];
    return {
      id: info.id, label: info.label, keyPlaceholder: info.keyPlaceholder, plan: info.subscription, workspace: true,
      runtime: API_KEY_RUNTIMES.find((row) => row.id === here?.key), agentId: here?.agent,
    };
  });
  const paired = new Set(rows.map((row) => row.runtime?.id));
  // A provider the gateway has no account type for: its key is kept on this computer only.
  for (const runtime of API_KEY_RUNTIMES) {
    if (!paired.has(runtime.id)) rows.push({ id: runtime.id, label: providerName(runtime), keyPlaceholder: "sk-…", plan: null, workspace: false, runtime });
  }
  // The providers whose plan can be used come first: that is what most people already pay for.
  return rows.sort((a, b) => Number(b.plan !== null) - Number(a.plan !== null));
}

const ROWS = providerRows();

/** The runtime that takes this provider's key on this computer. */
export function keyRuntimeOf(provider: unknown): LocalRuntime | undefined {
  return ROWS.find((row) => row.id === provider)?.runtime;
}

/** The provider, when its key or plan can be kept in the workspace. */
export function workspaceProviderOf(provider: unknown): string | undefined {
  return ROWS.find((row) => row.id === provider && row.workspace)?.id;
}

export function providerLabelOf(provider: string): string {
  return ROWS.find((row) => row.id === provider)?.label ?? provider;
}

export function connectionCards(hasDeviceKey: (runtimeId: string) => boolean, agents: readonly ConnectionAgent[]): ConnectionCard[] {
  return ROWS.map(({ id, label, keyPlaceholder, plan, workspace, runtime, agentId }) => {
    const agent = agents.find((row) => row.id === agentId);
    return {
      id, label, keyPlaceholder, plan,
      keyTargets: [...(runtime ? ["device" as const] : []), ...(workspace ? ["workspace" as const] : [])],
      deviceKey: runtime !== undefined && hasDeviceKey(runtime.id),
      hasKeyPage: runtime?.keyPageUrl !== undefined,
      ...(agent ? { agent: { id: agent.id, label: agent.label, available: agent.available } } : {}),
    };
  });
}
