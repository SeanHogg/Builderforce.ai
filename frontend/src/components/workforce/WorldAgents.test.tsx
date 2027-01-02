import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createGrantGate, type RequestedGrants } from '@builderforce/agent-workforce';
import en from '@/i18n/messages/en.json';
import { publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import type { RunSession } from '@/lib/runTarget/runTarget';

/**
 * The shared Agents tab opened from HQ launches the app, reviews grants, starts the team and publishes its events.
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

import { useWorldWorkforce } from './useWorldWorkforce';
import { WorkforceEvents } from './WorkforceEvents';
import type { LaunchedWorkforce } from '@/lib/workforce/tabWorkforces';

function WorldAgents({ sessionId, agentId }: { sessionId: string; agentId: string }) {
  return useWorldWorkforce('7', sessionId, agentId).controls;
}

const GRANTS: RequestedGrants = {
  name: 'growth', autonomy: 'supervised', alwaysApprove: [], sources: [], externalActions: [], ceiling: {},
  agents: [{ id: 'research', role: 'research', lead: false, executive: false, tools: ['knowledge.search', 'crm.update'], externalTools: ['crm.update'], budget: {} }],
};

function workforce(approvals: Array<{ id: string; agentId: string; tool: string; reason: string }> = []) {
  return {
    events: { history: () => [{ type: 'workforce.started', name: 'team', autonomy: 'supervised', agents: ['research'], seq: 1, ts: 1 }], subscribe: () => () => undefined },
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
    render(<WorldAgents sessionId="room" agentId="research" />);
    fireEvent.click(screen.getByRole('button', { name: 'Launch the agents' }));
    expect(playSession).toHaveBeenCalledWith('7', expect.any(Function), { acceptHeld: true });
    expect(launchWorkforce).not.toHaveBeenCalled();
  });

  it('says to run the app first when no run can host its agents', () => {
    render(<WorldAgents sessionId="room" agentId="research" />);
    expect(screen.getByText('Run the app from its preview to launch its agents here.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('regression: a card that does not hold this tab\'s runtime says another app runs here', () => {
    const session = { targetId: 'browser', services: () => [{ id: 'web', label: 'web', state: 'live', previewable: true }], onState: () => () => undefined } as unknown as RunSession;
    const CardAgents = () => useWorldWorkforce('7', 'room', 'research', true, 'a').controls;
    publishActiveRun({ projectId: '7', siteId: 'b', session, declined: [], blueprint: null });
    try {
      render(<CardAgents />);
      expect(screen.getByText(en.roomAgents.workforceElsewhere)).toBeInTheDocument();
    } finally {
      withdrawActiveRun('7', session);
    }
  });

  it('regression: the grant review is answered from the room, and the team can start once it is active', async () => {
    const gate = createGrantGate(GRANTS);
    room.launched = { org: { name: 'team', budget: {}, departments: [], agents: [{ id: 'research' }] }, workforce: workforce(), grants: gate };
    render(<WorldAgents sessionId="room" agentId="research" />);
    expect(screen.getByText(/knowledge.search/)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Review what this workforce asks for' })).getByText('Supervised')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Accept and activate' }));
    expect(gate.state()).toBe('accepted');
    expect(await screen.findByRole('button', { name: 'Start the workforce' })).toBeInTheDocument();
  });

  it('a declined review leaves nothing to do', async () => {
    const gate = createGrantGate(GRANTS);
    room.launched = { org: { name: 'team', budget: {}, departments: [], agents: [{ id: 'research' }] }, workforce: workforce(), grants: gate };
    render(<WorldAgents sessionId="room" agentId="research" />);
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(await screen.findByText('Declined: nothing was started.')).toBeInTheDocument();
  });

  it('regression: the agent opened from HQ can start the team in World', () => {
    const active = workforce();
    room.launched = { org: { name: 'team', budget: {}, departments: [], agents: [{ id: 'research' }] }, workforce: active };
    render(<WorldAgents sessionId="room" agentId="research" />);
    fireEvent.click(screen.getByRole('button', { name: 'Start the workforce' }));
    expect(active.kickoff).toHaveBeenCalledOnce();
  });

  it('regression: a person publishes a subscribed event from the station', () => {
    const publish = vi.fn(() => ({ ok: true }));
    room.launched = { org: { name: 'team', budget: {}, departments: [], agents: [{ id: 'research', triggers: [{ event: 'draft.ready' }] }] }, workforce: { ...workforce(), publish } };
    render(<WorldAgents sessionId="room" agentId="research" />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'Draft reviewed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish draft.ready' }));
    expect(publish).toHaveBeenCalledWith('draft.ready', 'Draft reviewed');
  });

  it('shows no events for an agent the launched workforce does not run', () => {
    room.launched = { org: { name: 'team', budget: {}, departments: [], agents: [{ id: 'sales' }] }, workforce: workforce() };
    const { container } = render(<WorkforceEvents launched={room.launched as LaunchedWorkforce} agentId="research" />);
    expect(container).toBeEmptyDOMElement();
  });
});
