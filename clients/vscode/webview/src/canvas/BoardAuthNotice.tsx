/**
 * Why the board is not drawn — the line above the chat when a server-persisted board
 * is waiting on (or could not get) the tenant token. Decides its own visibility:
 * nothing when the board is ready or there is no board at all.
 */
import { makeT } from '../chat/chatLabels';
import { post, type InitData } from '../bridge/vscodeBridge';
import { ParkedWorkspaceNotice } from '../auth/ParkedWorkspaceNotice';
import type { BoardAuth } from './useBoardAuth';

/** The words where the host sent none. */
export const OTHER_WORKSPACE = 'BuilderForce is signed in to another workspace than the one selected here. Try again, or select the workspace again.';

export function BoardAuthNotice({ auth, labels, park }: { auth: BoardAuth; labels: Record<string, string>; park?: InitData['workspacePark'] }) {
  if (auth.state === 'ready' || auth.state === 'none') return null;
  // A parked workspace is the reason there is no token: say that, with its remedies, not "check your connection".
  if (park && auth.state !== 'signedOut') {
    return (
      <div className="bf-canvas-degraded" role="status">
        <ParkedWorkspaceNotice park={park} labels={labels} onRetry={() => void auth.retry()} buttonClassName="bf-canvas-degraded__retry" />
      </div>
    );
  }
  const t = makeT(labels);
  if (auth.state === 'connecting') {
    return <div className="bf-canvas-degraded" role="status">{t('app.connecting', 'Connecting…')}</div>;
  }
  const signedOut = auth.state === 'signedOut';
  return (
    <div className="bf-canvas-degraded" role="status">
      {signedOut
        ? t('app.signInPrompt', 'Sign in to BuilderForce to start.')
        : auth.state === 'otherWorkspace' ? t('app.otherWorkspace', OTHER_WORKSPACE) : t('app.connectFailed', "Couldn't reach BuilderForce. Check your connection and try again.")}{' '}
      <button
        type="button"
        className="bf-canvas-degraded__retry"
        onClick={() => (signedOut ? post('signin') : void auth.retry())}
      >
        {signedOut ? t('app.signIn', 'Sign in') : t('app.retry', 'Retry')}
      </button>
    </div>
  );
}
