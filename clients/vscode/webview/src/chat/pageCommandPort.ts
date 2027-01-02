import type { BrainPersistenceAdapter, ComposerCommandHostPort, ComposerHelpModel } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsSessionAgents } from '@seanhogg/builderforce-brain-ui';
import type { InitData } from '../bridge/vscodeBridge';

/** The page's own `/` commands, as the chat uses them (`canvas/pageCommands.ts`). Both are hooks, and one constant of the screen. */
export interface PageCommandPort {
  /** The extension host's commands with the page's beside them: one list, and one host that gives each line to whoever answers it. */
  useCommands(bridge: ComposerCommandHostPort, hostHelp: ComposerHelpModel | undefined, persistence: Pick<BrainPersistenceAdapter, 'sendMessages'>): {
    host: ComposerCommandHostPort;
    help: ComposerHelpModel | undefined;
  };
  /** Who has a job in the open session and who can get one; a pick runs its command through `run`. */
  useSessionAgents(init: Pick<InitData, 'signedIn' | 'tenantId'>, run: (line: string) => void): PromptOptionsSessionAgents | undefined;
}
