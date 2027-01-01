export { parseComposerInput, describeComposerProblem, composerCommandName, heldCommand, spokenCommandLine } from './parse';
export { createComposerCommandRegistry, HELP_COMMAND_ID } from './registry';
export type {
  ComposerCommand,
  ComposerCommandArg,
  ComposerCommandAvailability,
  ComposerCommandChoice,
  ComposerCommandFlag,
  ComposerCommandLabels,
  ComposerCommandProblem,
  ComposerCommandRegistry,
  ComposerHelpEntry,
  ComposerHelpModel,
  ComposerInput,
} from './types';

// One pipeline for every host: the reply shapes, the dispatch, the acknowledged job and the in-page host.
export type {
  ComposerCommandsInit,
  ComposerInputResult,
  ComposerJobReply,
  ComposerOutcome,
  ComposerReply,
  ComposerReplyAction,
} from './reply';
export { isComposerReply, replyFromContent, storedComposerReply } from './reply';
export { actionExecutor, ComposerCommandGoneError, classifyComposerLine, handleComposerInput, replyToComposerLine } from './dispatch';
export type {
  ComposerCommandExecutor,
  ComposerCommandInput,
  ComposerExecutionContext,
  ComposerDispatchDeps,
  ComposerDispatchText,
  ComposerLine,
} from './dispatch';
export { persistableReply, replyRowOf, replyText } from './replyRow';
export type { ReplyRow } from './replyRow';
export { startComposerJob } from './jobs';
export type { ComposerJobPorts, ComposerJobRequest, ComposerJobStarter, ComposerStarted } from './jobs';
export type { ComposerCommandHostPort } from './hostPort';
export { createLocalComposerHost } from './localHost';
export type { LocalComposerHostOptions } from './localHost';

// The surface's side of a run: the line's row, the run store, the line/menu actions.
export { CommandRuns, commandRunStatus } from './runStore';
export type { CommandRunsState, CommandRunStatus } from './runStore';
export { runCommandLine } from './runLine';
export type { CommandRow, CommandRunPorts, CommandRunResult, RefusedRuns } from './runLine';
export { composerCommandActions, isCommandLine, mayBeComposerCommand } from './actions';
export type { CommandActionDeps } from './actions';

// NOT exported here: the registration seam (`contributions.tsx`, the web's provider and hooks) is React. This subpath
// (`@seanhogg/builderforce-brain-embedded/composerCommands`) is React-free for the extension host, so the seam is
// exported from the package root (`src/index.ts`) alone.

/** Default Actions-tab copy shared with the editor translation bundle. */
export const COMPOSER_ACTION_LABELS = {
  actionsTab: 'Actions',
  actionsEmpty: 'No commands are available here',
  commandUnavailable: 'Unavailable',
  noSuchCommand: 'No such command: /{name}',
  commandValues: '{name} values:',
  commandOpenValue: 'or another value',
  commandOpenPath: 'or a file or folder path',
} as const;
