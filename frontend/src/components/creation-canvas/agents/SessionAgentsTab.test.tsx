import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import { publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import { fakeAppSession, OBJECT_ID } from '@/lib/sessionAgents/sessionAgentTestkit';
import type { CanvasBoardBridge } from '../canvasBoardBridge';
import { createSessionAgentServer } from './sessionAgentServer.testkit';

/**
 * The whole path a person takes in the World's Agents tab: pick an agent, describe its work, save it, run it in the session's
 * app, watch it and see the result checked. The API is in memory and the agent's work is the test's.
 */

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
const held = vi.hoisted(() => ({ server: null as unknown, app: null as unknown, showApp: (): void => undefined }));
const server = () => held.server as ReturnType<typeof createSessionAgentServer>;
vi.mock('@/lib/sessionAgentsApi', () => {
  const api = (name: 'agentsApi' | 'runsApi') => new Proxy({}, { get: (_target, key) => (held.server as Record<string, Record<PropertyKey, unknown>>)[name]![key] });
  return { sessionAgentsApi: api('agentsApi'), sessionAgentRunsApi: api('runsApi') };
});
vi.mock('@/lib/sessionAgents/runAgentInRuntime', () => ({
  runAgentInRuntime: (deps: never) => (held.server as { host: (deps: never) => unknown }).host(deps),
}));
vi.mock('../canvasRuntimeContext', () => ({ useCanvasLensScope: () => ({ sessionApp: { app: held.app }, showApp: held.showApp }) }));
const member = vi.hoisted(() => (id: string, name: string, seat: string | null) => ({
  kind: 'agent', id, name, role: null, availability: 'available', avatarUrl: null, seat, domain: null, alwaysOn: false, locked: false,
}) as TeamRosterMember);
const roster = vi.hoisted(() => ({ members: [] as unknown[] }));
vi.mock('@/lib/team/useTeamRoster', () => ({ useTeamRoster: () => roster }));
vi.mock('@/components/llm/ModelSelect', () => ({ ModelSelect: () => null }));
vi.mock('@/components/creation-sessions/SessionScheduleSettings', () => ({ SessionScheduleSettings: () => null }));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => async () => true }));

import { SessionAgentsTab } from './SessionAgentsTab';

const APP = { store: { id: 3 }, nodeId: 'site' };
let count = 0;
let sessionId: string;
let app: ReturnType<typeof fakeAppSession>;

const publish = () => publishActiveRun({ projectId: '3', session: app.session, declined: [], blueprint: null });
const board = (patch: Partial<CanvasBoardBridge> = {}) => ({
  sessionId, title: 'Plan', persistence: 'server', objects: [{ id: OBJECT_ID, data: { kind: 'sticky', title: 'The budget' } }],
  appManifest: null, agentNodes: [], viewer: null, edits: {}, notice: vi.fn(), ...patch,
}) as unknown as CanvasBoardBridge;
const show = (focus?: { agentId?: string; nonce: number }) => render(<SessionAgentsTab board={board()} focus={focus} canRun />);
const next = () => screen.getByTestId('session-agent-next');
const nextSays = (text: string) => waitFor(() => expect(next()).toHaveTextContent(text));
const openCfo = async () => { show(); fireEvent.click(await screen.findByRole('button', { name: /CFO/ })); await screen.findByTestId('session-agent-next'); };
const saveDuty = () => server().agentsApi.save('', {
  agentKind: 'builtin', agentRef: 'seat:finance', name: 'CFO', instructions: 'Check the budget', access: { objects: {}, default: 'ask', askFirst: [] },
  acceptance: [{ id: 'c1', text: 'The budget adds up' }],
});

beforeEach(() => {
  sessionId = `tab-${++count}`;
  held.server = createSessionAgentServer();
  held.app = APP;
  held.showApp = vi.fn();
  roster.members = [member('seat:finance', 'CFO', 'CFO'), member('cto-id', 'CTO', null), member('w-1', 'Ada', null)];
  app = fakeAppSession();
});
afterEach(() => { cleanup(); withdrawActiveRun('3', app.session); });

describe('giving an agent work in a session', () => {
  it('goes from describing to a checked result, one named button at a time', async () => {
    publish();
    server().verdicts.set('The budget adds up', { verdict: 'passed', evidence: [1] });
    await openCfo();
    expect(next()).toHaveTextContent('Describe what CFO does here');
    expect(screen.getByText('Not saved yet')).toHaveAttribute('role', 'status');

    fireEvent.change(screen.getByRole('textbox', { name: 'What CFO does here' }), { target: { value: 'Check the budget' } });
    expect(next()).toHaveTextContent('Save what CFO does here');
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add a check' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Done when, number 1' }), { target: { value: 'The budget adds up' } });

    fireEvent.click(next());
    await nextSays('Run CFO now');
    expect(screen.getByText('Saved')).toBeInTheDocument();

    fireEvent.click(next());
    await nextSays('CFO is working');
    expect(server().isHosting()).toBe(true);
    act(() => server().work({ objectIds: [OBJECT_ID], evidence: true }));
    expect(await screen.findByText(/It is at The budget/)).toBeInTheDocument();

    await act(() => server().finish());
    expect(await screen.findByText('Passed')).toBeInTheDocument();
    expect(screen.getByText(/1 passed, 0 failed, 0 not checked/)).toBeInTheDocument();
    expect(screen.getByText('Evidence: 1 step')).toBeInTheDocument();
    await nextSays('Run CFO again');
  });

  it('regression: what was described is stored, and is there when the panel is opened again', async () => {
    publish();
    await openCfo();
    fireEvent.change(screen.getByRole('textbox', { name: 'What CFO does here' }), { target: { value: 'Check the budget' } });
    fireEvent.click(next());
    await nextSays('Run CFO now');
    expect(server().agents()).toEqual([expect.objectContaining({ agentKind: 'builtin', agentRef: 'seat:finance', instructions: 'Check the budget', access: { objects: {}, default: 'ask', askFirst: [] } })]);
    cleanup();
    await openCfo();
    fireEvent.click(screen.getByRole('tab', { name: 'Describe' }));
    expect(screen.getByRole('textbox', { name: 'What CFO does here' })).toHaveValue('Check the budget');
  });

  it('a save that fails says why and keeps what was typed', async () => {
    server().agentsApi.save = async () => { throw new Error('offline'); };
    await openCfo();
    fireEvent.change(screen.getByRole('textbox', { name: 'What CFO does here' }), { target: { value: 'Check the budget' } });
    fireEvent.click(next());
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    expect(screen.getByRole('textbox', { name: 'What CFO does here' })).toHaveValue('Check the budget');
    expect(next()).toHaveTextContent('Save what CFO does here');
  });
});

describe('the app an agent runs in', () => {
  it('a session without an app says so and offers to make one', async () => {
    held.app = null;
    await saveDuty();
    await openCfo();
    expect(screen.getByText(/this session has no app yet/)).toBeInTheDocument();
    fireEvent.click(next());
    expect(held.showApp).toHaveBeenCalledOnce();
  });

  it('an app that is not running is started, and the agent runs once it is up', async () => {
    await saveDuty();
    await openCfo();
    expect(next()).toHaveTextContent('Start the app and run CFO');
    fireEvent.click(next());
    await nextSays('Starting the app');
    expect(held.showApp).toHaveBeenCalledOnce();
    act(publish);
    await nextSays('CFO is working');
  });
});

describe('a run', () => {
  it('can be steered and stopped while it works', async () => {
    publish();
    await saveDuty();
    await openCfo();
    fireEvent.click(next());
    await nextSays('CFO is working');
    fireEvent.click(await screen.findByRole('button', { name: 'Steer' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Message for CFO' }), { target: { value: 'Only this year' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(/Sent\. CFO reads it/)).toBeInTheDocument();
    expect(server().steered).toEqual(['Only this year']);
  });

  it('regression: a stop the API refused is not shown as stopped', async () => {
    publish();
    await saveDuty();
    server().runsApi.cancel = async () => { throw new Error('offline'); };
    await openCfo();
    fireEvent.click(next());
    await nextSays('CFO is working');
    fireEvent.click(await screen.findByRole('button', { name: 'Stop' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    expect(screen.queryByText('CFO was stopped.')).toBeNull();
  });

  it('regression: one left behind by a reload says it stopped reporting, and can be run again', async () => {
    publish();
    await saveDuty();
    const old = server().addRun('seat:finance', { status: 'unresponsive' });
    await openCfo();
    expect(screen.getByText(/CFO stopped reporting/)).toBeInTheDocument();
    fireEvent.click(next());
    await nextSays('CFO is working');
    expect((await server().runsApi.get('', old.id)).status).toBe('cancelled');
  });

  it('regression: a criterion said to have passed without evidence reads as not checked', async () => {
    publish();
    await saveDuty();
    const checks = [{ criterionId: 'c1', text: 'The budget adds up', verdict: 'passed' as const, reason: null, evidence: [] }];
    server().addRun('seat:finance', { status: 'succeeded', checks, review: { at: new Date().toISOString(), model: 'reviewer', problem: null } });
    await openCfo();
    expect(screen.getByText('Not checked')).toBeInTheDocument();
    expect(screen.queryByText('Passed')).toBeNull();
  });
});

describe('the list of agents', () => {
  it('regression: offers the executives with nothing set up behind them, the CTO included, as the leads', async () => {
    show();
    expect(await screen.findByRole('button', { name: /CTO.*Leads Make/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /CFO.*Leads Measure/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ada.*No job here yet/ })).toBeInTheDocument();
  });

  it('opens on the agent somebody asked for, and again when another is', async () => {
    const view = show({ agentId: 'seat:finance', nonce: 1 });
    expect(await screen.findByRole('region', { name: 'CFO in this session' })).toBeInTheDocument();
    view.rerender(<SessionAgentsTab board={board()} focus={{ agentId: 'w-1', nonce: 2 }} canRun />);
    expect(await screen.findByRole('region', { name: 'Ada in this session' })).toBeInTheDocument();
  });

  it('a draft on this device cannot have working agents, and says what to do', () => {
    render(<SessionAgentsTab board={board({ persistence: 'local' })} canRun />);
    expect(screen.getByText(/Save it to your workspace/)).toBeInTheDocument();
  });

  it('somebody who may not edit can look, and has nothing to press', async () => {
    await saveDuty();
    render(<SessionAgentsTab board={board({ edits: null })} canRun />);
    fireEvent.click(await screen.findByRole('button', { name: /CFO/ }));
    expect(await screen.findByText(/needs edit access/)).toBeInTheDocument();
    expect(screen.queryByTestId('session-agent-next')).toBeNull();
  });
});

it('regression: removing the assignment waits in the shared danger fold, closed, which says what goes', async () => {
  await saveDuty();
  await openCfo();
  const fold = screen.getByRole('button', { name: 'Remove from this session' }).closest('details')!;
  expect(fold.open).toBe(false);
  expect(fold.matches('.bf-iconbar__danger[data-block]')).toBe(true);
  expect(fold.textContent).toContain('What it made in the session stays.');
});

it('the steps are walked with the arrow keys, and the assignment is removed from its danger zone', async () => {
  await saveDuty();
  await openCfo();
  const run = screen.getByRole('tab', { name: 'Run' });
  expect(run).toHaveAttribute('aria-selected', 'true');
  run.focus();
  fireEvent.keyDown(run, { key: 'ArrowRight' });
  expect(screen.getByRole('tab', { name: 'Watch' })).toHaveAttribute('aria-selected', 'true');
  fireEvent.click(screen.getByText('Danger zone'));
  fireEvent.click(screen.getByRole('button', { name: 'Remove from this session' }));
  expect(await screen.findByTestId('session-agent-picker')).toBeInTheDocument();
  expect(server().agents()).toEqual([]);
});
