/**
 * The viewer's account tier for an Agent Flow plan, read WITHOUT downgrading a paid person: the tier last read for the signed-in key is
 * kept for the session, and a read that fails or is too slow answers with it (and says so in the log) instead of "free" - a free plan
 * would hide the paid role models and refuse a paid person's pins on a bad network.
 *
 * Pure over its ports (the key, the paid read, the log), so it is tested without the editor. The paid read is the gateway's model
 * surface (`getModels`), which already answers from the catalogue the host holds while it is fresh - no request per run start or spawn.
 */
import { viewerTier, type ViewerTier } from "@seanhogg/builderforce-brain-embedded";

export interface ViewerTierPorts<S> {
  /** The signed-in key, or undefined when signed out. */
  apiKey(source: S): Promise<string | undefined>;
  /** Whether the account is on a paid plan; rejects when the read fails or runs out of its budget. */
  isPaid(source: S): Promise<boolean>;
  log(message: string): void;
  /** Words for a failed read's log line. */
  describe(error: unknown): string;
}

export function createViewerTierReader<S>(ports: ViewerTierPorts<S>): (source: S) => Promise<ViewerTier> {
  /** The last tier read for one key: a different key (another account, or signed out in between) never inherits it. */
  let known: { key: string; paid: boolean } | undefined;
  return async (source) => {
    const key = await ports.apiKey(source);
    if (!key) {
      known = undefined;
      return "signedOut";
    }
    try {
      const paid = await ports.isPaid(source);
      known = { key, paid };
      return viewerTier(true, paid);
    } catch (error) {
      if (known && known.key === key) {
        ports.log(`[agent flow] plan unreadable (${ports.describe(error)}); keeping the last known ${known.paid ? "paid" : "free"} tier.`);
        return viewerTier(true, known.paid);
      }
      ports.log(`[agent flow] plan unreadable (${ports.describe(error)}) and none read yet; treating the account as free.`);
      return "free";
    }
  };
}
