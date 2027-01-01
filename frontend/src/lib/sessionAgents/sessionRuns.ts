/**
 * A session's agent runs as the API holds them: the ONE read of them for the panel, the list and the World.
 *
 * A run this browser left behind (a reload, a closed tab) reads as `unresponsive` at once; the API says so only after minutes
 * of silence.
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { createSharedPoll, useSharedPoll } from '@/hooks/usePolledResource';
import { sessionAgentRunsApi, type SessionAgentRun, type SessionAgentRunDetail } from '@/lib/sessionAgentsApi';
import { forgetRun, wasLeftBehind } from './hostedRunMark';
import { isOpenRun, latestRun } from './runSteps';
import { forgetUnsaved, settleFailures } from './tabRuns';

const OPEN_LIST_MS = 5_000;
const IDLE_LIST_MS = 30_000;
const OPEN_RUN_MS = 2_500;
const IDLE_RUN_MS = 60_000;
/** Somebody may answer a finished run's changes at any time. */
const WAITING_MS = 10_000;
const hasWaiting = ({ waiting }: SessionAgentRun) => (waiting ?? 0) > 0;

async function asHosted<R extends SessionAgentRun>(run: R): Promise<R> {
  if (!isOpenRun(run)) { forgetRun(run.id); forgetUnsaved(run.id); return run; }
  return run.status === 'running' && (await wasLeftBehind(run.id)) ? { ...run, status: 'unresponsive' } : run;
}

export interface SessionRunsReading {
  /** Null until the first read. */
  runs: readonly SessionAgentRun[] | null;
  failed: boolean;
}

const lastRuns = new Map<string, readonly SessionAgentRun[]>();

const runsPoll = createSharedPoll<string, SessionRunsReading>({
  initial: { runs: null, failed: false },
  load: async (sessionId) => {
    try {
      const runs = await Promise.all((await sessionAgentRunsApi.list(sessionId)).map(asHosted));
      lastRuns.set(sessionId, runs);
      settleFailures(sessionId, (agentRef) => latestRun(runs, agentRef)?.id ?? 0);
      return { runs, failed: false };
    } catch {
      // error-logging: the API client has reported the failed read; the panel says it could not be loaded.
      return { runs: lastRuns.get(sessionId) ?? null, failed: true };
    }
  },
  nextDelayMs: ({ runs }) => (runs?.some(isOpenRun) ? OPEN_LIST_MS : runs?.some(hasWaiting) ? WAITING_MS : IDLE_LIST_MS),
});

/** One run is one key: the poll's parameter is a primitive. */
const runKey = (sessionId: string, runId: number) => `${sessionId}|${runId}`;

const runPoll = createSharedPoll<string, SessionAgentRunDetail | null>({
  initial: null,
  load: async (key) => {
    const [sessionId, runId] = key.split('|') as [string, string];
    return asHosted(await sessionAgentRunsApi.get(sessionId, Number(runId)));
  },
  nextDelayMs: (run) => (run === null || isOpenRun(run) ? OPEN_RUN_MS : hasWaiting(run) ? WAITING_MS : IDLE_RUN_MS),
});

/** The agent's newest run at the last read, 0 for none; undefined: the runs were not read yet. */
export function lastKnownRunId(sessionId: string, agentRef: string): number | undefined {
  const runs = lastRuns.get(sessionId);
  return runs && (latestRun(runs, agentRef)?.id ?? 0);
}

export const refreshSessionRuns = (sessionId: string): void => runsPoll.refresh(sessionId);
export const refreshSessionRun = (sessionId: string, runId: number): void => runPoll.refresh(runKey(sessionId, runId));

/** The session's runs. Null session (a draft on this device): none. */
export function useSessionRuns(sessionId: string | null): SessionRunsReading {
  return useSharedPoll(runsPoll, sessionId ?? '', sessionId !== null).value;
}

/** One run with its steps; null while it is being read. */
export function useSessionRun(sessionId: string, runId: number | null): SessionAgentRunDetail | null {
  return useSharedPoll(runPoll, runKey(sessionId, runId ?? 0), runId !== null).value;
}

const NO_DETAILS: readonly SessionAgentRunDetail[] = [];

/** Every open run of the session with its steps, for the World: where each agent is. */
export function useOpenRunDetails(sessionId: string | null): readonly SessionAgentRunDetail[] {
  const { runs } = useSessionRuns(sessionId);
  const ids = (runs ?? []).filter(isOpenRun).map((run) => run.id).join(',');
  const store = useMemo(() => {
    const keys = sessionId && ids ? ids.split(',').map((id) => runKey(sessionId, Number(id))) : [];
    let shown = NO_DETAILS;
    return {
      subscribe(listener: () => void) {
        const offs = keys.map((key) => runPoll.subscribe(key, listener));
        return () => { for (const off of offs) off(); };
      },
      // The same array until one of them changes: an external store's snapshot must be stable.
      get() {
        const next = keys.flatMap((key) => runPoll.get(key) ?? []);
        if (next.length !== shown.length || next.some((run, index) => run !== shown[index])) shown = next;
        return shown;
      },
    };
  }, [sessionId, ids]);
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener), [store]);
  return useSyncExternalStore(subscribe, store.get, () => NO_DETAILS);
}
