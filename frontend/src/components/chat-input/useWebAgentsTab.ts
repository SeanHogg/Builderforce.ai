// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { byoIdsOfModelOptions, onDeviceModelRefs, viewerTierFromIdentity, type AgentFlowPolicy, type LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsAgents } from '@seanhogg/builderforce-brain-ui';
import { noteWebFlowFacts, type WebFlowFacts } from '@/lib/agentFlow/webFlowFacts';
import { webFlowSettingsPort, writeWebAgentFlow } from '@/lib/agentFlow/webAgentFlowSettings';
import { workforceRosterPort } from '@/lib/agentFlow/webWorkforceRoster';
import { subscribeWorkforces } from '@/lib/workforce/tabWorkforces';
import { recordedFailure } from '@/lib/reportError';
import type { ChatInputProps } from './types';

/** The Agent Flow policy the tab reads and watches is the flowSettings PORT's: the run reads the same one. */
const subscribe = (onChange: () => void) => webFlowSettingsPort.watch(onChange).dispose;
const readPolicy = (): AgentFlowPolicy => webFlowSettingsPort.read();

/**
 * The web's Agents tab data: the SAME shared tab the editor shows (brain-ui's AgentsPane) fed with the web's roster (the app's
 * workforce agents running in this tab), the Agent Flow policy stored on this device, and the account tier. It also notes the tier, the
 * own-account model ids and the on-device models under the composer's session (`noteWebFlowFacts`), so the turn this composer starts
 * plans with exactly what the tab showed, and no other composer's facts. A surface that omits `signedIn` is SIGNED OUT: it never
 * gets the pool. Only a canvas turn runs Agent Flow (`webFlowTurn`), so a composer with no `agentSessionId` (the Brain panel) gets
 * neither a roster nor a policy: its list is BuilderForce alone, with no switch that would do nothing.
 */
export function useWebAgentsTab(p: Pick<ChatInputProps, 'signedIn' | 'modelOptions' | 'modelIdentity' | 'agentSessionId'>): Pick<PromptOptionsAgents, 'installed' | 'flow' | 'onFlowChange'> | undefined {
  const { signedIn = false, modelOptions, modelIdentity, agentSessionId } = p;
  const policy = useSyncExternalStore<AgentFlowPolicy>(subscribe, readPolicy, readPolicy);
  const [installed, setInstalled] = useState<readonly LocalAgentOption[]>([]);
  const product = modelIdentity?.product;
  const tier = useMemo(() => viewerTierFromIdentity(signedIn, product ? { product, canChoose: false } : undefined), [signedIn, product]);
  // The ONE derivation of the own-account ids (`byoIdsOfModelOptions`), the same the Agents tab's plan and the editor's run ports call.
  const facts = useMemo<WebFlowFacts>(() => ({
    tier,
    byoIds: modelOptions ? byoIdsOfModelOptions(modelOptions, undefined, modelIdentity, signedIn) : new Set<string>(),
    // Only models this device runs: `local` also lists hosted login runtimes (Kimi Code) that leave it (`onDeviceModelRefs`).
    localModels: onDeviceModelRefs((modelOptions?.local ?? []).map((model) => model.id)),
  }), [tier, modelOptions, modelIdentity, signedIn]);
  // Noted in a layout effect (never while rendering): it runs before any user-initiated turn, and its cleanup forgets only what this
  // composer noted, on unmount and when the session or the facts change.
  useLayoutEffect(() => (agentSessionId ? noteWebFlowFacts(agentSessionId, facts) : undefined), [agentSessionId, facts]);
  useEffect(() => {
    if (!agentSessionId) return undefined;
    const port = workforceRosterPort(agentSessionId);
    const read = () => { port.list().then(setInstalled, recordedFailure('Reading the app team for the Agents tab', undefined)); };
    read();
    return subscribeWorkforces(read);
  }, [agentSessionId]);
  const runsFlow = signedIn && !!agentSessionId;
  return useMemo(() => (runsFlow ? { installed, flow: policy, onFlowChange: (next: AgentFlowPolicy) => { writeWebAgentFlow(next); } } : undefined), [runsFlow, installed, policy]);
}
