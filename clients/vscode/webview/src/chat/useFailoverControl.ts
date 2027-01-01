/**
 * The `/` menu's failover control for the editor (PRD 51 D3): the person's ONE per-user
 * preference — read and saved by the host through the account's Brain preferences, the
 * same value the web chat reads — wrapped as brain-ui's `PromptOptionsFailover`.
 *
 * A change shows at once, then RECONCILES with what the host saved: the host's answer replaces the
 * optimistic value, and a failed save reverts it and shows the reason (never a control that looks saved
 * and is not).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_FAILOVER_SETTINGS, changedPreferences, parseFailoverSettings, type FailoverSettings } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsFailover } from '@seanhogg/builderforce-brain-ui';
import { request } from '../bridge/vscodeBridge';
import { makeT } from './chatLabels';

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function useFailoverControl(labels: Parameters<typeof makeT>[0]): PromptOptionsFailover {
  const t = useMemo(() => makeT(labels), [labels]);
  const [settings, setSettings] = useState<FailoverSettings>(DEFAULT_FAILOVER_SETTINGS);
  const [error, setError] = useState<string | null>(null);
  const settingsRef = useRef<FailoverSettings>(DEFAULT_FAILOVER_SETTINGS);
  /** The newest change: an older save's answer must not revert or overwrite a newer one. */
  const latest = useRef(0);
  const tRef = useRef(t);
  tRef.current = t;

  const adopt = useCallback((value: FailoverSettings) => {
    settingsRef.current = value;
    setSettings(value);
  }, []);

  useEffect(() => {
    let live = true;
    request<unknown>('failover.get')
      .then((v) => { if (live) adopt(parseFailoverSettings(v)); })
      .catch((e: unknown) => {
        // The default stands, and the person is told why their saved choice is not shown.
        if (live) setError(`${tRef.current('app.failoverLoadFailed', 'Could not read your failover setting.')} ${reasonOf(e)}`);
      });
    return () => { live = false; };
  }, [adopt]);

  const onChange = useCallback((next: FailoverSettings) => {
    const previous = settingsRef.current;
    // Only the changed keys go to the host: a stale panel never overwrites another surface's newer value.
    const patch = changedPreferences(previous, next);
    const seq = ++latest.current;
    adopt(next);
    setError(null);
    request<unknown>('failover.set', { ...patch })
      .then((saved) => { if (seq === latest.current) adopt(parseFailoverSettings(saved)); })
      .catch((e: unknown) => {
        if (seq === latest.current) adopt(previous);
        setError(`${tRef.current('app.failoverSaveFailed', 'Could not save your failover setting.')} ${reasonOf(e)}`);
      });
  }, [adopt]);

  return useMemo(() => ({
    settings,
    onChange,
    error,
    labels: {
      autoSelect: t('app.failoverAutoSelect', 'Auto-select another model on failover'),
      autoSelectHint: t('app.failoverAutoSelectHint', 'If the model you picked fails, try another one of yours instead of stopping.'),
      listHeading: t('app.failoverListHeading', 'Failover models, in order'),
      listEmpty: t('app.failoverListEmpty', 'No failover models yet - the turn stops if your pick fails.'),
      addModel: t('app.failoverAddModel', 'Add a failover model'),
      listFull: t('app.failoverListFull', 'The failover list is full - remove a model to add another.'),
      accountOrder: t('app.failoverAccountOrder', 'BYO accounts in order'),
      cloudOrder: t('app.failoverCloudOrder', 'Use cloud order'),
      moveUp: t('app.failoverMoveUp', 'Move up'),
      moveDown: t('app.failoverMoveDown', 'Move down'),
      remove: t('app.failoverRemove', 'Remove'),
    },
  }), [settings, onChange, error, t]);
}
