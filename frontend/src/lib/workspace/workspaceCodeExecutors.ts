/**
 * The web's `/manifest`, `/loc`, `/scan` and `/scan-fix` executors over ONE workspace, by command id — the pure builder the
 * workspace registration hook (`useWorkspaceComposerCommands`) registers beside `/starter-kit` and `/launch`. No React:
 * what each executor does is in `workspaceManifest.ts`, `workspaceLoc.ts` and `workspaceScan.ts`.
 */
import type { ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import { LOC_COMMAND_ID, MANIFEST_COMMAND_ID, SCAN_COMMAND_ID, SCAN_FIX_COMMAND_ID, type LocText } from '@builderforce/composer-commands';
import type { WebManifestText, WebScanText } from '@/lib/brain/composerCommands/webWorkspaceCommandText';
import { workspaceLocExecutor } from './workspaceLoc';
import { workspaceManifestExecutor } from './workspaceManifest';
import { workspaceScanExecutor } from './workspaceScan';
import type { WorkspaceFileStore } from './workspaceFileStore';

/** The commands that write to the workspace (a manifest, ESLint's fixes): a viewer may not run them. `/loc` only reads. */
export const CODE_EDIT_COMMAND_IDS: readonly string[] = [MANIFEST_COMMAND_ID, SCAN_COMMAND_ID, SCAN_FIX_COMMAND_ID];

export interface WorkspaceCodeDeps {
  store: WorkspaceFileStore;
  /** The project's display name (the folder's name in replies). */
  name: string;
  /** The person's approval (the app's confirm primitive). */
  confirm: (message: string, approve: string) => Promise<boolean>;
  text: { manifest: WebManifestText; loc: LocText; scan: WebScanText };
  /** The web `/launch` is registered beside these: a written manifest offers it. */
  offerLaunch: boolean;
}

export function workspaceCodeExecutors({ store, name, confirm, text, offerLaunch }: WorkspaceCodeDeps): Record<string, ComposerCommandExecutor> {
  return {
    [MANIFEST_COMMAND_ID]: workspaceManifestExecutor({ store, name, confirm, text: text.manifest, offerLaunch }),
    [LOC_COMMAND_ID]: workspaceLocExecutor({ store, name, text: text.loc }),
    [SCAN_COMMAND_ID]: workspaceScanExecutor({ store, name, text: text.scan, fix: false }),
    [SCAN_FIX_COMMAND_ID]: workspaceScanExecutor({ store, name, text: text.scan, fix: true }),
  };
}
