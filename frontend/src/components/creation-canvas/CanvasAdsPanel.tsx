/**
 * The workspace's PAID media, managed on the canvas.
 *
 * Three jobs, in the order a CMO actually does them: CONNECT the ad accounts, LAUNCH or
 * steer a campaign — and, from any campaign, name the AUDIENCE and the CREATIVE beneath
 * it — and MEASURE what it cost and returned.
 *
 * ── WHAT THIS FILE IS, AND IS NOT ───────────────────────────────────────────
 * It is the SHELL: a title, a tab strip and the tab that is open. Nothing else. Each job
 * is its own component under `./ads`, owning its own state, its own reads and its own
 * entitlement decisions, because this file had become the thing that grows every time
 * paid media gains a level — it already held three jobs' worth of state in one component
 * and the ad-set tier would have been the fourth.
 *
 * The three levels of the ads hierarchy therefore mirror the server's own split exactly:
 * `AdCampaignsTab` over `adsService`, `AdSetTier` / `AdTier` over `adSetService`. A new
 * targeting dimension changes one file at each layer and nothing here.
 */

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import styles from './styles/panels.module.css';
import { AdAccountsTab } from './ads/AdAccountsTab';
import { AdCampaignsTab } from './ads/AdCampaignsTab';
import { AdInsightsTab } from './ads/AdInsightsTab';
import { useAdAccounts } from '@/lib/ads/useAdAccounts';

type Mode = 'accounts' | 'campaigns' | 'insights';

export interface CanvasAdsPanelProps {
  onClose: () => void;
}

export function CanvasAdsPanel({ onClose }: CanvasAdsPanelProps) {
  const t = useTranslations('canvas.ads');
  const { ready, loading, session } = useAdAccounts();
  const [chosen, setChosen] = useState<Mode | null>(null);

  // Opens on the job there is one to do: accounts when nothing can spend yet, campaigns
  // once something can. A person who has picked a tab keeps it — the default answers the
  // first render, it does not follow the data around afterwards.
  const mode: Mode = chosen ?? (!loading && ready.length > 0 ? 'campaigns' : 'accounts');

  return (
    <aside className={styles.drivePanel} aria-label={t('title')}>
      <header>
        <strong data-surface-chrome="">{t('title')}</strong>
        <button type="button" aria-label={t('close')} title={t('close')} onClick={onClose} data-surface-chrome="">×</button>
      </header>

      <IconBar
        className={styles.panelTabs}
        label={t('title')}
        value={mode}
        onPick={(id) => setChosen(id as Mode)}
        items={[
          { id: 'accounts', label: t('tabAccounts'), icon: 'users' },
          { id: 'campaigns', label: t('tabCampaigns'), icon: 'megaphone' },
          { id: 'insights', label: t('tabInsights'), icon: 'insights' },
        ]}
      />

      {/* By session: what a tab read or had picked for one workspace is never launched in another. */}
      {mode === 'accounts' && <AdAccountsTab key={session} />}
      {mode === 'campaigns' && <AdCampaignsTab key={session} />}
      {mode === 'insights' && <AdInsightsTab key={session} />}
    </aside>
  );
}
