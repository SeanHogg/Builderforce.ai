import { useMemo } from 'react';
import { viewerTierFromIdentity, type ModelIdentityContext, type ViewerTier } from '@seanhogg/builderforce-brain-embedded';

/**
 * The viewer's account state (paid, free, signed out), derived ONCE from what the composer already has: whether
 * they are signed in, and the routed product its model identity names (`pro` ⇒ paid). Every part of the Agents tab
 * reads this instead of being handed `canPin` / `canFailover` booleans.
 */
export function useViewerTier(signedIn: boolean, identity: ModelIdentityContext | undefined): ViewerTier {
  const product = identity?.product;
  return useMemo(() => viewerTierFromIdentity(signedIn, product ? { product, canChoose: false } : undefined), [signedIn, product]);
}
