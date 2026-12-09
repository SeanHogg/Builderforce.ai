// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useCallback, useContext, useMemo } from 'react';
import { useRegisterComposerCommands, type ComposerCommandContribution } from '@seanhogg/builderforce-brain-embedded';
import { STARTER_KIT_COMMAND_ID } from '@builderforce/composer-commands';
import { ConfirmContext } from '@/components/confirmContext';
import { useWebComposerCommandText } from '@/lib/brain/composerCommands/useWebComposerCommandText';
import { workspaceStarterKitExecutor } from '@/lib/workspace/workspaceStarterKit';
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
 */
export function useWorkspaceComposerCommands({ store, name, enabled = true, unavailableReason }: {
  /** The workspace's files; null while there is none (nothing registers). */
  store: WorkspaceFileStore | null;
  name: string;
  enabled?: boolean;
  /** Why `/starter-kit` cannot run here, in the person's language, when `enabled` is false. Absent ⇒ the generic reason. */
  unavailableReason?: string;
}): void {
  const text = useWebComposerCommandText();
  const confirmDialog = useContext(ConfirmContext);
  const confirm = useCallback(
    async (message: string, approve: string) => (confirmDialog ? confirmDialog({ message, confirmLabel: approve }) : false),
    [confirmDialog],
  );
  const contribution = useMemo((): ComposerCommandContribution | null => {
    if (enabled && store) {
      const executors: ComposerCommandContribution['executors'] = { [STARTER_KIT_COMMAND_ID]: workspaceStarterKitExecutor({ store, name, confirm, text }) };
      return { executors };
    }
    if (!unavailableReason) return null;
    const executors: ComposerCommandContribution['executors'] = {};
    const unavailable: NonNullable<ComposerCommandContribution['unavailable']> = { [STARTER_KIT_COMMAND_ID]: unavailableReason };
    return { executors, unavailable };
  }, [enabled, store, name, confirm, text, unavailableReason]);
  useRegisterComposerCommands(contribution);
}
