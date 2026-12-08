import { afterEach, describe, expect, it, vi } from 'vitest';

const { run, start, poll, kill, shellDeps } = vi.hoisted(() => ({
  run: vi.fn(), start: vi.fn(), poll: vi.fn(), kill: vi.fn(),
  // The deps the action handed the shell, so a test can fire its background-complete callback.
  shellDeps: { current: undefined as undefined | { onBackgroundComplete?: (command: string, result: Record<string, unknown>) => void } },
}));

vi.mock('@/lib/browserRuntime/workspaceShell', () => ({
  createWorkspaceShell: (_store: unknown, deps: typeof shellDeps.current) => {
    shellDeps.current = deps;
    return { run, start, poll, kill };
  },
}));

import { canvasBuildCommandActions } from './canvasBuildCommandAction';
import { clearBuildFailures, formatBuildFailures } from './buildDiagnostics';
import { readCanvasBuildEvidence, readUnresolvedBuildFailures, resetCanvasBuildEvidence } from './canvasBuildEvidence';
import { evaluatePreviewGate } from './previewGate';
import type { BoundCanvasBuild } from './canvasBuildTools';
import { serverFileStore } from './workspace/workspaceFileStore';

const STORE_ID = 901;
const WORKSPACE = serverFileStore(STORE_ID).id;

function actions(confirmShellCommand?: (command: string) => Promise<boolean>) {
  const build: BoundCanvasBuild = {
    objectId: 'obj-1',
    title: 'App',
    modality: 'designer',
    store: serverFileStore(STORE_ID),
  };
  return canvasBuildCommandActions({ confirmShellCommand }, () => ({ build }));
}

const action = () => actions()[0]!;

afterEach(() => {
  run.mockReset();
  start.mockReset();
  poll.mockReset();
  kill.mockReset();
  clearBuildFailures(STORE_ID);
  resetCanvasBuildEvidence();
});

it('runs, checks and stops a background command through the canvas actions', async () => {
  const [command, status, stop] = actions();
  start.mockResolvedValue({ ok: true, id: 'job-1' });
  poll.mockResolvedValue({ ok: true, id: 'job-1', status: 'running', output: 'building' });
  kill.mockResolvedValue({ ok: false, id: 'job-1', status: 'killed' });

  expect(await command!.run({ command: 'npm test', background: true }))
    .toMatchObject({ ok: true, id: 'job-1', note: expect.stringContaining(status!.name) });
  expect(await status!.run({ id: 'job-1' })).toMatchObject({ ok: true, status: 'running', output: 'building' });
  expect(await stop!.run({ id: 'job-1' })).toMatchObject({ ok: false, status: 'killed', code: 'aborted' });
});

it('runs destructive workspace commands only after the host confirms', async () => {
  const command = 'git reset --hard';
  const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const [shell] = actions(confirm);
  run.mockResolvedValue({ ok: true, exitCode: 0 });

  expect(await shell!.run({ command })).toMatchObject({ ok: false, code: 'refused' });
  expect(run).not.toHaveBeenCalled();
  expect(await shell!.run({ command })).toMatchObject({ ok: true });
  expect(confirm).toHaveBeenCalledWith(command);
  expect(run).toHaveBeenCalledOnce();
});

describe('canvas_run_build_command diagnostics', () => {
  it('records a failed command so canvas_read_build_diagnostics can see it', async () => {
    run.mockResolvedValue({
      ok: false,
      exitCode: 127,
      stdout: 'bfsh: command not found: vite\n',
      error: 'Exited with code 127.',
    });

    const result = await action().run({ command: 'npm run build' });

    expect(result).toMatchObject({ ok: false, exitCode: 127 });
    const report = formatBuildFailures(STORE_ID);
    expect(report.current.count).toBe(1);
    expect(report.current.report).toContain('npm run build');
    expect(report.current.report).toContain('exit 127');
    expect(report.current.report).toContain('command not found: vite');
  });

  it('records a timeout, which is how a dev server is stopped', async () => {
    run.mockResolvedValue({
      ok: false,
      exitCode: 130,
      stdout: 'VITE ready\n',
      error: 'Timed out after 300s and was stopped.',
      timedOut: true,
    });

    await action().run({ command: 'npm run dev' });

    const report = formatBuildFailures(STORE_ID);
    expect(report.current.count).toBe(1);
    expect(report.current.report).toContain('Timed out after 300s');
    expect(report.current.report).toContain('exit 130');
  });

  it('does not record a command that exited 0', async () => {
    run.mockResolvedValue({ ok: true, exitCode: 0, stdout: 'built\n' });

    await action().run({ command: 'npm run build' });

    expect(formatBuildFailures(STORE_ID).current.count).toBe(0);
    expect(formatBuildFailures(STORE_ID).stale.count).toBe(0);
  });

  it('does not record a blank command the shell never started', async () => {
    const result = await action().run({ command: '   ' });

    expect(result).toMatchObject({ ok: false, error: 'command is required' });
    expect(run).not.toHaveBeenCalled();
    expect(formatBuildFailures(STORE_ID).current.count).toBe(0);
  });

  it('records a failure that never started a process', async () => {
    run.mockResolvedValue({
      ok: false,
      error: 'The workspace files could not be loaded into the runtime: the read failed',
    });

    await action().run({ command: 'npm test' });

    expect(formatBuildFailures(STORE_ID).current.report).toContain('could not be loaded');
  });

  it('regression: a failed agent build blocks the preview when "Block preview on failed checks" is on', async () => {
    run.mockResolvedValue({ ok: false, exitCode: 1, stdout: 'error: Unexpected token', error: 'Exited with code 1.' });
    await action().run({ command: 'npm run build' });

    const blocked = evaluatePreviewGate(WORKSPACE, [], true);
    expect(blocked).toMatchObject({ blocked: true, summary: 'npm run build' });
    expect(readCanvasBuildEvidence().gates.at(-1)).toMatchObject({ allowed: false, gateEnabled: true });
    expect(readCanvasBuildEvidence().gates.at(-1)!.reason).toContain('npm run build');
    // Gate off: it warns and serves, and says so.
    expect(evaluatePreviewGate(WORKSPACE, [], false)).toMatchObject({ failed: true, blocked: false });
    expect(readCanvasBuildEvidence().gates.at(-1)).toMatchObject({ allowed: true, gateEnabled: false });
  });

  it('regression: a successful build after a failure unblocks the preview', async () => {
    run.mockResolvedValueOnce({ ok: false, exitCode: 1, stdout: 'boom', error: 'Exited with code 1.' });
    await action().run({ command: 'npm run build' });
    expect(evaluatePreviewGate(WORKSPACE, [], true).blocked).toBe(true);

    run.mockResolvedValueOnce({ ok: true, exitCode: 0, stdout: 'built' });
    await action().run({ command: 'npm run build' });
    expect(evaluatePreviewGate(WORKSPACE, [], true).blocked).toBe(false);
  });

  it('a different command exiting 0 does not unblock a failed build', async () => {
    run.mockResolvedValueOnce({ ok: false, exitCode: 1, stdout: 'boom', error: 'Exited with code 1.' });
    await action().run({ command: 'npm run build' });
    run.mockResolvedValueOnce({ ok: true, exitCode: 0, stdout: 'a b' });
    await action().run({ command: 'ls' });
    expect(evaluatePreviewGate(WORKSPACE, [], true).blocked).toBe(true);
  });

  it('regression: a timed-out dev server does not block the preview', async () => {
    run.mockResolvedValue({ ok: false, exitCode: 130, stdout: 'VITE ready\n', error: 'Timed out after 300s and was stopped.', timedOut: true });
    await action().run({ command: 'npm run dev' });

    // Still evidence and still a Problems row…
    expect(readCanvasBuildEvidence().failures).toHaveLength(1);
    expect(formatBuildFailures(STORE_ID).current.count).toBe(1);
    // …but not a reason to refuse the preview.
    expect(evaluatePreviewGate(WORKSPACE, [], true)).toMatchObject({ failed: false, blocked: false });
  });

  it('a background build that finishes failing blocks, and finishing clean unblocks (onBackgroundComplete)', async () => {
    // The shell (and so its deps) is created lazily on the first run.
    run.mockResolvedValueOnce({ ok: true, exitCode: 0, stdout: '' });
    await action().run({ command: 'echo hi' });
    const done = shellDeps.current!.onBackgroundComplete!;

    done('npm run build', { ok: false, exitCode: 1, stdout: 'error: bad', error: 'Exited with code 1.' });
    expect(evaluatePreviewGate(WORKSPACE, [], true).blocked).toBe(true);
    expect(readCanvasBuildEvidence().failures[0]!.output).toContain('error: bad');

    done('npm run build', { ok: true, exitCode: 0, stdout: 'built' });
    expect(evaluatePreviewGate(WORKSPACE, [], true).blocked).toBe(false);
  });

  it('a background start (ok, no exit code) does not clear a failed build', async () => {
    run.mockResolvedValueOnce({ ok: false, exitCode: 1, stdout: 'boom', error: 'Exited with code 1.' });
    await action().run({ command: 'npm run build' });
    start.mockResolvedValue({ ok: true, id: 'job-1' });
    await action().run({ command: 'npm run build', background: true });
    expect(readUnresolvedBuildFailures(WORKSPACE)).toHaveLength(1);
  });

  it('regression: the failed build\'s compiler output reaches the evidence store', async () => {
    run.mockResolvedValue({ ok: false, exitCode: 1, stdout: 'vite build\nerror: Unexpected token at src/App.jsx:12', error: 'Exited with code 1.' });
    await action().run({ command: 'npm run build' });

    const [failure] = readCanvasBuildEvidence().failures;
    expect(failure).toMatchObject({ command: 'npm run build', exitCode: 1 });
    expect(failure!.output).toContain('error: Unexpected token at src/App.jsx:12');
  });

  it('records when the shell throws before returning a result', async () => {
    run.mockRejectedValue(new Error('runtime boot failed'));

    const result = await action().run({ command: 'npm test' });

    expect(result).toMatchObject({ ok: false });
    expect(formatBuildFailures(STORE_ID).current.report).toContain('runtime boot failed');
  });
});
