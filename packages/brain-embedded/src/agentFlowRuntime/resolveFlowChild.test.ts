import { describe, expect, it, vi } from 'vitest';
import type { AgentFlowPolicy } from '../agentFlow';
import type { LocalAgentOption } from '../localAgents';
import { createAgentFlowRun } from './flowRun';
import { resolveFlowChild, type FlowWho } from './resolveFlowChild';

const agent = (id: string, available = true): LocalAgentOption => ({ id, label: id, available });
const AUTO: AgentFlowPolicy = { mode: 'auto', disabled: [] };
const clone = async (): Promise<FlowWho<{ name: string }>> => ({ ok: true, onOtherAgent: false, name: 'clone' });

describe('resolveFlowChild', () => {
  it('regression: an agent the person turned off is refused before anything is resolved', async () => {
    const run = createAgentFlowRun([agent('claude-code'), agent('codex')], { mode: 'auto', disabled: ['codex'] }, 'paid');
    const resolveWho = vi.fn(clone);
    const out = await resolveFlowChild(run, 'review', 'codex', undefined, resolveWho);
    expect(out.ok).toBe(false);
    expect(resolveWho).not.toHaveBeenCalled();
  });

  it('regression: the role plan refuses an agent holding both roles', async () => {
    const run = createAgentFlowRun([agent('claude-code'), agent('codex')], AUTO, 'paid');
    const out = await resolveFlowChild(run, 'review', 'claude-code', undefined, clone);
    expect(out.ok).toBe(false);
  });

  it('regression: a role with no model is staffed by a roster agent, and the host resolves THAT name', async () => {
    const run = createAgentFlowRun([agent('claude-code'), agent('codex')], { mode: 'manual', disabled: [], executor: 'builderforce' }, 'signedOut');
    const resolveWho = vi.fn(async (name: string): Promise<FlowWho<{ name: string }>> => ({ ok: true, onOtherAgent: true, name }));
    const out = await resolveFlowChild(run, 'code', '', undefined, resolveWho);
    expect(resolveWho).toHaveBeenCalledWith('codex');
    expect(out).toMatchObject({ ok: true, name: 'codex' });
    expect(out.ok && out.flowModel).toBeUndefined();
  });

  it('a clone carries the plan model fields; a child on another agent carries none', async () => {
    const run = createAgentFlowRun([], AUTO, 'signedOut');
    const asClone = await resolveFlowChild(run, 'review', '', 'local/bfi/judge', clone);
    expect(asClone).toMatchObject({ ok: true, flowModel: { selection: { mode: 'model', model: 'local/bfi/judge' } } });
    const onAgent = await resolveFlowChild(run, 'review', '', 'local/bfi/judge', async () => ({ ok: true, onOtherAgent: true }));
    expect(onAgent.ok && onAgent.flowModel).toBeUndefined();
  });

  it("the host's own refusal passes through", async () => {
    const run = createAgentFlowRun([], AUTO, 'paid');
    expect(await resolveFlowChild(run, 'code', '', undefined, async () => ({ ok: false, error: 'no such agent' }))).toEqual({ ok: false, error: 'no such agent' });
  });
});
