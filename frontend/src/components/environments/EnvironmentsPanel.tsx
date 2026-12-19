import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { SlideOutPanel, type SlideOutPanelTab } from '@/components/SlideOutPanel';
import { EnvironmentDetail, type EnvironmentTab } from './EnvironmentDetail';
import { EnvironmentList, type EnvironmentListTab } from './EnvironmentList';
import { ENVIRONMENT_LIST_TAB_IDS, ENVIRONMENT_TAB_IDS } from './environmentTabs';
import { useEnvironmentTitle } from './useEnvironmentTitle';
import { useLiveEnvironments } from './useLiveEnvironments';
import { failedCount } from '@/lib/environments/serviceDisplay';
import { environmentRegistry, type EnvironmentRegistry } from '@/lib/runTarget/environmentRegistry';
import styles from './environments.module.css';

/**
 * The Environments console — a SlideOutPanel over the mounted board, never a page. Lists every live environment
 * of this workspace (Running / Stopped); selecting one opens its Services / Topology / Logs / Builds. The container:
 * it owns which environment and tab are open, the parts draw.
 */
export function EnvironmentsPanel({ open = true, inPlace = false, onClose, registry = environmentRegistry, onAskBrain }: {
  open?: boolean;
  inPlace?: boolean;
  onClose: () => void;
  registry?: EnvironmentRegistry;
  /** Start a Brain turn with this prompt (the canvas's turn door); a failed service offers "Fix with the Brain" when set. */
  onAskBrain?: (prompt: string) => void;
}) {
  const t = useTranslations('environments');
  const titleOf = useEnvironmentTitle();
  const environments = useLiveEnvironments(registry);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [tab, setTab] = useState<EnvironmentTab>('services');
  const [listTab, setListTab] = useState<EnvironmentListTab>('running');

  // An environment that ended while open drops back to the list rather than showing a dead view.
  const selected = environments.find((environment) => environment.key === selectedKey);
  const live = selected ? registry.list().find((environment) => environment.key === selected.key) : undefined;
  const detail = selected && live ? { selected, live } : undefined;
  const failedServices = selected ? failedCount(selected.services.map((service) => service.state)) : 0;

  // The selection must not outlive its environment: were it to come back later it would reopen on its own.
  // Reset during render (React's "adjusting state when props change"), not in an effect.
  if (selectedKey !== null && !selected) setSelectedKey(null);

  const tabs: SlideOutPanelTab[] = detail
    ? ENVIRONMENT_TAB_IDS.map((id) => ({
        id,
        label: t(`tabs.${id}`),
        ...(id === 'services' && failedServices > 0 ? { alert: t('summary.failed', { count: failedServices }) } : {}),
      }))
    : ENVIRONMENT_LIST_TAB_IDS.map((id) => ({ id, label: t(`listTabs.${id}`) }));

  return (
    <SlideOutPanel
      inPlace={inPlace}
      open={open}
      onClose={onClose}
      crumb={t('crumb')}
      title={detail ? titleOf(detail.selected) : t('title')}
      width="wide"
      widthStorageKey="environments"
      tabs={detail || environments.length > 0 ? tabs : undefined}
      activeTabId={detail ? tab : listTab}
      onTabChange={(id) => (detail ? setTab(id as EnvironmentTab) : setListTab(id as EnvironmentListTab))}
      headerActions={detail ? (
        <button type="button" className={styles.btn} onClick={() => setSelectedKey(null)}>{t('back')}</button>
      ) : undefined}
    >
      {detail ? (
        <EnvironmentDetail
          key={detail.selected.key}
          session={detail.live.session}
          projectId={detail.live.projectId}
          title={titleOf(detail.selected)}
          tab={tab}
          onTabChange={setTab}
          onAskBrain={onAskBrain}
        />
      ) : (
        <EnvironmentList
          environments={environments}
          tab={listTab}
          sessionOf={(key) => registry.list().find((environment) => environment.key === key)?.session}
          onSelect={setSelectedKey}
        />
      )}
    </SlideOutPanel>
  );
}
