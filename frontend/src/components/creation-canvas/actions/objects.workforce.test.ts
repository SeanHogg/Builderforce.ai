import { describe, expect, it, vi } from 'vitest';
import type { CanvasActionContext } from './context';
import { canvasObjectActions } from './objects';
import { appAgentRedirect, isWorkforceRequest, workforceToolRedirect } from './workforceRedirect';
import { resolveAgentStatus } from '../agentStatus';
import { type CanvasTurnScope, newCanvasTurnScope } from '@/lib/canvasTurnScope';

function harness(prompt = '', scope: CanvasTurnScope | null = newCanvasTurnScope(), hasApp = false) {
  const added: Array<{ data: Record<string, unknown> }> = [];
  const ctx = {
    canEdit: true,
    persistence: 'server',
    inFlightRequestRef: { current: prompt },
    turnScopeRef: { current: scope },
    measurementGate: () => null,
    hasApp: () => hasApp,
    localizedTourDefaults: () => ({}),
    nodes: () => [],
    effectiveSelectedIds: () => [],
    stage: {
      nodes: () => [],
      createObject: (kind: string) => ({ id: `n-${kind}`, type: 'creation', position: { x: 0, y: 0 }, data: { kind, title: 'New agent', status: 'Needs setup', personality: '', instructions: '' } }),
      addObject: (_label: string, node: { data: Record<string, unknown> }) => { added.push(node); },
      object: () => undefined,
    },
    t: (key: string) => key,
  } as unknown as CanvasActionContext;
  const tool = canvasObjectActions(ctx).find((action) => action.name === 'canvas_add_object')!;
  return { run: (args: Record<string, unknown>) => tool.run(args as never) as Record<string, unknown>, added, tool, scope };
}

describe('isWorkforceRequest', () => {
  it('regression: matches workforce phrases, not a bare "agents"', () => {
    for (const text of ['create an agent workforce', 'build an AI workforce', 'make an agent team', 'an AI crew', 'a team of agents', 'set up AI agents', 'create AI agents for sales', 'create three agents', 'add 6 agents']) {
      expect(isWorkforceRequest(text), text).toBe(true);
    }
    for (const text of ['add a Marketing team card', 'add a team card for our AI agents vendor', 'list the agents on the board', 'add an agent called Ada', 'create agents', '']) {
      expect(isWorkforceRequest(text), text).toBe(false);
    }
  });
});

describe('workforceToolRedirect', () => {
  it('redirects a roster-less team and any agent card on a workforce request, but not a single plain agent', () => {
    expect(workforceToolRedirect('team', {}, 'create an agent workforce').redirect).toContain('canvas_add_agent_team');
    expect(workforceToolRedirect('team', { participants: ['Ana'] }, 'create an agent workforce').redirect).toBeUndefined();
    expect(workforceToolRedirect('agent', { role: 'SEO' }, 'create an agent workforce').redirect).toContain('canvas_add_agent_team');
    expect(workforceToolRedirect('agent', { role: 'SEO' }, 'add an agent called Ada').redirect).toBeUndefined();
  });

  it('regression: an agent card carrying only personality/instructions is redirected on a workforce request too', () => {
    expect(workforceToolRedirect('agent', { personality: 'Kind' }, 'create an AI crew').redirect).toContain('canvas_add_agent_team');
    expect(workforceToolRedirect('agent', { instructions: 'Answer.' }, 'make a team of agents').redirect).toContain('canvas_add_agent_team');
  });

  it('regression: a team card is not redirected by a bare "agents" in the request', () => {
    expect(workforceToolRedirect('team', {}, 'show the agents on the Marketing team').redirect).toBeUndefined();
    expect(workforceToolRedirect('team', {}, 'add a Marketing team card').redirect).toBeUndefined();
  });

  it('regression: after canvas_add_agent_team failed this turn, the card goes through with a warning naming the failure', () => {
    const routing = workforceToolRedirect('agent', {}, 'create an agent workforce', 'The ide kit conflicts with this app.');
    expect(routing.redirect).toBeUndefined();
    expect(routing.warning).toContain('The ide kit conflicts with this app.');
    expect(routing.warning).toContain('canvas_add_agent_team');
  });
});

describe('canvas_add_object', () => {
  it('regression: a team request is redirected to canvas_add_agent_team instead of building cards', () => {
    const { run, added } = harness('create an agent workforce');
    const result = run({ kind: 'team', title: 'Growth team' });
    expect(String(result.error)).toContain('canvas_add_agent_team');
    expect(added).toHaveLength(0);
  });

  it('regression: a workforce agent card is redirected, a lone agent card is still created', () => {
    expect(String(harness('create an agent workforce').run({ kind: 'agent', title: 'SEO', fields: { role: 'SEO lead' } }).error)).toContain('canvas_add_agent_team');
    const lone = harness('add an agent');
    expect(lone.run({ kind: 'agent', title: 'Ada', fields: { instructions: 'Answer questions.' } })).toMatchObject({ ok: true });
  });

  it('regression: once canvas_add_agent_team failed this turn the redirect steps aside and the result carries the warning', () => {
    const scope = newCanvasTurnScope();
    scope.failedTools.set('canvas_add_agent_team', 'The ide kit conflicts with this app.');
    const { run, added } = harness('create an agent workforce', scope);
    const result = run({ kind: 'agent', title: 'SEO', fields: { instructions: 'Audit the site.' } });
    expect(result).toMatchObject({ ok: true });
    expect(String(result.workforceWarning)).toContain('The ide kit conflicts with this app.');
    expect(added).toHaveLength(1);
  });

  it('regression: with no turn scope (outside a turn) the redirect still fires and nothing throws', () => {
    const { run, added } = harness('create an agent workforce', null);
    expect(String(run({ kind: 'team', title: 'Growth team' }).error)).toContain('canvas_add_agent_team');
    expect(added).toHaveLength(0);
  });

  it('regression: dropped keys are reported with the accepted fields, and aliases persist', () => {
    const { run, added } = harness('add an agent');
    const result = run({ kind: 'agent', title: 'Ada', fields: { role: 'Writer', skills: ['edit', 'draft'], bio: 'Careful.', favouriteColour: 'blue', instructions: 'Write.' } });
    expect(result.ok).toBe(true);
    expect(result.droppedFields).toEqual(['favouriteColour', 'skills']);
    expect(result.acceptedFields).toEqual(expect.arrayContaining(['instructions', 'personality']));
    expect(String(result.warning)).toContain('favouriteColour');
    expect(added[0]!.data.personality).toBe('Writer\n\nCareful.');
    expect(added[0]!.data.instructions).toBe('Write.');
  });

  it('regression: the derived status is read, not stored: an agent with instructions reads Ready while its data is untouched', () => {
    const { run, added } = harness('add an agent');
    run({ kind: 'agent', title: 'Ada', fields: { instructions: 'Write.' } });
    expect(added[0]!.data.status).toBe('Needs setup');
    expect(resolveAgentStatus(added[0]!.data)).toBe('Ready');
  });

  it('regression: the description no longer claims unknown fields are rejected, and names the accepted ones', () => {
    const { tool } = harness();
    const text = JSON.stringify(tool);
    expect(text).not.toContain('Unknown or sensitive fields are rejected');
    expect(text).toContain('personality');
    expect(text).toContain('canvas_add_agent_team');
    vi.restoreAllMocks();
  });
});

describe('canvas_add_object reads the in-flight request, not the composer draft', () => {
  it('regression: the redirect fires from inFlightRequestRef (the draft is already empty by then)', () => {
    // The composer draft is cleared when a turn starts; only the in-flight request text carries the ask.
    const { run, added } = harness('create an agent workforce');
    expect(String(run({ kind: 'team', title: 'Growth team' }).error)).toContain('canvas_add_agent_team');
    expect(added).toHaveLength(0);
  });

  it('regression: "add a Marketing team card" with no participants is NOT redirected', () => {
    const { run, added } = harness('add a Marketing team card');
    expect(run({ kind: 'team', title: 'Marketing', fields: { summary: 'The people who run marketing.' } })).toMatchObject({ ok: true });
    expect(added).toHaveLength(1);
  });
});

describe('one agent on a board with an app is a manifest agent (Agent World C2)', () => {
  it('appAgentRedirect: an agent with an app goes to the agent-team tool as one agent; no app, or another kind, is untouched', () => {
    expect(appAgentRedirect('agent', true).redirect).toContain('canvas_add_agent_team');
    expect(appAgentRedirect('agent', true).redirect).toContain('agent { id, role, brief }');
    expect(appAgentRedirect('agent', false)).toEqual({});
    expect(appAgentRedirect('team', true)).toEqual({});
    const fallback = appAgentRedirect('agent', true, 'The helpdesk team conflicts with this app.');
    expect(fallback.redirect).toBeUndefined();
    expect(fallback.warning).toContain('The helpdesk team conflicts with this app.');
  });

  it('canvas_add_object: kind agent is redirected when the board has an app, and is still a card when it has none', () => {
    const withApp = harness('add an agent called Ada', newCanvasTurnScope(), true);
    expect(String(withApp.run({ kind: 'agent', title: 'Ada', fields: { instructions: 'Answer.' } }).error)).toContain('canvas_add_agent_team');
    expect(withApp.added).toHaveLength(0);
    const noApp = harness('add an agent called Ada');
    expect(noApp.run({ kind: 'agent', title: 'Ada', fields: { instructions: 'Answer.' } })).toMatchObject({ ok: true });
    expect(noApp.added).toHaveLength(1);
  });
});
