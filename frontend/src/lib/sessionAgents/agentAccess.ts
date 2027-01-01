/**
 * What a person chooses about an agent's access, and how it is kept. Pure.
 *
 * A person makes two choices: what the agent may do with each object (change, read, or not see it), and whether it asks before it
 * changes anything. The API keeps both in one level per object, so "change" is stored as `ask` or `edit` by the second choice.
 */
import type { ObjectAccessLevel, SessionAgentAccess } from '@/lib/sessionAgentsApi';

/** What an agent may do with an object, as a person picks it. `edit` stands for "change", asked about first or not. */
export const OBJECT_CHOICES = ['edit', 'read', 'none'] as const satisfies readonly ObjectAccessLevel[];
export type ObjectChoice = (typeof OBJECT_CHOICES)[number];

/** `some`: it asks about a few objects only, which an assignment saved before there was one switch can say. */
export type AskState = 'all' | 'some' | 'none';

const levelsOf = (access: SessionAgentAccess): ObjectAccessLevel[] => [access.default, ...Object.values(access.objects)];

/** True when it lets an agent change nothing at all. */
export const isReadOnlyAccess = (access: SessionAgentAccess): boolean => levelsOf(access).every((level) => level === 'none' || level === 'read');

/** Whether the agent asks before its changes. One that can change nothing would ask, were it allowed to. */
export function askStateOf(access: SessionAgentAccess): AskState {
  const levels = levelsOf(access);
  if (!levels.includes('edit')) return 'all';
  return levels.includes('ask') ? 'some' : 'none';
}

/** Ask before every change, or before none. What the agent may see and change stays as it is. */
export function withAsk(access: SessionAgentAccess, ask: boolean): SessionAgentAccess {
  const change = (level: ObjectAccessLevel): ObjectAccessLevel => (level === 'ask' || level === 'edit' ? (ask ? 'ask' : 'edit') : level);
  return {
    ...access,
    default: change(access.default),
    objects: Object.fromEntries(Object.entries(access.objects).map(([id, level]) => [id, change(level)])),
  };
}

const choiceOf = (level: ObjectAccessLevel): ObjectChoice => (level === 'ask' ? 'edit' : level);

/** What is chosen for everything that has no rule of its own. */
export const defaultChoice = (access: SessionAgentAccess): ObjectChoice => choiceOf(access.default);

/** What is chosen for one object. Access is kept by the id as the API stores it: lowercase. */
export const objectChoice = (access: SessionAgentAccess, objectId: string): ObjectChoice =>
  choiceOf(access.objects[objectId.toLowerCase()] ?? access.default);

/** A change is asked about unless the person said to ask about none. */
const stored = (access: SessionAgentAccess, choice: ObjectChoice): ObjectAccessLevel =>
  (choice === 'edit' && askStateOf(access) !== 'none' ? 'ask' : choice);

export const withDefaultChoice = (access: SessionAgentAccess, choice: ObjectChoice): SessionAgentAccess =>
  ({ ...access, default: stored(access, choice) });

/** One object's own choice. The same as everything else's needs no rule: the object then follows that one. */
export function withObjectChoice(access: SessionAgentAccess, objectId: string, choice: ObjectChoice): SessionAgentAccess {
  const id = objectId.toLowerCase();
  const others = Object.fromEntries(Object.entries(access.objects).filter(([other]) => other !== id));
  return { ...access, objects: choice === defaultChoice(access) ? others : { ...others, [id]: stored(access, choice) } };
}
