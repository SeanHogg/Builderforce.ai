/**
 * PLAY SCOPED TO OBJECTS (WC-G023): a scheduled wake that is due for canvas objects (their own "Run on its own" schedule),
 * run after the session's Play. An object that is a workforce AGENT's card is handed its card's request through the ONE
 * direction every door uses (`directWorkforceAgent`, `lib/workforce/workforceAgentControl.ts`: assign when idle, steer when
 * busy), then the workforce is awaited. A card that is not an agent has no cloud run of its own: it is reported as a
 * failure by name rather than counted as done, so its owner learns the schedule does nothing for that kind.
 */
import type { Workforce } from '@builderforce/agent-workforce';
import { directWorkforceAgent } from '@/lib/workforce/workforceAgentControl';
import type { ScheduledObjectsOutcome } from './scheduledPlay';

/** The fields of a saved object this reads (`CreationSessionObject`, structural). */
export interface DueObject {
  id: string;
  kind: string;
  content: Record<string, unknown> | null;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** The title a card shows, and the request an agent card is directed with (its own brief, else its title). */
const titleOf = (object: DueObject): string => text(object.content?.title) ?? text(object.content?.agentName) ?? object.id;
const requestOf = (object: DueObject): string => text(object.content?.description) ?? text(object.content?.brief) ?? `Run "${titleOf(object)}" as scheduled.`;

/** The workforce agent an agent card stands for: its `agentRef` or `agentName` is the agent's id (case-insensitive). */
function agentIdFor(object: DueObject, agentIds: readonly string[]): string | null {
  const wanted = [text(object.content?.agentRef), text(object.content?.agentName)].filter((value): value is string => value !== null).map((value) => value.toLowerCase());
  return agentIds.find((id) => wanted.includes(id.toLowerCase())) ?? null;
}

export async function runDueObjects(
  workforce: Pick<Workforce, 'assign' | 'assignments' | 'idle'>,
  agentIds: readonly string[],
  objects: readonly DueObject[],
): Promise<ScheduledObjectsOutcome> {
  const failures: string[] = [];
  let ran = 0;
  for (const object of objects) {
    if (object.kind !== 'agent') {
      failures.push(`${titleOf(object)}: a ${object.kind} card has nothing to run in the cloud`);
      continue;
    }
    const agentId = agentIdFor(object, agentIds);
    if (!agentId) {
      failures.push(`${titleOf(object)}: no agent of the workforce matches this card`);
      continue;
    }
    const directed = directWorkforceAgent(agentId, requestOf(object), workforce);
    if (directed.ok) ran += 1;
    else failures.push(`${titleOf(object)}: ${directed.reason}`);
  }
  if (ran > 0) await workforce.idle();
  return { ran, failures };
}
