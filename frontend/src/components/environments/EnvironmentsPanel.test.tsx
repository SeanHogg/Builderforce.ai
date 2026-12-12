import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApplicationStartError, topologyLayout } from '@seanhogg/builderforce-webcontainers/app';
import type { EnvironmentView } from '@seanhogg/builderforce-webcontainers-core/app/view';
import type { RunLogLine, RunSession } from '@/lib/runTarget/runTarget';
import type { EnvironmentRegistry, LiveEnvironment } from '@/lib/runTarget/environmentRegistry';
import { fixtureView, FIXTURE_SPEC } from '@/test/environmentFixtures';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { EnvironmentsPanel } = await import('./EnvironmentsPanel');

const FAILED_WEB = { id: 'web', state: 'failed' as const, restarts: 3, lastError: { phase: 'exit', message: 'Error: RESEND_API_KEY is not set', willRestart: false } };
const UP = [
  { id: 'db', state: 'running' as const, restarts: 0, port: 5432 },
  { id: 'migrate', state: 'stopped' as const, restarts: 0, exitCode: 0 },
  { id: 'api', state: 'running' as const, restarts: 1, port: 8787 },
  FAILED_WEB,
];

interface Harness {
  session: RunSession;
  registry: EnvironmentRegistry;
  setView(view: EnvironmentView): void;
  pushLog(line: RunLogLine): void;
  stopService: ReturnType<typeof vi.fn>;
  startService: ReturnType<typeof vi.fn>;
  restart: ReturnType<typeof vi.fn>;
}

function harness(initial: EnvironmentView): Harness {
  let view = initial;
  const listeners = new Set<() => void>();
  let logController!: ReadableStreamDefaultController<RunLogLine>;
  const stopService = vi.fn(async () => undefined);
  const startService = vi.fn(async () => undefined);
  const restart = vi.fn(async () => undefined);
  const session: RunSession = {
    targetId: 'browser',
    services: () => [],
    url: () => undefined,
    logs: () => new ReadableStream<RunLogLine>({ start(controller) { logController = controller; } }),
    restart,
    stop: async () => undefined,
    stopped: () => false,
    onState(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    environment: () => view,
    topology: () => topologyLayout(FIXTURE_SPEC as never),
    stopService,
    startService,
  };
  const live: LiveEnvironment = { key: '7', projectId: '7', session };
  const registry: EnvironmentRegistry = {
    list: () => [live],
    subscribe: (listener) => session.onState(listener),
  };
  return {
    session, registry, stopService, startService, restart,
    setView(next) { view = next; act(() => listeners.forEach((listener) => listener())); },
    pushLog(line) { logController.enqueue(line); },
  };
}

const openDetail = async (h: Harness) => {
  render(<EnvironmentsPanel onClose={() => undefined} registry={h.registry} />);
  fireEvent.click(await screen.findByRole('button', { name: 'development' }));
};
const card = (id: string) => document.querySelector<HTMLElement>(`[data-service="${id}"]`)!;

beforeEach(() => { vi.useRealTimers(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('EnvironmentsPanel', () => {
  it('says so when nothing is running', async () => {
    const empty: EnvironmentRegistry = { list: () => [], subscribe: () => () => undefined };
    render(<EnvironmentsPanel onClose={() => undefined} registry={empty} />);
    expect(await screen.findByText('No environment is running.')).toBeTruthy();
  });

  it('regression: an environment that ended while open is deselected, so it does not reopen when it comes back', async () => {
    const h = harness(fixtureView(UP));
    let present = true;
    const live = h.registry.list()[0]!;
    const registry: EnvironmentRegistry = { list: () => (present ? [live] : []), subscribe: h.registry.subscribe };
    render(<EnvironmentsPanel onClose={() => undefined} registry={registry} />);
    fireEvent.click(await screen.findByRole('button', { name: 'development' }));
    expect(await screen.findByRole('button', { name: 'Restart all' })).toBeTruthy();

    present = false;
    h.setView(fixtureView(UP));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Restart all' })).toBeNull());

    present = true;
    h.setView(fixtureView(UP));
    expect(await screen.findByRole('button', { name: 'development' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Restart all' })).toBeNull();
  });

  it('lists a live environment with its environment, tier, host and a count per service state', async () => {
    const h = harness(fixtureView(UP));
    render(<EnvironmentsPanel onClose={() => undefined} registry={h.registry} />);
    const row = (await screen.findByRole('button', { name: 'development' })).closest('li')!;
    expect(within(row).getByText('Non-production')).toBeTruthy();
    expect(within(row).getByText('This browser tab')).toBeTruthy();
    expect(within(row).getByText('2 running')).toBeTruthy();
    expect(within(row).getByText('1 failed')).toBeTruthy();
    expect(within(row).getByText('1 finished')).toBeTruthy();
  });

  it('opens the Services tab: failed services show their error, queued ones say what they wait on', async () => {
    const h = harness(fixtureView([{ id: 'db', state: 'starting', restarts: 0 }]));
    await openDetail(h);
    expect(within(card('migrate')).getByText('Waits for db to be ready')).toBeTruthy();

    h.setView(fixtureView(UP));
    expect(within(card('web')).getByRole('alert').textContent).toContain('Error: RESEND_API_KEY is not set');
    expect(within(card('web')).getByText('Failed')).toBeTruthy();
  });

  it('runs a service command against the session and follows runtime events without a reload', async () => {
    const h = harness(fixtureView(UP));
    await openDetail(h);
    fireEvent.click(within(card('api')).getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(h.stopService).toHaveBeenCalledWith('api'));
    await waitFor(() => expect(within(card('api')).getByRole('button', { name: 'Restart' })).toBeEnabled());
    fireEvent.click(within(card('api')).getByRole('button', { name: 'Restart' }));
    await waitFor(() => expect(h.restart).toHaveBeenCalledWith('api'));
    fireEvent.click(within(card('web')).getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(h.startService).toHaveBeenCalledWith('web'));

    h.setView(fixtureView(UP.map((state) => (state.id === 'api' ? { ...state, state: 'stopped' as const } : state))));
    expect(within(card('api')).getByText('Stopped')).toBeTruthy();
    expect(within(card('api')).getByRole('button', { name: 'Start' })).toBeTruthy();
  });

  it('stops and starts the whole environment through its roots and leaves', async () => {
    const h = harness(fixtureView(UP));
    await openDetail(h);
    fireEvent.click(screen.getByRole('button', { name: 'Restart all' }));
    await waitFor(() => expect(h.startService).toHaveBeenCalledWith('web'));
    expect(h.stopService).toHaveBeenCalledWith('db');
    expect(h.stopService.mock.invocationCallOrder[0]).toBeLessThan(h.startService.mock.invocationCallOrder[0]!);
  });

  it('regression: a start cut short by the user’s own stop is not shown as a failure', async () => {
    const h = harness(fixtureView(UP));
    h.startService.mockRejectedValueOnce(new ApplicationStartError([{ serviceId: 'web', phase: 'stopped', message: 'stopped', willRestart: false }]));
    await openDetail(h);
    fireEvent.click(within(card('web')).getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(h.startService).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(/stopped/i, { selector: '[role="alert"]' })).toBeNull();
  });

  it('shows a real start failure', async () => {
    const h = harness(fixtureView(UP));
    h.startService.mockRejectedValueOnce(new Error('port 5173 is taken'));
    await openDetail(h);
    fireEvent.click(within(card('web')).getByRole('button', { name: 'Start' }));
    expect((await screen.findAllByText('port 5173 is taken')).length).toBeGreaterThan(0);
  });

  it('topology: shows every service as a node with its state, and selecting one opens its logs', async () => {
    const h = harness(fixtureView(UP));
    await openDetail(h);
    fireEvent.click(screen.getByRole('tab', { name: 'Topology' }));
    const graph = screen.getByRole('group', { name: 'Service topology: 4 services in 4 start layers' });
    const node = within(graph).getByRole('button', { name: /^web, Failed, port 5173\. Error: RESEND_API_KEY is not set/ });
    fireEvent.keyDown(node, { key: 'Enter' });
    expect(screen.getByRole('tab', { name: 'Logs', selected: true })).toBeTruthy();
    expect((screen.getByLabelText('Service') as HTMLSelectElement).value).toBe('web');
  });

  it('topology: a failed or queued node says why on the node itself', async () => {
    const h = harness(fixtureView(UP));
    await openDetail(h);
    fireEvent.click(screen.getByRole('tab', { name: 'Topology' }));
    const graph = screen.getByRole('group', { name: /^Service topology/ });
    const web = within(graph).getByRole('button', { name: /^web, Failed/ });
    expect(web.textContent).toContain('Error: RESEND_API_KEY i…');
    expect(web.querySelector('title')?.textContent).toBe('Error: RESEND_API_KEY is not set');

    h.setView(fixtureView([
      { id: 'db', state: 'starting', restarts: 1, lastError: FAILED_WEB.lastError },
      { id: 'migrate', state: 'starting', restarts: 1, lastError: FAILED_WEB.lastError },
    ]));
    const queuedGraph = screen.getByRole('group', { name: /^Service topology/ });
    const migrate = within(queuedGraph).getByRole('button', { name: /^migrate,/ });
    expect(migrate.querySelector('title')?.textContent).toBe('Waits for db to be ready');
    expect(migrate).toHaveAccessibleName(/Waits for db to be ready/);
    expect(within(queuedGraph).getByRole('button', { name: /^db,/ }).querySelector('title')).toBeNull();
  });

  it('topology: redacts credentials in failure text and accessible names', async () => {
    const credential = 'fixture-only-value';
    const lastError = { ...FAILED_WEB.lastError, message: `password=${credential}` };
    const h = harness(fixtureView([...UP.slice(0, -1), { ...FAILED_WEB, lastError }]));
    await openDetail(h);
    fireEvent.click(screen.getByRole('tab', { name: 'Topology' }));
    const graph = screen.getByRole('group', { name: /^Service topology/ });
    const node = within(graph).getByRole('button', { name: /^web, Failed/ });
    expect(node.querySelector('title')?.textContent).toContain('password');
    expect(node.textContent).not.toContain(credential);
    for (const button of screen.getAllByRole('button', { name: /^web, Failed/ })) {
      expect(button.getAttribute('aria-label')).not.toContain(credential);
    }
  });

  it('topology: the same services are a keyboard list in start order', async () => {
    const h = harness(fixtureView(UP));
    await openDetail(h);
    fireEvent.click(screen.getByRole('tab', { name: 'Topology' }));
    const list = screen.getByRole('list', { name: 'Services by start order' });
    expect(within(list).getAllByRole('button').map((button) => button.getAttribute('aria-label')?.split(',')[0])).toEqual(['db', 'migrate', 'api', 'web']);
    fireEvent.click(within(list).getAllByRole('button')[2]!);
    expect((screen.getByLabelText('Service') as HTMLSelectElement).value).toBe('api');
  });

  it('logs: merges every service, filters by service, source and text', async () => {
    const h = harness(fixtureView(UP));
    await openDetail(h);
    fireEvent.click(screen.getByRole('tab', { name: 'Logs' }));
    await waitFor(() => expect(screen.getByText('No output yet.')).toBeTruthy());
    act(() => {
      h.pushLog({ serviceId: 'api', text: 'listening on :8787', at: 1 });
      h.pushLog({ serviceId: 'web', text: 'exited 1', at: 2, source: 'runtime' });
      h.pushLog({ serviceId: 'web', text: 'Error: RESEND_API_KEY is not set', at: 3 });
    });
    const log = await screen.findByRole('log', { name: 'Service output' }, { timeout: 2000 });
    await waitFor(() => expect(within(log).getByText('listening on :8787')).toBeTruthy());
    expect(within(log).getByText('exited 1')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Service'), { target: { value: 'web' } });
    expect(within(log).queryByText('listening on :8787')).toBeNull();
    fireEvent.change(screen.getByLabelText('Source'), { target: { value: 'runtime' } });
    expect(within(log).queryByText('Error: RESEND_API_KEY is not set')).toBeNull();
    expect(within(log).getByText('exited 1')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search output'), { target: { value: 'nothing like this' } });
    expect(within(log).getByText('No output matches.')).toBeTruthy();
  });

  it('copies one redacted report', async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const h = harness(fixtureView([...UP.slice(0, 3), { ...FAILED_WEB, lastError: { phase: 'exit', message: 'token sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAA', willRestart: false } }]));
    await openDetail(h);
    fireEvent.click(screen.getByRole('button', { name: 'Copy diagnostics' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const report = writeText.mock.calls[0]![0] as unknown as string;
    expect(report).toContain('Target: This browser tab');
    expect(report).toContain('Preview errors (0)');
    expect(report).toContain('Build and check failures (0)');
    expect(report).toContain('Services (4)');
    expect(report).not.toContain('sk-ant-api03-AAAA');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
  });

  it('goes back to the list', async () => {
    const h = harness(fixtureView(UP));
    await openDetail(h);
    fireEvent.click(screen.getByRole('button', { name: 'All environments' }));
    expect(await screen.findByRole('list', { name: 'Running environments' })).toBeTruthy();
  });
});
