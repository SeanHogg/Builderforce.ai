import { describe, expect, it } from 'vitest';
import { DEFAULT_AGENT_FLOW } from '../agentFlow';
import { readAgentFlowRun, type AgentFlowPorts, type FlowRosterPort } from './flowPorts';

/** A host with no agents to hand work to: the Brain alone. */
const NO_ROSTER: FlowRosterPort = { list: async () => [] };

function ports(over: Partial<AgentFlowPorts> = {}, reports: string[] = []): AgentFlowPorts {
  return {
    roster: { list: async () => [{ id: 'claude-code', label: 'Claude Code', available: true }] },
    viewerTier: { read: async () => 'paid' },
    byoIds: { read: async () => new Set(['acct/own']) },
    flowSettings: { read: () => DEFAULT_AGENT_FLOW, watch: () => ({ dispose() {} }) },
    report: (what) => { reports.push(what); },
    ...over,
  };
}

describe('readAgentFlowRun', () => {
  it('plans from the roster, tier and settings the host bound', async () => {
    const run = await readAgentFlowRun(ports());
    expect(run.tier).toBe('paid');
    expect(run.spawnable.has('claude-code')).toBe(true);
  });

  it('regression: the run is planned with the byoIds the UI plans with (a Free pin on an own-account model holds)', async () => {
    const run = await readAgentFlowRun(ports({
      roster: NO_ROSTER,
      viewerTier: { read: async () => 'free' },
      flowSettings: { read: () => ({ mode: 'manual', disabled: [], executorModel: { mode: 'model', model: 'acct/own' } }), watch: () => ({ dispose() {} }) },
    }));
    expect(run.plan.executor.model).toEqual({ mode: 'model', model: 'acct/own' });
  });

  it('regression: no roster is the Brain alone, not a failure', async () => {
    const run = await readAgentFlowRun(ports({ roster: NO_ROSTER }));
    expect(run.plan.roster).toEqual([]);
    expect(run.localIds.size).toBe(0);
  });

  it('regression: the on-device models the host names ride the run; a failed read is reported and answers none', async () => {
    const run = await readAgentFlowRun(ports({ localModels: { read: async () => ['local/bfi/a', 'local/bfi/b'] } }));
    expect(run.localModels).toEqual(['local/bfi/a', 'local/bfi/b']);
    const reports: string[] = [];
    const failed = await readAgentFlowRun(ports({ localModels: { read: async () => { throw new Error('probe down'); } } }, reports));
    expect(failed.localModels).toEqual([]);
    expect(reports.join()).toContain('on-device');
  });

  it('regression: a roster that cannot be read is reported and the flow still plans', async () => {
    const reports: string[] = [];
    const run = await readAgentFlowRun(ports({ roster: { list: async () => { throw new Error('down'); } } }, reports));
    expect(run.plan.roster).toEqual([]);
    expect(reports.join()).toContain('roster');
  });
});
