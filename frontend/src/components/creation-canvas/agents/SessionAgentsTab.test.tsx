import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DockedBrainProvider } from '@/lib/brain/dockedBrain';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import { publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import { fakeAppSession, OBJECT_ID, runStep } from '@/lib/sessionAgents/sessionAgentTestkit';
import { reportSiteRun, resetSiteRuns } from '@/lib/workspace/siteRunRegistry';
import { endStart, startFailureOf } from '@/lib/sessionAgents/tabRuns';
import { cardAddress, useWorkspaceCommands } from '@/lib/workspace/workspaceCommands';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';
import type { CanvasBoardBridge } from '../canvasBoardBridge';
import { HostWorldProvider } from '../hostWorld/hostWorldContext';
import { hostWorldPorts } from '../testing/hostWorldPorts';
import { createSessionAgentServer } from './sessionAgentServer.testkit';

/**
 * The whole path a person takes in the World's Agents tab: pick an agent, describe its work, save it, run it in the session's
 * app, watch it and see the result checked. The API is in memory and the agent's work is the test's.
 */

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
const held = vi.hoisted(() => ({ server: null as unknown, app: null as unknown, showApp: (): void => undefined, startNewApp: (): void => undefined }));
const server = () => held.server as ReturnType<typeof createSessionAgentServer>;
vi.mock('@/lib/sessionAgentsApi', () => {
  const api = (name: 'agentsApi' | 'runsApi') => new Proxy({}, { get: (_target, key) => (held.server as Record<string, Record<PropertyKey, unknown>>)[name]![key] });
  return { sessionAgentsApi: api('agentsApi'), sessionAgentRunsApi: api('runsApi') };
});
vi.mock('@/lib/sessionAgents/runAgentInRuntime', () => ({
  runAgentInRuntime: (deps: never) => (held.server as { host: (deps: never) => unknown }).host(deps),
}));
vi.mock('../canvasRuntimeContext', () => ({ useCanvasLensScope: () => ({ sessionApp: { app: held.app, startNewApp: held.startNewApp }, showApp: held.showApp }) }));
const member = vi.hoisted(() => (id: string, name: string, seat: string | null) => ({
  kind: 'agent', id, name, role: null, availability: 'available', avatarUrl: null, seat, domain: null, alwaysOn: false, locked: false,
}) as TeamRosterMember);
const roster = vi.hoisted(() => ({ members: [] as unknown[] }));
vi.mock('@/lib/team/useTeamRoster', () => ({ useTeamRoster: () => roster }));
vi.mock('@/components/llm/ModelSelect', () => ({ ModelSelect: () => null }));
vi.mock('@/components/creation-sessions/SessionScheduleSettings', () => ({ SessionScheduleSettings: () => null }));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => async () => true }));
const draft = vi.hoisted(() => ({ hasAccount: true, requireAccount: vi.fn(), save: vi.fn(async (_action: string): Promise<string | null> => null) }));
vi.mock('../chrome/canvasSessionContext', () => ({
  useCanvasSessionFacts: () => ({ requireAccount: draft.requireAccount }),
  useCanvasSessionControls: () => ({ hasAccount: draft.hasAccount, claimingDraft: false, setClaimingDraft: () => undefined }),
}));
vi.mock('../hooks/useSaveDraftSession', () => ({ useSaveDraftSession: () => draft.save }));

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
  held.startNewApp = vi.fn();
  roster.members = [member('seat:finance', 'CFO', 'CFO'), member('cto-t12', 'CTO', null), member('w-1', 'Ada', null)];
  app = fakeAppSession();
  draft.hasAccount = true;
  draft.requireAccount.mockClear();
  draft.save.mockClear();
});
afterEach(() => { cleanup(); withdrawActiveRun('3', app.session); resetSiteRuns(); });

describe('giving an agent work in a session', () => {
  it('goes from describing to a checked result, one named button at a time', async () => {
    publish();
    server().verdicts.set('The budget adds up', { verdict: 'passed', evidence: [1] });
    await openCfo();
    expect(next()).toHaveTextContent('Describe what CFO does here');
    expect(await screen.findByText('Nothing described yet')).toHaveAttribute('role', 'status');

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

  it('regression: an assignment stored under the agent\'s other ref is the one opened and saved, with its limits', async () => {
    const access = { objects: { [OBJECT_ID]: 'none' as const }, default: 'read' as const, askFirst: [] };
    await server().agentsApi.save('', { agentKind: 'workforce', agentRef: 'cfo-t12', name: 'CFO', instructions: 'Check the budget', access, acceptance: [] });
    // The roster was read before the seat was filled; the figure somebody pressed has that ref too.
    show({ agentId: 'seat:finance', nonce: 1 });
    fireEvent.click(await screen.findByRole('tab', { name: 'Describe' }));
    const does = screen.getByRole('textbox', { name: 'What CFO does here' });
    expect(does).toHaveValue('Check the budget');
    fireEvent.change(does, { target: { value: 'Check it twice' } });
    fireEvent.click(next());
    await waitFor(() => expect(server().agents()).toEqual([expect.objectContaining({ agentRef: 'cfo-t12', instructions: 'Check it twice', access })]));
    cleanup();
    show();
    expect(await screen.findAllByRole('button', { name: /CFO/ })).toHaveLength(1);
  });

  it('a save that fails says why and keeps what was typed', async () => {
    await openCfo();
    server().agentsApi.save = async () => { throw new Error('offline'); };
    fireEvent.change(screen.getByRole('textbox', { name: 'What CFO does here' }), { target: { value: 'Check the budget' } });
    fireEvent.click(next());
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    expect(screen.getByRole('textbox', { name: 'What CFO does here' })).toHaveValue('Check the budget');
    expect(next()).toHaveTextContent('Save what CFO does here');
  });
});

describe('giving it a task', () => {
  const inChat = (seed: (text: string) => void, canEdit = true) => render(
    <DockedBrainProvider reveal={() => undefined} seed={seed}>
      <SessionAgentsTab board={board(canEdit ? {} : { edits: null })} canRun={canEdit} />
    </DockedBrainProvider>,
  );

  it('regression: it opens the session\'s chat with the agent named, and sends nothing', async () => {
    const seed = vi.fn();
    await saveDuty();
    inChat(seed);
    fireEvent.click(await screen.findByRole('button', { name: /CFO/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Give it a task' }));
    expect(seed).toHaveBeenCalledExactlyOnceWith('@CFO ');
    expect(screen.getByTestId('session-agent-panel')).toBeInTheDocument();
  });

  it('regression: in a World its host draws, the host is told which agent the draft names, so it joins that chat', async () => {
    const seed = vi.fn(), ports = hostWorldPorts();
    await saveDuty();
    render(
      <HostWorldProvider ports={ports} world={initialWorld()} log={emptyReplayLog()}>
        <DockedBrainProvider reveal={() => undefined} seed={seed}><SessionAgentsTab board={board()} canRun /></DockedBrainProvider>
      </HostWorldProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /CFO/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Give it a task' }));
    expect(ports.askBrain).toHaveBeenCalledExactlyOnceWith('@CFO ', true, { ref: 'seat:finance', kind: 'builtin' });
    expect(seed).not.toHaveBeenCalled();
  });

  it('with no chat beside the World, or to somebody who may only look, it is not offered', async () => {
    await saveDuty();
    await openCfo();
    expect(screen.queryByTestId('session-agent-task')).toBeNull();
    cleanup();
    inChat(vi.fn(), false);
    fireEvent.click(await screen.findByRole('button', { name: /CFO/ }));
    expect(await screen.findByTestId('session-agent-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('session-agent-task')).toBeNull();
  });

  it('regression: a registered agent, which answers nobody in the chat, is not offered a task there', async () => {
    await server().agentsApi.save('', { agentKind: 'registered', agentRef: 'r-9', name: 'Scout', instructions: 'Watch the market' });
    inChat(vi.fn());
    fireEvent.click(await screen.findByRole('button', { name: /Scout/ }));
    // Its work is saved and may be changed here; only the chat is no way to reach it.
    expect(await screen.findByTestId('session-agent-next')).toBeInTheDocument();
    expect(screen.queryByTestId('session-agent-task')).toBeNull();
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

  it('regression: an app that was stopped is told to start, and the agent comes back in front once it has', async () => {
    const told = vi.fn(), openWorldAgent = vi.fn();
    // A copy of the card holds the same project: only this card is told.
    held.app = { ...APP, nodeId: 'told' };
    const workspace = renderHook(() => useWorkspaceCommands(cardAddress('told'), told));
    await saveDuty();
    render(<SessionAgentsTab board={board({ openWorldAgent })} canRun />);
    fireEvent.click(await screen.findByRole('button', { name: /CFO/ }));
    fireEvent.click(await screen.findByTestId('session-agent-next'));
    await nextSays('Starting the app');
    expect(told).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'run' }));
    expect(openWorldAgent).not.toHaveBeenCalled();
    act(publish);
    await nextSays('CFO is working');
    expect(openWorldAgent).toHaveBeenCalledExactlyOnceWith('seat:finance', { onlyFrom: 'app' });
    workspace.unmount();
  });

  it('regression: an app with no application manifest can host an agent once it is up', async () => {
    await saveDuty();
    await openCfo();
    fireEvent.click(next());
    await nextSays('Starting the app');
    act(() => reportSiteRun('site', 'live'));
    await nextSays('CFO is working');
  });

  it('regression: an app of a kind that never runs as an app is said so at once, and nothing offers to start it', async () => {
    held.app = { ...APP, modality: 'voice' };
    await saveDuty();
    await openCfo();
    expect(next()).toHaveTextContent('Make an app CFO can run in');
    expect(screen.getByText(/never runs as an app/)).toBeInTheDocument();
    expect(held.showApp).not.toHaveBeenCalled();
    fireEvent.click(next());
    expect(held.startNewApp).toHaveBeenCalledOnce();
    expect(held.showApp).toHaveBeenCalledOnce();
  });

  it('regression: the wait for the app can be cancelled, which is no failure and brings nothing to the front', async () => {
    const openWorldAgent = vi.fn();
    await saveDuty();
    render(<SessionAgentsTab board={board({ openWorldAgent })} canRun />);
    fireEvent.click(await screen.findByRole('button', { name: /CFO/ }));
    fireEvent.click(await screen.findByTestId('session-agent-next'));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await nextSays('Start the app and run CFO');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    act(publish);
    await nextSays('Run CFO now');
    expect(server().isHosting()).toBe(false);
    expect(openWorldAgent).not.toHaveBeenCalled();
  });

  it('regression: a start that failed while the app covered the panel is what the panel says, not the run before it', async () => {
    await saveDuty();
    const checks = [{ criterionId: 'c1', text: 'The budget adds up', verdict: 'passed' as const, reason: null, evidence: [1] }];
    server().addRun('seat:finance', { status: 'succeeded', checks, review: { at: new Date().toISOString(), model: 'reviewer', problem: null } });
    await openCfo();
    expect(screen.getByText('Validated')).toBeInTheDocument();
    fireEvent.click(next());
    await nextSays('Starting the app');
    cleanup();
    const { start } = server().runsApi;
    server().runsApi.start = async () => { throw new Error('offline'); };
    publish();
    await waitFor(() => expect(startFailureOf(sessionId, 'seat:finance')).not.toBeNull());

    await openCfo();
    expect(screen.getByText('Did not start')).toHaveAttribute('role', 'status');
    expect(screen.queryByText('Validated')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Run' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('offline');

    server().runsApi.start = start;
    fireEvent.click(next());
    await nextSays('CFO is working');
    expect(screen.queryByText('Did not start')).toBeNull();
  });
});

describe('a run', () => {
  it('regression: the panel says it runs in the agent runtime, what it changed, and that it was validated', async () => {
    publish();
    server().verdicts.set('The budget adds up', { verdict: 'passed', evidence: [1] });
    await saveDuty();
    await openCfo();
    expect(screen.getByText('Saved')).toHaveAttribute('role', 'status');
    fireEvent.click(next());
    expect(await screen.findByText('Running in the agent runtime')).toHaveAttribute('role', 'status');
    act(() => server().work({ objectIds: [OBJECT_ID], wrote: true, evidence: true }));
    expect(await screen.findByText('It changed 1 object: The budget')).toBeInTheDocument();
    await act(() => server().finish());
    expect(await screen.findByText('Validated')).toHaveAttribute('role', 'status');
    expect(screen.getByText('It changed 1 object: The budget')).toBeInTheDocument();
  });

  it('regression: a failed run says so, with its reason', async () => {
    publish();
    await saveDuty();
    server().addRun('seat:finance', { status: 'failed', error: 'The model gave no answer' });
    await openCfo();
    expect(screen.getByText('Run failed')).toHaveAttribute('role', 'status');
    expect(screen.getByText('The model gave no answer')).toBeInTheDocument();
    expect(screen.getByText('It changed nothing in the session.')).toBeInTheDocument();
  });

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

  const judged = (verdict: 'passed' | 'failed') => ({
    status: 'succeeded' as const, review: { at: '2026-01-01T00:03:00.000Z', model: 'reviewer', problem: null },
    checks: [{ criterionId: 'c1', text: 'The budget adds up', verdict, reason: 'The budget was not touched', evidence: [1] }],
  });

  it('regression: changes that wait for an answer are what the result says, never "changed nothing" or "did not pass"', async () => {
    publish();
    const openWorldAgent = vi.fn();
    await saveDuty();
    server().ask(server().addRun('seat:finance', judged('failed')));
    render(<SessionAgentsTab board={board({ openWorldAgent })} canRun />);
    fireEvent.click(await screen.findByRole('button', { name: /CFO/ }));
    expect(await screen.findByText('Waiting for your answer')).toHaveAttribute('role', 'status');
    expect(screen.queryByText('It changed nothing in the session.')).toBeNull();
    expect(screen.queryByText('The budget was not touched')).toBeNull();
    expect(await screen.findByText('Not checked')).toBeInTheDocument();
    expect(next()).toHaveTextContent('Answer what CFO asks');
    fireEvent.click(screen.getByRole('button', { name: '1 change waits for you' }));
    expect(openWorldAgent).toHaveBeenCalledExactlyOnceWith('seat:finance', { tab: 'needsYou' });
  });

  it('regression: somebody who may only look sees that changes wait, without a verdict or a way to answer', async () => {
    await saveDuty();
    server().ask(server().addRun('seat:finance', judged('failed')));
    render(<SessionAgentsTab board={board({ edits: null })} canRun={false} />);
    fireEvent.click(await screen.findByRole('button', { name: /CFO/ }));
    await waitFor(() => expect(screen.getAllByText('1 change waits for an answer')).toHaveLength(2));
    expect(screen.queryByTestId('session-agent-waiting')).toBeNull();
    expect(screen.queryByText('Waiting for your answer')).toBeNull();
    expect(screen.getByText('Not checked')).toBeInTheDocument();
  });

  it('regression: while it is not known whether changes wait, no verdict shows', async () => {
    publish();
    await saveDuty();
    server().addRun('seat:finance', { ...judged('passed'), waiting: undefined });
    await openCfo();
    expect(await screen.findByText(/is not known yet/)).toBeInTheDocument();
    expect(screen.getByText('Finished, not validated')).toHaveAttribute('role', 'status');
    expect(screen.queryByText('Passed')).toBeNull();
    expect(screen.queryByText('It changed nothing in the session.')).toBeNull();
  });

  it('regression: a start that failed before the runs were read is not hidden by an old run', async () => {
    publish();
    await saveDuty();
    server().addRun('seat:finance', judged('passed'));
    endStart(sessionId, 'seat:finance', { code: null, error: new Error('offline') });
    await openCfo();
    expect(screen.getByText('Did not start')).toHaveAttribute('role', 'status');
  });

  it('regression: a change allowed after the check asks for the check again', async () => {
    publish();
    await saveDuty();
    server().addRun('seat:finance', { ...judged('failed'), steps: [runStep({ at: '2026-01-01T00:05:00.000Z', objectIds: [OBJECT_ID], wrote: true })] });
    await openCfo();
    await nextSays('Check the result');
    expect(screen.getByText(/changed the session after this check/)).toBeInTheDocument();
    server().verdicts.set('The budget adds up', { verdict: 'passed', evidence: [1] });
    fireEvent.click(next());
    expect(await screen.findByText('Validated')).toBeInTheDocument();
  });

  it('regression: a result that could not be stored says so, and is stored with Try again', async () => {
    publish();
    server().verdicts.set('The budget adds up', { verdict: 'passed', evidence: [1] });
    await saveDuty();
    await openCfo();
    fireEvent.click(next());
    await nextSays('CFO is working');
    let reachable = false;
    act(() => server().finishUnsaved(() => reachable));
    await nextSays('Try again to save the result');
    expect(screen.getByRole('alert')).toHaveTextContent('could not save the result');
    expect(screen.queryByText(/stopped reporting/)).toBeNull();
    fireEvent.click(next());
    await nextSays('Try again to save the result');
    reachable = true;
    fireEvent.click(next());
    expect(await screen.findByText('Validated')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('regression: a result that can never be stored says why, is not offered again, and the agent can run again', async () => {
    publish();
    await saveDuty();
    await openCfo();
    fireEvent.click(next());
    await nextSays('CFO is working');
    act(() => server().finishRefused(new Error('You may not run agents here')));
    await nextSays('Run CFO again');
    expect(screen.getByRole('alert')).toHaveTextContent('You may not run agents here');
    expect(screen.getByText('Result not saved')).toHaveAttribute('role', 'status');
    expect(screen.queryByText(/stopped reporting/)).toBeNull();
    fireEvent.click(next());
    await nextSays('CFO is working');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

it('regression: an editor without the right to run can say what the agent does, and is told what running takes', async () => {
  publish();
  render(<SessionAgentsTab board={board()} canRun={false} />);
  fireEvent.click(await screen.findByRole('button', { name: /CFO/ }));
  fireEvent.change(await screen.findByRole('textbox', { name: 'What CFO does here' }), { target: { value: 'Check the budget' } });
  fireEvent.click(next());
  expect(await screen.findByText(/needs run access/)).toBeInTheDocument();
  expect(server().agents()).toHaveLength(1);
  expect(screen.queryByTestId('session-agent-next')).toBeNull();
});

describe('the list of agents', () => {
  it('regression: offers the executives with nothing set up behind them, the CTO included, as the leads', async () => {
    show();
    expect(await screen.findByRole('button', { name: /CTO.*Leads Make/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /CFO.*Leads Measure/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ada.*No area yet/ })).toBeInTheDocument();
  });

  it('regression: with nobody assigned it says so and offers everybody; picking one assigns it, and it is then the session\'s', async () => {
    show();
    expect(await screen.findByText(/No agent works here yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /CFO/ }));
    await waitFor(() => expect(server().agents()).toEqual([expect.objectContaining({ agentRef: 'seat:finance', instructions: '' })]));
    fireEvent.click(await screen.findByRole('button', { name: 'All agents' }));
    const list = await screen.findByTestId('session-agent-list');
    expect(within(list).getByRole('button', { name: /CFO.*Changes 1 object, asks first.*Measure/ })).toBeInTheDocument();
    expect(within(list).queryByRole('button', { name: /CTO/ })).toBeNull();

    fireEvent.click(within(list).getByRole('button', { name: /Assign an agent/ }));
    const picker = screen.getByTestId('session-agent-picker');
    expect(within(picker).queryByRole('button', { name: /CFO/ })).toBeNull();
    expect(within(picker).getByRole('button', { name: /CTO.*Leads Make/ })).toBeInTheDocument();
    fireEvent.click(within(picker).getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('session-agent-list')).toBeInTheDocument();
  });

  it('regression: an agent that could not be assigned says why, and nobody is shown as assigned', async () => {
    server().agentsApi.save = async () => { throw new Error('offline'); };
    show();
    fireEvent.click(await screen.findByRole('button', { name: /CFO/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('CFO was not assigned: offline');
    expect(screen.getByTestId('session-agent-picker')).toBeInTheDocument();
    expect(server().agents()).toEqual([]);
  });

  it('regression: who works now stands under "Running now", and somebody who may only look is offered no assigning', async () => {
    await saveDuty();
    server().addRun('seat:finance', { status: 'running' });
    render(<SessionAgentsTab board={board({ edits: null })} canRun={false} />);
    expect(within(await screen.findByRole('region', { name: 'Running now' })).getByRole('button', { name: /CFO.*Working/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Assign an agent/ })).toBeNull();
  });

  it('regression: looking at an agent without the right to edit assigns nobody', async () => {
    render(<SessionAgentsTab board={board({ edits: null })} canRun={false} />);
    fireEvent.click(await screen.findByRole('button', { name: /CFO/ }));
    expect(await screen.findByTestId('session-agent-panel')).toBeInTheDocument();
    expect(server().agents()).toEqual([]);
  });

  it('regression: the leads, the workspace\'s own agents and the specialists are three groups, and each row says its area', async () => {
    roster.members.push(member('designer-t1', 'Dee', null), { ...member('w-2', 'Bo', null), area: 'reach' });
    show();
    const leads = await screen.findByRole('region', { name: 'Leads, one for each area' });
    expect(within(leads).getByRole('button', { name: /CFO.*Leads Measure/ })).toBeInTheDocument();
    const own = screen.getByRole('region', { name: 'Your agents' });
    expect(within(own).getByRole('button', { name: /Bo.*Reach/ })).toBeInTheDocument();
    expect(within(own).getByRole('button', { name: /Ada.*No area yet/ })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Specialists' })).getByRole('button', { name: /Dee.*Idea/ })).toBeInTheDocument();
  });

  it('regression: whoever may edit can make a new agent, with or without the right to run, and nobody else', async () => {
    for (const canRun of [true, false]) {
      const view = render(<SessionAgentsTab board={board()} canRun={canRun} />);
      fireEvent.click(await screen.findByRole('button', { name: 'New agent' }));
      expect(screen.getByRole('form', { name: 'New agent' })).toBeInTheDocument();
      view.unmount();
    }
    render(<SessionAgentsTab board={board({ edits: null })} canRun />);
    await screen.findByRole('region', { name: 'Your agents' });
    expect(screen.queryByRole('button', { name: 'New agent' })).toBeNull();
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

  it('regression: a draft is saved from here at once by somebody signed in, and through the account prompt by a guest', () => {
    const view = render(<SessionAgentsTab board={board({ persistence: 'local' })} canRun />);
    fireEvent.click(screen.getByRole('button', { name: 'Save this session and continue' }));
    expect(draft.save).toHaveBeenCalledExactlyOnceWith('agents');
    expect(draft.requireAccount).not.toHaveBeenCalled();
    draft.hasAccount = false;
    view.unmount();
    render(<SessionAgentsTab board={board({ persistence: 'local' })} canRun />);
    fireEvent.click(screen.getByRole('button', { name: 'Save this session and continue' }));
    expect(draft.requireAccount).toHaveBeenCalledExactlyOnceWith('agents', 'Create a free account to put agents to work', expect.stringContaining('saved to your workspace'));
    expect(draft.save).toHaveBeenCalledOnce();
  });

  it('regression: a draft that could not be saved says why beside its button', async () => {
    draft.save.mockResolvedValueOnce('This session could not be saved.');
    render(<SessionAgentsTab board={board({ persistence: 'local' })} canRun />);
    fireEvent.click(screen.getByTestId('session-agents-save-draft'));
    expect(await screen.findByRole('alert')).toHaveTextContent('This session could not be saved.');
  });

  it('somebody who may not edit a draft is offered no save', () => {
    render(<SessionAgentsTab board={board({ persistence: 'local', edits: null })} canRun />);
    expect(screen.queryByTestId('session-agents-save-draft')).toBeNull();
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
  const fold = screen.getByRole('button', { name: 'Remove from session' }).closest('details')!;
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
  fireEvent.click(screen.getByRole('button', { name: 'Remove from session' }));
  expect(await screen.findByTestId('session-agent-picker')).toBeInTheDocument();
  expect(server().agents()).toEqual([]);
});
