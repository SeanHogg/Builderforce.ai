import { describe, expect, it } from 'vitest';
import { agentIdentities } from '@/lib/sessionAgents/sessionAgentRoster';
import type { CreationFlowNode } from '../CreationNode';
import { canonicalTurnAgents } from './turnParticipants';

const card = (id: string, data: Record<string, unknown>) => ({ id, data: { kind: 'agent', title: id, ...data } }) as unknown as CreationFlowNode;

describe('canonicalTurnAgents', () => {
  it('regression: cards of one agent are one participant, whichever way each names it, and none of them is a draft', () => {
    const cards = [
      card('CFO', { builtinAgent: true, agentRef: 'cfo-t12' }), card('Finance', { resourceId: 'agent:seat:finance' }),
      card('CFO again', { resourceId: 'agent:cfo-t12' }), card('Ada', { resourceId: 'agent:w-1' }),
    ];
    const { agents, objectIds } = canonicalTurnAgents(cards, agentIdentities([], 12));
    expect(agents.map(({ ref, name }) => [ref, name])).toEqual([['cfo-t12', 'CFO'], ['w-1', 'Ada']]);
    expect([...objectIds]).toEqual(['CFO', 'Finance', 'CFO again', 'Ada']);
  });

  it('a card with no agent behind it is not a participant', () => {
    expect(canonicalTurnAgents([card('Idea', {})])).toEqual({ agents: [], objectIds: new Set() });
  });
});
