/**
 * The workspace run's wiring of the ONE stage model: a run's stage events move the preview's step AND write the
 * terminal, the step resets when the run leaves `starting`, and a failed service whose output already streamed is not
 * reprinted under its failure.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createRunLog } from '@/lib/runLog';
import type { RunLogLine, RunService, RunSession } from '@/lib/runTarget/runTarget';
import type { RunProgress } from '@/lib/runTarget/runProgress';

const captured = vi.hoisted(() => ({
  changed: undefined as undefined | ((session: unknown) => void),
  openProgress: undefined as undefined | (() => RunProgress),
  /** What the application's `start` does (a manifest run's launch); default: nothing. */
  start: undefined as undefined | (() => Promise<unknown>),
  /** How many run reporters were opened (`RunProgressFanout.begin`). */
  begins: 0,
}));

// The real fanout, its reporter openings counted.
vi.mock('@/lib/runTarget/runProgress', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/runTarget/runProgress')>();
  return {
    ...actual,
    createRunProgressFanout: () => {
      const fanout = actual.createRunProgressFanout();
      return { ...fanout, begin: () => { captured.begins++; return fanout.begin(); } };
    },
  };
});

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) => (values ? `${key} ${JSON.stringify(values)}` : key),
}));
vi.mock('@/hooks/useProjectRuntime', () => ({
  useProjectRuntime: () => ({ mountFiles: vi.fn(), runCommandAndWait: vi.fn(), writeFile: vi.fn(), startShell: vi.fn(), startDevServer: vi.fn() }),
}));
vi.mock('@/hooks/useInstantPreview', () => ({ useInstantPreview: () => ({ start: vi.fn(), write: vi.fn(() => false) }) }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ warning: vi.fn() }) }));
vi.mock('@/lib/browserRuntime/siteTools', () => ({ buildCheckPort: vi.fn(), buildSite: vi.fn(), hasTypeScript: () => false, typecheckFiles: vi.fn() }));
vi.mock('@/lib/workforce/tabWorkforces', () => ({
  runDeclaresAgents: () => false,
  runStopped: (session: { stopped?: () => boolean }) => session.stopped?.() ?? false,
}));
vi.mock('./usePreviewGate', () => ({
  usePreviewGate: () => ({ checkResults: [], gateRunOnChecks: false, setGateRunOnChecks: vi.fn(), evaluate: () => ({ failed: false, blocked: false }), beginCheck: vi.fn() }),
}));
vi.mock('./useWorkspaceMount', () => ({ useWorkspaceMount: () => ({ assembleMountContents: vi.fn(), ensureInstalled: vi.fn() }) }));
vi.mock('./workspaceApplication', () => ({
  createWorkspaceApplication: (_store: unknown, changed: (session: unknown) => void, options: { openProgress?: () => RunProgress }) => {
    captured.changed = changed;
    captured.openProgress = options.openProgress;
    return { start: vi.fn(() => captured.start?.() ?? Promise.resolve({ ok: true })), stop: vi.fn(), restart: vi.fn(), status: vi.fn(), writeManifest: vi.fn(), detach: async () => undefined };
  },
}));

const { useWorkspaceRun } = await import('./useWorkspaceRun');

const NPM_ERROR = 'npm error 404 Not Found - GET https://registry.npmjs.org/left-padd';
// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, '');

function session(services: RunService[], output: string[] = []): RunSession {
  return {
    targetId: 'browser',
    services: () => services,
    url: () => undefined,
    logs: (serviceId?: string) => new ReadableStream<RunLogLine>({
      start(controller) {
        for (const text of output) controller.enqueue({ serviceId: serviceId ?? 'install', text, at: 1 });
        controller.close();
      },
    }),
    restart: async () => undefined,
    stop: async () => undefined,
    stopped: () => false,
    onState: () => () => undefined,
  };
}

function mount(files: Array<{ path: string; type: 'file' }> = []) {
  const written: string[] = [];
  const log = createRunLog((data) => written.push(data), (key, values) => (values ? `${key} ${JSON.stringify(values)}` : key));
  const args = {
    store: { id: 61, kind: 'local' } as never,
    modality: 'designer' as never,
    files: files as never,
    setFiles: vi.fn(),
    fileContents: {},
    setFileContents: vi.fn(),
    log,
  };
  const hook = renderHook(() => useWorkspaceRun(args));
  return { ...hook, terminal: () => plain(written.join('')) };
}

describe('useWorkspaceRun stages', () => {
  it('regression: a run\'s stage events move the preview step and write the terminal; the step resets when it leaves starting', () => {
    const { result, terminal } = mount();
    act(() => { captured.changed!(session([{ id: 'install', state: 'starting', previewable: false, installStep: true }])); });
    expect(result.current.phase).toBe('starting');

    const progress = captured.openProgress!();
    act(() => { progress.stage({ stage: 'installing', serviceId: 'install', command: 'npm install' }); });
    expect(result.current.step).toBe('installing');
    expect(terminal()).toContain('stageInstalling {"service":"install","command":"npm install"}');

    act(() => { progress.stage({ stage: 'starting', serviceId: 'web', command: 'npm run dev' }); });
    expect(result.current.step).toBe('starting');

    // The run is live: no step any more (the ONE reset).
    act(() => { captured.changed!(session([{ id: 'web', state: 'live', previewable: true, url: 'https://x/' }])); });
    expect(result.current.phase).toBe('live');
    expect(result.current.step).toBeNull();
  });

  it('regression: a failed service whose output streamed is not reprinted under its failure', async () => {
    const { result, terminal } = mount();
    const progress = captured.openProgress!();
    act(() => {
      captured.changed!(session([{ id: 'install', state: 'starting', previewable: false, installStep: true }]));
      progress.output({ serviceId: 'install', text: NPM_ERROR, at: 1 });
    });
    act(() => {
      captured.changed!(session([{ id: 'install', state: 'failed', previewable: false, installStep: true, error: 'Exited with code 1.' }], [NPM_ERROR]));
    });
    await waitFor(() => expect(terminal()).toContain('serviceFailed {"service":"install","message":"Exited with code 1."}'));
    expect(terminal().split(NPM_ERROR)).toHaveLength(2);
    expect(result.current.step).toBeNull();
  });

  it('a superseded run\'s reporter writes nothing into the next run\'s terminal', () => {
    const { terminal } = mount();
    const old = captured.openProgress!();
    captured.openProgress!();
    act(() => { old.output({ serviceId: 'web', text: 'stray line from the old run', at: 1 }); });
    expect(terminal()).not.toContain('stray line');
  });

  it('regression: a manifest run opens ONE run reporter (its launch\'s), so what it streamed stays streamed', async () => {
    const { result, terminal } = mount([{ path: 'builderforce.json', type: 'file' }]);
    captured.begins = 0;
    // The launch opens the run's reporter and the install prints through it.
    captured.start = async () => {
      captured.openProgress!().output({ serviceId: 'install', text: NPM_ERROR, at: 1 });
      return { ok: true, running: true, services: [] };
    };
    try {
      await act(async () => { await result.current.run(); });
      expect(captured.begins).toBe(1);
      act(() => {
        captured.changed!(session([{ id: 'install', state: 'failed', previewable: false, installStep: true, error: 'Exited with code 1.' }], [NPM_ERROR]));
      });
      await waitFor(() => expect(terminal()).toContain('serviceFailed {"service":"install","message":"Exited with code 1."}'));
      // Streamed once, not reprinted under the failure.
      expect(terminal().split(NPM_ERROR)).toHaveLength(2);
    } finally {
      captured.start = undefined;
    }
  });

  it('regression: a stage event while the run is live (a service restarting) shows no step, and none lingers', () => {
    const { result } = mount();
    act(() => { captured.changed!(session([{ id: 'web', state: 'live', previewable: true, url: 'https://x/' }])); });
    expect(result.current.phase).toBe('live');
    act(() => { captured.openProgress!().stage({ stage: 'starting', serviceId: 'web', command: 'npm run dev' }); });
    expect(result.current.step).toBeNull();
    // Stopped: still none.
    act(() => { captured.changed!(undefined); });
    expect(result.current.phase).toBe('idle');
    expect(result.current.step).toBeNull();
  });
});
