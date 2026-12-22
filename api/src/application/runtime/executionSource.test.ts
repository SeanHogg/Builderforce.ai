import { describe, expect, it, vi } from 'vitest';
import { executionSource } from './executionSource';
import { buildCloudRepoCapabilities } from './cloudAgent/cloudRepoCapabilities';

describe('execution source', () => {
  it('does no provider I/O for an idle or denied workspace, including writes', async () => {
    const lookup = vi.fn(async () => 'never');
    const source = executionSource(undefined, lookup);
    const args = {
      taskRow: { id: 1 }, repoCtx: { branch: 'test' }, writtenPaths: new Set<string>(),
      credentialAllowed: async () => false, captureSource: source.capture,
    } as unknown as Parameters<typeof buildCloudRepoCapabilities>[0];
    const { repoRead, repoWrite } = buildCloudRepoCapabilities(args);
    expect(source.value).toBeUndefined();
    expect(await repoRead.readFile('sample')).toMatchObject({ ok: false });
    expect(await repoWrite.deleteFile('sample', 'test')).toMatchObject({ ok: false });
    expect(lookup).not.toHaveBeenCalled();
  });

  it.each(['abc', null])('shares the first authorized lookup and preserves %s over resume', async ref => {
    const lookup = vi.fn(async () => ref);
    const source = executionSource(undefined, lookup);
    await Promise.all([source.capture(), source.capture()]);
    expect(source.value).toBe(ref);
    const resumed = executionSource(source.value, lookup);
    await resumed.capture();
    expect(lookup).toHaveBeenCalledTimes(1);
  });
});
