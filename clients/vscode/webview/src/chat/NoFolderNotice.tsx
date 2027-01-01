/** No folder is open: the agent has no files to work on. Said in the chat and in the World, with the way to open one. */
import { post, type InitData } from '../bridge/vscodeBridge';
import { makeT } from './chatLabels';

export function NoFolderNotice({ init }: { init: Pick<InitData, 'hasWorkspace' | 'labels'> }) {
  if (init.hasWorkspace) return null;
  const t = makeT(init.labels);
  return (
    <div className="bf-notice bf-notice--actions" role="status">
      <span>{t('app.noFolder', 'No folder is open. Open one so the agent can work on your files.')}</span>{' '}
      <button type="button" className="bf-btn bf-btn--primary" onClick={() => post('workspace.openFolder')}>{t('app.openFolder', 'Open folder')}</button>
    </div>
  );
}
