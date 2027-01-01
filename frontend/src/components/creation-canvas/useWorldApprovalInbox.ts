import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { foldProtocol, type AskDecision } from '@builderforce/agent-world';
import { useSessionApprovalInbox, type WorldAskDesk } from './agents/useSessionApprovalInbox';
import { useApprovalInbox } from './useApprovalInbox';

/** Show exactly the pending provenance entries that the board's approval desk can review, with what the session's agents ask. */
export function useWorldApprovalInbox(source: WorldAskDesk): WorldAskDesk {
  const activity = useSessionApprovalInbox(source);
  const { board, reviewer, items, decide } = useApprovalInbox();
  const t = useTranslations('roomStations.approvals');
  const pending = useMemo(() => new Map(board?.edits && reviewer ? items.map(item => [
    JSON.stringify([board.sessionId, item.objectId, ...item.pending.map(entry => entry.id)]), item,
  ] as const) : []), [board, reviewer, items]);
  const worldState = useMemo(() => {
    let state = activity.worldState;
    for (const [askId, item] of pending) {
      const entry = item.pending[0]!;
      state = foldProtocol(state, {
        type: 'agent.waiting', kind: 'approval', agentId: entry.by.ref, askId,
        question: item.title || item.kind, tool: item.pending.map(change => change.field).join(', '), options: [],
      }, { seq: 0, ts: Date.parse(item.waitingSince) });
    }
    return state;
  }, [pending, activity.worldState]);
  const onAnswer = async (decision: AskDecision) => {
    const item = pending.get(decision.askId);
    if (!item) return activity.onAnswer(decision);
    const outcome = decide(item, decision.approved ? 'approve' : 'refuse');
    if (!outcome?.ok) {
      const reason = outcome?.reason === 'self-approval' ? 'selfApproval' : 'nothingPending';
      const message = t(reason);
      board?.notice(message);
      throw new Error(message);
    }
  };
  return { worldState, onAnswer };
}
