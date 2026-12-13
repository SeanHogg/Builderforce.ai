import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createGrantGate, type RequestedGrants } from '@builderforce/agent-workforce';

/**
 * The workforce from an agent's station in the 3D room: launch the app's agents, accept what they ask for, start the
 * team, and answer this agent's approvals, without leaving the room. Every action reaches the one workforce.
 */

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const room = vi.hoisted(() => ({ launched: undefined as unknown, run: undefined as unknown }));
const launchWorkforce = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => ({ ok: false, code: 'no-model' })));
const playSession = vi.hoisted(() => vi.fn((..._args: unknown[]) => ({ played: Promise.resolve(undefined), started: Promise.resolve(undefined), cancel: () => undefined })));
vi.mock('@/lib/workspace/workspacePlay', () => ({ playSession }));
vi.mock('@/lib/workforce/roomWorkforce', () => ({
  roomProjectOf: () => '7',
  roomWorkforceFor: () => room.launched,
  roomLaunchRun: () => room.run,
}));
vi.mock('@/lib/workforce/tabWorkforces', () => ({
  launchWorkforce,
  subscribeWorkforces: () => () => undefined,
}));

import { AgentWorkforceSection } from './AgentWorkforceSection';

const GRANTS: RequestedGrants = {
  name: 'growth', autonomy: 'supervised', alwaysApprove: [], sources: [], externalActions: [], ceiling: {},
  agents: [{ id: 'research', role: 'research', lead: false, executive: false, tools: ['knowledge.search', 'crm.update'], externalTools: ['crm.update'], budget: {} }],
};

function workforce(approvals: Array<{ id: string; agentId: string; tool: string; reason: string }> = []) {
  return {
    events: { subscribe: () => () => undefined },
    approvals: () => approvals,
    resolveApproval: vi.fn(() => true),
    kickoff: vi.fn(() => ({ ok: true as const, assignmentId: 'a1' })),
  };
}

afterEach(() => {
  room.launched = undefined;
  room.run = undefined;
  launchWorkforce.mockClear();
  playSession.mockClear();
});

describe('the workforce at an agent\'s station', () => {
  it('plays the app\'s agents in the run that declares them (the one Play, run as it is)', () => {
    const session = { id: 's' };
    room.run = { projectId: '7', session };
    render(<AgentWorkforceSection sessionId="room" agentId="research" />);
    fireEvent.click(screen.getByRole('button', { name: 'Launch the agents' }));
    expect(playSession).toHaveBeenCalledWith('7', expect.any(Function), { acceptHeld: true });
    expect(launchWorkforce).not.toHaveBeenCalled();
  });

  it('says to run the app first when no run can host its agents', () => {
    render(<AgentWorkforceSection sessionId="room" agentId="research" />);
    expect(screen.getByText('Run the app from its preview to launch its agents here.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('regression: the grant review is answered from the room, and the team can start once it is active', async () => {
    const gate = createGrantGate(GRANTS);
    room.launched = { org: { agents: [{ id: 'research' }] }, workforce: workforce(), grants: gate };
    render(<AgentWorkforceSection sessionId="room" agentId="research" />);
    expect(screen.getByText('knowledge.search, crm.update')).toBeInTheDocument();
    expect(screen.getByText('Supervised')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Accept and activate' }));
    expect(gate.state()).toBe('accepted');
    expect(await screen.findByRole('button', { name: 'Start the workforce' })).toBeInTheDocument();
  });

  it('a declined review leaves nothing to do', () => {
    const gate = createGrantGate(GRANTS);
    room.launched = { org: { agents: [{ id: 'research' }] }, workforce: workforce(), grants: gate };
    render(<AgentWorkforceSection sessionId="room" agentId="research" />);
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(screen.getByText('Declined: nothing was started.')).toBeInTheDocument();
  });

  it('answers only this agent\'s approvals, and starts the team', () => {
    const active = workforce([
      { id: 'ap-1', agentId: 'research', tool: 'crm.update', reason: 'Update the lead' },
      { id: 'ap-2', agentId: 'sales', tool: 'email.send', reason: 'Send it' },
    ]);
    room.launched = { org: { agents: [{ id: 'research' }, { id: 'sales' }] }, workforce: active };
    render(<AgentWorkforceSection sessionId="room" agentId="research" />);
    expect(screen.getByText('research asks to run crm.update')).toBeInTheDocument();
    expect(screen.queryByText(/email\.send/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(active.resolveApproval).toHaveBeenCalledWith('ap-1', true);
    fireEvent.click(screen.getByRole('button', { name: 'Start the workforce' }));
    expect(active.kickoff).toHaveBeenCalled();
    expect(screen.getByText('The team lead has the objectives: the team is starting.')).toBeInTheDocument();
  });

  it('regression: a person publishes a subscribed event from the station', () => {
    const publish = vi.fn(() => ({ ok: true }));
    room.launched = { org: { agents: [{ id: 'research', triggers: [{ event: 'draft.ready' }] }] }, workforce: { ...workforce(), publish } };
    render(<AgentWorkforceSection sessionId="room" agentId="research" />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'Draft reviewed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish draft.ready' }));
    expect(publish).toHaveBeenCalledWith('draft.ready', 'Draft reviewed');
  });

  it('shows nothing for an agent the launched workforce does not run', () => {
    room.launched = { org: { agents: [{ id: 'sales' }] }, workforce: workforce() };
    const { container } = render(<AgentWorkforceSection sessionId="room" agentId="research" />);
    expect(container).toBeEmptyDOMElement();
  });
});
