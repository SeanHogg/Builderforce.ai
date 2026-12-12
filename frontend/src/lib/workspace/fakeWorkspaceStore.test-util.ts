/** Test support: an in-memory `WorkspaceFileStore` (a durable store: `list()` names files, `read()` has their bodies). */
import { vi } from 'vitest';
import type { WorkspaceFileStore } from './workspaceFileStore';

export function fakeWorkspaceStore(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const store = {
    id: 7,
    kind: 'server' as const,
    list: async () => [...files.keys()].map((path) => ({ path, content: '', type: 'file' as const })),
    read: async (path: string) => {
      const content = files.get(path);
      if (content === undefined) throw new Error(`no such file: ${path}`);
      return content;
    },
    write: vi.fn(async (path: string, content: string) => { files.set(path, content); }),
    remove: vi.fn(async (path: string) => { files.delete(path); }),
    search: async () => ({ matches: [], truncated: false }),
  } as unknown as WorkspaceFileStore;
  return { store, files };
}
