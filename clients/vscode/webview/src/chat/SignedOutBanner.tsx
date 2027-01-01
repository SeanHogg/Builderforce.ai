/**
 * Signed out, and nothing on this machine pinned as the route: say so INLINE, above the
 * composer, and keep the chat usable (a BYO key or an unpinned local-first model may
 * still serve the turn). Replaces the old full-surface "Sign in to start" wall.
 */
import { needsRouteBanner } from '../auth/signedOutGate';
import { post, type InitData } from '../bridge/vscodeBridge';
import { makeT } from './chatLabels';

/** The notice itself: the World shows it wherever signing in would fill the space (Needs you, Knowledge, Marketplace). */
export function SignedOutNotice({ labels }: { labels: InitData['labels'] }) {
  const t = makeT(labels);
  return (
    <div className="bf-notice" role="status">
      <span>{t('app.signedOutBanner', "You're not signed in. You can still chat with a local model or your own provider keys.")}</span>{' '}
      <button type="button" className="bf-btn bf-btn--primary" onClick={() => post('signin')}>{t('app.signIn', 'Sign in')}</button>{' '}
      <button type="button" className="bf-btn" onClick={() => post('connectProvider')}>{t('app.connectProvider', 'Connect a provider')}</button>{' '}
      <button type="button" className="bf-btn" onClick={() => post('downloadLocalModel')}>{t('app.useLocalModel', 'Use a local model')}</button>
    </div>
  );
}

/** Above the composer: only while nothing else can answer the turn. */
export function SignedOutBanner({ init }: { init: InitData }) {
  const needed = needsRouteBanner({ signedIn: init.signedIn, localRoute: !!init.localRoute, localModelCount: init.localModels?.length ?? 0 });
  return needed ? <SignedOutNotice labels={init.labels} /> : null;
}
