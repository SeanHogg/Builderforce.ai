/** Test helpers for the knowledge file's worker (`vacuumWorker.ts`): ONE fake worker handle for every test of it. */
import { vi } from "vitest";
import type { VacuumWorkerHandle } from "./vacuumWorker";

/** A worker handle that answers `postMessage` with `reply` on its own turn. */
export const fakeWorker = (reply: unknown) => {
  const listeners: Record<string, (v: unknown) => void> = {};
  const handle: VacuumWorkerHandle = {
    postMessage: vi.fn(() => { setTimeout(() => listeners.message?.(reply), 0); }),
    on: vi.fn((event: string, l: (v: unknown) => void) => { listeners[event] = l; return handle; }),
    terminate: vi.fn(async () => 0),
  };
  return handle;
};
