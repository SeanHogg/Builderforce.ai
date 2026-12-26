import type { EntityDestination } from "@builderforce/local-first";
import { screenMessageModels } from "@seanhogg/builderforce-local-inference";
import { workspaceModelOwner } from "../models/workspaceModelOwner";
import { modelRefForWorkspace } from "./modelRefForWorkspace";

export function messageForWorkspace(payload: unknown, destination: EntityDestination): unknown {
  return screenMessageModels(payload, (ref) =>
    workspaceModelOwner(ref) === undefined ? undefined : modelRefForWorkspace(ref, destination));
}
