/**
 * The ONE rendering of "the workspace you selected could not be re-scoped": the host's reason
 * text (already localized and filled in, `init.workspacePark.message`) and the ways out. Read
 * by the root gate (`WorkspaceApp`) and the board notice (`BoardAuthNotice`), so neither
 * branches on the reason itself.
 *
 *   Retry               ask the host for a fresh token (the re-scope may succeed now)
 *   Use workspace #N    act as the editor key's own workspace (the host's one workspace switch)
 *   Sign in again       only when the key may not act in another workspace at all
 */
import { makeT } from '../chat/chatLabels';
import { post, type InitData } from '../bridge/vscodeBridge';

export function ParkedWorkspaceNotice({ park, labels, onRetry, buttonClassName = 'bf-btn' }: {
  park: NonNullable<InitData['workspacePark']>;
  labels: Record<string, string>;
  onRetry: () => void;
  /** The host surface's own button class, so the notice looks native in a banner or a centred gate. */
  buttonClassName?: string;
}) {
  const t = makeT(labels);
  return (
    <>
      <span className="bf-parked__message">{park.message}</span>
      <span className="bf-parked__actions">
        <button type="button" className={buttonClassName} onClick={onRetry}>{t('app.retry', 'Retry')}</button>
        <button type="button" className={buttonClassName} onClick={() => post('workspace.use', { tenantId: park.keyTenantId })}>
          {park.useWorkspaceLabel}
        </button>
        {park.reason === 'editor_key_required' || park.reason === 'sign_in_required' ? (
          <button type="button" className={buttonClassName} onClick={() => post('signin')}>{t('app.signInAgain', 'Sign in again')}</button>
        ) : null}
      </span>
    </>
  );
}
