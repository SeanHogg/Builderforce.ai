/**
 * ONE local capability provider per workspace folder for the L3 analysis, shared by the host-side cache (`l3SharedAnalysis.ts`:
 * its key's git reads keep their fingerprint memo) and the job (`l3WorkerJob.ts`: `readRepoGraph` holds the repo map per
 * provider, so a later job on the folder re-extracts only the files that changed).
 *
 * Worker-safe (no `vscode`). Module state is per thread: in the in-thread run (no worker file) the provider, and the repo map it
 * holds, last for the host's life; a `worker_threads` worker runs ONE job and is terminated, so there it lasts one job.
 */

import type { CapabilityProvider } from "@builderforce/agent-tools";
import { buildLocalCapabilityProvider } from "../tools/localCapabilities";

const providers = new Map<string, CapabilityProvider>();

/** The folder's provider, built on first use. */
export function localCapsFor(folder: string): CapabilityProvider {
  let caps = providers.get(folder);
  if (!caps) providers.set(folder, (caps = buildLocalCapabilityProvider(folder)));
  return caps;
}
