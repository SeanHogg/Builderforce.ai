/**
 * `/loc [path]` over a WEB workspace: the shared executor (`locExecutor`, the one the editor runs) and the shared core
 * (`measureCodeSize`, the `measure_code_size` tool's), fed by the workspace's store instead of `git ls-files` and the
 * disk. A web workspace has no commit, so the measurement names none and carries no baseline of its own beyond a
 * `scripts/code-size.baseline.json` the project itself holds.
 */
import type { ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import { locExecutor, type LocText } from '@builderforce/composer-commands';
import { measureCodeSize, type CodeSizePort } from '@builderforce/agent-tools';
import { createStoreWorkspacePort, storePath } from './composerWorkspacePort';
import type { WorkspaceFileStore } from './workspaceFileStore';

/** The store's files as the measurement's port: every file under the scope, read through the store. */
export function storeCodeSizePort(store: WorkspaceFileStore): CodeSizePort {
  return {
    listTracked: async (scope) => {
      const prefix = storePath(scope === '.' ? '' : scope);
      const paths = (await store.list()).filter((entry) => entry.type !== 'directory').map((entry) => storePath(entry.path));
      return prefix === '' ? paths : paths.filter((path) => path === prefix || path.startsWith(`${prefix}/`));
    },
    read: (path) => store.read(path),
    head: async () => null,
  };
}

export interface WorkspaceLocDeps {
  store: WorkspaceFileStore;
  /** The project's display name (the folder's name in replies). */
  name: string;
  text: LocText;
  /** A failure the reply survives (an unreadable baseline). */
  report?: (message: string) => void;
}

export function workspaceLocExecutor({ store, name, text, report = (message) => console.warn(message) }: WorkspaceLocDeps): ComposerCommandExecutor {
  return (args) => locExecutor({
    // A read-only command: nothing is ever written, so there is nothing to approve.
    port: createStoreWorkspacePort({ store, name, confirm: async () => false }),
    text,
    measure: (_root, scope) => measureCodeSize(storeCodeSizePort(store), { scope }),
    report,
  })(args);
}
