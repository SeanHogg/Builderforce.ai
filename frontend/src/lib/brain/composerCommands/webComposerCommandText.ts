/**
 * Every sentence the composer `/` commands say on the WEB, as the shared `ComposerCommandText` — worded from the
 * `composerCommands` catalog (English mirrors the editor's `labels.ts`, so both surfaces say the same thing).
 * Pure over a translate function, so it is unit-tested without React; `useWebComposerCommandText` binds it to next-intl.
 *
 * `/starter-kit` has its outcome wording here, `/launch` in `webLaunchText`, and `/manifest`, `/loc` and `/scan` in
 * `webWorkspaceCommandText.ts`. A command with no registered executor (a page with no workspace) is described (the
 * `/help` list shows it) and refused with a reason.
 */
import type { ComposerCommandProblem } from '@seanhogg/builderforce-brain-embedded';
import { MANIFEST_PATH, type ComposerCommandText } from '@builderforce/composer-commands';
import type { KitIssue } from '@builderforce/ide-templates/kits';
import type { WebLaunchText } from '@/lib/workspace/workspaceLaunch';

/** A next-intl translator over the `composerCommands` namespace, key-erased so this module needs no catalog types. */
export type ComposerTranslate = (key: string, values?: Record<string, string | number>) => string;

const list = (items: readonly string[]): string => items.join(', ');

const DESCRIPTION_KEYS: Readonly<Record<string, string>> = {
  help: 'describe.help',
  'starter-kit': 'describe.starterKit',
  manifest: 'describe.manifest',
  scan: 'describe.scan',
  'scan-fix': 'describe.scanFix',
  loc: 'describe.loc',
  improve: 'describe.improve',
  launch: 'describe.launch',
  assign: 'describe.assign',
};

function problemText(t: ComposerTranslate, problem: ComposerCommandProblem): string {
  switch (problem.code) {
    case 'missing-arg': return t('problem.missingArg', { name: problem.name });
    case 'missing-flag': return t('problem.missingFlag', { name: problem.name });
    case 'missing-value': return t('problem.missingValue', { name: problem.name });
    case 'bad-choice': return t('problem.badChoice', { value: problem.value, name: problem.name, choices: list(problem.choices) });
    case 'unknown-flag': return t('problem.unknownFlag', { name: problem.name });
    case 'duplicate-flag': return t('problem.duplicateFlag', { name: problem.name });
    case 'extra-arg': return t('problem.extraArg', { value: problem.value });
  }
}

/** One `composeKit` issue, worded from its code + params. */
export function kitIssueText(t: ComposerTranslate, issue: KitIssue): string {
  switch (issue.code) {
    case 'unknown-kit': {
      const p = issue.params;
      return t('kitIssue.unknownKit', {
        kit: p.kit, namedKits: list(p.namedKits), frontends: list(p.frontends), backends: list(p.backends), agentKits: list(p.agentKits),
      });
    }
    case 'unknown-extra': return t('kitIssue.unknownExtra', { extra: issue.params.extra, extras: list(issue.params.extras) });
    case 'missing-requirement': {
      const kind = issue.params.kind === 'frontend' ? 'frontend' : issue.params.kind === 'backend' ? 'backend' : 'extra';
      return t('kitIssue.missingRequirement', { part: issue.params.part, kind: t(`kitIssue.kind.${kind}`) });
    }
    case 'path-conflict': return t('kitIssue.pathConflict', { ...issue.params });
    case 'service-conflict': return t('kitIssue.serviceConflict', { ...issue.params });
    case 'resource-conflict': return t('kitIssue.resourceConflict', { ...issue.params });
    case 'capability-conflict': return t('kitIssue.capabilityConflict', { ...issue.params });
    case 'unknown-service': return t('kitIssue.unknownService', { part: issue.params.part, service: issue.params.service });
    case 'agent-conflict': return t('kitIssue.agentConflict', { key: issue.params.key, dropped: issue.params.dropped });
  }
}

/** The wording the web's dispatch and `/starter-kit` executor read. */
export type WebComposerCommandText = Pick<ComposerCommandText,
  | 'describe' | 'problem' | 'unavailable' | 'invalid' | 'failed'
  | 'kitIssues' | 'kitIssue' | 'writeRefused' | 'writeRefusedReason' | 'kitStopped' | 'pickFolder' | 'noFolderChosen'
  | 'kitNonEmpty' | 'kitConflicts' | 'kitWrite' | 'kitOverwrite' | 'kitDeclined' | 'kitWritten' | 'kitAlreadyInstalled'
  | 'kitRetry' | 'kitSupersedesLegacy' | 'kitReplacesServices' | 'services' | 'resources' | 'launchHint'
> & {
  /** A written kit's agents: the app's run was restarted so the preview picks them up (`workspaceStarterKit.ts`). */
  kitRunRestarted: string;
  /** …or it could not be, and the person restarts it. */
  kitRunRestartFailed: string;
};

export function webComposerCommandText(t: ComposerTranslate): WebComposerCommandText {
  const none = (): string => t('kit.none');
  return {
    describe: (id) => {
      const key = DESCRIPTION_KEYS[id];
      return key ? t(key, { manifest: MANIFEST_PATH }) : id;
    },
    problem: (problem) => problemText(t, problem),
    unavailable: (id, reason) => t('dispatch.unavailable', { id, reason }),
    invalid: (id) => t('dispatch.invalid', { id }),
    failed: (id, error) => t('dispatch.failed', { id, error }),

    kitIssues: t('kit.issues'),
    kitIssue: (issue) => kitIssueText(t, issue),
    writeRefused: (paths) => t('kit.writeRefused', { paths: list(paths) }),
    writeRefusedReason: t('kit.writeRefusedReason'),
    kitStopped: (file, reason, written) => t('kit.stopped', { file, reason, written: written.length > 0 ? list(written) : none() }),
    pickFolder: t('kit.pickFolder'),
    noFolderChosen: t('kit.noFolderChosen'),
    kitNonEmpty: (folder, count) => t('kit.nonEmpty', { folder, count }),
    kitConflicts: (folder, count, conflicts) => t('kit.conflicts', { folder, count, conflicts: list(conflicts) }),
    kitWrite: t('kit.write'),
    kitOverwrite: t('kit.overwrite'),
    kitDeclined: (folder) => t('kit.declined', { folder }),
    kitWritten: (kit, count, folder) => t('kit.written', { kit, count, folder }),
    kitAlreadyInstalled: (kit, folder) => t('kit.alreadyInstalled', { kit, folder }),
    kitRetry: t('kit.retry'),
    kitSupersedesLegacy: (file, canonical) => t('kit.supersedesLegacy', { file, canonical }),
    kitReplacesServices: t('kit.replacesServices'),
    services: (names) => t('kit.services', { names: names.length > 0 ? list(names) : none() }),
    resources: (names) => t('kit.resources', { names: names.length > 0 ? list(names) : none() }),
    // Said only where the web `/launch` is registered beside `/starter-kit` (`offerLaunch`). No `launchRemote`: nothing on the web is remote.
    launchHint: t('kit.launchHint'),
    kitRunRestarted: t('kit.runRestarted'),
    kitRunRestartFailed: t('kit.runRestartFailed'),
  };
}

/** The labels `/launch` quotes from the Agent World, and its no-model sentence: the UI's own copy, so they always match. */
export interface WebLaunchLabels {
  /** `agentWorld.grants.accept` ("Accept and activate"). */
  accept: string;
  /** `agentWorld.title` ("Agent World"). */
  world: string;
  /** `agentWorkforce.tab`: the preview's Agents tab. */
  tab: string;
  /** `agentWorkforce.noModel`. */
  noModel: string;
  /** `agentWorld.grants.declined`: the workforce's grants were declined, so nothing runs. */
  grantsDeclined: string;
  /** A run decline code the preview words (`livePreview.reason.<code>`), else undefined. */
  previewDecline: (code: string) => string | undefined;
}

/** What the web `/launch` says (`composerCommands.launch.*`). */
export function webLaunchText(t: ComposerTranslate, labels: WebLaunchLabels): WebLaunchText {
  return {
    started: (app) => t('launch.started', { app }),
    restarted: (app) => t('launch.restarted', { app }),
    declined: (app, code, detail) => {
      const reason = code === 'checksFailed' ? t('launch.checksFailed') : labels.previewDecline(code) ?? detail ?? code;
      return t('launch.declined', { app, reason: detail && reason !== detail ? `${reason} (${detail})` : reason });
    },
    restartFailed: (app) => t('launch.restartFailed', { app }),
    pending: (app) => t('launch.pending', { app }),
    inPreview: (app) => t('launch.inPreview', { app }),
    noManifest: (app) => t('launch.noManifest', { app }),
    launched: (count) => t('launch.launched', { count }),
    alreadyLaunched: t('launch.alreadyLaunched'),
    review: t('launch.review', { accept: labels.accept, world: labels.world, tab: labels.tab }),
    active: t('launch.active', { world: labels.world, tab: labels.tab }),
    noModel: labels.noModel,
    grantsDeclined: labels.grantsDeclined,
    stopped: (app) => t('launch.stopped', { app }),
    nothingToStop: (app) => t('launch.nothingToStop', { app }),
    notOnWeb: (choice) => t('launch.notOnWeb', { choice }),
  };
}

/** Why a command is disabled on the web, by what is missing. */
export interface WebComposerReasons {
  /** `/starter-kit` needs an app's files: the canvas, or an app open in Studio. */
  starterKit: string;
  /** The commands the desktop app alone runs (kept for hosts that still list one; the web's own use `needsApp`). */
  desktop: string;
  /**
   * `/manifest`, `/loc`, `/scan`, `/scan-fix` and `/launch` on a page with no workspace: they run on the web, over an app's
   * files.
   */
  needsApp: string;
}

export const webComposerReasons = (t: ComposerTranslate): WebComposerReasons => ({
  starterKit: t('reasons.starterKit'),
  desktop: t('reasons.desktop'),
  needsApp: t('reasons.needsApp'),
});

/**
 * Why `/starter-kit` cannot run on a page that DOES know its situation (the registrant words it, `unavailable` on a
 * contribution): a viewer may not edit the board, or its app has no code workspace to take the kit.
 */
export interface WebStarterKitReasons {
  cannotEdit: string;
  noCodeWorkspace: string;
}

export const webStarterKitReasons = (t: ComposerTranslate): WebStarterKitReasons => ({
  cannotEdit: t('reasons.cannotEdit'),
  noCodeWorkspace: t('reasons.noCodeWorkspace'),
});

/** The labels of the choices the registry lists for commands the web shows disabled. */
export interface WebComposerChoiceLabels {
  manifestMove: string;
  launchStop: string;
  launchExternal: string;
}

export const webComposerChoiceLabels = (t: ComposerTranslate): WebComposerChoiceLabels => ({
  manifestMove: t('menu.manifestMoveChoice'),
  launchStop: t('menu.launchStopChoice'),
  launchExternal: t('menu.launchExternalChoice'),
});
