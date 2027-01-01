import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { readStoredInferenceMode } from '@/lib/localFirst/webInferenceMode';
import { webInferencePolicyFor } from '@/lib/localFirst/webRequestGate';
import {
  saveWorldAutoPreference, subscribeWorldAuto, subscribeWorldHandoff, worldAutoPreference,
  worldConsentScope, type WorldAutoPreference, type WorldHandoffReason,
} from '@/lib/localFirst/worldFreeConsent';
import styles from './styles/composer.module.css';

function activeScope(projectId: number) {
  if (readStoredInferenceMode() !== 'hybrid' || !webInferencePolicyFor(true).snapshot.gatewayInference) return null;
  return worldConsentScope(projectId);
}

interface RoutingProps {
  signedIn: boolean;
  auto: boolean;
  projectId?: number | null;
  running: boolean;
}

export function WorldAutoRouting({ signedIn, auto, projectId, running }: RoutingProps) {
  const scope = useSyncExternalStore(subscribeWorldAuto,
    () => signedIn && auto && projectId != null ? activeScope(projectId) : null, () => null);
  if (!scope || projectId == null) return null;
  return <RoutingChoice key={scope} projectId={projectId} scope={scope} running={running} />;
}

function RoutingChoice({ scope, projectId, running }: { scope: string; projectId: number; running: boolean }) {
  const t = useTranslations('creationCanvas');
  const choice = useSyncExternalStore(subscribeWorldAuto, () => worldAutoPreference(projectId), () => null);
  const [failed, setFailed] = useState(false);
  const [reason, setReason] = useState<WorldHandoffReason>();
  useEffect(() => subscribeWorldHandoff((key, why) => {
    if (key === scope) setReason(why);
  }), [scope]);
  function choose(next: WorldAutoPreference) {
    setFailed(!saveWorldAutoPreference(projectId, scope, next));
    setReason(undefined);
  }
  return (
    <div className={styles.worldRouting}>
      <details>
        <summary>{choice === 'free' ? t('worldFree') : choice === 'device' ? t('worldDevice') : t('worldHybrid')}</summary>
        <p>{t('worldFreeDisclosure')}</p>
        <button type="button" disabled={choice === 'device'} onClick={() => choose('device')}>{t('worldDevice')}</button>
        <button type="button" disabled={choice === 'free' || running} onClick={() => choose('free')}>{t('worldFreeAllow')}</button>
        {failed && <p role="alert">{t('worldFreeSaveFailed')}</p>}
      </details>
      {reason && choice === 'free' && <span role="status">
        {reason === 'workload' ? t('worldFreeWorkload') : reason === 'device-unavailable' ? t('worldFreeUnavailable') : t('worldFreeRetry')}
      </span>}
    </div>
  );
}
