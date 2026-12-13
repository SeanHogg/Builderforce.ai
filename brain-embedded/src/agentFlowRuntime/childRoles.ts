/**
 * What a delegated child of a given ROLE may do, as ONE rule both hosts read: code and utility slices edit; review, verify, plan and
 * explore do not (`DELEGATION_EDITING_ROLES`, `@builderforce/agent-tools`). The extension refuses a read-only local agent's edit
 * requests and counts only editing clones as writers; the web hands a non-editing clone only the board's read actions and counts the
 * same clones as writers.
 */
import { roleMayEdit } from '@builderforce/agent-tools';

/** Whether a slice of this role may change files. An unknown role may not. */
export const childRoleMayEdit = (role: unknown): boolean => roleMayEdit(role);

/**
 * Whether a child is one of its owner's WRITERS: an editing role run as a BuilderForce clone. A child that runs on another agent
 * (an installed ACP agent, a workforce agent) has no model of ours to avoid, so it is not counted.
 */
export const isWriterChild = (role: unknown, runsOnOtherAgent: boolean): boolean => !runsOnOtherAgent && childRoleMayEdit(role);

/** An action as far as the role rule reads it: the shared `BrainAction.mutates` classification. */
export interface RoleGatedAction {
  mutates: boolean | ((args: never) => boolean);
}

/**
 * The actions a child of `role` may be given: all of them for an editing role; for any other only the ones that declare themselves
 * read-only (`mutates: false`). A predicate cannot be proven read-only without its arguments, so it fails closed and is left out.
 */
export function actionsForChildRole<A extends RoleGatedAction>(role: unknown, actions: readonly A[]): A[] {
  return childRoleMayEdit(role) ? [...actions] : actions.filter((action) => action.mutates === false);
}
