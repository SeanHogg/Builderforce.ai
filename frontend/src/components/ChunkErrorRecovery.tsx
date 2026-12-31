'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { installChunkErrorRecovery, onNewVersionNotice, recoverFromChunkError } from '@/lib/chunkErrorRecovery';
import { AppToast, AppToastDismissButton, AppToastPrimaryButton, AppToastText } from './AppToast';
import { useAppToastSlot } from './appToastStack';

/**
 * Global island: heals chunk-load errors that surface as unhandled promise
 * rejections / window errors (Next router prefetch, event-handler imports) —
 * those never reach a React error boundary. A Brain turn's catch path reaches the
 * same recovery (`recoverIfChunkLoadError`).
 *
 * Each incident reloads the tab at most ONCE (the guard in `chunkErrorRecovery`).
 * When it already did, or cannot guard, the tab is NOT reloaded again: this shows a
 * non-blocking "a new version is available — reload to continue" notice whose
 * Reload is the person's own choice. With the origin unreachable neither happens (no
 * new version is known): the page stays as it is.
 */
export function ChunkErrorRecovery() {
  const t = useTranslations('chunkError');
  const [notice, setNotice] = useState(false);
  useEffect(() => installChunkErrorRecovery(), []);
  useEffect(() => onNewVersionNotice(() => setNotice(true)), []);
  const slot = useAppToastSlot('newVersion', notice);

  if (!notice) return null;
  return (
    <AppToast slot={slot}>
      <AppToastText>{t('newVersion')}</AppToastText>
      <AppToastPrimaryButton onClick={() => void recoverFromChunkError(true)}>{t('reload')}</AppToastPrimaryButton>
      <AppToastDismissButton onClick={() => setNotice(false)} />
    </AppToast>
  );
}
