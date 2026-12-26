/**
 * THE check of a model ref on its way to an account: the ref may be named there only when it is nobody's
 * own model (a catalog or provider model) or is shown to be that account's. Shared by every synced row that
 * names a model (`usageForWorkspace.ts`, `messageForWorkspace.ts`).
 *
 * `workspaceModelOwner` answers for the workspace in use, so a row bound elsewhere is never shown to be that account's.
 */
import type { EntityDestination } from "@builderforce/local-first";
import { unnamedModelRef, type TenantModelOwner } from "@seanhogg/builderforce-local-inference";
import { workspaceInUse, workspaceModelOwner, workspaceModelsRead } from "../models/workspaceModelOwner";

export type OwnerOfRef = (ref: string) => TenantModelOwner | undefined;

/** Whether `destination` is the account of the workspace in use. */
const isHere = (destination: EntityDestination, inUse: () => number | undefined): boolean =>
  destination.kind === "bound" && destination.tenantId === String(inUse());

/** `ref` as `destination` may be told it: itself, or its engine alone (`unnamedModelRef`). */
export function modelRefForWorkspace(
  ref: string,
  destination: EntityDestination,
  ownerOf: OwnerOfRef = workspaceModelOwner,
  inUse: () => number | undefined = workspaceInUse,
): string {
  const owner = ownerOf(ref);
  return owner === undefined || (owner === "own" && isHere(destination, inUse)) ? ref : unnamedModelRef(ref);
}

/**
 * Whether {@link modelRefForWorkspace} would leave `ref` unnamed only because the answer is not in yet: another
 * workspace is in use, or what this one owns has not been read. A model that is nobody's own never waits.
 */
export function isRefUndecided(ref: string, destination: EntityDestination): boolean {
  const owner = workspaceModelOwner(ref);
  if (owner === undefined) return false;
  return !isHere(destination, workspaceInUse) || (owner === "unknown" && !workspaceModelsRead(ref));
}
