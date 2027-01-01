/**
 * Signed out is a normal way to work: the chat runs on a model on this computer or on the person's own plan or key.
 * So this says something only while NOTHING can answer a turn, and offers what needs no account first. Signing in is
 * the last choice, for BuilderForce's own models. Never a wall: the chat stays usable.
 */
import { needsRouteBanner } from '../auth/signedOutGate';
import { post, type InitData } from '../bridge/vscodeBridge';
import { makeT } from './chatLabels';

/** Nothing can answer a turn yet; null when something can. */
export function SignedOutBanner({ init }: { init: InitData }) {
  if (!needsRouteBanner({ signedIn: init.signedIn, localRoute: !!init.localRoute, localModelCount: init.localModels?.length ?? 0 })) return null;
  const t = makeT(init.labels);
  return (
    <div className="bf-notice bf-notice--actions" role="status">
      <span>{t('app.signedOutBanner', 'No model is ready on this computer yet. Download one, or connect a plan or API key you have. Neither needs a BuilderForce account.')}</span>{' '}
      <button type="button" className="bf-btn bf-btn--primary" onClick={() => post('downloadLocalModel')}>{t('app.useLocalModel', 'Use a local model')}</button>{' '}
      <button type="button" className="bf-btn" onClick={() => post('connectProvider')}>{t('app.connectProvider', 'Connect a provider')}</button>{' '}
      <span>{t('app.accountModels', 'BuilderForce Free and Paid models need an account.')}</span>{' '}
      <button type="button" className="bf-btn" onClick={() => post('signin')}>{t('app.signIn', 'Sign in')}</button>
    </div>
  );
}

/** In place of a page that only an account has (the workspace's models, the Marketplace). */
export function AccountNotice({ labels }: { labels: InitData['labels'] }) {
  const t = makeT(labels);
  return (
    <div className="bf-notice bf-notice--actions" role="status">
      <span>{t('app.accountPage', 'This page shows your BuilderForce account. Chatting with your own models and training new ones works without an account.')}</span>{' '}
      <button type="button" className="bf-btn bf-btn--primary" onClick={() => post('signin')}>{t('app.signIn', 'Sign in')}</button>{' '}
      <button type="button" className="bf-btn" onClick={() => post('trainModel')}>{t('app.trainModel', 'Train a model')}</button>
    </div>
  );
}
