import { isPathInside } from "@builderforce/agent-tools/node-path";

export function isPathWithinBase(base: string, target: string): boolean {
  return isPathInside(base, target);
}
