/**
 * `/starter-kit` over a WEB workspace: the shared executor (`@builderforce/composer-commands`, the one the editor runs over a folder
 * on disk) bound to a `WorkspaceFileStore` through `composerWorkspacePort.ts`. The kit is composed, refused when it has issues,
 * confirmed before anything is overwritten, written file by file, and answered with what was written. The reply offers no
 * `/launch` (the web has none yet), so `WebComposerCommandText` words no launch sentence and needs no cast to the executor.
 *
 * One port per RUN (it caches the store's listing for that run), so the executor is made per call.
 */
import type { ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import { starterKitExecutor } from '@builderforce/composer-commands';
import type { WebComposerCommandText } from '@/lib/brain/composerCommands/webComposerCommandText';
import { createStoreWorkspacePort } from './composerWorkspacePort';
import type { WorkspaceFileStore } from './workspaceFileStore';

export interface WorkspaceStarterKitDeps {
  store: WorkspaceFileStore;
  /** The project's display name (the folder's name in replies). */
  name: string;
  /** The person's approval (the app's `useConfirm`). */
  confirm: (message: string, approve: string) => Promise<boolean>;
  text: WebComposerCommandText;
}

export function workspaceStarterKitExecutor({ store, name, confirm, text }: WorkspaceStarterKitDeps): ComposerCommandExecutor {
  // `offerLaunch: false`: the web has no `/launch` yet, so a written kit ends with neither its hint nor its button.
  return (args) => starterKitExecutor({ port: createStoreWorkspacePort({ store, name, confirm }), text, offerLaunch: false })(args);
}
