'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { BuildCanvasRedirect } from '@/components/creation-canvas/BuildCanvasRedirect';
import { WorkspacePicker } from '@/components/auth/WorkspacePicker';
import { useSignInDialog } from '@/components/auth/signIn/SignInDialogProvider';
import { useWorkspaceSession } from '@/lib/auth/useWorkspaceSession';

/**
 * `/create/build/<id>` — open a durable project on its board. A project lives in a workspace, so
 * the route first makes sure there is one: signed out, it asks for a sign-in (the pop-up, not a
 * redirect); signed in without a chosen workspace, it offers the picker. Then the project resolver
 * (`BuildCanvasRedirect`) moves the address to the board; if it cannot, the person is told and can
 * try again. This is the wrapping the retired `/studio/project/<id>` page had, inside the canvas
 * chrome rather than a bar of its own.
 */
export function CanvasBuildRoute({ projectRef }: { projectRef: string }) {
  const workspace = useWorkspaceSession();
  const { requestSignIn } = useSignInDialog();
  const t = useTranslations('canvasLibrary.project');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (workspace.status === 'signedOut') requestSignIn();
  }, [workspace.status, requestSignIn]);

  if (workspace.status === 'signedOut') return <p style={{ margin: 0, padding: 'var(--space-6, 24px)', color: 'var(--text-secondary)' }}>{t('signInLead')}</p>;
  if (workspace.status !== 'ready') return <WorkspacePicker state={workspace} onChoose={(tenant) => { void workspace.choose(tenant); }} />;
  if (failed) {
    return (
      <p role="alert" style={{ margin: 0, padding: 'var(--space-6, 24px)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-3, 12px)', color: 'var(--text-primary)' }}>
        {t('loadFailed')}
        <button type="button" className="btn btn-secondary" onClick={() => setFailed(false)}>{t('openOnCanvas')}</button>
      </p>
    );
  }
  return (
    <>
      <p role="status" style={{ margin: 0, padding: 'var(--space-6, 24px)', color: 'var(--text-secondary)' }}>{t('loading')}</p>
      <BuildCanvasRedirect projectRef={projectRef} defaultReading="preview" onUnresolved={() => setFailed(true)} />
    </>
  );
}
