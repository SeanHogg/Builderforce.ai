/**
 * The `/` commands this page runs itself, beside the extension host's: `/assign`, whose session and agents only the page knows.
 *
 * One list and one `/help` for both, and one rule for who answers a line: the host its own commands, the page the rest.
 */
import { assignCommand, ASSIGN_COMMAND_ID } from '@builderforce/composer-commands';
import {
  composerCommandName, createComposerCommandRegistry, HELP_COMMAND_ID,
  type ComposerCommand, type ComposerCommandContributions, type ComposerCommandHostPort, type ComposerCommandRegistry, type ComposerHelpEntry, type ComposerHelpModel,
} from '@seanhogg/builderforce-brain-embedded';

const commandOf = ({ id, syntax, args, flags, example, availability, spoken }: ComposerHelpEntry): ComposerCommand =>
  ({ id, syntax, args, flags, example, availability, ...(spoken ? { spoken } : {}) });

/** The host's commands and the page's. `describe` words what the host's model does not. */
export function pageRegistry(
  hostHelp: ComposerHelpModel | undefined,
  { agents, executors, unavailable, settling }: Pick<ComposerCommandContributions, 'agents' | 'executors' | 'unavailable' | 'settling'>,
  describe: (id: string) => string,
): ComposerCommandRegistry {
  const entries = hostHelp?.entries ?? [];
  const described = new Map(entries.map(({ id, description }) => [id, description]));
  const reason = executors[ASSIGN_COMMAND_ID] ? undefined : unavailable[ASSIGN_COMMAND_ID];
  const own = agents ? [assignCommand(agents, reason === undefined ? { ok: true }
    : { ok: false, reason, ...(settling?.includes(ASSIGN_COMMAND_ID) ? { settling: true as const } : {}) })] : [];
  return createComposerCommandRegistry(
    [...own, ...entries.filter(({ id }) => id !== HELP_COMMAND_ID && id !== ASSIGN_COMMAND_ID).map(commandOf)],
    { describe: (id) => described.get(id) ?? describe(id) },
  );
}

/** Whether the page answers a line: its own command, and `/help` and unknown names once the host's commands are known, as only the page has the whole list. */
export function pageAnswers(line: string, registry: ComposerCommandRegistry, hostHelp: ComposerHelpModel | undefined): boolean {
  const name = composerCommandName(line);
  if (name === undefined || !registry.get(ASSIGN_COMMAND_ID)) return false;
  if (name === ASSIGN_COMMAND_ID) return true;
  const entries = hostHelp?.entries ?? [];
  return entries.length > 0 && (name === HELP_COMMAND_ID || !entries.some(({ id }) => id === name));
}

/** Both hosts as one. Each answers the lines it was given, so a reply comes from one of them alone. */
export function eitherHost(host: ComposerCommandHostPort, page: ComposerCommandHostPort, toPage: (line: string) => boolean): ComposerCommandHostPort {
  return {
    input: (req) => (toPage(req.text) ? page : host).input(req),
    onReply: (listener) => {
      const offHost = host.onReply(listener), offPage = page.onReply(listener);
      return () => { offHost(); offPage(); };
    },
  };
}
