/** Reading a session-agent run's steps: what each one is, and which board objects it touched. Pure. */
import type { SessionAgentRun, SessionAgentRunStep } from '@/lib/sessionAgentsApi';

/** What this tab's host reports beside the canvas calls the API writes itself. The panel words each by its key. */
export const RUN_STEP_TOOLS = {
  /** The agent's own words. */
  said: 'agent.said',
  /** A person's message reached the agent. */
  message: 'person.message',
  /** The state of one of the app's services. */
  service: 'runtime.service',
} as const;

/** The object a canvas call names in its arguments. The API keeps them as the step's detail, cut off when long: so not parsed. */
const NAMED_OBJECT = /^\{[\s\S]*?"objectId":"([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})"/i;

function namedObject(detail: string | null): string[] {
  const id = detail?.match(NAMED_OBJECT)?.[1];
  return id ? [id] : [];
}

/** The objects a step changed, or for a read the one it looked at. */
export function objectsOfStep(step: Pick<SessionAgentRunStep, 'type' | 'objectIds' | 'detail'>): string[] {
  if (step.objectIds.length > 0) return step.objectIds;
  return step.type === 'canvas' ? namedObject(step.detail) : [];
}

/** The object a run is at: the newest step that touched one. */
export function objectBeingTouched(steps: readonly SessionAgentRunStep[]): string | null {
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    if (steps[index]!.type === 'object') continue;
    const touched = objectsOfStep(steps[index]!);
    if (touched.length > 0) return touched.at(-1)!;
  }
  return null;
}

/** Still open: working, or open with nobody reporting. */
export const isOpenRun = (run: Pick<SessionAgentRun, 'status'>): boolean => run.status === 'running' || run.status === 'unresponsive';

/** An agent's newest run. */
export function latestRun<R extends SessionAgentRun>(runs: readonly R[], agentRef: string): R | null {
  return runs.reduce<R | null>((newest, run) => (run.agentRef === agentRef && (!newest || run.id > newest.id) ? run : newest), null);
}
