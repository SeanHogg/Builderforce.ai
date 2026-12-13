/**
 * The viewer facts Agent Flow plans with on the web, KEYED BY THE SESSION whose composer derived them: the account tier, the model ids
 * the viewer's own connected accounts serve and the models this device runs. The composer (the Agents tab) derives them ONCE and notes
 * them under its session; the turn that composer starts reads the SAME session's facts, so two composers never overwrite each other and
 * no value is global. A session nobody noted facts for reads the safe default: signed out, no own-account models, no device models.
 */
import type { FlowByoIdsPort, FlowLocalModelsPort, FlowViewerTierPort, ViewerTier } from '@seanhogg/builderforce-brain-embedded';

export interface WebFlowFacts {
  tier: ViewerTier;
  byoIds: ReadonlySet<string>;
  localModels: readonly string[];
}

const SIGNED_OUT: WebFlowFacts = { tier: 'signedOut', byoIds: new Set(), localModels: [] };

const factsBySession = new Map<string, WebFlowFacts>();

const sameFacts = (a: WebFlowFacts, b: WebFlowFacts): boolean =>
  a.tier === b.tier
  && a.byoIds.size === b.byoIds.size && [...b.byoIds].every((id) => a.byoIds.has(id))
  && a.localModels.length === b.localModels.length && b.localModels.every((id, index) => a.localModels[index] === id);

/**
 * Remember what the composer of `sessionId` derived. Synchronous, so a turn that starts right after sees it. An identical value keeps
 * its identity. Returns the forget, for the composer to call when it goes away.
 */
export function noteWebFlowFacts(sessionId: string, facts: WebFlowFacts): () => void {
  const known = factsBySession.get(sessionId);
  if (!known || !sameFacts(known, facts)) factsBySession.set(sessionId, facts);
  const stored = factsBySession.get(sessionId);
  // Forgets only what THIS note stored: a newer composer's facts under the same session stay.
  return () => { if (factsBySession.get(sessionId) === stored) factsBySession.delete(sessionId); };
}

/** The facts of one session's composer (signed out when none were noted). */
export function webFlowFactsOf(sessionId: string): WebFlowFacts {
  return factsBySession.get(sessionId) ?? SIGNED_OUT;
}

/** The viewer-facts ports of one session, for `readAgentFlowRun`. */
export function webViewerFactsPorts(sessionId: string): { viewerTier: FlowViewerTierPort; byoIds: FlowByoIdsPort; localModels: FlowLocalModelsPort } {
  return {
    viewerTier: { read: async () => webFlowFactsOf(sessionId).tier },
    byoIds: { read: async () => webFlowFactsOf(sessionId).byoIds },
    localModels: { read: async () => webFlowFactsOf(sessionId).localModels },
  };
}
