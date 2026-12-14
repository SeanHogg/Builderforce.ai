'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { BuildCanvasRedirect } from '@/components/creation-canvas/BuildCanvasRedirect';
import { WorkspacePicker } from '@/components/auth/WorkspacePicker';
import { useSignInDialog } from '@/components/auth/signIn/SignInDialogProvider';
import { useWorkspaceSession } from '@/lib/auth/useWorkspaceSession';
import { StudioTopBar } from './StudioTopBar';

export function StudioProjectRoute({ projectId }: { projectId: number }) {
  const workspace = useWorkspaceSession();
  const { requestSignIn } = useSignInDialog();
  const t = useTranslations('studio.project');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (workspace.status === 'signedOut') requestSignIn();
  }, [workspace.status, requestSignIn]);
  return <main>
    <StudioTopBar />
    {workspace.status === 'signedOut' ? <p>{t('signInLead')}</p>
      : workspace.status !== 'ready' ? <WorkspacePicker state={workspace} onChoose={tenant => { void workspace.choose(tenant); }} />
      : failed ? <p role="alert">{t('loadFailed')} <button type="button" onClick={() => setFailed(false)}>{t('openOnCanvas')}</button></p>
      : <><p role="status">{t('loading')}</p><BuildCanvasRedirect projectRef={String(projectId)} defaultReading="preview" onUnresolved={() => setFailed(true)} /></>}
  </main>;
}
