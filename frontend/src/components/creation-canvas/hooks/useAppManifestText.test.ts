// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { notifyWorkspaceFilesChanged } from '@/lib/workspaceFileEvents';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import { useAppManifestText } from './useAppManifestText';

const MANIFEST = '.builderforce/builderforce.json';

function storeWith(files: Record<string, string>, id = 9): WorkspaceFileStore {
  return {
    id,
    list: async () => Object.keys(files).map((path) => ({ path, name: path.split('/').pop()!, type: 'file' as const })),
    read: async (path: string) => files[path] ?? '',
  } as unknown as WorkspaceFileStore;
}

describe('useAppManifestText', () => {
  it('regression: reads the session app workspace manifest, so the room can stand its agents', async () => {
    const store = storeWith({ [MANIFEST]: '{"agents":{"executive":{}}}', 'README.md': '#' });
    const { result } = renderHook(() => useAppManifestText(store));
    await waitFor(() => expect(result.current).toBe('{"agents":{"executive":{}}}'));
  });

  it('re-reads when a write to that workspace touches the manifest', async () => {
    const files: Record<string, string> = { [MANIFEST]: '{"v":1}' };
    const store = storeWith(files);
    const { result } = renderHook(() => useAppManifestText(store));
    await waitFor(() => expect(result.current).toBe('{"v":1}'));
    files[MANIFEST] = '{"v":2}';
    act(() => notifyWorkspaceFilesChanged(9, ['README.md']));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(result.current).toBe('{"v":1}');
    act(() => notifyWorkspaceFilesChanged(9, [MANIFEST]));
    await waitFor(() => expect(result.current).toBe('{"v":2}'));
  });

  it('no app, or an app with no manifest: null', async () => {
    expect(renderHook(() => useAppManifestText(null)).result.current).toBeNull();
    const noManifest = storeWith({ 'index.html': '<p/>' });
    const { result } = renderHook(() => useAppManifestText(noManifest));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(result.current).toBeNull();
  });
});
