// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useMemo } from 'react';
import { useRegisterComposerCommands, type ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import { STARTER_KIT_COMMAND_ID } from '@builderforce/composer-commands';
import { composeKit, listStarterKits } from '@builderforce/ide-templates/kits';
import { useWorkspaceComposerCommands } from '@/components/builder/useWorkspaceComposerCommands';
import { useComposerTranslate, useWebComposerCommandText, useWebStarterKitReasons } from '@/lib/brain/composerCommands/useWebComposerCommandText';
import type { WebComposerCommandText } from '@/lib/brain/composerCommands/webComposerCommandText';
import { hasCodeWorkspace } from '@/lib/canvasBuildContext';
import type { SessionApp } from '@/lib/canvasSessionApp';
import type { CanvasSessionAppActions } from './useCanvasSessionApp';

/**
 * Starter kits are web apps: the same `designer` modality the canvas's own kit picker creates them with
 * (`CanvasAppSurface` → `onStartKit`, and `canvas_create_build`'s "Starter kits require the designer modality").
 */
const KIT_APP_MODALITY = 'designer' as const;

const listOf = (value: string | string[] | undefined): string[] => (Array.isArray(value) ? value : typeof value === 'string' ? [value] : []);

/**
 * `/starter-kit` on a board with NO app yet: the kit becomes the board's first app — a new Builder object with the kit's files
 * behind it, made the app the surface runs — instead of being written into an existing workspace. A kit with issues makes nothing.
 */
export function canvasStarterKitExecutor({ text, createApp, selectApp, added }: {
  text: Pick<WebComposerCommandText, 'kitIssues' | 'kitIssue'>;
  createApp: CanvasSessionAppActions['createApp'];
  selectApp: CanvasSessionAppActions['selectApp'];
  /** "Added the <kit> starter app to the board." */
  added: (kitTitle: string) => string;
}): ComposerCommandExecutor {
  return async (args) => {
    const kitId = String(args.kit);
    const extras = listOf(args.with);
    const kit = composeKit(kitId, extras);
    if (kit.issues.length > 0) return { kind: 'text', tone: 'error', lines: [text.kitIssues, ...kit.issues.map(text.kitIssue)] };
    const title = listStarterKits().find((entry) => entry.value === kitId)?.label ?? kitId;
    const build = await createApp({ title, modality: KIT_APP_MODALITY, kitId, ...(extras.length > 0 ? { extras } : {}) });
    selectApp(build.objectId);
    return { kind: 'text', tone: 'info', lines: [added(title)] };
  };
}

/**
 * The canvas's `/starter-kit` for the Brain composer, whichever state the board is in:
 *  - NO app yet (the empty board): the kit becomes the board's first app (`canvasStarterKitExecutor`).
 *  - an app with a code workspace: the kit is written into THAT app's workspace, like in Studio (`useWorkspaceComposerCommands`),
 *    whether or not the App surface is the one on screen.
 * `canEdit` false (a viewer), or an app with no code workspace, registers no executor and says why (`unavailableReason`).
 */
export function useCanvasComposerStarterKit({ app, createApp, selectApp, canEdit }: {
  app: SessionApp | null;
  createApp: CanvasSessionAppActions['createApp'];
  selectApp: CanvasSessionAppActions['selectApp'];
  canEdit: boolean;
}): void {
  const text = useWebComposerCommandText();
  const t = useComposerTranslate();
  const reasons = useWebStarterKitReasons();
  const codeWorkspace = app != null && hasCodeWorkspace(app.modality);
  // Why the command is disabled, when it is: a viewer may not write; an app with no code workspace has nowhere to take a kit.
  // An empty board that may be edited is NOT disabled — the first-app executor below owns that state.
  const unavailableReason = !canEdit ? reasons.cannotEdit : app != null && !codeWorkspace ? reasons.noCodeWorkspace : undefined;
  useWorkspaceComposerCommands({
    store: app?.store ?? null,
    name: app?.title ?? '',
    enabled: canEdit && codeWorkspace,
    ...(unavailableReason ? { unavailableReason } : {}),
  });
  const contribution = useMemo(() => (canEdit && app == null
    ? { executors: { [STARTER_KIT_COMMAND_ID]: canvasStarterKitExecutor({ text, createApp, selectApp, added: (kit) => t('canvas.added', { kit }) }) } }
    : null), [canEdit, app, text, createApp, selectApp, t]);
  useRegisterComposerCommands(contribution);
}
