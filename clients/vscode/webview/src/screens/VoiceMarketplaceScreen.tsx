/**
 * VoiceMarketplaceScreen — the shared <VoiceMarketplace> (the SAME component the web mounts
 * at `/marketplace/voices`: one browse-and-add surface, two hosts) in the World's Marketplace
 * place. The component talks to the API through the web app's client, which reads its bearer
 * from `setEmbedAuth()`; this screen only hands it the host-minted tenant token, again on
 * every re-mint. Language, toasts and the editor's host actions come from
 * `CanvasScreenProviders`, which the whole World is mounted in.
 */
import { useEffect, useState } from 'react';
import { VoiceMarketplace } from '@/components/voice/VoiceMarketplace';
import { setEmbedAuth } from '@/lib/auth';
import { getToken, onRefresh, onTokenChange } from '../bridge/vscodeBridge';

export function VoiceMarketplaceScreen() {
  // The token must be in place before the component's first fetch (it fires on mount).
  useState(() => { setEmbedAuth(getToken()); });
  // Bumped by the refresh command; remounting reloads the listing.
  const [refreshSignal, setRefreshSignal] = useState(0);
  useEffect(() => onTokenChange(() => setEmbedAuth(getToken())), []);
  useEffect(() => onRefresh(() => setRefreshSignal((n) => n + 1)), []);
  return <div className="bf-scroll-screen"><VoiceMarketplace key={refreshSignal} /></div>;
}
