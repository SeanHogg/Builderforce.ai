import { describe, expect, it, vi } from 'vitest';
import type { Assignment, Workforce, WorkforceOrg } from '@builderforce/agent-workforce';
import { mentionedWorkforceAgents } from '@/lib/canvas/agentMentions';
import { directMentionedAgents } from '@/lib/workforce/workforceAgentControl';
import { directedPrompt } from './directWorkforce';

const org = {
  name: 'Growth', autonomy: 'supervised',
  agents: [{ id: 'research', role: 'Researcher', tools: [], triggers: [] }, { id: 'sales', role: 'Sales Lead', tools: [], triggers: [] }],
} as unknown as WorkforceOrg;

function workforce(assign: Workforce['assign'], assignments: Partial<Assignment>[] = []) {
  return { assign, assignments: () => assignments as Assignment[] };
}
const ok = () => ({ ok: true as const, assignmentId: 'x' });

describe('@agent in Chat → the workforce (directMentionedAgents)', () => {
  it('matches a manifest agent by id or role, spaced or run together', () => {
    expect(mentionedWorkforceAgents('@research find leads', org.agents).map((a) => a.id)).toEqual(['research']);
    expect(mentionedWorkforceAgents('@SalesLead and @Researcher', org.agents).map((a) => a.id)).toEqual(['research', 'sales']);
    expect(mentionedWorkforceAgents('research without a mention', org.agents)).toEqual([]);
  });

  it('@research find X assigns research, as the person', () => {
    const assign = vi.fn(ok);
    const directed = directMentionedAgents('@research find X', org.agents, workforce(assign as never));
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith('research', '@research find X', 'person');
    expect(directed).toEqual([{ agentId: 'research', ok: true, mode: 'assign' }]);
  });

  it('a busy agent is steered: it takes the request after its current work', () => {
    const assign = vi.fn(ok);
    const directed = directMentionedAgents('@research also check Y', org.agents, workforce(assign as never, [{ agentId: 'research', status: 'running' }]));
    expect(assign).toHaveBeenCalledWith('research', '@research also check Y', 'person');
    expect(directed).toEqual([{ agentId: 'research', ok: true, mode: 'steer' }]);
  });

  it('an unknown agent is a no-op', () => {
    const assign = vi.fn(ok);
    expect(directMentionedAgents('@marketing find leads', org.agents, workforce(assign as never))).toEqual([]);
    expect(assign).not.toHaveBeenCalled();
  });

  it('reports a refusal, and the Brain is told who has it', () => {
    const assign = vi.fn((agentId: string) => (agentId === 'research' ? ok() : { ok: false as const, error: 'grants pending' }));
    const directed = directMentionedAgents('@research @sales find leads', org.agents, workforce(assign as never));
    expect(directed).toEqual([{ agentId: 'research', ok: true, mode: 'assign' }, { agentId: 'sales', ok: false, reason: 'grants pending' }]);
    const prompt = directedPrompt('@research @sales find leads', directed);
    expect(prompt).toContain('- research: assigned');
    expect(prompt).toContain('- sales: not assigned (grants pending)');
  });
});
