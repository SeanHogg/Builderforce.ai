// No `'use client'`: this module exports hooks and helpers, not a component, so a directive marks no boundary.

import { useMemo } from 'react';
import { createComposerCommandRegistry, useComposerCommandContributions } from '@seanhogg/builderforce-brain-embedded';
import type { ComposerCommandChoice, ComposerCommandExecutor, ComposerCommandRegistry } from '@seanhogg/builderforce-brain-embedded';
import {
  ASSIGN_COMMAND_ID,
  buildComposerCommands,
  LAUNCH_COMMAND_ID,
  LOC_COMMAND_ID,
  MANIFEST_COMMAND_ID,
  SCAN_COMMAND_ID,
  SCAN_FIX_COMMAND_ID,
  STARTER_KIT_COMMAND_ID,
} from '@builderforce/composer-commands';
import type { WebComposerChoiceLabels, WebComposerCommandText, WebComposerReasons } from './webComposerCommandText';
import { useWebComposerCommandText, useWebComposerRegistryCopy } from './useWebComposerCommandText';

/** Every command the registry lists. A command in this list with no executor is shown, disabled, with a reason. */
const COMMAND_IDS: readonly string[] = [
  STARTER_KIT_COMMAND_ID, MANIFEST_COMMAND_ID, LAUNCH_COMMAND_ID, SCAN_COMMAND_ID, SCAN_FIX_COMMAND_ID, LOC_COMMAND_ID,
];

/**
 * Why each command with NO registered executor cannot run — never hidden, only disabled with this reason.
 * A page that knows its situation words the reason itself (`contributed`: a viewer who may not edit, an app with no
 * code workspace). Otherwise every command here needs an app's files — the canvas or Studio registers them — and says
 * to open one (`reasons.starterKit` for `/starter-kit`, `reasons.needsApp` for the rest).
 */
export function webUnavailableReasons(
  registered: Readonly<Record<string, ComposerCommandExecutor>>,
  reasons: WebComposerReasons,
  contributed: Readonly<Record<string, string>> = {},
): Record<string, string> {
  const unavailable: Record<string, string> = {};
  for (const id of COMMAND_IDS) {
    if (registered[id]) continue;
    unavailable[id] = contributed[id] ?? (id === STARTER_KIT_COMMAND_ID ? reasons.starterKit : reasons.needsApp);
  }
  return unavailable;
}

/** The web's registry: the shared command list, with what this page cannot run marked unavailable. */
export function buildWebComposerRegistry(input: {
  registered: Readonly<Record<string, ComposerCommandExecutor>>;
  environments: readonly ComposerCommandChoice[];
  text: Pick<WebComposerCommandText, 'describe'>;
  reasons: WebComposerReasons;
  choices: WebComposerChoiceLabels;
  /** The reasons registrants worded for commands they cannot run (`ComposerCommandContribution.unavailable`). */
  contributed?: Readonly<Record<string, string>>;
  /** The agents `/assign` takes, where the page has a session (`ComposerCommandContribution.agents`). */
  agents?: readonly ComposerCommandChoice[] | undefined;
  /** The commands whose choices are still being read (`ComposerCommandContribution.settling`). */
  settling?: readonly string[] | undefined;
}): ComposerCommandRegistry {
  const { registered, environments, text, reasons, choices, contributed, agents, settling } = input;
  // The kits and extras are the catalogue's own (`starterKitChoices` / `starterKitExtraChoices`): never passed in.
  const commands = buildComposerCommands({
    // The web has no workspace "folder" to open: availability is decided per command by `unavailable` below.
    hasWorkspace: true,
    noWorkspaceReason: reasons.starterKit,
    environments,
    // No `launchUnavailableReason`: `/launch` runs where a workspace registers it (Studio, the canvas app), and is
    // disabled with `reasons.needsApp` through `unavailable` where none does.
    manifestMoveLabel: choices.manifestMove,
    stopLabel: choices.launchStop,
    externalLabel: choices.launchExternal,
    // No local certificate on the web, so no `trust` choice (`trustLabel` is left out).
    // `/assign` has no general reason: whoever names the agents says why one cannot be assigned.
    unavailable: {
      ...webUnavailableReasons(registered, reasons, contributed),
      ...(contributed?.[ASSIGN_COMMAND_ID] && !registered[ASSIGN_COMMAND_ID] ? { [ASSIGN_COMMAND_ID]: contributed[ASSIGN_COMMAND_ID] } : {}),
    },
    ...(agents ? { agents } : {}),
    ...(settling ? { settling } : {}),
  });
  return createComposerCommandRegistry(commands, { describe: text.describe });
}

/** The registry the web composer parses and lists with — rebuilt when a page registers or leaves, or the language changes. */
export function useWebComposerRegistry(): ComposerCommandRegistry {
  const text = useWebComposerCommandText();
  const { reasons, choices } = useWebComposerRegistryCopy();
  const { executors, environments, unavailable, agents, settling } = useComposerCommandContributions();
  return useMemo(
    () => buildWebComposerRegistry({ registered: executors, environments, text, reasons, choices, contributed: unavailable, agents, settling }),
    [executors, environments, unavailable, agents, settling, text, reasons, choices],
  );
}
