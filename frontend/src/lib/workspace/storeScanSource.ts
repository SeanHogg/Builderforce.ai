import type { ScanSource } from '@builderforce/agent-tools/prefetch';
import type { WorkspaceFileStore } from './workspaceFileStore';

/** The store already lists the entire tree. Fetch bodies only after scan filters the paths. */
export function storeScanSource(store: WorkspaceFileStore): ScanSource {
  return {
    async listFiles() {
      const paths = (await store.list()).filter(entry => entry.type !== 'directory').map(entry => entry.path);
      return { ok: true, paths };
    },
    async readFile(path) {
      try {
        return { ok: true, content: await store.read(path) };
      } catch {
        return { ok: false };
      }
    },
  };
}
