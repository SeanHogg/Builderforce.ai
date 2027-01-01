import { useCallback, useState } from 'react';
import { useErrorText } from '@/i18n/useErrorMessage';
import { dutyOf, dutyToSave, sameDuty, type AgentDuty } from '@/lib/sessionAgents/agentDuty';
import { removeSessionAgent, saveSessionAgent } from '@/lib/sessionAgents/sessionAssignments';
import type { SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import type { SessionAgent } from '@/lib/sessionAgentsApi';

/** What was typed and not saved, kept while this tab is open: closing the panel or looking at another agent loses nothing. */
const unsaved = new Map<string, AgentDuty>();

export type DutyState = 'new' | 'unsaved' | 'saving' | 'saved';

/** One agent's duty in a session: what is stored, what is being written, and the writes. Mount it once per agent (`key`). */
export function useAgentDuty(sessionId: string, option: SessionAgentOption, listed: SessionAgent | undefined) {
  const errorText = useErrorText();
  const key = `${sessionId}|${option.ref}`;
  const [draft, setDraft] = useState(() => unsaved.get(key) ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What the last save answered stands until the list has caught up with it, so the saved text never blinks away.
  const [answered, setAnswered] = useState<SessionAgent | null>(null);
  const stored = answered && (!listed || answered.updatedAt > listed.updatedAt) ? answered : listed;
  const base = dutyOf(stored);
  const duty = draft ?? base;
  // Access that cannot be read grants nothing until it is saved again.
  const changed = (draft !== null && !sameDuty(draft, base)) || (stored !== undefined && stored.access === null);

  const keep = useCallback((next: AgentDuty | null) => {
    if (next) unsaved.set(key, next);
    else unsaved.delete(key);
    setDraft(next);
  }, [key]);

  /** Run a write; false when it failed, which `error` says. */
  const write = async (action: () => Promise<SessionAgent | null>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      setAnswered(await action());
      keep(null);
      return true;
    } catch (reason) {
      // error-logging: the API client has reported the failed request; the panel shows its reason and keeps what was typed.
      setError(errorText(reason));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const state: DutyState = busy ? 'saving' : changed ? 'unsaved' : stored ? 'saved' : 'new';
  return {
    duty,
    state,
    error,
    stored,
    change: (patch: Partial<AgentDuty>) => { setError(null); keep({ ...duty, ...patch }); },
    save: () => write(() => saveSessionAgent(sessionId, dutyToSave(option, duty))),
    remove: () => write(async () => { await removeSessionAgent(sessionId, option.ref); return null; }),
  };
}
