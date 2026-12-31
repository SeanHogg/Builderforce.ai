// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useTranslations } from 'next-intl';
import { modelRemedies, requestComposerMenu, type ChatErrorBannerLabels, type ChatErrorBannerProps } from '@seanhogg/builderforce-brain-ui';
import { useWebInferenceMode } from '@/lib/localFirst/useWebInferenceMode';
import { downloadBrowserModel } from '@/lib/brain/downloadBrowserModel';
import { useToast } from '@/components/ToastProvider';

type Remedies = Pick<ChatErrorBannerProps, 'onSwitchToHybrid' | 'onDownloadLocalModel' | 'onPickModel' | 'onDownloadModel'> & {
  /** Every label but those `BrainErrorBanner` words itself and the two buttons the web never offers, so a field the shared
   *  banner gains is a compile error here, never a silently English sentence. */
  labels: Omit<
    ChatErrorBannerLabels,
    'upgrade' | 'upgradeToPlan' | 'addCard' | 'signIn' | 'dismiss' | 'reconnect' | 'signInToProvider'
  >;
};

/**
 * THE web's remedies for the shared banner's "nothing can take this turn, and signing
 * in would not help" verdicts, for every web surface that renders `ChatErrorBanner` (the
 * signed-in Brain, the guest panel, and the canvas's Brain object):
 *
 *   - `no_local_model` — "Switch to Hybrid" (only when Local only is what rules the cloud
 *     out; it re-sends the refused turn when the surface passes `retry`) and "Download a
 *     local model";
 *   - `no_specific_model` — "Pick a model";
 *   - `local_engine_failed` — the engine failure named in the person's language, and for a
 *     model that keeps crashing "Pick a model" + "Manage on-device models".
 *
 * The handlers are brain-ui's ONE derivation (`modelRemedies`) over the web's mode; the
 * menu remedies open the `/` menu's Agents tab (where the model list is) of the composer `composerId` names — the
 * one beside the banner that raised it, never every composer on the page.
 */
export function useModelRemedies(onDismiss: () => void, composerId: string, retry?: () => void): Remedies {
  const t = useTranslations('brain');
  const tList = useTranslations('chatInput');
  const toast = useToast();
  const inference = useWebInferenceMode();
  return {
    ...modelRemedies({
      mode: inference.value,
      setMode: inference.onChange,
      composerId,
      onDismiss,
      // "Download {model}" (`adapter_base_missing` / `model_not_downloaded`): the browser's own model store downloads that
      // ref, and the Agents tab opens on the model list so its progress row is in view. The banner is dismissed on click, so a failed
      // download is said in a toast (it is also reported by `downloadBrowserModel`).
      downloadModel: async (ref) => {
        requestComposerMenu(composerId, 'agents', 'coordinator');
        if (!(await downloadBrowserModel(ref))) toast.error(t('downloadModelFailed', { model: ref }));
      },
      ...(retry ? { retry } : {}),
    }),
    labels: {
      // A missing adapter base / an undownloaded model: the sentence names the ref, the button downloads it.
      adapterBaseMissing: t('adapterBaseMissing', { model: '{model}' }),
      adapterBaseMissingNoDownload: t('adapterBaseMissingNoDownload', { model: '{model}' }),
      modelNotDownloaded: t('modelNotDownloaded', { model: '{model}' }),
      modelNotDownloadedUnnamed: t('modelNotDownloadedUnnamed'),
      downloadModel: t('downloadModel', { model: '{model}' }),
      noModel: t('noModel'),
      noLocalModel: t('noLocalModel'),
      switchToHybrid: t('switchToHybrid'),
      downloadLocalModel: t('downloadLocalModel'),
      noSpecificModel: t('noSpecificModel'),
      modelLacksTools: t('modelLacksTools'),
      pickModel: t('pickModel'),
      // An on-device engine that crashed, went away mid-answer, or keeps crashing on one
      // model (`local_engine_failed`); the last offers "Pick a model" and "Manage
      // on-device models" — both open the Agents tab's model list, where the model is removed.
      engineCrashed: t('engineCrashed'),
      engineDetached: t('engineDetached'),
      modelKeepsCrashing: t('modelKeepsCrashing'),
      gpuLost: t('gpuLost'),
      modelFormatUnsupported: t('modelFormatUnsupported'),
      promptRefused: t('promptRefused'),
      gpuMemoryShort: t('gpuMemoryShort'),
      conversationTooLong: t('conversationTooLong'),
      modelLoadFailed: t('modelLoadFailed'),
      engineFailed: t('engineFailed'),
      // A model this device cannot run: the model list's own sentence for why, inside one that says what to do next.
      modelCannotRunHere: t('modelCannotRunHere', { reason: '{reason}' }),
      localReasonWebgpu: tList('localReasonWebgpu'),
      localReasonGpuRefused: tList('localReasonGpuRefused'),
      localReasonF16: tList('localReasonF16'),
      localReasonBuffer: tList('localReasonBuffer'),
      localReasonVram: tList('localReasonVram'),
      localReasonMemory: tList('localReasonMemory'),
      localReasonEngine: tList('localReasonEngine'),
      localReasonArchitecture: tList('localReasonArchitecture'),
      continuationTimedOut: t('continuationTimedOut'),
      providerUnavailable: t('providerUnavailable'),
      providerDetails: t('providerDetails'),
      manageLocalModels: t('manageLocalModels'),
      // The selected model stopped answering (`model_unresponsive`): the message names it, the button opens the Agents tab's model list.
      modelUnresponsive: t('modelUnresponsive', { model: '{model}' }),
      chooseAnotherModel: t('chooseAnotherModel'),
      // The chosen model failed and failover is off (`failover_off`): the sentence, and the button to the failover control.
      failoverOff: t('failoverOff'),
      failoverSettings: t('failoverSettings'),
      // A provider on the person's own account refused the credential (`provider_sign_in`). The web cannot call that
      // provider directly, so the sentence points at where it is reconnected; no button.
      providerSignIn: t('providerSignIn', { label: '{label}' }),
      // A platform call this run needed was refused (`platform_refused`): by Local only,
      // by account sync being off, or by another platform setting.
      platformRefusedMode: t('platformRefusedMode'),
      platformRefusedSync: t('platformRefusedSync'),
      platformRefusedSetting: t('platformRefusedSetting'),
    },
  };
}
