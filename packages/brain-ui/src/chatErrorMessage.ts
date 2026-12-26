/**
 * THE sentence a failed turn is shown with — ONE derivation for every place a failure is
 * read: the chat's error banner (`ChatErrorBanner`) and the transcript's error step row
 * (`timeline/StepRows` `ErrorRow`), on every host that renders them (web, canvas, the VS
 * Code webview, Rovr). The verdict (`chatErrorAction`) names the case; a verdict with a
 * sentence of its own replaces the raw sentinel (`no_local_model`, `bfi_engine_crashed`,
 * `platform_send_disabled`, …); anything else keeps the server's own words.
 */
import { adapterBaseName, type ChatErrorAction } from '@seanhogg/builderforce-brain-embedded';
import type { ChatErrorBannerLabels } from './ChatErrorBanner';

/** The sentence for an on-device engine failure, by its code. */
function engineMessage(code: ChatErrorAction['engineCode'], labels: ChatErrorBannerLabels, fallback: string): string {
  switch (code) {
    case 'bfi_engine_crashed':
      return labels.engineCrashed;
    // The turn whose GPU went away is over; sent again, it runs without that GPU or says `gpu_lost`.
    case 'page_engine_detached':
    case 'webgpu_unavailable':
      return labels.engineDetached;
    case 'model_keeps_crashing':
      return labels.modelKeepsCrashing;
    case 'gpu_lost':
      return labels.gpuLost;
    case 'bfi_unsupported_type':
      return labels.modelFormatUnsupported;
    case 'architecture_unsupported':
      return labels.localReasonArchitecture;
    case 'gpu_out_of_memory':
    case 'gpu_buffer_limit':
      return labels.localReasonVram;
    case 'prompt_refused':
      return labels.promptRefused;
    default:
      return fallback;
  }
}

/** The sentence for a refusal by the person's own platform policy, by the switch that
 *  governs it — the mode, account sync, or another advanced switch. */
function platformRefusedMessage(setting: ChatErrorAction['setting'], labels: ChatErrorBannerLabels): string {
  if (setting === 'synchronize') return labels.platformRefusedSync;
  if (setting === 'inferenceMode' || setting === undefined) return labels.platformRefusedMode;
  return labels.platformRefusedSetting;
}

export function chatErrorMessage(error: string, action: ChatErrorAction | null, labels: ChatErrorBannerLabels): string {
  switch (action?.kind) {
    case 'sign_in':
      return labels.noModel;
    case 'no_local_model':
      return labels.noLocalModel;
    case 'no_specific_model':
      return labels.noSpecificModel;
    case 'model_lacks_tools':
      return labels.modelLacksTools;
    case 'local_engine_failed':
      return engineMessage(action.engineCode, labels, error);
    case 'platform_refused':
      return platformRefusedMessage(action.setting, labels);
    case 'continuation_timed_out':
      return labels.continuationTimedOut;
    case 'model_unresponsive':
      return labels.modelUnresponsive.replace('{model}', action.model ?? '');
    case 'failover_off':
      return labels.failoverOff;
    case 'provider_sign_in':
      return labels.providerSignIn.replace('{label}', action.label ?? action.provider ?? '');
    case 'adapter_base_missing':
      // A base no download here can fetch carries only its name (`label`): named, never offered for download.
      return (action.model ? labels.adapterBaseMissing : labels.adapterBaseMissingNoDownload).replace('{model}', adapterBaseName(action));
    case 'model_not_downloaded':
      return action.model ? labels.modelNotDownloaded.replace('{model}', action.model) : labels.modelNotDownloadedUnnamed;
    default:
      return error;
  }
}
