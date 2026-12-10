/**
 * THE APP'S AGENTS TALK IN THE CANVAS CHAT. While the session's room publishes a workforce (`publishWorkforceRuns`), each
 * of its chat messages (`workforceChatEntry`: an assignment taken on, a report, an approval asked for, a failure) is
 * appended to the canvas timeline authored by the agent (`authoredBy: { kind: 'agent', ref: 'manifest:<id>' }`), and
 * each step of the team's grant review is said as a system row. The entry's id is the row's `clientMessageId`, so an
 * event heard twice is one row.
 */
import { useEffect } from 'react';
import { bindWorkforceChat } from '@/lib/workforce/publishWorkforceRuns';
import { manifestAgentRef, type WorkforceChatEntry } from '@/lib/workforce/workforceChatEvents';
import type { UseCanvasBrainTurnDeps } from '../hooks/useCanvasBrainTurn';
import { useLatestRef } from '../hooks/useLatestRef';

type ChatDeps = Pick<UseCanvasBrainTurnDeps, 'appendTimeline' | 't'>;

/** How an entry reads in Chat: the role, the body and (for an agent's own message) its author. Null: nothing to say. */
export function workforceChatRow(entry: WorkforceChatEntry, t: ChatDeps['t']): { role: 'assistant' | 'system'; body: string; agentId?: string } | null {
  switch (entry.kind) {
    case 'assignment':
      return { role: 'assistant', agentId: entry.agentId, body: t('workforceChat.assigned', { task: entry.task }) };
    case 'report':
      return { role: 'assistant', agentId: entry.agentId, body: entry.output };
    case 'approval':
      return { role: 'assistant', agentId: entry.agentId, body: t('workforceChat.approval', { tool: entry.tool, summary: entry.summary }) };
    case 'failure':
      return { role: 'assistant', agentId: entry.agentId, body: t('workforceChat.failed', { reason: entry.reason }) };
    case 'grants':
      // `accepted` is the moment between the Accept and the team being up; `active` follows it and is the one said.
      if (entry.state === 'accepted') return null;
      return { role: 'system', body: t(`workforceChat.grants.${entry.state}`) };
  }
}

export function useWorkforceChat(sessionId: string, deps: ChatDeps): void {
  const latest = useLatestRef(deps);
  useEffect(() => bindWorkforceChat(sessionId, (entry) => {
    const { appendTimeline, t } = latest.current;
    const row = workforceChatRow(entry, t);
    if (!row) return;
    const metadata = row.agentId ? { authoredBy: { kind: 'agent' as const, ref: manifestAgentRef(row.agentId), name: row.agentId } } : {};
    appendTimeline(row.role, row.body, metadata, entry.id);
  }), [sessionId, latest]);
}
