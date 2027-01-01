import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useRegisterComposerCommands, type ComposerCommandContribution } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsSessionAgents, SessionAgentChoice } from '@seanhogg/builderforce-brain-ui';
import { ASSIGN_COMMAND_ID } from '@builderforce/composer-commands';
import { useErrorText } from '@/i18n/useErrorMessage';
import { assignNames } from '@/lib/sessionAgents/assignNames';
import { assignSessionAgent } from '@/lib/sessionAgents/assignAgent';
import { figureIdOf } from '@/lib/sessionAgents/sessionAgentRoster';
import { useCanvasBoardBridge } from '../canvasBoardBridge';
import { useAwaitingServerText } from '../hooks/useAwaitingServer';
import { useSessionRoster } from './useSessionRoster';

/**
 * Giving an agent a job from the chat: `/assign CMO` (or just "Assign CMO"), and the same from the `/` menu's Agents tab. The menu
 * runs the command, so either way it stands in the chat's history and takes one path (`assignSessionAgent`).
 *
 * Returns what the menu lists; undefined outside a board, and until it is known who has a job already.
 */
export function useSessionAssign(run: (line: string) => void): PromptOptionsSessionAgents | undefined {
  const t = useTranslations('sessionAgents');
  const tReasons = useTranslations('composerCommands.reasons');
  const errorText = useErrorText();
  const board = useCanvasBoardBridge();
  const { sessionId, assigned, options, team } = useSessionRoster(board);
  const awaiting = useAwaitingServerText(board?.awaitingServer);
  const names = useMemo(() => assignNames(options, (area) => t(`picker.section.${area}`)), [options, t]);
  // Only these: the board is a new object on every change to it.
  const onBoard = board !== null;
  const session = board?.title ?? '';
  const openWorldAgent = board?.openWorldAgent;
  const reason = !board ? undefined
    : board.edits === null ? tReasons('cannotEdit')
      : sessionId === null ? awaiting ?? t('draftSession')
        : team === 'loading' ? t('assign.loading')
          : team === 'failed' ? t('assign.notLoaded')
            : undefined;

  const contribution = useMemo<ComposerCommandContribution | null>(() => {
    if (!onBoard) return null;
    // None while the team is not known: an "Assign …" line then waits for it, or is answered with the reason it could not be read.
    const agents = team !== 'ready' ? [] : [
      ...names.agents.map(({ called }) => ({ value: called })),
      ...[...names.shared.keys(), ...names.numbered.keys()].map((name) => ({ value: name, hidden: true })),
    ];
    if (reason !== undefined || sessionId === null) {
      return { executors: {}, agents, unavailable: { [ASSIGN_COMMAND_ID]: reason ?? '' }, ...(team === 'loading' ? { settling: [ASSIGN_COMMAND_ID] } : {}) };
    }
    return {
      agents,
      executors: {
        [ASSIGN_COMMAND_ID]: async ({ agent }) => {
          const name = names.numbered.get(String(agent)) ?? String(agent);
          const choices = names.shared.get(name);
          if (choices) return { kind: 'text', tone: 'error', lines: [t('assign.which', { name }), ...choices.map((choice) => `/${ASSIGN_COMMAND_ID} ${choice}`)] };
          const option = names.agents.find(({ called }) => called === name)?.option;
          if (!option) return { kind: 'text', tone: 'error', lines: [t('assign.unknown', { name })] };
          try {
            const { already } = await assignSessionAgent(sessionId, option);
            return { kind: 'text', tone: 'info', lines: [t(already ? 'assign.already' : 'assign.done', { name, session })] };
          } catch (error) {
            // error-logging: the API client has reported the failed request; the reply in the chat says why.
            return { kind: 'text', tone: 'error', lines: [t('assign.failed', { name, reason: errorText(error) })] };
          }
        },
      },
    };
  }, [onBoard, team, names, reason, sessionId, session, t, errorText]);
  useRegisterComposerCommands(contribution);

  return useMemo(() => {
    if (!onBoard || (sessionId !== null && assigned === null)) return undefined;
    const here = new Set(assigned?.map(({ agentRef }) => agentRef));
    const calledOf = new Map(names.agents.map(({ option, called }) => [option.ref, called]));
    // Named by the id its figure has, so the mark in the menu wears the figure's colour.
    const rowsOf = (inSession: boolean): SessionAgentChoice[] => options.filter(({ ref }) => here.has(ref) === inSession).map(({ ref, name, area }) => {
      const called = calledOf.get(ref);
      return { ref: figureIdOf(ref), name, ...(called && called !== name ? { label: called } : {}), ...(area ? { detail: t(`picker.section.${area}`) } : {}) };
    });
    return {
      assignedTitle: t('assign.inSession', { session }),
      assignTitle: t('assign.toSession', { session }),
      assigned: rowsOf(true),
      others: rowsOf(false),
      ...(reason === undefined ? {} : { unavailableReason: reason }),
      ...(openWorldAgent ? { onOpen: openWorldAgent } : {}),
      onAssign: (ref: string) => {
        const called = names.agents.find(({ option }) => figureIdOf(option.ref) === ref)?.called;
        if (called !== undefined) run(`/${ASSIGN_COMMAND_ID} ${called}`);
      },
    };
  }, [onBoard, sessionId, assigned, options, names, session, reason, openWorldAgent, run, t]);
}
