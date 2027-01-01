/**
 * VoiceMarketplaceScreen — the shared <VoiceMarketplace> (the SAME component the web mounts
 * at `/marketplace/voices`: one browse-and-add surface, two hosts) in the World's Marketplace
 * place. Language, toasts, the editor's host actions and the token the component's API client
 * sends come from `CanvasScreenProviders`, which the whole World is mounted in; `AccountPage`
 * holds this screen back until there is a token.
 */
import { useEffect, useState } from 'react';
import { VoiceMarketplace } from '@/components/voice/VoiceMarketplace';
import { onRefresh } from '../bridge/vscodeBridge';

export function VoiceMarketplaceScreen() {
  // Bumped by the refresh command; remounting reloads the listing.
  const [refreshSignal, setRefreshSignal] = useState(0);
  useEffect(() => onRefresh(() => setRefreshSignal((n) => n + 1)), []);
  return <div className="bf-scroll-screen"><VoiceMarketplace key={refreshSignal} /></div>;
}
