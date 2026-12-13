/**
 * The person's Agent Flow policy on the web: ONE reader, ONE writer and a watcher, the flowSettings port. Stored on this device
 * (the VS Code host stores the same normalized value in its application-scope setting); `normalizeAgentFlow` is the shared
 * parser, so a bad stored value reads as the default (Auto Flow) and is reported, never trusted.
 */
import { DEFAULT_AGENT_FLOW, normalizeAgentFlow, type AgentFlowPolicy, type FlowSettingsPort } from '@seanhogg/builderforce-brain-embedded';
import { recordedFailure } from '@/lib/reportError';

export const WEB_AGENT_FLOW_KEY = 'builderforce.agentFlow';

const listeners = new Set<() => void>();
let cache: { raw: string | null; policy: AgentFlowPolicy } = { raw: null, policy: DEFAULT_AGENT_FLOW };

function rawStored(): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(WEB_AGENT_FLOW_KEY);
  } catch (error) {
    recordedFailure('Reading the Agent Flow setting', undefined)(error);
    return null;
  }
}

/** The policy in force: the stored value, tolerantly parsed; Auto Flow when none was saved. The same object is returned until the value changes. */
export function readWebAgentFlow(): AgentFlowPolicy {
  const raw = rawStored();
  if (raw === cache.raw) return cache.policy;
  let parsed: unknown = undefined;
  if (raw !== null) {
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      recordedFailure('Parsing the stored Agent Flow setting', undefined)(error);
    }
  }
  cache = { raw, policy: normalizeAgentFlow(parsed) };
  return cache.policy;
}

/** Save `policy` (normalized first). Every watcher is told, in this tab and (through `storage`) in others. */
export function writeWebAgentFlow(policy: unknown): AgentFlowPolicy {
  const normalized = normalizeAgentFlow(policy);
  try {
    localStorage.setItem(WEB_AGENT_FLOW_KEY, JSON.stringify(normalized));
  } catch (error) {
    recordedFailure('Saving the Agent Flow setting', undefined)(error);
  }
  listeners.forEach((listener) => listener());
  return normalized;
}

/** Hear every change. Returns the stop. */
export function watchWebAgentFlow(onChange: () => void): { dispose(): void } {
  listeners.add(onChange);
  const onStorage = (event: StorageEvent) => { if (event.key === WEB_AGENT_FLOW_KEY) onChange(); };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return {
    dispose() {
      listeners.delete(onChange);
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
    },
  };
}

export const webFlowSettingsPort: FlowSettingsPort = { read: readWebAgentFlow, watch: watchWebAgentFlow };
