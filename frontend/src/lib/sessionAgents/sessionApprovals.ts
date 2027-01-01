/** What waits for a person in a session: the ONE read of it, for the World's asks and an agent's panel. */
import { createSharedPoll, useSharedPoll } from '@/hooks/usePolledResource';
import { sessionAgentsApi, type SessionApproval } from '@/lib/sessionAgentsApi';

const NONE: readonly SessionApproval[] = [];
const POLL_MS = 10_000;

const approvalsPoll = createSharedPoll<string, readonly SessionApproval[]>({
  initial: NONE,
  load: (sessionId) => sessionAgentsApi.approvals(sessionId),
  nextDelayMs: () => POLL_MS,
});

export const refreshSessionApprovals = (sessionId: string): void => approvalsPoll.refresh(sessionId);

/** Null session: nobody is asked (a draft on this device, or somebody who may not answer). */
export function useSessionApprovals(sessionId: string | null): readonly SessionApproval[] {
  return useSharedPoll(approvalsPoll, sessionId ?? '', sessionId !== null).value;
}

/** How many changes of a run wait for an answer. */
export const changesWaiting = (waiting: readonly SessionApproval[], runId: number): number =>
  waiting.filter(({ canvasEdit }) => canvasEdit?.runId === runId).length;
