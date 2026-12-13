import { describe, expect, it } from 'vitest';
import { DEFAULT_AGENT_FLOW } from '../agentFlow';
import { NO_ROSTER, readAgentFlowRun, type AgentFlowPorts } from './flowPorts';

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

  it('regression: a roster that cannot be read is reported and the flow still plans', async () => {
    const reports: string[] = [];
    const run = await readAgentFlowRun(ports({ roster: { list: async () => { throw new Error('down'); } } }, reports));
    expect(run.plan.roster).toEqual([]);
    expect(reports.join()).toContain('roster');
  });
});
