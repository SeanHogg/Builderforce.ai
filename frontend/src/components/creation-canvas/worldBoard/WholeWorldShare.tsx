/*
 * No `'use client'`: loaded only by the World page's client island.
 */
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { InviteTeamMembers } from '@/components/InviteTeamMembers';
import { RoleGate } from '@/components/RoleGate';
import { ShareLinkField } from '@/components/share/ShareLinkField';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { usePlanLimitWall } from '@/components/usePlanLimitWall';
import { askForAccount } from '@/domains/guest/application/guestWall';
import { useOptionalAuth } from '@/lib/AuthContext';
import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';
import { canvasWebOrigin } from '@/lib/canvasHost';
import styles from './wholeWorld.module.css';

interface WholeWorldShareProps { open: boolean; onClose: () => void }

/** The invitation to the workspace, or what it takes first: an account, then a workspace. */
function Invite({ onClose }: Pick<WholeWorldShareProps, 'onClose'>) {
  const t = useTranslations('creationCanvas.wholeWorld');
  const auth = useOptionalAuth();
  const { show } = usePlanLimitWall();
  if (!auth?.isAuthenticated) return <>
    <p>{t('signInHint')}</p>
    <button type="button" className="btn-secondary" onClick={() => { onClose(); askForAccount(); }}>{t('signIn')}</button>
  </>;
  if (!auth.tenant) return <>
    <p>{t('workspaceHint')}</p>
    <Link href="/tenants" className="btn-secondary" onClick={onClose}>{t('chooseWorkspace')}</Link>
  </>;
  return <RoleGate capability="members.invite" variant="block"><InviteTeamMembers tenantId={auth.tenant.id} onPlanLimit={show} /></RoleGate>;
}

/** Share over the whole World, which is not one session: the link to the World, and an invitation to the workspace whose sessions stand in it. */
export function WholeWorldShare({ open, onClose }: WholeWorldShareProps) {
  const t = useTranslations('creationCanvas.wholeWorld');
  return <SlideOutPanel open={open} onClose={onClose} title={t('shareTitle')}>
    {open && <div className={styles.share} data-testid="whole-world-share">
      <p>{t('shareHint')}</p>
      <ShareLinkField url={`${canvasWebOrigin()}${CANVAS_ROUTE}`} ariaLabel={t('linkLabel')} />
      <Invite onClose={onClose} />
    </div>}
  </SlideOutPanel>;
}
