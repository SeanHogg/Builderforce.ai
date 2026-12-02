import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import * as api from '@/lib/siteApi';
import { ApiRequestError } from '@/lib/apiClient';
import { DeployRunsPanel, DEPLOY_RUNS_POLL_MS } from './DeployRunsPanel';

/**
 * The deploy-runs panel: the latest site / Worker workflow runs, live steps while
 * one runs, and Worker rollback. It polls ONLY while a run is unfinished.
 */

vi.mock('@/lib/siteApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/siteApi')>()),
  fetchDeployRuns: vi.fn(),
  redeployWorker: vi.fn(),
}));

const SHA = 'abcdef1234567890';

const run = (over: Partial<api.DeployRun> = {}): api.DeployRun => ({
  workflow: 'worker',
  id: 1,
  status: 'completed',
  conclusion: 'success',
  sha: SHA,
  createdAt: '2026-12-02T10:00:00.000Z',
  htmlUrl: 'https://github.com/acme/app/actions/runs/1',
  ...over,
});

const result = (runs: api.DeployRun[], over: Partial<api.DeployRunsResult> = {}): api.DeployRunsResult => ({
  provider: 'github',
  runs,
  workerReleases: [],
  ...over,
});

/** Let the mocked calls settle and React commit, without reaching the poll interval. */
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(DEPLOY_RUNS_POLL_MS); });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(api.fetchDeployRuns).mockReset();
  vi.mocked(api.redeployWorker).mockReset();
});

describe('DeployRunsPanel', () => {
  it('keeps polling while a run is in progress and stops once every run completes', async () => {
    const running = run({ status: 'in_progress', conclusion: null, steps: [{ name: 'Deploy', status: 'in_progress', conclusion: null, number: 1 }] });
    vi.mocked(api.fetchDeployRuns)
      .mockResolvedValueOnce(result([running]))
      .mockResolvedValueOnce(result([running]))
      .mockResolvedValue(result([run()]));

    render(<DeployRunsPanel projectId={7} />);
    await flush();
    expect(api.fetchDeployRuns).toHaveBeenCalledTimes(1);
    expect(screen.getByText('ide.deployRuns.steps')).toBeInTheDocument();
    expect(screen.getByText('abcdef1')).toBeInTheDocument();

    await tick();
    expect(api.fetchDeployRuns).toHaveBeenCalledTimes(2);

    await tick(); // this read reports the run completed
    expect(api.fetchDeployRuns).toHaveBeenCalledTimes(3);
    expect(screen.getByText('ide.deployRuns.status.success')).toBeInTheDocument();
    expect(screen.queryByText('ide.deployRuns.steps')).not.toBeInTheDocument();

    await tick();
    await tick();
    expect(api.fetchDeployRuns).toHaveBeenCalledTimes(3);
  });

  it('does not poll when every run has already completed', async () => {
    vi.mocked(api.fetchDeployRuns).mockResolvedValue(result([run(), run({ workflow: 'site', id: 2 })]));
    render(<DeployRunsPanel projectId={7} />);
    await flush();
    await tick();
    expect(api.fetchDeployRuns).toHaveBeenCalledTimes(1);
  });

  it('stops polling on unmount', async () => {
    vi.mocked(api.fetchDeployRuns).mockResolvedValue(result([run({ status: 'queued', conclusion: null })]));
    const { unmount } = render(<DeployRunsPanel projectId={7} />);
    await flush();
    unmount();
    await tick();
    expect(api.fetchDeployRuns).toHaveBeenCalledTimes(1);
  });

  it('links each run to GitHub in a new tab', async () => {
    vi.mocked(api.fetchDeployRuns).mockResolvedValue(result([run()]));
    render(<DeployRunsPanel projectId={7} />);
    await flush();
    const link = screen.getByRole('link', { name: 'ide.deployRuns.viewOnGithub' });
    expect(link).toHaveAttribute('href', 'https://github.com/acme/app/actions/runs/1');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('renders nothing without runs or releases, and only a note for an unsupported provider', async () => {
    vi.mocked(api.fetchDeployRuns).mockResolvedValue(result([], { provider: null, reason: 'no_repo' }));
    const { container, unmount } = render(<DeployRunsPanel projectId={7} />);
    await flush();
    expect(container).toBeEmptyDOMElement();
    unmount();

    vi.mocked(api.fetchDeployRuns).mockResolvedValue(result([], { provider: 'gitlab', reason: 'provider_unsupported' }));
    render(<DeployRunsPanel projectId={7} />);
    await flush();
    expect(screen.getByText('ide.deployRuns.providerUnsupported')).toBeInTheDocument();
  });

  it('redeploys a recorded Worker release only after confirming', async () => {
    vi.mocked(api.fetchDeployRuns).mockResolvedValue(result([run()], { workerReleases: [{ sha: SHA, deployedAt: '2026-12-01T10:00:00.000Z' }] }));
    vi.mocked(api.redeployWorker).mockResolvedValue({ success: true, sha: SHA });
    render(<DeployRunsPanel projectId={7} />);
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'ide.deployRuns.redeploy' }));
    expect(api.redeployWorker).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'ide.deployRuns.confirmRedeploy' }));
    await flush();

    expect(api.redeployWorker).toHaveBeenCalledWith(7, SHA);
    expect(screen.getByText('ide.deployRuns.redeployStarted')).toBeInTheDocument();
  });

  it('asks to update the workflow when the redeploy answers 409 workflow_outdated', async () => {
    vi.mocked(api.fetchDeployRuns).mockResolvedValue(result([], { workerReleases: [{ sha: SHA, deployedAt: '2026-12-01T10:00:00.000Z' }] }));
    vi.mocked(api.redeployWorker).mockRejectedValue(new ApiRequestError('outdated', 409, 'workflow_outdated'));
    render(<DeployRunsPanel projectId={7} />);
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'ide.deployRuns.redeploy' }));
    fireEvent.click(screen.getByRole('button', { name: 'ide.deployRuns.confirmRedeploy' }));
    await flush();

    expect(screen.getByRole('alert')).toHaveTextContent('ide.deployRuns.workflowOutdated');
  });

  it("shows the server's own message for any other refusal", async () => {
    vi.mocked(api.fetchDeployRuns).mockResolvedValue(result([], { workerReleases: [{ sha: SHA, deployedAt: '2026-12-01T10:00:00.000Z' }] }));
    vi.mocked(api.redeployWorker).mockRejectedValue(new ApiRequestError('GitHub refused the dispatch.', 502, 'dispatch_failed'));
    render(<DeployRunsPanel projectId={7} />);
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'ide.deployRuns.redeploy' }));
    fireEvent.click(screen.getByRole('button', { name: 'ide.deployRuns.confirmRedeploy' }));
    await flush();

    expect(screen.getByRole('alert')).toHaveTextContent('GitHub refused the dispatch.');
  });
});
