import { useEffect, useState } from 'react';
import type { PromptOptionsFailover } from '@seanhogg/builderforce-brain-ui';
import { t } from '../i18n/t';
import { useOnline, useServices, useViewerId, useWorkspaceScope } from './hooks';

export function usePoolPreference(): PromptOptionsFailover | undefined {
  const { poolPreference, reportError } = useServices();
  const scope = useWorkspaceScope();
  const user = useViewerId();
  const online = useOnline();
  const [settings, setSettings] = useState(() => poolPreference.read());
  useEffect(() => {
    let live = true;
    setSettings(poolPreference.read());
    if (scope && user && online) {
      void poolPreference.load().then((next) => { if (live) setSettings(next); },
        (error: unknown) => reportError(error, 'pool.load'));
    }
    return () => { live = false; };
  }, [scope, user, online, poolPreference, reportError]);
  if (!scope || !user) return undefined;
  return {
    settings,
    onChange(next) {
      setSettings({ ...next, byoVendors: next.byoVendors ?? [] });
      void poolPreference.save(next).catch((error: unknown) => {
        setSettings(poolPreference.read());
        reportError(error, 'pool.save');
      });
    },
    labels: {
      autoSelect: t('failoverAutoSelect'),
      autoSelectHint: t('failoverAutoSelectHint'),
      listHeading: t('failoverListHeading'),
      listEmpty: t('failoverListEmpty'),
      addModel: t('failoverAddModel'),
      listFull: t('failoverListFull'),
      accountOrder: t('failoverAccountOrder'),
      cloudOrder: t('failoverCloudOrder'),
      moveUp: t('failoverMoveUp'),
      moveDown: t('failoverMoveDown'),
      remove: t('failoverRemove'),
    },
  };
}
