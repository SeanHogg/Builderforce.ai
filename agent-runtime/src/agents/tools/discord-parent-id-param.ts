import { readStringParam } from "./common.js";

/** A channel's requested parent: null clears it, undefined leaves it unchanged. */
export function readParentIdParam(params: Record<string, unknown>): string | null | undefined {
  if (params.clearParent === true) {
    return null;
  }
  if (params.parentId === null) {
    return null;
  }
  return readStringParam(params, "parentId");
}
