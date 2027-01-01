import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { useErrorText } from '@/i18n/useErrorMessage';
import { useFormat } from '@/i18n/useFormat';
import type { CanvasResumeShare } from '@/lib/builderforceApi';
import styles from './styles/documents.module.css';

/** One shape for every surface that shares a résumé, so the card and the full-size page
 *  can never offer different sharing. */
export type ResumeShareActions = { create: (kind: 'view' | 'embed') => Promise<void>; list: () => Promise<CanvasResumeShare[]>; revoke: (shareId: string) => Promise<void> };

/** The public links of one résumé: copy a new one, see who used the others, revoke them. Mounted while it is open. */
export function ResumeSharePanel({ actions }: { actions: ResumeShareActions }) {
  const t = useTranslations('creationCanvas.resumeEditor');
  const fmt = useFormat();
  const errorText = useErrorText();
  const [shares, setShares] = useState<CanvasResumeShare[]>([]);
  const [busy, setBusy] = useState(false);
  /** What the last call failed with; `null` when it worked. */
  const [failure, setFailure] = useState<unknown>(null);
  // The host builds a new bundle on every render. The links are read once, when the panel opens.
  const [list] = useState(() => actions.list);

  useEffect(() => {
    let live = true;
    list().then(
      (rows) => { if (live) setShares(rows); },
      (reason: unknown) => { if (live) setFailure(reason); },
    );
    return () => { live = false; };
  }, [list]);

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setFailure(null);
    try { await work(); } catch (reason) { setFailure(reason); }
    setBusy(false);
  };
  const error = failure === null ? '' : errorText(failure);
  const revoke = (shareId: string) => attempt(async () => {
    await actions.revoke(shareId);
    setShares((rows) => rows.filter((row) => row.id !== shareId));
  });

  return <section className={styles.resumeSharePanel}>
    <p>{t('sharePublicOnly')}</p>
    <IconBar mode="actions" label={t('shareResume')} value={null} items={[
      { id: 'view', label: t('copyPublicLink'), icon: 'link', disabled: busy, run: () => void attempt(() => actions.create('view')) },
      { id: 'embed', label: t('copyEmbedLink'), icon: 'code', disabled: busy, run: () => void attempt(() => actions.create('embed')) },
    ]} />
    {error && <p role="alert" className={styles.resumeError}>{error}</p>}
    {shares.length ? <ul>{shares.map((share) => <li key={share.id}>
      <span>{t('shareUseCount', { count: share.useCount })}{share.expiresAt ? ` · ${t('shareExpires', { date: fmt.date(share.expiresAt) })}` : ''}</span>
      <button type="button" disabled={busy} onClick={() => void revoke(share.id)}>{t('revokeShare')}</button>
    </li>)}</ul> : <p>{t('noActiveShares')}</p>}
  </section>;
}
