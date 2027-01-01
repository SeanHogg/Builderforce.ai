/** Reading a session-agent run's steps: what each one is, and which board objects it touched. Pure. */
import type { SessionAgentRun, SessionAgentRunStep } from '@/lib/sessionAgentsApi';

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

/** Reads the steps a check names as its evidence, in the order they happened. The steps are indexed once for all the checks. */
export function evidenceReader<S extends Pick<SessionAgentRunStep, 'id'>>(steps: readonly S[]): (cited: readonly number[]) => S[] {
  const at = new Map(steps.map((step, index) => [step.id, index]));
  return (cited) => [...new Set(cited)].flatMap((id) => at.get(id) ?? []).sort((a, b) => a - b).map((index) => steps[index]!);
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

/** The board objects a run changed, each once, in the order it first changed them. */
export function changedObjects(steps: readonly SessionAgentRunStep[]): string[] {
  return [...new Set(steps.flatMap((step) => (step.type === 'canvas' && step.wrote ? step.objectIds : [])))];
}

/** A change of the run reached the board after `at`: a person allowed it later. */
export function changedAfter(steps: readonly SessionAgentRunStep[], at: string): boolean {
  return steps.some((step) => step.type === 'canvas' && step.wrote === true && Date.parse(step.at) > Date.parse(at));
}

/** Still open: working, or open with nobody reporting. */
export const isOpenRun = (run: Pick<SessionAgentRun, 'status'>): boolean => run.status === 'running' || run.status === 'unresponsive';

/** An agent's newest run. */
export function latestRun<R extends SessionAgentRun>(runs: readonly R[], agentRef: string): R | null {
  return runs.reduce<R | null>((newest, run) => (run.agentRef === agentRef && (!newest || run.id > newest.id) ? run : newest), null);
}
