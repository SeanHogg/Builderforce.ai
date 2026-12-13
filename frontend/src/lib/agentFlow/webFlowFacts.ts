/**
 * The viewer facts Agent Flow plans with on the web: the account tier and the model ids the viewer's own connected accounts serve.
 * The composer derives both ONCE (the Agents tab: `useViewerTier`, `byoModelIds` over the model list) and notes them here, so the
 * run reads the SAME last-known values the tab showed (the viewerTier and byoIds ports). Before any composer has noted anything the
 * viewer is signed out with no own-account models, the safe reading.
 */
import type { FlowByoIdsPort, FlowViewerTierPort, ViewerTier } from '@seanhogg/builderforce-brain-embedded';

let known: { tier: ViewerTier; byoIds: ReadonlySet<string> } = { tier: 'signedOut', byoIds: new Set() };

/** Remember what the composer last derived; an identical set keeps its identity so a listener does not see a change. */
export function noteWebFlowFacts(tier: ViewerTier, byoIds: ReadonlySet<string>): void {
  const same = known.tier === tier && known.byoIds.size === byoIds.size && [...byoIds].every((id) => known.byoIds.has(id));
  if (!same) known = { tier, byoIds };
}

export const webViewerTierPort: FlowViewerTierPort = { read: async () => known.tier };
export const webByoIdsPort: FlowByoIdsPort = { read: async () => known.byoIds };

/** Tests only: back to the signed-out default. */
export function resetWebFlowFacts(): void {
  known = { tier: 'signedOut', byoIds: new Set() };
}
