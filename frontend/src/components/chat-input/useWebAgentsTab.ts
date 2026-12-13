// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { viewerTierFromIdentity, type AgentFlowPolicy, type LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsAgents } from '@seanhogg/builderforce-brain-ui';
import { noteWebFlowFacts } from '@/lib/agentFlow/webFlowFacts';
import { readWebAgentFlow, watchWebAgentFlow, writeWebAgentFlow } from '@/lib/agentFlow/webAgentFlowSettings';
import { workforceRosterPort } from '@/lib/agentFlow/webWorkforceRoster';
import { subscribeWorkforces } from '@/lib/workforce/browserWorkforces';
import { recordedFailure } from '@/lib/reportError';
import type { ChatInputProps } from './types';

const subscribe = (onChange: () => void) => watchWebAgentFlow(onChange).dispose;

/**
 * The web's Agents tab data: the SAME shared tab the editor shows (brain-ui's AgentsPane) fed with the web's roster (the app's
 * workforce agents running in this tab), the Agent Flow policy stored on this device, and the account tier. It also notes the tier and
 * the own-account model ids for the run (`noteWebFlowFacts`), so the run plans with exactly what the tab showed.
 */
export function useWebAgentsTab(p: Pick<ChatInputProps, 'signedIn' | 'modelOptions' | 'modelIdentity' | 'agentSessionId'>): Pick<PromptOptionsAgents, 'installed' | 'flow' | 'onFlowChange'> | undefined {
  const { signedIn = true, modelOptions, modelIdentity, agentSessionId } = p;
  const policy = useSyncExternalStore<AgentFlowPolicy>(subscribe, readWebAgentFlow, readWebAgentFlow);
  const [installed, setInstalled] = useState<readonly LocalAgentOption[]>([]);
  const product = modelIdentity?.product;
  const tier = useMemo(() => viewerTierFromIdentity(signedIn, product ? { product, canChoose: false } : undefined), [signedIn, product]);
  const byo = modelOptions?.byo;
  useEffect(() => {
    noteWebFlowFacts(tier, new Set((byo ?? []).map((model) => model.id)));
  }, [tier, byo]);
  useEffect(() => {
    if (!agentSessionId) return undefined;
    const port = workforceRosterPort(agentSessionId);
    const read = () => { port.list().then(setInstalled, recordedFailure('Reading the app team for the Agents tab', undefined)); };
    read();
    return subscribeWorkforces(read);
  }, [agentSessionId]);
  return useMemo(() => (signedIn ? { installed, flow: policy, onFlowChange: (next: AgentFlowPolicy) => { writeWebAgentFlow(next); } } : undefined), [signedIn, installed, policy]);
}
