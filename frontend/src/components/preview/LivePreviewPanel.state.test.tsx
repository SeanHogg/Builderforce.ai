import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CANVAS_APP, HIRED_VIDEO } from '@/lib/runTarget/blueprintFixtures';
import type { RunService, RunSession } from '@/lib/runTarget/runTarget';
import { fixtureView, RUNNING_STATES } from '@/test/environmentFixtures';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const fetchProjectBlueprint = vi.hoisted(() => vi.fn());
const loadLivePreview = vi.hoisted(() => vi.fn());
const browserStart = vi.hoisted(() => vi.fn());

vi.mock('@/lib/appBlueprintApi', () => ({ fetchProjectBlueprint }));
vi.mock('@/lib/siteApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/siteApi')>()),
  loadLivePreview,
}));
vi.mock('@/lib/runTarget/browserRunTarget', async () => {
  const { acceptBlueprintInBrowser } = await import('@/lib/runTarget/browserAcceptance');
  return {
    browserRunTarget: {
      id: 'browser',
      startsOn: 'request',
      accepts: (blueprint: never) => {
        const verdict = acceptBlueprintInBrowser(blueprint);
        return verdict.ok ? { ok: true } : verdict;
      },
      start: browserStart,
    },
  };
});

const { LivePreviewPanel } = await import('./LivePreviewPanel');

const STOPPED_STATES = RUNNING_STATES.map((state) => ({ ...state, state: 'stopped' as const, exitCode: undefined }));

/** A browser session whose OWN list says `own` while its environment (the authority) says `view`. */
function sessionWith(own: RunService[], view: ReturnType<typeof fixtureView>): RunSession {
  return {
    targetId: 'browser',
    services: () => own,
    url: (id) => own.find((s) => s.id === id)?.url,
    logs: () => new ReadableStream({
      start(controller) {
        controller.enqueue({ serviceId: 'web', text: 'listening on 5173', at: 1 });
        controller.close();
      },
    }),
    restart: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    environment: () => view,
    onState: () => () => undefined,
  };
}

const WEB = { id: 'web', label: 'web', previewable: true, url: 'https://preview.test/web' } as const;

async function runInBrowser(session: RunSession) {
  fetchProjectBlueprint.mockResolvedValue(CANVAS_APP);
  browserStart.mockResolvedValue({ ok: true, session });
  render(<div style={{ width: 360 }}><LivePreviewPanel projectId={7} /></div>);
  fireEvent.click(await screen.findByRole('button', { name: 'Run in your browser' }));
}

beforeEach(() => {
  fetchProjectBlueprint.mockReset();
  loadLivePreview.mockReset();
  browserStart.mockReset();
});

describe('LivePreviewPanel — one state model', () => {
  it('regression: the app reads stopped when the environment says every service is stopped, whatever session.services() says', async () => {
    await runInBrowser(sessionWith([{ ...WEB, state: 'live' }], fixtureView(STOPPED_STATES)));
    expect(await screen.findByText(/The app stopped/)).toBeInTheDocument();
  });

  it('regression: the app is NOT stopped when the environment says it runs, even if session.services() lists it stopped', async () => {
    await runInBrowser(sessionWith([{ ...WEB, state: 'stopped' }], fixtureView(RUNNING_STATES)));
    expect(await screen.findByTitle('Live preview')).toHaveAttribute('src', 'https://preview.test/web');
    expect(screen.queryByText(/The app stopped/)).toBeNull();
  });

  it('regression: a failure shown comes from the environment view', async () => {
    const failing = fixtureView([{ id: 'web', state: 'failed', restarts: 0, lastError: { phase: 'run', message: 'exited with code 1', at: 1, willRestart: false } }] as never);
    await runInBrowser(sessionWith([{ ...WEB, state: 'live' }], failing));
    expect(await screen.findByRole('alert')).toHaveTextContent('exited with code 1');
  });
});

describe('LivePreviewPanel — logs when everything is stopped', () => {
  it('regression: Logs from the services list shows the output even though no service is up', async () => {
    await runInBrowser(sessionWith([{ ...WEB, state: 'live' }], fixtureView(STOPPED_STATES)));
    await screen.findByText(/The app stopped/);
    fireEvent.click(screen.getByRole('button', { name: 'Services' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Logs' })[0]!);
    expect(await screen.findByText('listening on 5173')).toBeInTheDocument();
  });
});

describe('LivePreviewPanel — a container preview', () => {
  const LINK = { url: 'https://preview.test/app', expiresInSeconds: 600, status: 'live' as const };

  it('regression: offers no Logs action in the services list (the session has no logs)', async () => {
    fetchProjectBlueprint.mockResolvedValue(HIRED_VIDEO);
    loadLivePreview.mockResolvedValue(LINK);
    render(<div style={{ width: 360 }}><LivePreviewPanel projectId={99} /></div>);
    await screen.findByTitle('Live preview');
    fireEvent.click(screen.getByRole('button', { name: 'Services' }));
    expect(screen.getByText('app')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Logs' })).toBeNull();
  });

  it('regression: stop is labelled Detach, never claims the container stopped, and Reattach brings it back', async () => {
    fetchProjectBlueprint.mockResolvedValue(HIRED_VIDEO);
    loadLivePreview.mockResolvedValue(LINK);
    render(<div style={{ width: 360 }}><LivePreviewPanel projectId={99} /></div>);
    await screen.findByTitle('Live preview');
    fireEvent.click(screen.getByRole('button', { name: 'Services' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Detach' }));
    expect(await screen.findByText(/detached from this preview/)).toBeInTheDocument();
    expect(screen.queryByText(/The app stopped/)).toBeNull();

    fireEvent.click(await screen.findByRole('button', { name: 'Reattach' }));
    expect(await screen.findByTitle('Live preview')).toHaveAttribute('src', LINK.url);
  });
});
