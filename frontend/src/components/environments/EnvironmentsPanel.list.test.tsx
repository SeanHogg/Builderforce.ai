import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { topologyLayout } from '@seanhogg/builderforce-webcontainers/app';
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
const STOPPED = UP.map((state) => ({ id: state.id, state: 'stopped' as const, restarts: 0 }));

function harness(initial: EnvironmentView, logs: RunLogLine[] = []) {
  let view = initial;
  const listeners = new Set<() => void>();
  const stopService = vi.fn(async () => undefined);
  const startService = vi.fn(async () => undefined);
  const session: RunSession = {
    targetId: 'browser',
    services: () => [],
    url: () => undefined,
    logs: () => new ReadableStream<RunLogLine>({ start(controller) { logs.forEach((line) => controller.enqueue(line)); } }),
    restart: async () => undefined,
    stop: async () => undefined,
    stopped: () => false,
    onState(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    environment: () => view,
    topology: () => topologyLayout(FIXTURE_SPEC as never),
    stopService,
    startService,
  };
  const live: LiveEnvironment = { key: '7', projectId: '7', session };
  const registry: EnvironmentRegistry = { list: () => [live], subscribe: (listener) => session.onState(listener) };
  return { registry, stopService, startService, setView(next: EnvironmentView) { view = next; act(() => listeners.forEach((listener) => listener())); } };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('EnvironmentsPanel list', () => {
  it('regression: shows the KPI strip and splits environments into Running and Stopped tabs', async () => {
    const h = harness(fixtureView(UP));
    render(<EnvironmentsPanel onClose={() => undefined} registry={h.registry} />);
    const totals = await screen.findByRole('group', { name: 'Totals' });
    expect(within(totals).getByText('Environments running').nextSibling?.textContent).toBe('1');
    expect(within(totals).getByText('Services up').nextSibling?.textContent).toBe('2');
    expect(within(totals).getByText('Services failed').nextSibling?.textContent).toBe('1');
    expect(screen.getByRole('tab', { name: 'Running', selected: true })).toBeTruthy();

    h.setView(fixtureView(STOPPED));
    expect(await screen.findByText('No environment is running right now.')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Stopped' }));
    expect(await screen.findByRole('button', { name: 'development' })).toBeTruthy();
  });

  it('stops a running environment and starts a stopped one from its row', async () => {
    const h = harness(fixtureView(UP));
    render(<EnvironmentsPanel onClose={() => undefined} registry={h.registry} />);
    const row = (await screen.findByRole('button', { name: 'development' })).closest('li')!;
    fireEvent.click(within(row).getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(h.stopService).toHaveBeenCalledWith('db'));

    h.setView(fixtureView(STOPPED));
    fireEvent.click(screen.getByRole('tab', { name: 'Stopped' }));
    const stopped = (await screen.findByRole('button', { name: 'development' })).closest('li')!;
    fireEvent.click(within(stopped).getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(h.startService).toHaveBeenCalledWith('web'));
  });
});

describe('EnvironmentsPanel failed service', () => {
  const open = async (h: ReturnType<typeof harness>, onAskBrain?: (prompt: string) => void) => {
    render(<EnvironmentsPanel onClose={() => undefined} registry={h.registry} onAskBrain={onAskBrain} />);
    fireEvent.click(await screen.findByRole('button', { name: 'development' }));
  };

  it('regression: marks the Services tab when a service failed', async () => {
    await open(harness(fixtureView(UP)));
    expect(screen.getByRole('tab', { name: 'Services, 1 failed' })).toBeTruthy();
  });

  it('regression: hands the failed service\'s last error and recent output to the Brain', async () => {
    const ask = vi.fn();
    await open(harness(fixtureView(UP), [{ serviceId: 'web', text: 'boot: reading env', at: 1 }]), ask);
    // The merged log stream is read once the detail opens; give the batch its flush.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Fix with the Brain' })).toBeTruthy());
    await new Promise((resolve) => setTimeout(resolve, 120));
    fireEvent.click(screen.getByRole('button', { name: 'Fix with the Brain' }));
    expect(ask).toHaveBeenCalledTimes(1);
    const prompt = ask.mock.calls[0]![0] as string;
    expect(prompt).toContain('"web"');
    expect(prompt).toContain('Error: RESEND_API_KEY is not set');
    expect(prompt).toContain('boot: reading env');
  });

  it('offers no Fix with the Brain where there is no Brain to ask', async () => {
    await open(harness(fixtureView(UP)));
    expect(screen.queryByRole('button', { name: 'Fix with the Brain' })).toBeNull();
  });
});
