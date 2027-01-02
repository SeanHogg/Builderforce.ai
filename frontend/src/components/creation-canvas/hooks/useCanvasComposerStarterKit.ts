// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useCallback, useMemo } from 'react';
import { useRegisterComposerCommands, type ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import { STARTER_KIT_COMMAND_ID } from '@builderforce/composer-commands';
import { declaresAgents, type WorkforceManifest } from '@builderforce/agent-workforce';
import { composeKit, listStarterKits } from '@builderforce/ide-templates/kits';
import { useWorkspaceComposerCommands } from '@/components/builder/useWorkspaceComposerCommands';
import { useComposerTranslate, useWebComposerCommandText, useWebStarterKitReasons } from '@/lib/brain/composerCommands/useWebComposerCommandText';
import type { WebComposerCommandText } from '@/lib/brain/composerCommands/webComposerCommandText';
import { hasCodeWorkspace } from '@/lib/canvasBuildContext';
import type { SessionApp } from '@/lib/canvasSessionApp';
import { cardAddress, sendWorkspaceCommand } from '@/lib/workspace/workspaceCommands';
import type { WorkspaceRunStart } from '@/lib/workspace/workspaceLaunch';
import type { CanvasSessionAppActions } from './useCanvasSessionApp';

/**
 * Starter kits are web apps: the same `designer` modality the canvas's own kit picker creates them with
 * (`CanvasAppSurface` → `onStartKit`, and `canvas_create_build`'s "Starter kits require the designer modality").
 */
const KIT_APP_MODALITY = 'designer' as const;

const listOf = (value: string | string[] | undefined): string[] => (Array.isArray(value) ? value : typeof value === 'string' ? [value] : []);

/**
 * `/starter-kit` on a board with NO app yet: the kit becomes the board's first app — a new Builder object with the kit's files
 * behind it, made the app the surface runs and shown on the App surface (its preview starts it, and an agent kit can open the World’s Agents drawer from there) — instead of being written into an existing workspace. A kit with issues makes nothing.
 */
export function canvasStarterKitExecutor({ text, createApp, selectApp, showApp, added }: {
  text: Pick<WebComposerCommandText, 'kitIssues' | 'kitIssue' | 'launchHint'>;
  createApp: CanvasSessionAppActions['createApp'];
  selectApp: CanvasSessionAppActions['selectApp'];
  /** Show the App surface: the new app’s preview is what the person sees next. */
  showApp: () => void;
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
    showApp();
    // A kit with agents is only half there until /launch starts them: say so, as the workspace's /starter-kit does.
    const launch = declaresAgents(kit.manifest as unknown as WorkforceManifest) ? [text.launchHint] : [];
    return { kind: 'text', tone: 'info', lines: [added(title), ...launch] };
  };
}

/**
 * `/launch` with no run in this tab: show the App surface and ask its card to run. The card's workspace is the run's one
 * starter: it leaves a run that is coming up alone, and starts one that its auto-run would not.
 */
function useShowAppRun(showApp: () => void, siteId: string | undefined): () => Promise<WorkspaceRunStart> {
  return useCallback(async (): Promise<WorkspaceRunStart> => {
    showApp();
    if (siteId !== undefined) sendWorkspaceCommand(cardAddress(siteId), { type: 'run' }, { whenReady: true });
    return { status: 'opening' };
  }, [showApp, siteId]);
}

/**
 * The canvas's `/starter-kit` for the Brain composer, whichever state the board is in:
 *  - NO app yet (the empty board): the kit becomes the board's first app (`canvasStarterKitExecutor`).
 *  - an app with a code workspace: the kit is written into THAT app's workspace, like in Studio (`useWorkspaceComposerCommands`),
 *    whether or not the App surface is the one on screen.
 * `canEdit` false (a viewer), or an app with no code workspace, registers no executor and says why (`unavailableReason`).
 *
 * Beside a workspace's `/starter-kit`, the web `/launch` (`workspaceLaunch.ts`): a run this tab does not hold yet is started
 * by showing the App surface and asking its card's workspace, the run's one starter, to run (`useRunOnCommand`).
 */
export function useCanvasComposerStarterKit({ app, createApp, selectApp, showApp, canEdit }: {
  app: SessionApp | null;
  createApp: CanvasSessionAppActions['createApp'];
  selectApp: CanvasSessionAppActions['selectApp'];
  /** Show the App surface (`CreationCanvas`'s `showApp`). */
  showApp: () => void;
  canEdit: boolean;
}): void {
  const text = useWebComposerCommandText();
  const t = useComposerTranslate();
  const reasons = useWebStarterKitReasons();
  const codeWorkspace = app != null && hasCodeWorkspace(app.modality);
  const startRun = useShowAppRun(showApp, app?.nodeId);
  // Why the command is disabled, when it is: a viewer may not write; an app with no code workspace has nowhere to take a kit.
  // An empty board that may be edited is NOT disabled — the first-app executor below owns that state.
  const unavailableReason = !canEdit ? reasons.cannotEdit : app != null && !codeWorkspace ? reasons.noCodeWorkspace : undefined;
  useWorkspaceComposerCommands({
    store: app?.store ?? null,
    name: app?.title ?? '',
    enabled: canEdit && codeWorkspace,
    ...(unavailableReason ? { unavailableReason } : {}),
    startRun,
    ...(app && { siteId: app.nodeId }),
  });
  const contribution = useMemo(() => (canEdit && app == null
    ? { executors: { [STARTER_KIT_COMMAND_ID]: canvasStarterKitExecutor({ text, createApp, selectApp, showApp, added: (kit) => t('canvas.added', { kit }) }) } }
    : null), [canEdit, app, text, createApp, selectApp, showApp, t]);
  useRegisterComposerCommands(contribution);
}

/**
 * `/manifest`, `/loc`, `/scan` and `/scan-fix` over the board's app workspace: the SAME merged workspace hook (one confirm, one
 * executor builder) with only its code commands, registered beside the kit's. `/loc` only reads, so a viewer of the board may
 * still run it; an app with no code workspace says why.
 */
export function useCanvasComposerCodeCommands({ app, canEdit, showApp }: {
  app: SessionApp | null;
  canEdit: boolean;
  /** Show the App surface: `/launch` is registered beside, so a written manifest offers it. */
  showApp: () => void;
}): void {
  const startRun = useShowAppRun(showApp, app?.nodeId);
  const reasons = useWebStarterKitReasons();
  const codeWorkspace = app != null && hasCodeWorkspace(app.modality);
  const unavailableReason = !canEdit ? reasons.cannotEdit : app != null && !codeWorkspace ? reasons.noCodeWorkspace : undefined;
  useWorkspaceComposerCommands({
    store: app?.store ?? null,
    name: app?.title ?? '',
    enabled: canEdit && codeWorkspace,
    ...(unavailableReason ? { unavailableReason } : {}),
    startRun,
    starterKit: false,
    codeCommands: true,
    canMeasure: codeWorkspace,
  });
}
