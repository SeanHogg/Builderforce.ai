/**
 * `/starter-kit` over a WEB workspace: the shared executor (`@builderforce/composer-commands`, the one the editor runs over a folder
 * on disk) bound to a `WorkspaceFileStore` through `composerWorkspacePort.ts`. The kit is composed, refused when it has issues,
 * confirmed before anything is overwritten, written file by file, and answered with what was written.
 *
 * Where the web `/launch` is registered beside it (`workspaceLaunch.ts`), the reply offers it (`offerLaunch`, its hint and
 * button). A written kit that declares agents restarts the app's run this tab holds (`restartRunForAgents`), so the preview's
 * Agent World can launch them; the reply says so.
 *
 * One port per RUN (it caches the store's listing for that run), so the executor is made per call.
 */
import type { ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import { starterKitExecutor } from '@builderforce/composer-commands';
import { declaresAgents, type WorkforceManifest } from '@builderforce/agent-workforce';
import type { ComposedKit } from '@builderforce/ide-templates/kits';
import type { WebComposerCommandText } from '@/lib/brain/composerCommands/webComposerCommandText';
import { activeRunFor } from '@/lib/runTarget/activeRun';
import { restartRunForAgents } from '@/lib/runTarget/runRestarts';
import { createStoreWorkspacePort } from './composerWorkspacePort';
import type { WorkspaceFileStore } from './workspaceFileStore';

export interface WorkspaceStarterKitDeps {
  store: WorkspaceFileStore;
  /** The project's display name (the folder's name in replies). */
  name: string;
  /** The person's approval (the app's `useConfirm`). */
  confirm: (message: string, approve: string) => Promise<boolean>;
  text: WebComposerCommandText;
  /** The web `/launch` is registered beside this command: the reply offers it. */
  offerLaunch?: boolean;
}

/** A written kit's agents reach the preview only through a run started after them: restart the one this tab holds. */
async function restartForKitAgents(projectId: string, kit: ComposedKit, text: WebComposerCommandText): Promise<string[]> {
  if (!declaresAgents(kit.manifest as unknown as WorkforceManifest) || !activeRunFor(projectId)) return [];
  const outcome = await restartRunForAgents(projectId);
  if (outcome === 'restarted') return [text.kitRunRestarted];
  return outcome === 'failed' ? [text.kitRunRestartFailed] : [];
}

export function workspaceStarterKitExecutor({ store, name, confirm, text, offerLaunch = false }: WorkspaceStarterKitDeps): ComposerCommandExecutor {
  const projectId = String(store.id);
  return (args) => starterKitExecutor({
    port: createStoreWorkspacePort({ store, name, confirm }),
    text,
    offerLaunch,
    onWritten: (kit) => restartForKitAgents(projectId, kit, text),
  })(args);
}
