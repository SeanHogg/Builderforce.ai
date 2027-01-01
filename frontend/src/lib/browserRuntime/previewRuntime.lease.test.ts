import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@seanhogg/builderforce-webcontainers', async (importOriginal) => ({
  // The real template: the boot builds the per-application `previewOrigin` from it.
  previewOriginTemplate: (await importOriginal<typeof import('@seanhogg/builderforce-webcontainers')>()).previewOriginTemplate,
  startPreviewRuntime: async () => ({
    fs: { list: () => [], rm: () => undefined, writeFile: () => undefined },
    writeTree: () => undefined,
    onError: () => () => undefined,
    onPreviewConsole: () => () => undefined,
    onCspViolation: () => () => undefined,
    listProcesses: () => [],
    dispose: vi.fn(),
  }),
}));

const lease = await import('./previewRuntime');

function process() {
  let exit!: (code: number) => void;
  const done = new Promise<number>((resolve) => { exit = resolve; });
  return { wait: () => done, kill: vi.fn(() => exit(137)) };
}

afterEach(async () => {
  vi.useRealTimers();
  // Hand the lease back to the workspace between tests.
  await lease.bootSharedPreviewRuntime();
});

describe('the shared runtime lease', () => {
  it('stops the workspace’s processes and tells its listeners when a browser run takes the runtime', async () => {
    await lease.bootSharedPreviewRuntime();
    const devServer = process();
    lease.trackWorkspaceProcess(devServer as never);
    const heard = vi.fn();
    const stop = lease.onWorkspaceRevoked(heard);
    await lease.bootSharedPreviewRuntime({ id: 'run-target' });
    expect(devServer.kill).toHaveBeenCalled();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(lease.sharedPreviewRuntimeOwner()).toBe('run-target');
    stop();
  });

  it('does not revoke the same owner, and forgets a process once it exited', async () => {
    await lease.bootSharedPreviewRuntime();
    const done = process();
    lease.trackWorkspaceProcess(done as never);
    done.kill();
    await Promise.resolve();
    await lease.bootSharedPreviewRuntime();
    const heard = vi.fn();
    const stop = lease.onWorkspaceRevoked(heard);
    await lease.bootSharedPreviewRuntime();
    expect(heard).not.toHaveBeenCalled();
    stop();
  });

  it('bounds a revocation that never settles', async () => {
    vi.useFakeTimers();
    const abandoned = await lease.bootSharedPreviewRuntime({ id: 'stuck', onRevoked: () => new Promise(() => undefined) });
    const claim = lease.bootSharedPreviewRuntime({ id: 'next' });
    await vi.advanceTimersByTimeAsync(lease.REVOKE_TIMEOUT_MS + 1);
    await expect(claim).resolves.not.toBe(abandoned);
    expect(abandoned.dispose).toHaveBeenCalledTimes(1);
    expect(lease.sharedPreviewRuntimeOwner()).toBe('next');
  });

  it('goes ahead when a revocation throws', async () => {
    const abandoned = await lease.bootSharedPreviewRuntime({ id: 'broken', onRevoked: () => { throw new Error('boom'); } });
    expect(await lease.bootSharedPreviewRuntime({ id: 'next' })).not.toBe(abandoned);
    expect(abandoned.dispose).toHaveBeenCalledTimes(1);
    expect(lease.sharedPreviewRuntimeOwner()).toBe('next');
  });

  it('re-checks its claim after a revocation: it never returns a runtime someone else holds', async () => {
    let second: Promise<unknown> | undefined;
    await lease.bootSharedPreviewRuntime({
      id: 'first',
      onRevoked: () => { second = lease.bootSharedPreviewRuntime({ id: 'interloper' }); },
    });
    const claim = lease.bootSharedPreviewRuntime({ id: 'claimant' });
    const settled = await Promise.allSettled([claim.then(() => 'claimant'), claim.then(() => second).then(() => 'interloper')]);
    const owner = lease.sharedPreviewRuntimeOwner();
    // Whoever holds the runtime now is a claimant whose claim succeeded; a claim that kept
    // losing the race gave up with a reason instead of handing out a runtime it did not hold.
    expect(['claimant', 'interloper']).toContain(owner);
    for (const result of settled) {
      if (result.status === 'rejected') expect(String(result.reason)).toMatch(/being claimed by another part of the page/);
    }
  });

  it('revokes and disposes an entire runtime on a project change, even with the same owner', async () => {
    const claimant = { id: 'surface', onRevoked: vi.fn() };
    const first = await lease.bootSharedPreviewRuntime(claimant, '101');
    expect(await lease.bootSharedPreviewRuntime(claimant, '101')).toBe(first);
    const second = await lease.bootSharedPreviewRuntime(claimant, '202');
    expect(claimant.onRevoked).toHaveBeenCalledTimes(1);
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(second).not.toBe(first);
    expect(lease.sharedPreviewRuntimeId()).toBe('202');
  });

  it('regression: leaves the runtime with a holder whose work would end, until a person agrees', async () => {
    const holder = { id: 'agent-app', onRevoked: vi.fn() };
    await lease.bootSharedPreviewRuntime(holder);
    lease.guardSharedRuntime(() => true);
    try {
      expect(lease.sharedRuntimeInUse()).toBe(true);
      await expect(lease.bootSharedPreviewRuntime({ id: 'other-app' })).rejects.toBeInstanceOf(lease.RuntimeInUse);
      expect(holder.onRevoked).not.toHaveBeenCalled();
      expect(lease.sharedPreviewRuntimeOwner()).toBe('agent-app');
      await lease.yieldSharedPreviewRuntime();
      expect(holder.onRevoked).toHaveBeenCalledOnce();
      await lease.bootSharedPreviewRuntime({ id: 'other-app' });
      expect(lease.sharedPreviewRuntimeOwner()).toBe('other-app');
    } finally {
      lease.guardSharedRuntime(() => false);
    }
  });

  it('release is a no-op for an owner that does not hold the runtime', async () => {
    await lease.bootSharedPreviewRuntime({ id: 'holder' });
    lease.releaseSharedPreviewRuntime('someone-else');
    expect(lease.sharedPreviewRuntimeOwner()).toBe('holder');
    lease.releaseSharedPreviewRuntime('holder');
    expect(lease.sharedPreviewRuntimeOwner()).toBeNull();
  });
});
