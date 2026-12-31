/**
 * Whether this page has booted its Studio runtime, and which one: for a reader that follows the runtime and must
 * not load it. `studioRuntime` brings the whole board library, so this holds only what it announces.
 */
import type { StudioRuntime } from './studioRuntime';

type Booting = Promise<StudioRuntime | undefined>;

let latest: Booting | undefined;
let started: () => void = () => undefined;
const firstBoot = new Promise<void>((resolve) => { started = resolve; });

/** Called by `getStudioRuntime` alone. */
export function announceStudioBoot(booting: Booting): void {
  latest = booting;
  started();
}

export const studioBootStarted = (): boolean => latest !== undefined;

/** The runtime as soon as something boots one, however late that is; it never boots one itself. */
export async function whenStudioRuntimeBooted(): Promise<StudioRuntime | undefined> {
  await firstBoot;
  return latest;
}
