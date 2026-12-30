/**
 * What the worker tells the host while it answers: the backend, and where the loaded model's experts are.
 * Apart from `worker.ts`, which runs only in a worker thread, so the tests run it.
 */
import type { BfiEngineOptions } from "@seanhogg/builderforce-brain-embedded/bfi";
import { HOST_BFI_ACTIVITY, type HostBfiActivity } from "./protocol";

export function createWorkerActivity(native: boolean, post: (frame: HostBfiActivity) => void): Required<Pick<BfiEngineOptions, "onLoaded" | "onServing">> {
  /** Of the ONE model the engine holds: each load replaces it. */
  let experts: HostBfiActivity["experts"];
  return {
    onLoaded: (info) => {
      experts = info.experts;
    },
    onServing: (backend) => post({ type: HOST_BFI_ACTIVITY, native, backend, ...(backend && experts ? { experts } : {}) }),
  };
}
