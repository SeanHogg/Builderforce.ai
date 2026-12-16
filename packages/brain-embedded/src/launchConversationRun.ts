/**
 * launchConversationRun — how a conversation STARTS a run, as a plain function (no React): the host's run-time parts
 * (`prepareRun`) laid over the request the conversation built, the last chance for a Stop pressed while the run got ready
 * (an answer row says so instead of a run), the chat's continuation bound, then the shared `startRun`. ONE definition:
 * `useBrainConversation`'s `launch` calls it with its refs and setters as the ports, and the pipeline bench's Rovr driver
 * calls it with its own, so the bench measures the launch a person's send goes through.
 *
 * {@link bindConversationContinuation} is the continuation half (`useContinuation` binds through it): direction a run never
 * reads becomes that chat's next turn, unless the run executes elsewhere (a host-driven run).
 */
import type { BrainMessage } from './types';
import type { BrainPersistenceAdapter } from './config';
import { getRunDriver } from './runDriver';
import { continueOnSettle, type ContinueBinding } from './runStore/continueChat';
import { startRun, stopBeforeStart, type BrainRunRequest, type RunKey } from './brainRunStore';

export type PrepareRun = (chatId: number) => Promise<Partial<BrainRunRequest>>;

export interface ConversationLaunchPorts {
  persistence: BrainPersistenceAdapter;
  /** The host's run-time parts for a chat row (its tools write that chat's ledger); a session-keyed conversation has none. */
  prepareRun?: PrepareRun;
  /** Whether Stop was pressed while the run got ready. Read once, after `prepareRun`. */
  cancelled(): boolean;
  /** `prepareRun` refused: the message the conversation shows. */
  refused(message: string): void;
  /** The answer row a Stop before the start wrote. */
  stoppedBeforeStart?(row: BrainMessage): void;
  /** The run is starting: past this, a Stop reaches the run itself. */
  starting?(): void;
  /** Bind the chat's continuation (a chat row only). */
  bindContinuation?(chatId: number): void;
}

/** The message a refused `prepareRun` shows. */
const refusalOf = (error: unknown): string => (error instanceof Error ? error.message : 'Could not start the run.');

/** Start a run on `id`; resolves when it settles, or at once when `prepareRun` refuses or Stop came first. */
export async function launchConversationRun(id: RunKey, request: BrainRunRequest, ports: ConversationLaunchPorts): Promise<void> {
  let extra: Partial<BrainRunRequest> | null = null;
  if (ports.prepareRun && typeof id === 'number') {
    try {
      extra = await ports.prepareRun(id);
    } catch (e) {
      ports.refused(refusalOf(e));
      return;
    }
  }
  // A Stop while this run got ready (its send persisting, the host preparing): it never starts, and an answer row says so - or
  // a reopened chat would start it after all.
  if (ports.cancelled()) {
    const row = await stopBeforeStart(id, id, ports.persistence, undefined, extra?.runId ?? request.runId);
    if (row) ports.stoppedBeforeStart?.(row);
    return;
  }
  ports.starting?.();
  // Direction the run never reads becomes this chat's next turn (a session key has no chat to continue).
  if (typeof id === 'number') ports.bindContinuation?.(id);
  await startRun(id, { ...request, ...extra });
}

/**
 * Bind `chatId`'s continuation, reading the conversation's ports when it is used. Returns the binding (to release it with
 * `releaseContinuation`), or undefined when the run executes elsewhere (a host-driven run: its host wakes its own).
 */
export function bindConversationContinuation(
  chatId: number,
  latest: () => { persistence: BrainPersistenceAdapter; prepareRun?: PrepareRun | undefined },
): ContinueBinding | undefined {
  if (getRunDriver()) return undefined;
  const binding: ContinueBinding = {
    ports: () => latest().persistence,
    prepareRun: (id) => {
      const prepareRun = latest().prepareRun;
      return prepareRun ? prepareRun(id) : Promise.resolve({});
    },
  };
  continueOnSettle(chatId, binding);
  return binding;
}
