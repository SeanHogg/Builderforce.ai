'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppToast, AppToastDismissButton, AppToastPrimaryButton, AppToastText } from './AppToast';
import { useAppToastSlot } from './appToastStack';
import { usePolledResource } from '@/hooks/usePolledResource';
import { recordedFailure } from '@/lib/reportError';

/** Seconds before an available update auto-applies if the user doesn't act. */
const AUTORELOAD_SECONDS = 60;
/** How long "Update now" waits for the new worker to take control before reloading anyway. */
const ACTIVATION_FALLBACK_MS = 3000;
/**
 * A missed update check is non-fatal (the next tick retries), but the reason is recorded, not dropped.
 * A persistent failure would repeat on every 60 s tick, so only the first one per page session is reported.
 */
export function onceReporter(report: (caught: unknown) => void): (caught: unknown) => void {
  let reported = false;
  return (caught) => {
    if (reported) return;
    reported = true;
    report(caught);
  };
}
const reportUpdateCheckFailure = onceReporter(recordedFailure('Checking for a service-worker update', undefined));
/** How often the service worker script is re-checked while the tab is visible. */
const UPDATE_CHECK_MS = 60_000;

/**
 * Registers the service worker and shows an update toast whenever a new version
 * is waiting to activate. The toast counts down and auto-reloads onto the new
 * build if the user doesn't act — so an idle/open tab still ends up current.
 *
 * Flow:
 *   1. Registers /sw.js on mount (updateViaCache:'none' so the script is always
 *      revalidated against the network).
 *   2. Checks for updates every 60 s AND on tab focus / regained visibility /
 *      reconnect — so a returning user is notified promptly, not up to 60 s later.
 *   3. Detects waiting SW → shows banner with a 60 s auto-reload countdown.
 *   4. "Update now" (or countdown hitting 0) → posts SKIP_WAITING to the
 *      registration's current waiting worker → reloads once controllerchange
 *      fires, or straight away / after a short fallback when there is nothing
 *      left to activate (another tab already did it).
 *   5. "×" cancels the countdown and dismisses this waiting version.
 */
export function PwaUpdateBanner() {
  const t = useTranslations('pwa');
  const [waitingSw, setWaitingSw] = useState<ServiceWorker | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(AUTORELOAD_SECONDS);
  const reloadingRef = useRef(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  // --- Register + detect updates ------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    // Promote a waiting SW into the banner and (re)start its countdown. Resetting
    // secondsLeft here — in a callback, not synchronously in an effect body — keeps
    // the countdown effect free of setState-in-effect (cascading renders).
    let disposed = false;
    const promote = (sw: ServiceWorker) => {
      if (disposed || reloadingRef.current) return;
      setWaitingSw(sw);
      setSecondsLeft(AUTORELOAD_SECONDS);
    };
    const trackWaiting = (sw: ServiceWorker) => {
      if (sw.state === 'installed' && navigator.serviceWorker.controller) {
        promote(sw);
        return;
      }
      sw.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) {
          promote(sw);
        }
      });
    };

    let registration: ServiceWorkerRegistration | null = null;
    // registration.update() rejects on a transient sw.js fetch failure ("An
    // unknown error occurred when fetching the script"). It fires on every poll
    // AND on each visibilitychange/focus/online, so an unhandled rejection here
    // spams the console with "Uncaught (in promise)" on every tab focus. Swallow
    // it the same way we handle a failed initial register() — a missed update
    // check is non-fatal; the next tick retries.
    const onUpdateFound = () => {
      if (registration?.installing) trackWaiting(registration.installing);
    };
    const checkForUpdate = () => {
      registration?.update().catch(reportUpdateCheckFailure);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') checkForUpdate(); };

    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        if (disposed) return;
        registration = reg;
        registrationRef.current = reg;
        if (reg.installing) trackWaiting(reg.installing);
        if (reg.waiting) trackWaiting(reg.waiting);
        reg.addEventListener('updatefound', onUpdateFound);

        // Check whenever the user comes back to the tab or reconnects — these fire far
        // sooner than the 60 s poll (usePolledResource below) for a returning user.
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', checkForUpdate);
        window.addEventListener('online', checkForUpdate);
      })
      .catch(recordedFailure('Registering the service worker', undefined));

    return () => {
      disposed = true;
      registration?.removeEventListener('updatefound', onUpdateFound);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', checkForUpdate);
      window.removeEventListener('online', checkForUpdate);
    };
  }, []);

  // The 60 s update check, on the one polling primitive (paused while the tab is hidden; the
  // visibility / focus / online listeners above cover the return). A no-op until registration lands.
  usePolledResource(
    () => registrationRef.current?.update().catch(reportUpdateCheckFailure),
    { intervalMs: UPDATE_CHECK_MS, immediate: false },
  );

  // The click must ALWAYS end in a reload. Waiting on controllerchange alone left
  // the button dead whenever the worker held in state had already moved on: another
  // tab (or its countdown) activated it, or a newer deploy superseded it. Then
  // SKIP_WAITING went to a worker with nothing to skip, controllerchange never
  // fired again, and the latched reloadingRef also disarmed the countdown. So:
  // message the registration's CURRENT waiting worker, reload outright when there
  // is none, and reload on a timer if activation never reports back. A reload is
  // always safe here — navigations are network-first and chunks are content-hashed.
  const applyUpdate = useCallback(() => {
    if (reloadingRef.current) return;
    reloadingRef.current = true;
    setWaitingSw(null);
    let timer: number | undefined;
    const reload = () => {
      window.clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('controllerchange', reload);
      window.location.reload();
    };
    const waiting = registrationRef.current?.waiting ?? null;
    if (!waiting) {
      reload();
      return;
    }
    navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true });
    timer = window.setTimeout(reload, ACTIVATION_FALLBACK_MS);
    try { waiting.postMessage('SKIP_WAITING'); } catch { reload(); }
  }, []);

  // --- Auto-reload countdown ----------------------------------------------
  // secondsLeft is reset to AUTORELOAD_SECONDS in promote() when the waiting SW
  // is detected, so this effect only owns the 1 s tick — no setState in its body.
  useEffect(() => {
    if (!waitingSw) return;
    let remaining = AUTORELOAD_SECONDS;
    const tick = setInterval(() => {
      if (--remaining > 0) setSecondsLeft(remaining);
      else {
        clearInterval(tick);
        applyUpdate();
      }
    }, 1000);
    return () => clearInterval(tick);
  }, [waitingSw, applyUpdate]);

  // Register in the shared bottom-center stack while the banner is live so the
  // install prompt offsets above it instead of overlapping (slot 0 = bottom).
  const slot = useAppToastSlot('update', waitingSw != null);

  if (!waitingSw) return null;

  const dismiss = () => {
    setWaitingSw(null);
  };

  return (
    <AppToast slot={slot}>
      <AppToastText>{t('updateReady', { seconds: secondsLeft })}</AppToastText>
      <AppToastPrimaryButton onClick={applyUpdate}>{t('updateNow')}</AppToastPrimaryButton>
      <AppToastDismissButton onClick={dismiss} />
    </AppToast>
  );
}
