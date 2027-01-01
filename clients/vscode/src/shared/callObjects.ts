import { toolObjectIds } from "@seanhogg/builderforce-brain-embedded";

/** The board objects a tool call's arguments name, as an event carries them. Their ids only: the arguments themselves stay with the run. */
export function callObjects(args: unknown): { objects?: string[] } {
  const objects = toolObjectIds(args);
  return objects.length ? { objects } : {};
}
