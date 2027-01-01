import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChatModelSelection } from '@/components/ChatInput';
import type { BrainEffort } from '@/lib/brain';
import { accountBrainPreferencesApi, type AccountBrainPreferences } from '@/lib/accountBrainPreferencesApi';
import { webByoOrder } from '../webByoOrder';
import { recordedFailure } from '@/lib/reportError';
import { DEFAULT_FAILOVER_SETTINGS, changedPreferences, parseFailoverSettings, useExecutionStepsPreference, type FailoverSettings } from '@seanhogg/builderforce-brain-embedded';

/**
 * Composer run-shaping toggles (the `/` menu + the `+` menu's web option) —
 * compiled into the ambient system context so each actually changes the next
 * turn. Mirrors the VS Code Brain composer.
 */
export function useBrainAccountPreferences() {
  const [effort, setEffort] = useState<BrainEffort>('balanced');
  const [thinking, setThinking] = useState(false);
  const [webBrowsing, setWebBrowsing] = useState(false);
  const [modelSelection, setModelSelection] = useState<ChatModelSelection>({ mode: 'auto' });
  const [responseInstructions, setResponseInstructions] = useState('');
  const [failover, setFailover] = useState<FailoverSettings>(DEFAULT_FAILOVER_SETTINGS);
  // PRD 51 D1: the ONE "Show execution steps" choice. Held as what the account stores (`undefined` = never turned off); the
  // shared `useExecutionStepsPreference` turns it into the boolean every surface renders by.
  const [storedExecutionSteps, setStoredExecutionSteps] = useState<boolean | undefined>(undefined);
  const [accountPreferencesReady, setAccountPreferencesReady] = useState(false);
  // Account preferences use the person-level credential and therefore follow the
  // user across tenants, projects, chats, browsers and devices. Workspace roles do
  // not gate a human's authority over their own defaults.
  useEffect(() => {
    let live = true;
    const request = webByoOrder.beginRead();
    const scope = request.id;
    const retry = () => { void webByoOrder.retry().catch(recordedFailure('Retrying BYO order', undefined)); };
    window.addEventListener('online', retry);
    accountBrainPreferencesApi.get()
      .then(async ({ preferences }) => {
        await webByoOrder.refresh(request, preferences.byoVendors).catch(recordedFailure('Caching BYO order', undefined));
        if (!live) return;
        setEffort(preferences.effort);
        setThinking(preferences.thinking);
        setWebBrowsing(preferences.webBrowsing);
        setModelSelection(preferences.modelSelection);
        setResponseInstructions(preferences.responseInstructions);
        const settings = parseFailoverSettings(preferences);
        if (scope && scope === webByoOrder.scope()) settings.byoVendors = webByoOrder.cached();
        setFailover(settings);
        setStoredExecutionSteps(preferences.showExecutionSteps);
      })
      // Signed-out/embed surfaces keep the safe defaults; the reason is recorded (an API request the client already surfaced is not repeated).
      .catch((error: unknown) => {
        recordedFailure('Reading the account Brain preferences', undefined)(error);
        const byoVendors = webByoOrder.cached();
        if (live && byoVendors.length) setFailover({ ...DEFAULT_FAILOVER_SETTINGS, byoVendors });
      })
      .finally(() => { if (live) setAccountPreferencesReady(true); });
    return () => { live = false; window.removeEventListener('online', retry); };
  }, []);
  // What the server last held for THIS writer (loaded, or sent). Only keys that differ from it
  // are sent, so a surface that loaded before another one changed a value never overwrites it.
  const saved = useRef<AccountBrainPreferences | null>(null);
  useEffect(() => {
    if (!accountPreferencesReady) return;
    // Only a stored choice is a key: an account that never chose has nothing to send.
    const current = { effort, thinking, webBrowsing, modelSelection, responseInstructions, ...failover, ...(storedExecutionSteps !== undefined ? { showExecutionSteps: storedExecutionSteps } : {}) } as AccountBrainPreferences;
    saved.current ??= current;
    const patch = changedPreferences(saved.current, current);
    if (Object.keys(patch).length === 0) return;
    if (patch.byoVendors && webByoOrder.scope()) {
      const vendors = patch.byoVendors;
      delete patch.byoVendors;
      saved.current.byoVendors = vendors;
      void webByoOrder.save(vendors).catch((error: unknown) => {
        recordedFailure('Saving BYO order', undefined)(error);
        setFailover((value) => value.byoVendors === vendors ? { ...value, byoVendors: webByoOrder.cached() } : value);
      });
      if (!Object.keys(patch).length) return;
    }
    const timer = window.setTimeout(() => {
      void accountBrainPreferencesApi.update(patch)
        .then(() => { saved.current = { ...saved.current!, ...patch }; })
        .catch(recordedFailure('Saving the account Brain preferences', undefined));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [accountPreferencesReady, effort, thinking, webBrowsing, modelSelection, responseInstructions, failover, storedExecutionSteps]);

  // ONE hook decides the default (ON) and the setter every surface calls; this module only supplies where it is kept.
  const { showExecutionSteps, setShowExecutionSteps } = useExecutionStepsPreference(
    useMemo(() => ({ value: storedExecutionSteps, save: setStoredExecutionSteps }), [storedExecutionSteps]),
  );

  // The shape a run request consumes (`options.runShaping`): ONE value every web surface
  // (Brain panel, Canvas composer) passes on, persisted per user with the account preferences.
  const runShaping = useMemo(() => ({ effort, thinking, webBrowsing }), [effort, thinking, webBrowsing]);

  return {
    runShaping,
    effort,
    setEffort,
    thinking,
    setThinking,
    webBrowsing,
    setWebBrowsing,
    modelSelection,
    setModelSelection,
    responseInstructions,
    /** PRD 51 D3: the person's failover preference — one value, shared with the VS Code extension. */
    failover,
    setFailover,
    /** PRD 51 D1: "Show execution steps" - default ON, one value for the web chat and the Canvas (and the VS Code extension). */
    showExecutionSteps,
    setShowExecutionSteps,
  };
}
