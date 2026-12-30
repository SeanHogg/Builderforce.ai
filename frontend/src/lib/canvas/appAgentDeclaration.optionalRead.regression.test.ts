import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/builtinTools', () => ({ callBuiltinTool: vi.fn(), listBuiltinToolKeys: vi.fn(async () => []) }));

import { callBuiltinTool } from '@/lib/builtinTools';
import { projectHasAppManifest } from './appAgentDeclaration';

describe('projectHasAppManifest', () => {
  beforeEach(() => { vi.mocked(callBuiltinTool).mockReset(); }); // braces: vitest calls a returned mock as the cleanup

  it('regression: asks for each path as optional, so a project without a manifest fails no request', async () => {
    vi.mocked(callBuiltinTool).mockImplementation(async (_tool, args) => ({ found: false, path: args.path }));
    await expect(projectHasAppManifest(55)).resolves.toBe(false);
    expect(vi.mocked(callBuiltinTool).mock.calls.map(([tool, args]) => [tool, args])).toEqual(
      MANIFEST_READ_PATHS.map((path) => ['project_files.read', { projectId: 55, path, optional: true }]),
    );
  });

  it('stops at the first path that holds one', async () => {
    vi.mocked(callBuiltinTool)
      .mockResolvedValueOnce({ found: false, path: 'a' })
      .mockResolvedValueOnce({ found: true, path: 'b', content: { version: 1 } });
    await expect(projectHasAppManifest(55)).resolves.toBe(true);
    expect(callBuiltinTool).toHaveBeenCalledTimes(2);
  });
});
