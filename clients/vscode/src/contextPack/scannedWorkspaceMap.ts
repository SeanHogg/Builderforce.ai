import { resolve } from "node:path";

/** Last map published by an explicit scan. Reading chat context never stats or lists the workspace. */
const maps = new Map<string, string>();

export const lastScannedWorkspaceMap = (root: string): string => maps.get(resolve(root)) ?? "";
export const publishWorkspaceMap = (root: string, map: string): void => { maps.set(resolve(root), map); };
