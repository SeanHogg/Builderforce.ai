/**
 * The `/` menu's failover control for the editor (PRD 51 D3): the person's ONE per-user
 * preference — read and saved by the host through the account's Brain preferences, the
 * same value the web chat reads — wrapped as brain-ui's `PromptOptionsFailover`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_FAILOVER_SETTINGS, changedPreferences, parseFailoverSettings, type FailoverSettings } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsFailover } from '@seanhogg/builderforce-brain-ui';
import { request } from '../bridge/vscodeBridge';
import { makeT } from './chatLabels';

export function useFailoverControl(labels: Parameters<typeof makeT>[0]): PromptOptionsFailover {
  const [settings, setSettings] = useState<FailoverSettings>(DEFAULT_FAILOVER_SETTINGS);
  const settingsRef = useRef<FailoverSettings>(DEFAULT_FAILOVER_SETTINGS);
  useEffect(() => {
    let live = true;
    request<unknown>('failover.get').then((v) => { if (live) { settingsRef.current = parseFailoverSettings(v); setSettings(settingsRef.current); } }).catch(() => { /* signed out: the default stands */ });
    return () => { live = false; };
  }, []);
  const onChange = useCallback((next: FailoverSettings) => {
    // Only the changed keys go to the host: a stale panel never overwrites another surface's newer value.
    const patch = changedPreferences(settingsRef.current, next);
    settingsRef.current = next;
    setSettings(next);
    void request<unknown>('failover.set', { ...patch }).catch(() => { /* the host reports save failures */ });
  }, []);
  const t = useMemo(() => makeT(labels), [labels]);
  return useMemo(() => ({
    settings,
    onChange,
    labels: {
      autoSelect: t('app.failoverAutoSelect', 'Auto-select another model on failover'),
      autoSelectHint: t('app.failoverAutoSelectHint', 'If the model you picked fails, try another one of yours instead of stopping.'),
      listHeading: t('app.failoverListHeading', 'Failover models, in order'),
      listEmpty: t('app.failoverListEmpty', 'No failover models yet - the turn stops if your pick fails.'),
      addModel: t('app.failoverAddModel', 'Add a failover model'),
      moveUp: t('app.failoverMoveUp', 'Move up'),
      moveDown: t('app.failoverMoveDown', 'Move down'),
      remove: t('app.failoverRemove', 'Remove'),
    },
  }), [settings, onChange, t]);
}
