import { useEffect, useState, type ReactNode } from 'react';
import { getToken, onTokenChange, type InitData } from '../bridge/vscodeBridge';
import { SignedOutNotice } from '../chat/SignedOutBanner';
import { makeT } from '../chat/chatLabels';

/**
 * A page of the World that reads account data: signed out it offers the sign-in, and until the workspace's token arrives it says
 * it is connecting. Its own first read would otherwise fail and look like an empty list.
 */
export function AccountPage({ init, children }: { init: InitData; children: ReactNode }) {
  const [ready, setReady] = useState(() => !!getToken());
  useEffect(() => {
    setReady(!!getToken());
    return onTokenChange(() => setReady(!!getToken()));
  }, []);
  if (!init.signedIn) return <SignedOutNotice labels={init.labels} />;
  if (!ready) return <p role="status">{makeT(init.labels)('app.connecting', 'Connecting…')}</p>;
  return <>{children}</>;
}
