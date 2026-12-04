import { useCallback, useEffect, useState } from 'react';
import { BRIEF_EMAIL_CATEGORY } from '@builderforce/ai-brief-contract';
import { emailPreferencesApi } from '@/lib/emailPreferencesApi';
import { recordedFailure } from '@/lib/reportError';

export interface BriefEmailPreference {
  /** null until the preference has been read. */
  subscribed: boolean | null;
  /** The person unsubscribed from ALL email; a category switch cannot undo that. */
  unsubscribedAll: boolean;
  busy: boolean;
  failed: boolean;
  toggle: () => void;
}

/**
 * The signed-in person's Daily AI Brief consent — the `digests` email preference.
 * Reads once, writes optimistically, and rolls back (reporting why) when the save fails.
 */
export function useBriefEmailPreference(enabled: boolean): BriefEmailPreference {
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [unsubscribedAll, setUnsubscribedAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    emailPreferencesApi
      .get()
      .then((res) => {
        if (!live) return;
        setSubscribed(res.preferences[BRIEF_EMAIL_CATEGORY]);
        setUnsubscribedAll(res.preferences.unsubscribedAll);
      })
      .catch((caught) => {
        recordedFailure('Reading the Daily AI Brief email preference', null)(caught);
        if (live) setFailed(true);
      });
    return () => { live = false; };
  }, [enabled]);

  const toggle = useCallback(() => {
    if (subscribed === null || busy) return;
    const next = !subscribed;
    setSubscribed(next);
    setBusy(true);
    setFailed(false);
    emailPreferencesApi
      .update({ [BRIEF_EMAIL_CATEGORY]: next })
      .then((res) => setSubscribed(res.preferences[BRIEF_EMAIL_CATEGORY]))
      .catch((caught) => {
        recordedFailure('Saving the Daily AI Brief email preference', null)(caught);
        setSubscribed(!next);
        setFailed(true);
      })
      .finally(() => setBusy(false));
  }, [subscribed, busy]);

  return { subscribed, unsubscribedAll, busy, failed, toggle };
}
