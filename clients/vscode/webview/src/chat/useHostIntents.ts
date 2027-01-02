/**
 * Host-driven intents: the Sessions sidebar and the task / project-page commands drive
 * this singleton panel — open a fresh chat, focus an existing one, or open a chat
 * scoped to (and linked with) a work item, the prompt pre-filled. Lifted out of the
 * chat surface unchanged.
 */

import { useEffect } from 'react';
import type { BrainPersistenceAdapter } from '@seanhogg/builderforce-brain-embedded';
import { onIntent, type BrainIntent } from '../bridge/vscodeBridge';

/** A seeded chat that could not be created or opened is reported (the webview's console, as its other catches do), never dropped. */
const reportIntentError = (error: unknown): void => console.error('[builderforce] host intent failed', error);

export function useHostIntents({ persistence, projectId, setChatId, setInput, reloadChats, inviteAgent, onInviteFailed, linkTicket, requestSend, t }: {
  persistence: BrainPersistenceAdapter;
  /** The sidebar's project — a seeded chat lands there when its item names none. */
  projectId: number | null;
  setChatId: (id: number | null) => void;
  setInput: (text: string) => void;
  reloadChats: () => void;
  /** Adds an agent to a chat's participants; rejects when it cannot. */
  inviteAgent: (chatId: number, agent: { ref: string; kind: string }) => Promise<void>;
  /** The agent a draft names is not in the chat that opened for it. Stable: a state setter. */
  onInviteFailed: (chatId: number) => void;
  linkTicket: (chatId: number, ticket: { kind: string; ref: string }) => Promise<void>;
  /** A seed with `send`: submit the seeded draft through the composer's ONE submit door (once the seeded chat has rendered). */
  requestSend: () => void;
  t: (key: string, fallback: string) => string;
}) {
  useEffect(() => {
    return onIntent((intent: BrainIntent) => {
      if (intent.kind === 'new') {
        setChatId(null);
        setInput('');
      } else if (intent.kind === 'seed') {
        const { ticket, agent } = intent;
        if (ticket || agent) {
          // A project-page row (roadmap/spec/…) or a draft that names an agent: create the chat
          // eagerly and seed the prompt. The item is linked (the rail then shows it); the agent
          // joins BEFORE the chat is shown, so the participants read with it know the name.
          const seedTitle = (ticket?.title ?? (intent.text?.trim() || t('app.newChat', 'New chat'))).slice(0, 60);
          persistence
            .createChat({ title: seedTitle, projectId: ticket?.projectId ?? projectId ?? null })
            .then(async (chat) => {
              // One that cannot join is reported and told above the composer, and the person still gets their draft.
              if (agent) await inviteAgent(chat.id, agent).catch((error: unknown) => { reportIntentError(error); onInviteFailed(chat.id); });
              setChatId(chat.id);
              setInput(intent.text ?? '');
              reloadChats();
              if (ticket) void linkTicket(chat.id, ticket);
              if (intent.send) requestSend();
            })
            .catch(reportIntentError);
        } else {
          // Ticket-less editor entry point (review PRs / fix errors / open a PR): open a
          // fresh chat with the prompt pre-filled; the user can tweak before sending.
          setChatId(null);
          setInput(intent.text ?? '');
          if (intent.send) requestSend();
        }
      } else if (intent.kind === 'focus' && intent.chatId != null) {
        setChatId(intent.chatId);
      } else if (intent.kind === 'task' && intent.task) {
        const task = intent.task;
        const title = `${task.key ? `${task.key} ` : ''}${task.title}`.slice(0, 60);
        persistence
          .createChat({ title, projectId: task.projectId ?? null })
          .then((chat) => {
            setChatId(chat.id);
            const taskLabel = `${task.key ? `${task.key}: ` : ''}${task.title}`;
            const template = task.dispatched
              ? t('app.taskSeedDispatched', "I just dispatched {task} to run on the platform. Check the latest execution's status and trace, then help me follow up.")
              : t('app.taskSeed', "Let's work on {task}.");
            setInput(template.replace('{task}', taskLabel));
            reloadChats();
            // Link the task/epic/gap it was opened for (a host-supplied ticket wins;
            // else derive the kind from the task's own type).
            const ticket = intent.ticket
              ?? { kind: task.taskType === 'epic' ? 'epic' : task.taskType === 'gap' ? 'gap' : 'task', ref: String(task.id) };
            void linkTicket(chat.id, ticket);
          })
          .catch(reportIntentError);
      }
    });
    // Same keys as before the lift: `setChatId` / `setInput` / `onInviteFailed` are stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistence, reloadChats, t, inviteAgent, linkTicket, projectId, requestSend]);
}
