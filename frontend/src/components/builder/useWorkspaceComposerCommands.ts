// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useCallback, useContext, useMemo } from 'react';
import { useRegisterComposerCommands, type ComposerCommandContribution } from '@seanhogg/builderforce-brain-embedded';
import { LAUNCH_COMMAND_ID, LOC_COMMAND_ID, STARTER_KIT_COMMAND_ID } from '@builderforce/composer-commands';
import { ConfirmContext } from '@/components/confirmContext';
import { useWebComposerCommandText, useWebLaunchText, useWebWorkspaceCommandText } from '@/lib/brain/composerCommands/useWebComposerCommandText';
import { CODE_EDIT_COMMAND_IDS, workspaceCodeExecutors } from '@/lib/workspace/workspaceCodeExecutors';
import { workspaceStarterKitExecutor } from '@/lib/workspace/workspaceStarterKit';
import { workspaceLaunchExecutor, type WorkspaceRunStart } from '@/lib/workspace/workspaceLaunch';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';

/**
 * While a workspace is open (Studio, or the canvas's App surface), the Brain's `/starter-kit` writes into IT: the composer
 * command registers here and leaves with the workspace. The files go through the workspace's own store, so the editor and
 * the preview pick them up like any other write.
 *
 * The approval is the app's confirm primitive (`ConfirmContext`, what `useConfirm` reads). It is the ONLY awaitable
 * confirm the app has: its modal is the destructive one (`ConfirmOptions.destructive`), and the non-destructive
 * alternatives (a toast, `InlineConfirmButton`) cannot be awaited from inside a running command. The kit words its own
 * question ("…No existing file is overwritten." / "Write files"), so a write into a non-empty folder reads as the
 * non-destructive ask it is, and the overwrite question names every file it would replace. A host with no confirm
 * dialog mounted cannot ask, so the answer is "not approved" — nothing is ever overwritten unasked.
 *
 * `enabled: false` registers no executor (a workspace with no code to take a kit, or a viewer who may not write); the
 * registrant knows why, so `unavailableReason` is what the disabled command tells the person.
 *
 * `startRun` (the host's way to start the app's run: Studio's workspace application, the canvas's App surface) registers
 * the web `/launch` beside `/starter-kit` (`workspaceLaunch.ts`), and the kit's reply (and a written manifest's) then offers it.
 *
 * `codeCommands` adds `/manifest init|move`, `/loc`, `/scan` and `/scan-fix` over the same workspace (`workspaceCodeExecutors`),
 * in the SAME contribution and with the SAME approval dialog. `/loc` only reads, so `canMeasure` lets it run where the rest may not.
 */
export function useWorkspaceComposerCommands({ store, name, enabled = true, unavailableReason, startRun, codeCommands = false, canMeasure = enabled, starterKit = true, siteId }: {
  /** The workspace's files; null while there is none (nothing registers). */
  store: WorkspaceFileStore | null;
  name: string;
  enabled?: boolean;
  /** Why `/starter-kit` (and the code commands) cannot run here, in the person's language, when `enabled` is false. Absent ⇒ the generic reason. */
  unavailableReason?: string;
  /** Start the app's run when this tab holds none. Absent ⇒ no `/launch` here. A written manifest and kit offer `/launch` only then. */
  startRun?: () => Promise<WorkspaceRunStart>;
  /** Also register `/manifest`, `/loc`, `/scan` and `/scan-fix` (`workspaceCodeExecutors`). */
  codeCommands?: boolean;
  /** `/loc` only reads: it may run where `enabled` is false (a viewer of a board). Default: as `enabled`. */
  canMeasure?: boolean;
  /** Register `/starter-kit` and `/launch` (default). `false`: only the code commands (a surface whose kit commands are its own). */
  starterKit?: boolean;
  /** The board's card whose run `/launch` is about, where the workspace is a card's. */
  siteId?: string;
}): void {
  const text = useWebComposerCommandText();
  const launchText = useWebLaunchText();
  const codeText = useWebWorkspaceCommandText();
  const confirmDialog = useContext(ConfirmContext);
  const confirm = useCallback(
    async (message: string, approve: string) => (confirmDialog ? confirmDialog({ message, confirmLabel: approve }) : false),
    [confirmDialog],
  );
  // `/starter-kit` and `/launch`: one contribution.
  const kitContribution = useMemo((): ComposerCommandContribution | null => {
    if (!starterKit) return null;
    if (enabled && store) {
      const executors: ComposerCommandContribution['executors'] = {
        [STARTER_KIT_COMMAND_ID]: workspaceStarterKitExecutor({ store, name, confirm, text, offerLaunch: startRun !== undefined }),
        ...(startRun ? { [LAUNCH_COMMAND_ID]: workspaceLaunchExecutor({ store, name, startRun, text: launchText, ...(siteId !== undefined && { siteId }) }) } : {}),
      };
      return { executors };
    }
    return unavailableReason ? { executors: {}, unavailable: { [STARTER_KIT_COMMAND_ID]: unavailableReason } } : null;
  }, [starterKit, enabled, store, name, confirm, text, launchText, startRun, unavailableReason, siteId]);

  // The code commands: a SEPARATE contribution (same confirm, same builder), so each registrant's ids stay its own.
  const codeContribution = useMemo((): ComposerCommandContribution | null => {
    if (!codeCommands) return null;
    const code = store ? workspaceCodeExecutors({ store, name, confirm, text: codeText, offerLaunch: startRun !== undefined }) : {};
    if (enabled && store) return { executors: code };
    // Not enabled (a viewer, an app with no code workspace): only the read-only `/loc` may still run, where allowed.
    const executors: ComposerCommandContribution['executors'] = canMeasure && code[LOC_COMMAND_ID] ? { [LOC_COMMAND_ID]: code[LOC_COMMAND_ID] } : {};
    if (!unavailableReason) return Object.keys(executors).length > 0 ? { executors } : null;
    const refused = [...CODE_EDIT_COMMAND_IDS, ...(executors[LOC_COMMAND_ID] ? [] : [LOC_COMMAND_ID])];
    return { executors, unavailable: Object.fromEntries(refused.map((id) => [id, unavailableReason])) };
  }, [enabled, canMeasure, codeCommands, store, name, confirm, codeText, startRun, unavailableReason]);

  useRegisterComposerCommands(kitContribution);
  useRegisterComposerCommands(codeContribution);
}
