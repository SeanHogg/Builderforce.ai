import { VoiceMarketplaceScreen } from '../screens/VoiceMarketplaceScreen';
import { AccountPage } from './AccountPage';
import type { HostPageProps } from './useWorldPlaces';

/** The voice marketplace, as a place in the World. */
export function MarketplacePlace({ init }: HostPageProps) {
  return <div className="bf-world-page"><AccountPage init={init}><VoiceMarketplaceScreen /></AccountPage></div>;
}
